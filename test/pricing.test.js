import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { products } from '../catalog.js';
import { priceFor } from '../pricing.js';
import { createSession, state, changeCart, cartTotals, checkout, setProductPattern, updateSettings } from '../experiment.js';

const product = products.find(item => item.id === 'p13');
function offerSession() {
  const session = createSession();
  session.patternAssignments.p13 = 'countdown';
  return session;
}
test('Nur Countdown-Produkte erhalten den ausgewiesenen Rabatt, auf Cent gerundet', () => {
  const session = offerSession();
  assert.deepEqual(priceFor(session, product), { price: 4792, originalPrice: 5990, discountPercent: 20, saving: 1198 });
  for (const pattern of ['scarcity', 'activity', 'sneak']) {
    session.patternAssignments.p13 = pattern;
    assert.equal(priceFor(session, product).price, 5990);
    assert.equal(priceFor(session, product).discountPercent, 0);
  }
});
test('Rabatt gilt für Warenkorb, Budget und die dauerhafte Preismomentaufnahme der Demo-Bestellung', () => {
  const session = offerSession();
  session.participant = { budget: 5000, budgetMode: 'hard' };
  changeCart(session, product, 1);
  const snapshot = state(session);
  assert.equal(snapshot.pricing.p13.price, snapshot.cartItems[0].price);
  assert.equal(snapshot.totals.total, 4792);
  assert.equal(snapshot.totals.savings, 1198);
  assert.equal(checkout(session, { requestId: randomUUID(), cartVersion: snapshot.cartVersion }), null);
  session.offerEndsAt = Date.now() - 1;
  assert.equal(state(session).pricing.p13.price, 5990);
  assert.equal(session.orders[0].items[0].price, 4792);
  assert.equal(session.orders[0].items[0].discountPercent, 20);
  assert.equal(session.orders[0].totals.total, 4792);
});
test('Ein abgelaufenes Angebot weist eine alte Checkout-Summe zurück und startet nicht neu', () => {
  const session = offerSession();
  changeCart(session, product, 1);
  const quote = state(session).cartVersion;
  session.offerEndsAt = Date.now() - 1;
  const request = { requestId: randomUUID(), cartVersion: quote };
  assert.equal(checkout(session, request).status, 409);
  assert.equal(session.lastOrder, null);
  assert.equal(cartTotals(session).total, 5990);
  const version = state(session).cartVersion;
  assert(version > quote);
  assert.equal(checkout(session, { ...request, cartVersion: version }), null);
  assert.equal(session.lastOrder.totals.total, 5990);
  assert(session.offerEndsAt < Date.now());
});
test('Globale und einzelne Pattern-Schalter entfernen Rabatt und entwerten alte Warenkorbangebote', () => {
  for (const disable of [session => setProductPattern(session, product.id, false), session => updateSettings(session, { countdown: false }), session => updateSettings(session, { techniques: false })]) {
    const session = offerSession();
    changeCart(session, product, 1);
    const quote = state(session).cartVersion;
    disable(session);
    assert.equal(state(session).pricing.p13.discountPercent, 0);
    assert.equal(cartTotals(session).total, 5990);
    assert.equal(checkout(session, { requestId: randomUUID(), cartVersion: quote }).status, 409);
  }
});
