import { products, categories } from './catalog.js';

const jobs = new WeakMap();
let persistAnalysis = () => {};
export function onAnalysisChange(callback) { persistAnalysis = callback; }
const minimumInterval = 10000;
export const aiConfigured = Boolean(process.env.OPENAI_API_KEY);
export const aiModel = process.env.OPENAI_MODEL || 'gpt-4.1-mini';

export function interactionSummary(session) {
  const counts = new Map();
  for (const event of session.events) {
    const key = `${event.productId}:${event.type}`;
    const previous = counts.get(key);
    if (previous) previous.count += 1;
    else counts.set(key, { productId: event.productId, category: event.category, action: event.type, count: 1 });
  }
  return [...counts.values()].slice(-100);
}

const textField = { type: 'string' };
export const analysisSchema = {
  type: 'object', additionalProperties: false,
  properties: {
    summary: textField,
    uncertainty: textField,
    evidenceProductIds: { type: 'array', items: { type: 'string', enum: products.map(product => product.id) } },
    recommendations: {
      type: 'array', minItems: 4, maxItems: 4,
      items: {
        type: 'object', additionalProperties: false,
        properties: { productId: { type: 'string', enum: products.map(product => product.id) }, reason: textField },
        required: ['productId', 'reason']
      }
    },
    ad: {
      type: 'object', additionalProperties: false,
      properties: {
        productId: { type: 'string', enum: products.map(product => product.id) },
        headline: textField, body: textField, persuasiveHeadline: textField, persuasiveBody: textField
      },
      required: ['productId', 'headline', 'body', 'persuasiveHeadline', 'persuasiveBody']
    }
  },
  required: ['summary', 'uncertainty', 'evidenceProductIds', 'recommendations', 'ad']
};

export function validateAnalysis(value, session) {
  const allowed = new Set(products.filter(product => !session.excluded.includes(product.category)).map(product => product.id));
  const observed = new Set(session.events.map(event => event.productId));
  const validText = (text, limit) => typeof text === 'string' && text.trim().length > 0 && text.length <= limit;
  if (!value || !validText(value.summary, 800) || !validText(value.uncertainty, 500)) throw new Error('invalid_output');
  if (!Array.isArray(value.recommendations) || value.recommendations.length !== 4 || new Set(value.recommendations.map(item => item.productId)).size !== 4) throw new Error('invalid_output');
  if (!value.recommendations.every(item => allowed.has(item.productId) && validText(item.reason, 350))) throw new Error('invalid_output');
  if (!Array.isArray(value.evidenceProductIds) || value.evidenceProductIds.length === 0 || value.evidenceProductIds.length > 12 || !value.evidenceProductIds.every(id => observed.has(id))) throw new Error('invalid_output');
  if (!value.ad || !value.recommendations.some(item => item.productId === value.ad.productId)) throw new Error('invalid_output');
  for (const key of ['headline', 'body', 'persuasiveHeadline', 'persuasiveBody']) {
    if (!validText(value.ad[key], key.includes('Headline') || key === 'headline' ? 120 : 350)) throw new Error('invalid_output');
  }
  return value;
}

export async function generateAnalysis(session, signal, fetcher = fetch) {
  const response = await fetcher('https://api.openai.com/v1/responses', {
    method: 'POST', signal,
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: aiModel, store: false, max_output_tokens: 1800,
      instructions: 'Du wertest Interaktionen eines fiktiven Lernshops auf Deutsch aus. Formuliere ausschließlich unsichere Vermutungen über Produktinteressen. Leite keine sensiblen Eigenschaften, Alter, Geschlecht, finanzielle Lage oder Persönlichkeit ab. Erkläre die Auswahl anhand der tatsächlich übermittelten Produktaktionen. Ein Klick kann Neugier oder ein Geschenk bedeuten. Wähle vier verschiedene verfügbare Produkte aus nicht ausgeschlossenen Kategorien, auch passende Ergänzungen. Formuliere eine sachliche Anzeige und eine Variante mit persönlicher Ansprache für das Unterrichtsexperiment. Erfinde keine Bewertungen, Preise, Rabatte, Lagerbestände oder Live-Aktivitäten. Die Anzeige bewirbt eines der vier empfohlenen Produkte. evidenceProductIds muss tatsächlich beobachtete Produkte nennen. Schreibe knappe, verständliche Texte.',
      input: JSON.stringify({
        interactions: interactionSummary(session), excludedCategories: session.excluded,
        catalog: products.map(({ id, name, subtitle, category, price }) => ({ id, name, subtitle, category, price }))
      }),
      text: { format: { type: 'json_schema', name: 'shop_analysis', strict: true, schema: analysisSchema } }
    })
  });
  if (!response.ok) throw new Error(response.status === 401 ? 'auth' : response.status === 429 ? 'rate_limit' : 'provider');
  const result = await response.json();
  if (result.status !== 'completed') throw new Error('incomplete');
  const output = result.output?.flatMap(item => item.content || []).filter(item => item.type === 'output_text').map(item => item.text).join('');
  try { return validateAnalysis(JSON.parse(output), session); }
  catch { throw new Error('invalid_output'); }
}

export function cancelAnalysis(session) {
  const job = jobs.get(session);
  if (job) {
    clearTimeout(job.timer);
    job.controller?.abort();
    jobs.delete(session);
  }
  session.analysis = null;
  session.aiError = null;
}

export function scheduleAnalysis(session) {
  const previous = jobs.get(session);
  const lastStartedAt = previous?.lastStartedAt || 0;
  cancelAnalysis(session);
  if (!session.settings.ai || !session.settings.personalization || session.uninterested || !aiConfigured || session.events.length === 0 || session.excluded.length === categories.length) return;
  const job = { lastStartedAt, controller: null, timer: null, status: 'pending' };
  jobs.set(session, job);
  const delay = Math.max(900, lastStartedAt + minimumInterval - Date.now());
  job.timer = setTimeout(async () => {
    job.controller = new AbortController();
    job.status = 'processing';
    job.lastStartedAt = Date.now();
    const timeout = setTimeout(() => job.controller.abort(), 20000);
    try {
      const result = await generateAnalysis(session, job.controller.signal);
      if (jobs.get(session) !== job) return;
      session.analysis = { ...result, generatedAt: new Date().toISOString(), model: aiModel, eventCount: session.events.length };
      job.status = 'ready';
    } catch (error) {
      if (jobs.get(session) !== job) return;
      const messages = { auth: 'Der API-Schlüssel wurde abgelehnt.', rate_limit: 'Das API-Limit ist erreicht.', invalid_output: 'Die Modellantwort konnte nicht sicher zugeordnet werden.', incomplete: 'Die Modellantwort war unvollständig.' };
      session.aiError = messages[error.message] || 'Die KI ist gerade nicht erreichbar. Die lokale Auswertung übernimmt.';
      job.status = 'error';
    } finally { clearTimeout(timeout); if (jobs.get(session) === job) persistAnalysis(session); }
  }, delay);
  job.timer.unref();
}

export function aiStatus(session) {
  let status = jobs.get(session)?.status || 'waiting';
  if (!session.settings.ai) status = 'disabled';
  else if (!aiConfigured) status = 'unconfigured';
  else if (!session.settings.personalization || session.uninterested) status = 'paused';
  return { configured: aiConfigured, model: aiModel, status, error: session.aiError || null };
}
