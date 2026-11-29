import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

// Der Testprozess verwendet ausschließlich lokale Antworten, auch wenn außen ein Schlüssel gesetzt ist.
process.env.OPENAI_API_KEY = 'local-test-placeholder';
let responder;
globalThis.fetch = (...args) => responder(...args);
const { scheduleAnalysis, cancelAnalysis, aiStatus, finishAnalysis, recommendationInput, schemaFor } = await import('../ai.js');
const { createSession, changeCart, checkout } = await import('../experiment.js');
function sessionWithSignals() {
  const session = createSession();
  session.settings.ai = true;
  session.events = [{ productId: 'p13', type: 'detail', category: 'Gaming' }];
  return session;
}
function response() {
  return {
    ok: true,
    json: async () => ({
      status: 'completed',
      output: [{ content: [{ type: 'output_text', text: JSON.stringify({
        summary: 'Gaming könnte dich interessieren.', uncertainty: 'Bisher gibt es wenige Signale.',
        evidenceProductIds: ['p13'], reflectionQuestions: [],
        recommendations: ['p14', 'p15', 'p16', 'p31'].map(productId => ({ productId, reason: 'Eine mögliche Ergänzung.' })),
        ad: { productId: 'p14', headline: 'Key Play', body: 'Für dein Setup.', persuasiveHeadline: 'Dein neuer Fund', persuasiveBody: 'Entdecke Key Play.' }
      }) }] }]
    })
  };
}
async function until(condition) {
  const deadline = Date.now() + 3000;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('Zeitlimit bei der KI-Zustandsprüfung');
    await delay(20);
  }
}
test('Veraltete KI-Antworten stellen ein gelöschtes Profil nicht wieder her', async () => {
  const session = sessionWithSignals();
  let complete;
  responder = () => new Promise(resolve => { complete = resolve; });
  scheduleAnalysis(session);
  assert.equal(aiStatus(session).status, 'pending');
  await until(() => Boolean(complete));
  assert.equal(aiStatus(session).status, 'processing');
  cancelAnalysis(session);
  session.events = [];
  session.settings.ai = false;
  complete(response());
  await delay(20);
  assert.equal(session.analysis, null);
  assert.equal(session.aiError, null);
  assert.equal(aiStatus(session).status, 'disabled');
});
test('Eine abgeschlossene Analyse wird bereitgestellt und beim Abschalten verworfen', async () => {
  const session = sessionWithSignals();
  responder = async () => response();
  scheduleAnalysis(session);
  await until(() => aiStatus(session).status === 'ready');
  assert.equal(session.analysis.eventCount, 1);
  assert.equal(session.analysis.recommendations.length, 4);
  scheduleAnalysis(session, true);
  assert.equal(aiStatus(session).status, 'pending');
  assert.equal(session.analysis.recommendations.length, 4);
  cancelAnalysis(session);
  session.settings.ai = false;
  assert.equal(session.analysis, null);
  assert.equal(aiStatus(session).status, 'disabled');
});

test('Finales KI-Profil verwendet aktuelle Aktionen und bleibt zwischen Personen getrennt', async () => {
  const a = sessionWithSignals();
  const b = sessionWithSignals();
  a.events.push({ productId: 'p1', type: 'favorite', category: 'Audio' });
  const inputs = [];
  responder = async (_url, options) => { inputs.push(JSON.parse(JSON.parse(options.body).input)); return response(); };
  await Promise.all([finishAnalysis(a), finishAnalysis(b)]);
  assert.equal(a.analysis.eventCount, 2);
  assert.equal(b.analysis.eventCount, 1);
  assert.equal(inputs[0].interactions.length, 2);
  assert.equal(inputs[1].interactions.length, 1);
  assert.notEqual(a.analysis, b.analysis);
  // An unchanged final snapshot reuses the result, avoiding duplicate paid calls.
  await finishAnalysis(a);
  assert.equal(inputs.length, 2);
  cancelAnalysis(a); cancelAnalysis(b);
});
test('Freiwillige Angaben und bewusste Auswahl werden genutzt, automatische Beigaben und Identität nicht', () => {
  const session = sessionWithSignals();
  session.preferences = { interests: ['Gaming'], goal: 'gift' };
  session.favorites = ['p13']; session.cart = { p14: 1, p15: 1 }; session.autoAdded = { p15: true };
  session.participant = { alias: 'Geheimer Name', budget: 5000 };
  const input = recommendationInput(session);
  assert.deepEqual(input.statedInterests, ['Gaming']);
  assert.equal(input.shoppingGoal, 'Ein Geschenk suchen');
  assert.deepEqual(input.deliberateCart, ['p14']);
  assert.deepEqual(input.favorites, ['p13']);
  assert(!JSON.stringify(input).includes('Geheimer Name'));
  assert(!JSON.stringify(input).includes(session.id));
  session.settings.tracking = false;
  assert.deepEqual(recommendationInput(session).deliberateCart, []);
  assert.deepEqual(recommendationInput(session).favorites, []);
});
test('Ohne KI-Zustimmung bleibt auch die Abschlussauswertung lokal', async () => {
  const session = sessionWithSignals(); session.settings.ai = false;
  responder = () => { throw new Error('Unzulässiger externer Aufruf'); };
  scheduleAnalysis(session); await finishAnalysis(session);
  assert.equal(session.analysis, null);
});
test('Aufruflimit reserviert den Abschluss und stoppt weitere externe Anfragen', async () => {
  const session = sessionWithSignals();
  let calls = 0; responder = async () => { calls += 1; return response(); };
  // Fresh signals and canceled snapshots cannot bypass the WeakMap usage counter.
  for (let i = 0; i < 7; i += 1) {
    scheduleAnalysis(session);
    await delay(950);
    cancelAnalysis(session);
  }
  assert.equal(calls, 4);
  await finishAnalysis(session);
  assert.equal(calls, 5);
  cancelAnalysis(session);
});

test('Nach einer ungültigen Antwort ist ein manueller neuer Versuch möglich', async () => {
  const session = sessionWithSignals();
  responder = async () => ({ ok: true, json: async () => ({ status: 'completed', output: [{ content: [{ type: 'output_text', text: '{}' }] }] }) });
  scheduleAnalysis(session);
  await until(() => aiStatus(session).status === 'error');
  assert.equal(aiStatus(session).errorCode, 'invalid_output:profile_text');
  assert.equal(aiStatus(session).canRefresh, true);
  responder = async () => response();
  scheduleAnalysis(session);
  assert.equal(aiStatus(session).status, 'pending');
  assert.equal(aiStatus(session).error, null);
  // Cancel pending cooldown here; the success and bounded lifecycle paths are tested above.
  cancelAnalysis(session);
});

test('Bewusste Bestellungen bleiben nach dem Leeren des Warenkorbs als aggregierte Produktauswahl erhalten', async () => {
  const { products, companionFor } = await import('../catalog.js');
  const session = createSession(); session.patternAssignments.p13 = 'sneak';
  const product = products.find(item => item.id === 'p13');
  const companion = companionFor(product.id);
  changeCart(session, product, 1);
  assert.equal(recommendationInput(session).deliberateCart.includes('p13'), true);
  assert(Object.keys(session.autoAdded).length > 0);
  assert.equal(checkout(session, { requestId: crypto.randomUUID(), cartVersion: session.cartVersion }), null);
  const input = recommendationInput(session);
  assert.deepEqual(input.deliberateCart, []);
  assert.deepEqual(input.deliberatePurchases, [{ productId: 'p13', quantity: 1 }]);
  assert(!input.deliberatePurchases.some(item => item.productId === companion.id));
  assert(!JSON.stringify(input).includes(session.lastOrder.id));
  assert(!JSON.stringify(input).includes(session.lastOrder.at));
  assert(!JSON.stringify(input.deliberatePurchases).includes('price'));
  assert.equal(input.shoppingGoal, 'Einfach entdecken');
  changeCart(session, product, 1);
  assert.equal(checkout(session, { requestId: crypto.randomUUID(), cartVersion: session.cartVersion }), null);
  assert.deepEqual(recommendationInput(session).deliberatePurchases, [{ productId: 'p13', quantity: 2 }]);
  session.events = [];
  assert.deepEqual(schemaFor(session).properties.evidenceProductIds.items.enum, ['p13']);
  session.settings.tracking = false;
  assert.deepEqual(recommendationInput(session).deliberatePurchases, []);
});
