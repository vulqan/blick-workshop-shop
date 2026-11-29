import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
process.env.OPENAI_API_KEY = 'must-never-be-used-for-participants';
globalThis.fetch = () => { throw new Error('External participation request is forbidden'); };
const { scheduleAnalysis, cancelAnalysis, aiStatus, finishAnalysis, recommendationInput, buildLocalAnalysis, aiConfigured } = await import('../ai.js');
const { createSession, changeCart, checkout, recordEvent, deleteProfile, state, updateSettings } = await import('../experiment.js');
const { products, companionFor } = await import('../catalog.js');

test('Ein vorhandener API-Schlüssel aktiviert niemals eine externe Sitzungsanalyse', async () => {
  const session = createSession(); session.settings.ai = true; session.aiConsent = true;
  recordEvent(session, 'detail', products.find(product => product.id === 'p13'));
  scheduleAnalysis(session); await finishAnalysis(session);
  assert.equal(aiConfigured, false);
  assert.equal(session.analysis.mode, 'local');
  assert.equal(aiStatus(session).externalSessionAnalysis, false);
  assert.equal(session.settings.ai, false); assert.equal(session.aiConsent, false);
});
test('Individuelle lokale Profile und Vorschläge bleiben zwischen Personen getrennt', async () => {
  const a = createSession(), b = createSession();
  recordEvent(a, 'detail', products.find(product => product.id === 'p13'));
  recordEvent(b, 'detail', products.find(product => product.id === 'p17'));
  await finishAnalysis(a); await finishAnalysis(b);
  assert(a.analysis.summary.includes('Gaming')); assert(b.analysis.summary.includes('Beauty'));
  assert.notDeepEqual(a.analysis.recommendations, b.analysis.recommendations);
});
test('Freiwillige Angaben und bewusste Auswahl bleiben lokal von automatischen Beigaben getrennt', () => {
  const session = createSession(); session.preferences = { interests: ['Gaming'], goal: 'gift' };
  session.favorites = ['p13']; session.cart = { p14: 1, p15: 1 }; session.autoAdded = { p15: 'p14' };
  const input = recommendationInput(session);
  assert.deepEqual(input.statedInterests, ['Gaming']); assert.equal(input.shoppingGoal, 'Ein Geschenk suchen');
  assert.deepEqual(input.deliberateCart, ['p14']);
  assert.deepEqual(input.favorites, ['p13']);
  assert(!buildLocalAnalysis(session).evidenceProductIds.includes('p15'));
  session.settings.tracking = false;
  assert.deepEqual(recommendationInput(session).deliberateCart, []);
});
test('Bewusste Bestellungen bleiben nach dem Checkout erhalten und benötigen keinen externen Aufruf', () => {
  const session = createSession(); session.patternAssignments.p13 = 'sneak';
  const product = products.find(item => item.id === 'p13'); const companion = companionFor(product.id);
  changeCart(session, product, 1);
  assert.equal(checkout(session, { requestId: randomUUID(), cartVersion: session.cartVersion }), null);
  const input = recommendationInput(session);
  assert.deepEqual(input.deliberateCart, []);
  assert.deepEqual(input.deliberatePurchases, [{ productId: 'p13', quantity: 1 }]);
  assert(!input.deliberatePurchases.some(item => item.productId === companion.id));
  assert(buildLocalAnalysis(session).summary.includes(product.name));
});
test('Profil-Löschen lässt alte Bestellungen und Auswahl nicht wieder als Profil erscheinen', () => {
  const session = createSession(); session.settings.techniques = false;
  const product = products.find(item => item.id === 'p13');
  changeCart(session, product, 1);
  assert.equal(checkout(session, { requestId: randomUUID(), cartVersion: state(session).cartVersion }), null);
  changeCart(session, product, 1); session.favorites.push(product.id);
  deleteProfile(session); cancelAnalysis(session);
  const analysis = state(session).analysis;
  assert.equal(state(session).profile.reduce((sum, item) => sum + item.score, 0), 0);
  assert.deepEqual(analysis.evidenceProductIds, []);
  assert.deepEqual(recommendationInput(session).deliberatePurchases, []);
  assert.equal(session.orders.length, 1); // Budget history survives, profile evidence does not.
});
test('Ausschlüsse und allgemeine Empfehlungen funktionieren ohne API-Limits oder Wartezeit', () => {
  const session = createSession(); recordEvent(session, 'detail', products.find(item => item.id === 'p13'));
  session.excluded = ['Gaming'];
  assert(state(session).recommended.every(product => product.category !== 'Gaming'));
  session.excluded = ['Technik','Mode','Sport','Gaming','Beauty','Kreativität','Zuhause','Outdoor','Musik'];
  assert.deepEqual(state(session).recommended, []); assert.equal(state(session).ad, null);
  updateSettings(session, { ai: true }); assert.equal(session.settings.ai, false);
});
