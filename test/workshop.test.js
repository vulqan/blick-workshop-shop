import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { WorkshopStore, inactivityLimit, participationLimit } from '../storage.js';
import { joinRound, budgetStatus, personalReport, aggregateReports, recordTelemetry } from '../workshop.js';
import { products, companionFor } from '../catalog.js';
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
test('Teilnahmen bleiben nur im RAM, verfallen und werden durch verspätete Änderungen nicht wiederhergestellt', () => {
  const store = new WorkshopStore();
  const session = joinRound(store.activeRound(), { alias: 'Wolkenfuchs', budget: 5000, informed: true });
  store.insert(session);
  assert.equal(store.sessions().length, 1);
  assert.equal(new WorkshopStore().sessions().length, 0);
  assert.equal(store.expired(session.touchedAt + inactivityLimit).length, 1);
  session.touchedAt = session.createdAt + participationLimit;
  assert.equal(store.expired(session.touchedAt).length, 1);
  store.delete(session.participant.id); store.save(session);
  assert.equal(store.sessions().length, 0);
  store.close();
});

test('Mehrpersonen-HTTP-Ablauf: Zugriffsschutz, einmalige Abschlussauswertung, RAM-Lebensdauer und Löschen', { timeout: 30000 }, async t => {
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
    const jar = new Map(clients[client].split('; ').filter(Boolean).map(item => item.split('=')));
    for (const value of cookies) { const [key, content] = value.split(';')[0].split('='); if (content) jar.set(key, content); else jar.delete(key); }
    clients[client] = [...jar].map(([key, value]) => `${key}=${value}`).join('; ');
    return { status: response.status, value: await response.json(), cookie: cookies.join('; ') };
  }
  await start();
  await t.test('Die externe Workshop-Aufgabe erzeugt keine Mission oder Interessen im Shop', async () => {
    const preview = (await request('stranger', 'state')).value;
    assert.equal(Object.hasOwn(preview, 'mission'), false);
    const joined = await request('stranger', 'participation/join', { alias: 'Aufgabenprobe', budget: 10000, informed: true, missionId: 'forged', mission: { title: 'Fremde Aufgabe' } });
    assert.equal(joined.status, 200);
    assert.equal(Object.hasOwn(joined.value.participant, 'mission'), false);
    assert.equal(joined.value.personalized, false);
    assert(joined.value.profile.every(item => item.score === 0));
    const finished = await request('stranger', 'participation/finish', {});
    assert.equal(Object.hasOwn(finished.value.report.participant, 'mission'), false);
    assert(!finished.value.report.analysis.summary.includes('Fremde Aufgabe'));
    await request('stranger', 'participation/erase-completed', {});
  });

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
    const forged = await request('a', 'settings', { ai: true }); assert.equal(forged.status, 409);
    assert.equal((await request('a', 'state')).value.settings.ai, false);
  });
  await t.test('Automatische Ergänzungen können gemeinsam entfernt werden, eigene Artikel bleiben erhalten', async () => {
    const joined = await request('stranger', 'participation/join', { alias: 'Zusatztest', budget: 10000, informed: true });
    const candidate = products.find(product => joined.value.patternAssignments[product.id] === 'sneak' && product.variants.length <= 1 && companionFor(product.id)?.variants.length <= 1);
    assert(candidate);
    const added = await request('stranger', 'cart', { productId: candidate.id, delta: 1, variantId: candidate.variants[0]?.id });
    assert.equal(Object.keys(added.value.autoAdded).length, 1);
    const removed = await request('stranger', 'cart/automatic/remove', {});
    assert.deepEqual(removed.value.autoAdded, {});
    assert.equal(removed.value.cartItems.length, 1);
    assert.equal(removed.value.cartItems[0].productId, candidate.id);
    assert.equal(removed.value.cartItems[0].automatic, false);
    const report = (await request('stranger', 'report')).value;
    assert.equal(report.persuasion.automaticItems.added, 1);
    assert.equal(report.persuasion.automaticItems.removed, 1);
    await request('stranger', 'participation/delete', {});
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
  await t.test('Abschluss löscht Rohdaten und behält nur die flüchtige Admin-Auswertung bis Rundenende', async () => {
    const participantId = (await request('a', 'state')).value.participant.id;
    const result = await request('a', 'participation/finish', {});
    assert.equal(result.status, 200);
    assert.equal(result.value.report.actions, 1);
    assert(result.value.report.participant.completedAt);
    assert.equal(result.value.state.participant, null);
    assert(result.cookie.includes('Max-Age=0'));
    assert.equal((await request('a', 'report')).value, null);
    assert.equal((await request('a', 'cart', { productId: 'p13', delta: 1 })).status, 401);
    assert.equal((await request('a', 'participation/finish', {})).status, 401);
    const finished = (await request('admin', `admin/participant?id=${participantId}`)).value;
    assert.equal(finished.rawDeleted, true); assert.deepEqual(finished.events, []); assert.deepEqual(finished.observations, []);
    const overview = (await request('admin', 'admin/overview')).value;
    assert.equal(overview.participants.length, 2); assert.equal(overview.summary.completed, 1);
    assert.equal(overview.summary.categories.find(item => item.category === 'Gaming').views, 1);
    assert(!JSON.stringify(overview).includes('eraseToken'));
    await request('stranger', 'participation/erase-completed', {});
    assert.equal((await request('admin', `admin/participant?id=${participantId}`)).status, 200);
    await request('a', 'participation/erase-completed', {});
    assert.equal((await request('admin', `admin/participant?id=${participantId}`)).status, 404);
  });
  await t.test('Neue Runde trennt die Berichte und Löschen entfernt Profile dauerhaft', async () => {
    const created = await request('admin', 'admin/round/create', { name: 'Zweite Runde', budget: 5000, ownBudget: false, budgetMode: 'hard' });
    assert.equal(created.status, 200, JSON.stringify(created.value));
    assert.equal(created.value.participants.length, 0);
    assert.equal((await request('admin', `admin/overview?round=${roundId}`)).value.participants.length, 1);
    const old = (await request('admin', `admin/overview?round=${roundId}`)).value;
    const b = (await request('b', 'state')).value;
    await request('b', 'participation/finish', {});
    assert.equal((await request('admin', `admin/participant?id=${b.participant.id}`)).status, 200);
    assert.equal((await request('b', 'state')).value.participant, null);
    assert.equal((await request('b', 'event', { productId: 'p1', type: 'detail' })).status, 401);
    assert.equal((await request('admin', `admin/overview?round=${roundId}`)).value.participants.length, 1);
    assert.equal((await request('admin', 'admin/round/delete-data', { roundId, confirmation: 'wrong' })).status, 400);
    await request('admin', 'admin/round/delete-data', { roundId, confirmation: old.round.name });
    assert.equal((await request('a', 'state')).value.participant, null);
    const overview = (await request('admin', `admin/overview?round=${roundId}`)).value;
    assert.equal((await request('admin', `admin/participant?id=${b.participant.id}`)).status, 404);
    assert.equal(overview.summary.participants, 0); assert.equal(overview.summary.adViews, 0); assert.equal(overview.round.open, false);
  });
  await t.test('Cookies sind sitzungsgebunden, Neustarts verlieren alle Profile und schreiben keine Datenbank', async () => {
    const joined = await request('stranger', 'participation/join', { alias: 'Vergänglicher Fuchs', budget: 10000, informed: true });
    assert.equal(joined.status, 200);
    assert(!joined.cookie.includes('Max-Age=')); assert(!joined.cookie.includes('Expires='));
    await request('stranger', 'event', { productId: 'p13', type: 'detail' });
    assert.equal((await request('stranger', 'state')).value.events.length, 1);
    await stop(); await start();
    assert.equal((await request('stranger', 'state')).value.participant, null);
    assert.equal((await request('stranger', 'report')).value, null);
    await request('admin', 'admin/login', { password: 'workshop-test-password' });
    const overview = (await request('admin', 'admin/overview')).value;
    assert.equal(overview.participants.length, 0);
    assert.equal(overview.rounds.length, 1);
    assert.deepEqual(await readdir(dir), []);
  });

});
