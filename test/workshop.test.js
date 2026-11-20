import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { WorkshopStore } from '../storage.js';
import { joinRound, budgetStatus, personalReport, aggregateReports, recordTelemetry } from '../workshop.js';
import { products } from '../catalog.js';
import { changeCart, checkout } from '../experiment.js';

const round = { id: randomUUID(), name: 'Budgetexperiment', open: true, budget: 10000, budgetMode: 'hard', ownBudget: false, settings: { techniques: false } };
const join = (options = {}) => joinRound({ ...round, ...options }, { alias: 'Mondfuchs', informed: true, budget: 10000 });
test('Feste Budgets werden über mehrere Bestellungen hinweg serverseitig durchgesetzt', () => {
  const session = join();
  const product = products.find(item => item.id === 'p13');
  changeCart(session, product, 1);
  const firstId = randomUUID();
  assert.equal(checkout(session, { requestId: firstId, cartVersion: session.cartVersion }), null);
  changeCart(session, product, 1);
  assert.equal(budgetStatus(session).remaining, -1980);
  assert.equal(checkout(session, { requestId: randomUUID(), cartVersion: session.cartVersion }).status, 409);
  assert.equal(session.orders.length, 1);
  assert.equal(budgetStatus(session).spent, 5990);
  assert.equal(checkout(session, { requestId: firstId, cartVersion: -1 }), null);
  assert.equal(session.orders.length, 1);
});
test('Weiches Budget erlaubt Überschreitung und wertet nur bestellte Beträge als Ausgaben', () => {
  const session = join({ budgetMode: 'soft', budget: 2000 });
  changeCart(session, products[0], 1);
  assert.equal(personalReport(session).budget.spent, 0);
  assert.equal(checkout(session, { requestId: randomUUID(), cartVersion: session.cartVersion }), null);
  const report = personalReport(session);
  assert.equal(report.budget.overspent, 5990);
  assert.equal(aggregateReports([session]).overspent, 1);
});
test('Beobachtungen werden dedupliziert, sind keine Interessenpunkte und stoppen ohne Tracking', () => {
  const session = join();
  const body = { id: randomUUID(), productId: 'p13', type: 'ad_view' };
  recordTelemetry(session, body); recordTelemetry(session, body);
  assert.equal(personalReport(session).adViews, 1);
  assert.equal(session.events.length, 0);
  session.settings.tracking = false;
  recordTelemetry(session, { ...body, id: randomUUID() });
  assert.equal(personalReport(session).adViews, 1);
});
test('SQLite speichert Teilnahmen, löscht gezielt und lässt verspätete Speicheraufrufe keine Profile wiederherstellen', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'blick-storage-'));
  const filename = path.join(dir, 'test.sqlite');
  let store = new WorkshopStore(filename);
  const session = joinRound(store.activeRound(), { alias: 'Wolkenfuchs', budget: 5000, informed: true });
  store.insert(session); store.close();
  store = new WorkshopStore(filename);
  assert.equal(store.sessions()[0].participant.alias, 'Wolkenfuchs');
  store.delete(session.participant.id); store.save(session);
  assert.equal(store.sessions().length, 0);
  store.close(); await rm(dir, { recursive: true, force: true });
});

test('Mehrpersonen-HTTP-Ablauf: Zugriffsschutz, Neustart, Abschluss, Runden und Löschen', { timeout: 30000 }, async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'blick-http-'));
  const database = path.join(dir, 'test.sqlite');
  let child, base;
  async function start() {
    child = spawn(process.execPath, ['server.js'], { cwd: new URL('../', import.meta.url), env: { ...process.env, PORT: '0', HOST: '127.0.0.1', NODE_ENV: 'test', DATABASE_PATH: database, ADMIN_PASSWORD: 'workshop-test-password', PUBLIC_ORIGIN: '', OPENAI_API_KEY: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    base = await new Promise((resolve, reject) => {
      child.stdout.on('data', chunk => { output += chunk; const match = /http:\/\/127\.0\.0\.1:(\d+)/.exec(output); if (match) resolve(match[0]); });
      child.once('error', reject); child.once('exit', code => reject(new Error(`Server exit ${code}`)));
    });
  }
  async function stop() { if (!child || child.exitCode !== null) return; const exited = once(child, 'exit'); child.kill('SIGTERM'); await exited; }
  t.after(async () => { await stop(); await rm(dir, { recursive: true, force: true }); });
  const clients = { a: '', b: '', admin: '', stranger: '' };
  async function request(client, endpoint, body, headers = {}) {
    const response = await fetch(`${base}/api/${endpoint}`, { method: body === undefined ? 'GET' : 'POST', headers: { Cookie: clients[client], ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const cookies = response.headers.getSetCookie();
    if (cookies.length) clients[client] = cookies.map(value => value.split(';')[0]).join('; ');
    return { status: response.status, value: await response.json(), cookie: cookies.join('; ') };
  }
  await start();
  await t.test('Anonyme und Teilnehmende können keine fremden Profile abrufen', async () => {
    assert.equal((await request('stranger', 'admin/overview')).status, 401);
    assert.equal((await request('stranger', 'cart', { productId: 'p1', delta: 1 })).status, 401);
    const [a, b] = await Promise.all(['a', 'b'].map(client => request(client, 'participation/join', { alias: 'Gleicher Name', budget: 10000, informed: true })));
    assert.notEqual(a.value.participant.id, b.value.participant.id);
    assert.notEqual(clients.a, clients.b);
    const id = b.value.participant.id;
    assert.equal((await request('a', `admin/participant?id=${id}`)).status, 401);
    await request('a', 'event', { productId: 'p13', type: 'detail' });
    assert.equal((await request('b', 'state')).value.events.length, 0);
    assert.equal((await request('a', 'event', { productId: 'p13', type: 'detail' }, { Origin: 'https://unrelated.example' })).status, 403);
    assert.equal((await request('a', 'observe', { id: randomUUID(), productId: 'p13', type: 'auto_add' })).status, 400);
    const forged = await request('a', 'settings', { ai: true }); assert.equal(forged.value.settings.ai, false);
  });
  let roundId;
  await t.test('Admin-Anmeldung und öffentliche Berichte verraten keine Sitzungsschlüssel', async () => {
    assert.equal((await request('admin', 'admin/login', { password: 'wrong' })).status, 401);
    assert.equal((await request('admin', 'admin/login', { password: 'workshop-test-password' })).status, 200);
    const overview = (await request('admin', 'admin/overview')).value;
    assert.equal(overview.participants.length, 2); roundId = overview.round.id;
    assert.equal(overview.summary.categories.find(item => item.category === 'Gaming').views, 1);
    const report = (await request('admin', `admin/participant?id=${overview.participants[0].id}`)).value;
    assert.equal(report.id, undefined);
    assert(!JSON.stringify(overview).includes(clients.a.split('=')[1]));
    assert(!JSON.stringify(report).includes(clients.a.split('=')[1]));
  });
  await t.test('Teilnahmen überstehen Neustarts, Abschluss friert Aktionen ein', async () => {
    await stop(); await start();
    assert.equal((await request('a', 'state')).value.events.length, 1);
    assert.equal((await request('admin', 'admin/overview')).status, 401);
    await request('a', 'participation/finish', {});
    assert.equal((await request('a', 'cart', { productId: 'p13', delta: 1 })).status, 409);
    assert.equal((await request('a', 'participation/feedback', { value: 'partly' })).status, 200);
    assert.equal((await request('a', 'report')).value.participant.feedback, 'partly');
  });
  await t.test('Neue Runde trennt die Berichte und Löschen entfernt Profile dauerhaft', async () => {
    await request('admin', 'admin/login', { password: 'workshop-test-password' });
    const created = await request('admin', 'admin/round/create', { name: 'Zweite Runde', budget: 5000, ownBudget: false, budgetMode: 'hard' });
    assert.equal(created.status, 200, JSON.stringify(created.value));
    assert.equal(created.value.participants.length, 0);
    assert.equal((await request('admin', `admin/overview?round=${roundId}`)).value.participants.length, 2);
    const old = (await request('admin', `admin/overview?round=${roundId}`)).value;
    const b = (await request('b', 'state')).value;
    await request('admin', 'admin/participant/delete', { id: b.participant.id, roundId });
    assert.equal((await request('b', 'state')).value.participant, null);
    assert.equal((await request('b', 'event', { productId: 'p1', type: 'detail' })).status, 401);
    assert.equal((await request('admin', `admin/overview?round=${roundId}`)).value.participants.length, 1);
    assert.equal((await request('admin', 'admin/round/delete-data', { roundId, confirmation: 'wrong' })).status, 400);
    await request('admin', 'admin/round/delete-data', { roundId, confirmation: old.round.name });
    assert.equal((await request('a', 'state')).value.participant, null);
    await stop(); await start();
    await request('admin', 'admin/login', { password: 'workshop-test-password' });
    const overview = (await request('admin', `admin/overview?round=${roundId}`)).value;
    assert.equal(overview.summary.participants, 0); assert.equal(overview.summary.adViews, 0); assert.equal(overview.round.open, false);
  });
});
