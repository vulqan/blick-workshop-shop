import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { persuasionSummary, reflectionSignals } from '../signals.js';
import { separateCartItems, visibleRecommendations } from '../public/shop-layout.js';
import { createSession } from '../experiment.js';
import { recordTelemetry, personalReport } from '../workshop.js';
import { buildLocalAnalysis } from '../ai.js';

const at = seconds => new Date(1700000000000 + seconds * 1000).toISOString();
test('Reaktionen brauchen einen tatsächlich vorherigen Kontakt zum selben Produkt innerhalb von fünf Minuten', () => {
  const session = createSession();
  session.telemetry = [{ type: 'pattern_view', pattern: 'countdown', productId: 'p13', at: at(10) }, { type: 'ad_click', productId: 'p13', at: at(10) }];
  session.events = [
    { type: 'cart', productId: 'p13', at: at(9) }, // before exposure
    { type: 'cart', productId: 'p1', at: at(11) }, // other product
    { type: 'cart', productId: 'p13', at: at(12) },
    { type: 'favorite', productId: 'p13', at: at(14) },
    { type: 'cart', productId: 'p13', at: at(311) } // outside window
  ];
  const summary = persuasionSummary(session);
  assert.equal(summary.patterns.countdown.views, 1);
  assert.equal(summary.patterns.countdown.cartAfterView, 1);
  assert.equal(summary.patterns.countdown.favoriteAfterView, 1);
  assert.equal(summary.ads.cartAfterClick, 1);
  assert.deepEqual(reflectionSignals(summary), ['ads', 'countdown']);
});
test('Hinweise und Pattern-Abschaltungen sind keine Interessenpunkte und stoppen ohne Tracking', () => {
  const session = createSession(); session.patternAssignments.p13 = 'scarcity';
  recordTelemetry(session, { id: randomUUID(), type: 'pattern_hint', productId: 'p13', pattern: 'scarcity' });
  assert.throws(() => recordTelemetry(session, { id: randomUUID(), type: 'pattern_hint', productId: 'p13', pattern: 'countdown' }));
  assert.equal(session.events.length, 0);
  assert.equal(persuasionSummary(session).patterns.scarcity.hintsOpened, 1);
  session.settings.tracking = false;
  recordTelemetry(session, { id: randomUUID(), type: 'pattern_disable', productId: 'p13', pattern: 'scarcity' });
  assert.equal(persuasionSummary(session).patterns.scarcity.disabled, 0);
});
test('Lokale Reflexionsfragen beziehen sich ausschließlich auf vorhandene Werbesignale', () => {
  const session = createSession();
  session.participant = { alias: 'Privater Name', budget: 10000 };
  session.telemetry = [{ id: randomUUID(), type: 'auto_add', productId: 'p14', at: at(1) }, { id: randomUUID(), type: 'auto_remove', productId: 'p14', at: at(2) }];
  const analysis = buildLocalAnalysis(session);
  assert.deepEqual(analysis.reflectionQuestions.map(item => item.signal), ['sneak']);
  assert.equal(analysis.mode, 'local');
  assert.equal(personalReport({ ...session, favorites: [], orders: [] }).persuasion.automaticItems.removed, 1);
});
test('Empfehlungen werden begrenzt, dedupliziert und wiederholen keine sichtbaren Angebote', () => {
  const products = ['p1','p2','p2','p3','p4','p5','p6'].map(id=>({id}));
  assert.deepEqual(visibleRecommendations(products,['p1','p3'],3).map(item=>item.id),['p2','p4','p5']);
});
test('Getrennte Warenkorbbereiche behalten alle Artikel, Mengen und Preise', () => {
  const items=[{lineId:'p1',automatic:false,quantity:2,total:2000},{lineId:'p2',automatic:true,quantity:1,total:500}];
  const groups=separateCartItems(items);
  assert.deepEqual(groups.selected,[items[0]]); assert.deepEqual(groups.automatic,[items[1]]);
  assert.equal([...groups.selected,...groups.automatic].reduce((sum,item)=>sum+item.total,0),2500);
});
