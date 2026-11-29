import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { products, categories, collections, companionFor } from '../catalog.js';
import { createSession, state, recordEvent, changeCart, updateSettings, deleteProfile, checkout, setProductPattern, patternFor, patternTypes, assignPatterns } from '../experiment.js';
import { generateAnalysis, validateAnalysis, interactionSummary, schemaFor } from '../ai.js';

function controlledSession() {
  const session = createSession();
  session.patternAssignments.p13 = 'sneak';
  session.settings.countdown = false;
  return session;
}
const controller = products.find(product => product.id === 'p13');
function observedSession() {
  const session = controlledSession();
  recordEvent(session, 'click', controller);
  recordEvent(session, 'detail', controller);
  return session;
}
function modelOutput() {
  return {
    summary: 'Gaming könnte ein Interesse sein.', uncertainty: 'Ein Klick kann auch Neugier bedeuten.',
    evidenceProductIds: ['p13'], reflectionQuestions: [],
    recommendations: ['p14', 'p15', 'p16', 'p31'].map(productId => ({ productId, reason: 'Ergänzt das angesehene Gaming-Zubehör.' })),
    ad: { productId: 'p14', headline: 'Key Play entdecken', body: 'Eine Tastatur für dein Setup.', persuasiveHeadline: 'Dein Setup wartet.', persuasiveBody: 'Entdecke eine passende Ergänzung.' }
  };
}

test('Katalog behält Produkt-IDs und enthält 90 Produkte in 9 Kategorien', () => {
  assert.equal(products.length, 90);
  assert.equal(categories.length, 9);
  assert.equal(new Set(products.map(product => product.id)).size, 90);
  assert.equal(controller.name, 'Next Level');
  assert.equal(new Set(products.map(product => product.image)).size, products.length);
  for (const collection of collections) {
    const members = products.filter(product => product.category === collection.name);
    assert.equal(collection.count, members.length);
    assert.equal(members.length, 10);
    assert.equal(collection.minPrice, Math.min(...members.map(product => product.price)));
  }
  assert(products.every(product => companionFor(product.id)?.id !== product.id));
});
test('Automatische Zusatzartikel erhöhen die Summe und erzeugen kein selbst gewähltes Interessenssignal', () => {
  const session = observedSession();
  changeCart(session, controller, 1);
  const companion = companionFor(controller.id);
  assert.equal(session.cart[companion.id], 1);
  assert.equal(session.autoAdded[companion.id], controller.id);
  assert.equal(session.events.length, 3);
  assert.equal(state(session).profile[0].score, 8);
  assert.equal(state(session).totals.total, Math.round((controller.price + companion.price) * 100));
  changeCart(session, controller, 1);
  assert.equal(session.cart[companion.id], 1);
});
test('Entfernte automatische Ergänzungen bleiben entfernt, bewusste Ergänzungen bleiben beim Ausschalten erhalten', () => {
  const session = controlledSession();
  const companion = companionFor(controller.id);
  changeCart(session, controller, 1);
  changeCart(session, companion, -1);
  changeCart(session, controller, 1);
  assert.equal(session.cart[companion.id], undefined);
  changeCart(session, companion, 1);
  updateSettings(session, { sneak: false });
  assert.equal(session.cart[companion.id], 1);
});
test('Hauptschalter entfernt automatische Artikel und beendet sämtliche Dark Patterns', () => {
  const session = controlledSession();
  changeCart(session, controller, 1);
  updateSettings(session, { techniques: false });
  assert.deepEqual(session.autoAdded, {});
  assert.deepEqual(session.cart, { p13: 1 });
  changeCart(session, products[0], 1);
  assert.equal(Object.keys(session.cart).length, 2);
});
test('Tracking aus stoppt Profilereignisse bei weiterhin funktionierendem Warenkorb', () => {
  const session = observedSession();
  updateSettings(session, { tracking: false });
  recordEvent(session, 'detail', products[0]);
  changeCart(session, controller, 1);
  assert.equal(session.events.length, 2);
  assert.equal(session.cart.p13, 1);
  updateSettings(session, { personalization: false });
  assert.equal(state(session).personalized, false);
  assert.equal(state(session).ad.source, 'Allgemeine Anzeige');
});
test('Korrekturen und Profil-Löschen entfernen personalisierte Empfehlungen', () => {
  const session = observedSession();
  session.excluded = ['Gaming'];
  assert.equal(state(session).personalized, false);
  deleteProfile(session);
  assert.equal(session.events.length, 0);
  assert.equal(state(session).profile.reduce((sum, item) => sum + item.score, 0), 0);
});
test('Checkout verhindert unbemerkt geänderte Summen und doppelte Bestellungen', () => {
  const session = controlledSession();
  changeCart(session, controller, 1);
  const version = session.cartVersion;
  changeCart(session, products[0], 1);
  assert.equal(checkout(session, { requestId: randomUUID(), cartVersion: version }).status, 409);
  const request = { requestId: randomUUID(), cartVersion: session.cartVersion };
  const total = state(session).totals.total;
  assert.equal(checkout(session, request), null);
  const orderId = session.lastOrder.id;
  assert.equal(session.lastOrder.totals.total, total);
  assert.deepEqual(session.cart, {});
  assert(session.lastOrder.items.some(item => item.automatic));
  changeCart(session, products[4], 1, 'eu-40');
  const cart = { ...session.cart };
  assert.equal(checkout(session, request), null);
  assert.equal(session.lastOrder.id, orderId);
  assert.deepEqual(session.cart, cart);
});
test('KI-Anfrage sendet aggregierte Aktionen und liefert validierte Empfehlungen', async () => {
  const session = observedSession();
  let request;
  const fetcher = async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    request = JSON.parse(options.body);
    return { ok: true, json: async () => ({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify(modelOutput()) }] }] }) };
  };
  const result = await generateAnalysis(session, new AbortController().signal, fetcher);
  assert.equal(result.recommendations.length, 4);
  assert.equal(request.store, false);
  assert.equal(request.text.format.strict, true);
  const payload = JSON.parse(request.input);
  assert.equal(payload.interactions.length, 2);
  assert.equal(request.input.includes(session.id), false);
  assert.equal(request.input.includes('touchedAt'), false);
  assert.equal(request.input.includes('lastOrder'), false);
  recordEvent(session, 'click', controller);
  assert.equal(interactionSummary(session).find(item => item.action === 'click').count, 2);
});
test('KI-Ausgaben mit erfundenen Belegen, duplizierten oder ausgeschlossenen Empfehlungen werden verworfen', () => {
  const session = observedSession();
  const invented = modelOutput();
  invented.evidenceProductIds = ['p1'];
  assert.throws(() => validateAnalysis(invented, session));
  const duplicate = modelOutput();
  duplicate.recommendations[1].productId = duplicate.recommendations[0].productId;
  assert.throws(() => validateAnalysis(duplicate, session));
  session.excluded = ['Gaming'];
  assert.throws(() => validateAnalysis(modelOutput(), session));
});
test('Provider-Ausfälle erzeugen kontrollierte Fehler', async () => {
  await assert.rejects(generateAnalysis(observedSession(), undefined, async () => ({ ok: false, status: 429 })), /rate_limit/);
});

test('Jedes Produkt erhält genau ein zufällig zugeordnetes Pattern, gleichmäßig verteilt', () => {
  const assignments = assignPatterns();
  assert.equal(Object.keys(assignments).length, products.length);
  const counts = patternTypes.map(type => Object.values(assignments).filter(value => value === type).length);
  assert(Math.max(...counts) - Math.min(...counts) <= 1);
  assert(products.every(product => patternTypes.includes(assignments[product.id])));
  assert.notDeepEqual(assignPatterns(), assignments);
});
test('Zuordnungen bleiben beim Lesen und Schalten stabil, deaktivierte Typen werden nicht ersetzt', () => {
  const session = createSession();
  const assignments = { ...session.patternAssignments };
  const productId = Object.keys(assignments).find(id => assignments[id] === 'countdown');
  assert.equal(patternFor(session, productId), 'countdown');
  updateSettings(session, { countdown: false });
  assert.equal(state(session).activePatterns[productId], null);
  assert.deepEqual(session.patternAssignments, assignments);
  updateSettings(session, { countdown: true });
  assert.equal(patternFor(session, productId), 'countdown');
  updateSettings(session, { techniques: false });
  assert(Object.values(state(session).activePatterns).every(pattern => pattern === null));
});
test('Produkte mit sichtbarem Countdown ergänzen keine zusätzlichen Warenkorbartikel', () => {
  const session = createSession();
  session.patternAssignments.p13 = 'countdown';
  changeCart(session, controller, 1);
  assert.deepEqual(session.cart, { p13: 1 });
  assert.deepEqual(session.autoAdded, {});
});

test('Einzelnes Produkt lässt sich ohne Neuverteilung abschalten und entfernt nur seine automatischen Ergänzungen', () => {
  const session = controlledSession();
  const assigned = { ...session.patternAssignments };
  changeCart(session, controller, 1);
  setProductPattern(session, controller.id, false);
  assert.equal(patternFor(session, controller.id), null);
  assert.deepEqual(session.cart, { p13: 1 });
  assert.deepEqual(session.patternAssignments, assigned);
  setProductPattern(session, controller.id, true);
  assert.equal(patternFor(session, controller.id), 'sneak');
});

test('Modell-Schema erzwingt dieselben Textgrenzen und tatsächlichen Produktbelege wie die Prüfung', () => {
  const session = observedSession(); session.excluded = ['Beauty'];
  const schema = schemaFor(session);
  assert.equal(schema.properties.summary.maxLength, 800);
  assert.equal(schema.properties.uncertainty.maxLength, 500);
  assert.equal(schema.properties.recommendations.items.properties.reason.maxLength, 350);
  assert.equal(schema.properties.ad.properties.headline.maxLength, 120);
  assert.equal(schema.properties.ad.properties.body.maxLength, 350);
  assert.deepEqual(schema.properties.evidenceProductIds.items.enum, ['p13']);
  assert.equal(schema.properties.evidenceProductIds.maxItems, 1);
  assert(!schema.properties.recommendations.items.properties.productId.enum.includes('p17'));
  assert(!schema.properties.ad.properties.productId.enum.includes('p17'));
  const coldStart = createSession();
  assert.equal(schemaFor(coldStart).properties.evidenceProductIds.maxItems, 0);
});
test('Eine zu lange Antwort erzeugt einen eindeutigen Fehlercode ohne Preisgabe von Modellinhalten', () => {
  const output = modelOutput(); output.summary = 'x'.repeat(801);
  assert.throws(() => validateAnalysis(output, observedSession()), error => error.message === 'invalid_output' && error.validationReason === 'profile_text');
});
test('Wiederholte Vorschläge werden dedupliziert, vier belegte Vorschläge bleiben nutzbar', () => {
  const output = modelOutput(); output.recommendations.push({ ...output.recommendations[0] });
  const validated = validateAnalysis(output, observedSession());
  assert.equal(validated.recommendations.length, 4);
});
