import { products, categories } from './catalog.js';

const jobs = new WeakMap();
let persistAnalysis = () => {};
export function onAnalysisChange(callback) { persistAnalysis = callback; }
const minimumInterval = 20000;
// Request caps are deliberately independent of client input. These reset on restart.
const boundedLimit = (name, fallback, ceiling) => {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= 0 ? Math.min(value, ceiling) : fallback;
};
const requestLimit = boundedLimit('OPENAI_MAX_REQUESTS', 200, 1000);
const sessionLimit = boundedLimit('OPENAI_MAX_SESSION_REQUESTS', 5, 10);
let requests = 0;
let running = 0;
const usage = new WeakMap();
const finalJobs = new WeakMap();
export const aiConfigured = Boolean(process.env.OPENAI_API_KEY);
export const aiModel = process.env.OPENAI_MODEL || 'gpt-6-luna';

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

export function recommendationInput(session) {
  return {
    interactions: interactionSummary(session),
    statedInterests: session.preferences?.interests || [],
    shoppingGoal: session.preferences?.goal || 'explore',
    favorites: session.settings.tracking ? session.favorites : [],
    deliberateCart: session.settings.tracking ? [...new Set(Object.keys(session.cart).filter(id => !session.autoAdded[id]).map(id => id.split('@')[0]))] : [],
    excludedCategories: session.excluded
  };
}
const signature = session => JSON.stringify(recommendationInput(session));
const eligible = session => session.settings.ai && session.settings.personalization && !session.uninterested && aiConfigured && session.excluded.length < categories.length;
const textField = { type: 'string' };
export const analysisSchema = {
  type: 'object', additionalProperties: false,
  properties: {
    summary: textField,
    uncertainty: textField,
    evidenceProductIds: { type: 'array', items: { type: 'string', enum: products.map(product => product.id) } },
    recommendations: {
      type: 'array', minItems: 4, maxItems: 8,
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
  if (!Array.isArray(value.recommendations) || value.recommendations.length < 4 || value.recommendations.length > 8 || new Set(value.recommendations.map(item => item.productId)).size !== value.recommendations.length) throw new Error('invalid_output');
  if (!value.recommendations.every(item => allowed.has(item.productId) && validText(item.reason, 350))) throw new Error('invalid_output');
  if (!Array.isArray(value.evidenceProductIds) || value.evidenceProductIds.length > 12 || !value.evidenceProductIds.every(id => observed.has(id))) throw new Error('invalid_output');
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
      model: aiModel, store: false, max_output_tokens: 2400,
      ...(/^gpt-6/.test(aiModel) ? { reasoning: { effort: 'none' } } : {}),
      instructions: 'Du wertest Interaktionen eines fiktiven Lernshops auf Deutsch aus. Erstelle ein individuelles Interessenprofil als kurze Zusammenfassung samt Unsicherheit. Nutze beobachtete Aktionen, ausdrücklich angegebene Interessen und Einkaufsziel sowie Merkliste und bewusst ausgewählte Warenkorbartikel. Unterscheide ausdrücklich angegebene Interessen von bloßen Vermutungen. Leite keine sensiblen Eigenschaften, Alter, Geschlecht, finanzielle Lage oder Persönlichkeit ab. Ein Klick kann Neugier oder ein Geschenk bedeuten; Einkaufsziel gift ist kein Beleg für eigene Interessen. Wähle acht verschiedene verfügbare Produkte aus nicht ausgeschlossenen Kategorien: passende Produkte, sinnvolle Ergänzungen und mindestens zwei neue Entdeckungen aus anderen Kategorien. Begründe jede Empfehlung; kennzeichne Entdeckungen als solche, ohne dafür Beobachtungen zu erfinden. Ohne Signale nur allgemeine Entdeckungen und keine behaupteten Interessen. Formuliere eine sachliche Anzeige und eine persönlich ansprechende Variante. Nenne keine Preise oder zeitlichen Rabatte im Werbetext; der Shop zeigt aktuelle Preise separat an. Erfinde keine Bewertungen, Rabatte, Lagerbestände oder Live-Aktivitäten. Die Anzeige bewirbt eines der empfohlenen Produkte. evidenceProductIds enthält nur IDs aus interactions, höchstens zwölf; bei fehlenden Aktionen leeres Array. Schreibe knappe, verständliche Texte.',
      input: JSON.stringify({ ...recommendationInput(session),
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

const messages = {
  auth: 'Der API-Schlüssel wurde abgelehnt.', rate_limit: 'Das API-Limit ist erreicht.',
  budget: 'Das Anfragelimit ist erreicht. Die lokale Auswertung übernimmt.',
  busy: 'Die KI ist ausgelastet. Bitte versuche es gleich erneut.',
  invalid_output: 'Die Modellantwort konnte nicht sicher zugeordnet werden.', incomplete: 'Die Modellantwort war unvollständig.'
};
async function runAnalysis(session, job) {
  const count = usage.get(session) || 0;
  if (requests >= requestLimit || count >= sessionLimit) throw new Error('budget');
  requests += 1; usage.set(session, count + 1);
  const deadline = Date.now() + 25000;
  while (running >= 2) {
    if (jobs.get(session) !== job) return;
    if (Date.now() >= deadline) throw new Error('busy');
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  if (jobs.get(session) !== job) return;
  running += 1;
  job.controller = new AbortController();
  job.status = 'processing'; job.lastStartedAt = Date.now();
  const snapshot = structuredClone(session);
  const inputSignature = signature(snapshot);
  const timeout = setTimeout(() => job.controller.abort(), 25000);
  try {
    const result = await generateAnalysis(snapshot, job.controller.signal);
    if (jobs.get(session) !== job) return;
    session.analysis = { ...result, generatedAt: new Date().toISOString(), model: aiModel, eventCount: snapshot.events.length };
    job.signature = inputSignature; job.status = 'ready'; session.aiError = null;
  } finally { clearTimeout(timeout); running -= 1; }
}
function failed(session, job, error) {
  if (jobs.get(session) !== job) return;
  session.aiError = messages[error.message] || 'Die KI ist gerade nicht erreichbar. Die lokale Auswertung übernimmt.';
  job.status = 'error';
}
export function scheduleAnalysis(session) {
  const previous = jobs.get(session);
  if (!eligible(session)) { cancelAnalysis(session); return; }
  // Do not abort paid requests on each click or discard the last usable answer.
  if (previous?.status === 'processing' || previous?.status === 'pending' || previous?.signature === signature(session)) return;
  // Reserve the last call of a participation for its final report.
  if ((usage.get(session) || 0) >= Math.max(0, sessionLimit - 1)) return;
  const job = { lastStartedAt: previous?.lastStartedAt || 0, status: 'pending' };
  jobs.set(session, job);
  job.timer = setTimeout(async () => {
    job.promise = runAnalysis(session, job);
    try { await job.promise; } catch (error) { failed(session, job, error); }
    finally { if (jobs.get(session) === job) persistAnalysis(session); }
  }, Math.max(900, job.lastStartedAt + minimumInterval - Date.now()));
  job.timer.unref();
}
export function finishAnalysis(session) {
  if (finalJobs.has(session)) return finalJobs.get(session);
  const promise = (async () => {
    if (!eligible(session)) return;
    let previous = jobs.get(session);
    if (previous?.status === 'processing') {
      try { await previous.promise; } catch { /* Final attempt below, still bounded. */ }
      if (jobs.get(session) !== previous) return;
    }
    if (previous?.signature === signature(session) && session.analysis) return;
    if (previous) clearTimeout(previous.timer);
    const job = { status: 'processing' }; jobs.set(session, job);
    try { await runAnalysis(session, job); } catch (error) { failed(session, job, error); }
  })();
  finalJobs.set(session, promise);
  return promise;
}
export function aiStatus(session) {
  let status = jobs.get(session)?.status || 'waiting';
  if (!session.settings.ai) status = 'disabled';
  else if (!aiConfigured) status = 'unconfigured';
  else if (!session.settings.personalization || session.uninterested) status = 'paused';
  return { configured: aiConfigured, model: aiModel, status, error: session.aiError || null };
}
