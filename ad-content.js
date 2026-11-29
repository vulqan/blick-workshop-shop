import { products } from './catalog.js';

const signals = ['ads', 'countdown', 'scarcity', 'activity', 'sneak'];
const defaultQuestions = {
  ads: 'Hättest du dieses Produkt auch ohne die Anzeige für deine Aufgabe ausgewählt?',
  countdown: 'Welche Rolle hat die ablaufende Angebotszeit bei deiner Entscheidung gespielt?',
  scarcity: 'Hättest du ohne die geringe angezeigte Stückzahl genauso entschieden?',
  activity: 'Was hat es für dich verändert, dass andere das Produkt angeblich ansehen oder kaufen?',
  sneak: 'Welche automatisch ergänzten Artikel wolltest du wirklich behalten, und welche hast du entfernt?'
};
let bundle = null;
let preparing = false;
let preparations = 0;
let lastAttempt = 0;
let lastError = null;

export function preparedAd(product) {
  const copy = bundle?.ads.find(item => item.productId === product.id);
  return { productId: product.id,
    headline: copy?.headline || `${product.name} entdecken`,
    body: copy?.body || `${product.subtitle} – ein möglicher Fund für deinen Alltag.`,
    persuasiveHeadline: copy?.headline || `Entdecke ${product.name}`,
    persuasiveBody: copy?.body || product.subtitle,
    source: copy ? 'KI-Text vorbereitet · lokal ausgewählt' : 'Vorbereiteter Text · lokal ausgewählt'
  };
}
export function preparedQuestion(signal) { return bundle?.questions[signal] || defaultQuestions[signal]; }
export function contentStatus() {
  return { ready: Boolean(bundle), preparing, count: bundle?.ads.length || 0, model: bundle?.model || null,
    generatedAt: bundle?.generatedAt || null, configured: Boolean(process.env.OPENAI_API_KEY), error: lastError,
    canPrepare: Boolean(process.env.OPENAI_API_KEY) && !preparing && preparations < 2 && Date.now() - lastAttempt >= 300000 };
}
export function catalogPreparationRequest() {
  return {
    model: process.env.OPENAI_MODEL || 'gpt-6-luna', store: false, max_output_tokens: 12000,
    ...(/^gpt-6/.test(process.env.OPENAI_MODEL || 'gpt-6-luna') ? { reasoning: { effort: 'none' } } : {}),
    instructions: 'Erstelle auf Deutsch je einen kurzen Werbetext für jedes Produkt des fiktiven Workshop-Katalogs. Du erhältst ausschließlich den statischen Produktkatalog, keine Teilnahmedaten. Wähle keine Zielperson und erstelle kein Interessenprofil. Keine Preise, Rabatte, Bewertungen, Lagerbestände oder Live-Aktivitäten erfinden. Ergänze je eine allgemeine offene Reflexionsfrage zu Werbung, Zeitdruck, Knappheit, sozialer Bestätigung und automatischen Warenkorb-Ergänzungen. Behaupte keine beobachteten Handlungen oder Werbewirkung. Texte werden vor dem Workshop vorbereitet, passende Varianten wählt später ausschließlich der Shop aus.',
    input: JSON.stringify({ catalog: products.map(({ id, name, subtitle, category }) => ({ id, name, subtitle, category })) }),
    text: { format: { type: 'json_schema', name: 'prepared_shop_content', strict: true, schema: {
      type: 'object', additionalProperties: false, properties: {
        ads: { type: 'array', minItems: products.length, maxItems: products.length, items: {
          type: 'object', additionalProperties: false, properties: {
            productId: { type: 'string', enum: products.map(product => product.id) },
            headline: { type: 'string', minLength: 1, maxLength: 100 }, body: { type: 'string', minLength: 1, maxLength: 220 }
          }, required: ['productId', 'headline', 'body']
        } },
        questions: { type: 'object', additionalProperties: false,
          properties: Object.fromEntries(signals.map(signal => [signal, { type: 'string', minLength: 1, maxLength: 220 }])), required: signals }
      }, required: ['ads', 'questions']
    } } }
  };
}
export function validatePreparedContent(value) {
  const ids = new Set(products.map(product => product.id));
  const validText = (text, max) => typeof text === 'string' && text.trim().length > 0 && [...text].length <= max;
  if (!Array.isArray(value?.ads) || value.ads.length !== products.length || new Set(value.ads.map(item => item?.productId)).size !== products.length || !value.ads.every(item => ids.has(item.productId) && validText(item.headline, 100) && validText(item.body, 220))) throw new Error('Die vorbereiteten Werbetexte waren unvollständig oder ungültig.');
  if (!value.questions || !signals.every(signal => validText(value.questions[signal], 220))) throw new Error('Die vorbereiteten Fragen waren unvollständig.');
  // Store only the static content fields, never arbitrary provider response metadata.
  return { ads: value.ads.map(({ productId, headline, body }) => ({ productId, headline, body })),
    questions: Object.fromEntries(signals.map(signal => [signal, value.questions[signal]])) };
}
export async function prepareCatalogContent(fetcher = fetch) {
  if (!contentStatus().canPrepare) throw Object.assign(new Error('Vorbereitung nicht verfügbar: Schlüssel fehlt, Anfrage läuft oder Vorbereitungslimit erreicht.'), { status: 409 });
  preparing = true; preparations += 1; lastAttempt = Date.now(); lastError = null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);
  try {
    const request = catalogPreparationRequest();
    const response = await fetcher('https://api.openai.com/v1/responses', { method: 'POST', signal: controller.signal,
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(request) });
    if (!response.ok) throw new Error(response.status === 401 ? 'Der API-Schlüssel wurde abgelehnt.' : response.status === 429 ? 'API-Guthaben oder Anfragelimit erreicht.' : 'Die Vorbereitung ist beim Anbieter fehlgeschlagen.');
    const result = await response.json();
    if (result.status !== 'completed') throw new Error('Die vorbereitete Antwort war unvollständig.');
    const output = result.output?.flatMap(item => item.content || []).filter(item => item.type === 'output_text').map(item => item.text).join('');
    let parsed; try { parsed = JSON.parse(output); } catch { throw new Error('Die vorbereitete Antwort war nicht lesbar.'); }
    const validated = validatePreparedContent(parsed);
    bundle = { ...validated, model: request.model, generatedAt: new Date().toISOString() };
    return contentStatus();
  } catch (error) {
    lastError = error.name === 'AbortError' ? 'Die Vorbereitung hat zu lange gedauert.' : error.message;
    throw Object.assign(new Error(lastError), { status: 502 });
  } finally { clearTimeout(timeout); preparing = false; }
}
