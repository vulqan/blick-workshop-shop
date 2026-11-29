import test from 'node:test';
import assert from 'node:assert/strict';
import { products } from '../catalog.js';
import { catalogPreparationRequest, validatePreparedContent, prepareCatalogContent, preparedAd, contentStatus } from '../ad-content.js';

test('Vorbereitung rekonstruiert ausschließlich den statischen Katalog, nie eine Teilnahmestruktur', () => {
  const request = catalogPreparationRequest({ alias: 'NEVER_SEND_ALIAS', events: ['private'] });
  const input = JSON.parse(request.input);
  assert.deepEqual(Object.keys(input), ['catalog']);
  assert.equal(input.catalog.length, products.length);
  assert.deepEqual(Object.keys(input.catalog[0]).sort(), ['category','id','name','subtitle']);
  assert(!JSON.stringify(request).includes('NEVER_SEND_ALIAS'));
  assert.equal(request.store, false);
});
test('Ungültige oder doppelte Produkttexte werden nicht als Vorbereitung übernommen', () => {
  assert.throws(() => validatePreparedContent({ ads: [] }));
  const ads = products.map(product => ({ productId: product.id, headline: product.name, body: product.subtitle }));
  const questions = Object.fromEntries(['ads','countdown','scarcity','activity','sneak'].map(signal => [signal,'Was hat deine Auswahl beeinflusst?']));
  assert.equal(validatePreparedContent({ ads, questions }).ads.length, products.length);
  ads[1].productId = ads[0].productId;
  assert.throws(() => validatePreparedContent({ ads, questions }));
});
test('Optionale Vorbereitung führt genau einen katalogbasierten Aufruf aus und bleibt danach rein lokal nutzbar', async () => {
  process.env.OPENAI_API_KEY = 'test-preparation-key';
  let calls = 0;
  const bundle = { ads: products.map(product => ({ productId: product.id, headline: `Entdecke ${product.name}`, body: product.subtitle })), questions: Object.fromEntries(['ads','countdown','scarcity','activity','sneak'].map(signal => [signal,'Was hat deine Auswahl beeinflusst?'])) };
  await prepareCatalogContent(async (_url, options) => {
    calls += 1;
    assert.deepEqual(Object.keys(JSON.parse(JSON.parse(options.body).input)), ['catalog']);
    return { ok: true, json: async () => ({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify(bundle) }] }] }) };
  });
  assert.equal(calls, 1); assert.equal(contentStatus().ready, true);
  assert(preparedAd(products[0]).source.includes('KI-Text vorbereitet'));
  await assert.rejects(prepareCatalogContent(), /Vorbereitung nicht verfügbar/);
  assert.equal(calls, 1);
});
