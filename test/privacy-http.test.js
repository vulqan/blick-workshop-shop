import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';

test('HTTP-Datengrenze: Teilnahme sendet nichts, nur explizite Admin-Vorbereitung sendet den statischen Katalog', { timeout: 20000 }, async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'blick-egress-'));
  const audit = path.join(dir, 'audit.jsonl');
  const preload = path.join(dir, 'catalog-only.mjs');
  const catalogUrl = new URL('../catalog.js', import.meta.url).href;
  await writeFile(preload, `import {appendFileSync} from 'node:fs';
import {products} from ${JSON.stringify(catalogUrl)};
globalThis.fetch=async(url,options)=>{
  const request=JSON.parse(options.body), input=JSON.parse(request.input);
  appendFileSync(process.env.OUTBOUND_AUDIT,JSON.stringify({url,keys:Object.keys(input),count:input.catalog?.length,fields:Object.keys(input.catalog?.[0]||{}).sort(),privateMarker:JSON.stringify(request).includes('NEVER_SEND_ALIAS')})+'\\n');
  if(url!=='https://api.openai.com/v1/responses'||Object.keys(input).join(',')!=='catalog')throw new Error('Forbidden egress');
  const value={ads:products.map(p=>({productId:p.id,headline:p.name,body:p.subtitle})),questions:Object.fromEntries(['ads','countdown','scarcity','activity','sneak'].map(signal=>[signal,'Was hat deine Auswahl beeinflusst?']))};
  return{ok:true,json:async()=>({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(value)}]}]})};
};`);
  const child = spawn(process.execPath, ['--import', preload, 'server.js'], { cwd: new URL('../', import.meta.url), env: { ...process.env, NODE_ENV: 'test', PORT: '0', HOST: '127.0.0.1', PUBLIC_ORIGIN: '', ADMIN_PASSWORD: 'test-admin-password', OPENAI_API_KEY: 'fake-key-must-not-be-used-for-visitors', OUTBOUND_AUDIT: audit }, stdio: ['ignore','pipe','pipe'] });
  t.after(async () => { if (child.exitCode === null) { const exited = once(child,'exit'); child.kill('SIGTERM'); await exited; } await rm(dir,{recursive:true,force:true}); });
  const base = await new Promise((resolve,reject)=>{ let output=''; child.stdout.on('data',chunk=>{output+=chunk;const found=/http:\/\/127\.0\.0\.1:\d+/.exec(output);if(found)resolve(found[0]);});child.once('exit',code=>reject(new Error(`Server exit ${code}`))); });
  const jars = new Map();
  async function api(client, endpoint, body) {
    const jar=jars.get(client)||new Map();
    const response=await fetch(`${base}/api/${endpoint}`,{method:body===undefined?'GET':'POST',headers:{Cookie:[...jar].map(([key,value])=>`${key}=${value}`).join('; '),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
    for(const line of response.headers.getSetCookie()){const [key,value]=line.split(';')[0].split('=');if(value)jar.set(key,value);else jar.delete(key);}jars.set(client,jar);
    return {status:response.status,value:await response.json()};
  }
  const auditLines=async()=>{try{return(await readFile(audit,'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse);}catch(error){if(error.code==='ENOENT')return [];throw error;}};
  const joined=(await api('a','participation/join',{alias:'NEVER_SEND_ALIAS',budget:10000,informed:true,tracking:true,aiConsent:true})).value;
  assert.equal(joined.ai.externalSessionAnalysis,false);assert.equal(joined.settings.ai,false);
  assert.equal((await api('a','settings',{ai:true,aiConsent:true})).status,409);
  await api('a','event',{productId:'p13',type:'detail'});
  await api('a','observe',{id:randomUUID(),type:'ad_view',productId:'p13'});
  let snapshot=(await api('a','cart',{productId:'p13',delta:1})).value;
  await api('a','checkout',{requestId:randomUUID(),cartVersion:snapshot.cartVersion});
  snapshot=(await api('a','ai/refresh',{})).value;
  assert.equal(snapshot.analysis.mode,'local');assert(snapshot.analysis.summary.includes('Next Level'));
  assert.deepEqual(await auditLines(),[]);
  await api('admin','admin/login',{password:'test-admin-password'});
  assert.equal((await api('admin','admin/content/prepare',{})).status,409);
  const result=(await api('a','participation/finish',{})).value;
  assert.equal(result.report.analysis.mode,'local');assert(result.report.analysis.reflectionQuestions.length>0);
  assert.equal((await api('admin','admin/content/prepare',{})).status,409); // Completed profile is still participation data.
  await api('a','participation/erase-completed',{});
  assert.deepEqual(await auditLines(),[]);
  assert.equal((await api('anon','admin/content/prepare',{})).status,401);
  const prepared=await api('admin','admin/content/prepare',{alias:'NEVER_SEND_ALIAS',events:['private'],roundId:'also-not-forwarded'});
  assert.equal(prepared.status,200,JSON.stringify(prepared.value));assert.equal(prepared.value.content.ready,true);assert.equal(prepared.value.content.count,90);
  const calls=await auditLines();assert.equal(calls.length,1);assert.deepEqual(calls[0].keys,['catalog']);assert.equal(calls[0].privateMarker,false);assert.deepEqual(calls[0].fields,['category','id','name','subtitle']);
  await api('b','participation/join',{alias:'Noch eine Person',budget:10000,informed:true,tracking:true});
  snapshot=(await api('b','event',{productId:'p17',type:'detail'})).value;
  assert.equal(snapshot.analysis.mode,'local');assert(snapshot.ad.source.includes('KI-Text vorbereitet'));
  await api('b','participation/finish',{});await api('b','participation/erase-completed',{});
  assert.equal((await auditLines()).length,1); // No visitor route reused the provider.
});
