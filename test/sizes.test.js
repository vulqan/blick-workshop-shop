import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { products } from '../catalog.js';
import { createSession, changeCart, cartItems, cartTotals, changeCartVariant, checkout, removeCartItem, updateSettings } from '../experiment.js';

const shoe = products.find(product => product.id === 'p5');
const hoodie = products.find(product => product.id === 'p6');
const cap = products.find(product => product.id === 'p7');
function cleanSession() {
  const session = createSession();
  updateSettings(session, { techniques: false });
  return session;
}
test('Größenoptionen passen zum Produkttyp und EU/UK/US referenzieren dieselbe Variante', () => {
  assert.deepEqual(cap.variants.map(variant => variant.label), ['One Size']);
  assert.deepEqual(hoodie.variants.map(variant => variant.label), ['XS', 'S', 'M', 'L', 'XL']);
  const size = shoe.variants.find(variant => variant.id === 'eu-40');
  assert.deepEqual(size.sizes, { EU: '40', UK: '6', US: '7', US_W: '8.5' });
  assert.equal(new Set(shoe.variants.map(variant => variant.id)).size, shoe.variants.length);
});
test('Fehlende und fremde Größen erzeugen keine Warenkorbartikel oder Interessenpunkte', () => {
  const session = cleanSession();
  assert.throws(() => changeCart(session, shoe, 1), /Größe/);
  assert.throws(() => changeCart(session, hoodie, 1, 'eu-40'), /Größe/);
  assert.deepEqual(session.cart, {});
  assert.equal(session.events.length, 0);
  assert.equal(session.cartVersion, 0);
});
test('Ein Produkt in zwei Größen bleibt getrennt, gleiche Größen werden mengenmäßig zusammengefasst', () => {
  const session = cleanSession();
  changeCart(session, shoe, 1, 'eu-40');
  changeCart(session, shoe, 1, 'eu-42');
  changeCart(session, shoe, 1, 'eu-40');
  assert.deepEqual(session.cart, { 'p5@eu-40': 2, 'p5@eu-42': 1 });
  assert.equal(cartTotals(session).total, Math.round(shoe.price * 100) * 3);
  removeCartItem(session, 'p5@eu-42');
  assert.equal(cartItems(session)[0].variantLabel, 'EU 40');
  assert.equal(cartItems(session).length, 1);
});
test('Caps verwenden One Size automatisch und Hoodies übernehmen die gewählte Größe', () => {
  const session = cleanSession();
  changeCart(session, cap, 1);
  changeCart(session, hoodie, 1, 'm');
  assert.deepEqual(cartItems(session).map(item => item.variantLabel), ['One Size', 'M']);
});
test('Größenänderung erhält Mengen und Summe und entwertet eine alte Checkout-Übersicht', () => {
  const session = cleanSession();
  changeCart(session, hoodie, 1, 'm');
  changeCart(session, hoodie, 1, 'l');
  const version = session.cartVersion;
  const total = cartTotals(session).total;
  changeCartVariant(session, 'p6@m', 'l');
  assert.deepEqual(session.cart, { 'p6@l': 2 });
  assert.equal(cartTotals(session).total, total);
  assert.equal(session.events.length, 2);
  assert.equal(checkout(session, { requestId: randomUUID(), cartVersion: version }).status, 409);
});
test('Bestellbestätigung enthält die Größen und serverseitig berechnete Summen', () => {
  const session = cleanSession();
  changeCart(session, shoe, 1, 'eu-40');
  changeCart(session, hoodie, 1, 'xl');
  const expected = cartTotals(session).total;
  assert.equal(checkout(session, { requestId: randomUUID(), cartVersion: session.cartVersion }), null);
  assert.deepEqual(session.lastOrder.items.map(item => item.variantLabel), ['EU 40', 'XL']);
  assert.match(session.lastOrder.items[0].variantDescription, /US Herren 7/);
  assert.equal(session.lastOrder.totals.total, expected);
});
test('Bestehende Warenkörbe ohne Größe lassen sich korrigieren und vor der Korrektur nicht abschließen', () => {
  const session = cleanSession();
  session.cart = { p5: 2, p7: 1 };
  assert(cartItems(session).every(item => item.needsSize));
  assert.equal(checkout(session, { requestId: randomUUID(), cartVersion: 0 }).status, 400);
  changeCartVariant(session, 'p5', 'eu-41');
  changeCartVariant(session, 'p7', 'one-size');
  assert.deepEqual(session.cart, { 'p5@eu-41': 2, 'p7@one-size': 1 });
  assert(cartItems(session).every(item => !item.needsSize));
  assert.equal(checkout(session, { requestId: randomUUID(), cartVersion: session.cartVersion }), null);
});
test('Sneak into Basket wählt passende Socken zur Schuhgröße und entfernt sie beim Ausschalten', () => {
  const session = createSession();
  session.patternAssignments.p5 = 'sneak';
  changeCart(session, shoe, 1, 'eu-44');
  const automatic = cartItems(session).find(item => item.automatic);
  assert.equal(automatic.productId, 'p27');
  assert.equal(automatic.variantId, '43-46');
  assert.equal(session.events.length, 1);
  updateSettings(session, { sneak: false });
  assert.deepEqual(session.cart, { 'p5@eu-44': 1 });
});
test('Zu große oder ungültige Variantenänderungen lassen den Warenkorb unverändert', () => {
  const session = cleanSession();
  session.cart = { 'p6@m': 99, 'p6@l': 1 };
  const initial = { ...session.cart };
  assert.throws(() => changeCartVariant(session, 'p6@l', 'm'), /99/);
  assert.throws(() => changeCartVariant(session, 'p6@l', 'xxl'), /Größe/);
  assert.deepEqual(session.cart, initial);
  assert.equal(session.cartVersion, 0);
});
