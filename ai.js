import { persuasionSummary, reflectionSignals } from './signals.js';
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
  const purchases = new Map();
  if (session.settings.tracking) {
    for (const order of session.orders || (session.lastOrder ? [session.lastOrder] : [])) {
      for (const item of order.items) if (!item.automatic) purchases.set(item.productId, (purchases.get(item.productId) || 0) + item.quantity);
    }
  }
  return {
    interactions: interactionSummary(session),
    assignedMission: session.participant?.mission ? { title: session.participant.mission.title, task: session.participant.mission.task } : null,
    statedInterests: session.preferences?.interests || [],
    shoppingGoal: ({ self: 'Für mich selbst', gift: 'Ein Geschenk suchen', explore: 'Einfach entdecken' })[session.preferences?.goal] || 'Einfach entdecken',
    favorites: session.settings.tracking ? session.favorites : [],
    deliberateCart: session.settings.tracking ? [...new Set(Object.keys(session.cart).filter(id => !session.autoAdded[id]).map(id => id.split('@')[0]))] : [],
    deliberatePurchases: [...purchases].map(([productId, quantity]) => ({ productId, quantity })),
    persuasion: persuasionSummary(session),
    excludedCategories: session.excluded
  };
}
function evidenceIds(session) {
  const input = recommendationInput(session);
  return [...new Set([...input.interactions.map(item => item.productId), ...input.favorites, ...input.deliberateCart, ...input.deliberatePurchases.map(item => item.productId)])];
}
const signature = session => JSON.stringify(recommendationInput(session));
const eligible = session => session.settings.ai && session.settings.personalization && !session.uninterested && aiConfigured && session.excluded.length < categories.length;
const textField = limit => ({ type: 'string', minLength: 1, maxLength: limit });
export const analysisSchema = {
  type: 'object', additionalProperties: false,
  properties: {
    summary: textField(800),
    uncertainty: textField(500),
    evidenceProductIds: { type: 'array', maxItems: 12, items: { type: 'string', enum: products.map(product => product.id) } },
    recommendations: {
      type: 'array', minItems: 4, maxItems: 8,
      items: {
        type: 'object', additionalProperties: false,
        properties: { productId: { type: 'string', enum: products.map(product => product.id) }, reason: textField(350) },
        required: ['productId', 'reason']
      }
    },
    reflectionQuestions: { type: 'array', maxItems: 3, items: { type: 'object', additionalProperties: false, properties: { signal: { type: 'string', enum: ['ads', 'countdown', 'scarcity', 'activity', 'sneak'] }, question: textField(220) }, required: ['signal', 'question'] } },
    ad: {
      type: 'object', additionalProperties: false,
      properties: {
        productId: { type: 'string', enum: products.map(product => product.id) },
        headline: textField(120), body: textField(350), persuasiveHeadline: textField(120), persuasiveBody: textField(350)
      },
      required: ['productId', 'headline', 'body', 'persuasiveHeadline', 'persuasiveBody']
    }
  },
  required: ['summary', 'uncertainty', 'evidenceProductIds', 'recommendations', 'ad', 'reflectionQuestions']
};

function invalid(reason) { return Object.assign(new Error('invalid_output'), { validationReason: reason }); }
export function schemaFor(session) {
  const schema = structuredClone(analysisSchema);
  const allowedIds = products.filter(product => !session.excluded.includes(product.category)).map(product => product.id);
  const observedIds = evidenceIds(session);
  schema.properties.recommendations.items.properties.productId.enum = allowedIds;
  schema.properties.ad.properties.productId.enum = allowedIds;
  schema.properties.evidenceProductIds.maxItems = Math.min(12, observedIds.length);
  schema.properties.evidenceProductIds.items = observedIds.length ? { type: 'string', enum: observedIds } : { type: 'string' };
  const signals = reflectionSignals(persuasionSummary(session));
  schema.properties.reflectionQuestions.minItems = signals.length ? 1 : 0;
  schema.properties.reflectionQuestions.maxItems = Math.min(3, signals.length);
  if (signals.length) schema.properties.reflectionQuestions.items.properties.signal.enum = signals;
  return schema;
}
export function validateAnalysis(value, session) {
  const allowed = new Set(products.filter(product => !session.excluded.includes(product.category)).map(product => product.id));
  const observed = new Set(evidenceIds(session));
  const validText = (text, limit) => typeof text === 'string' && text.trim().length > 0 && [...text].length <= limit;
  if (!value || !validText(value.summary, 800) || !validText(value.uncertainty, 500)) throw invalid('profile_text');
  if (!Array.isArray(value.recommendations) || value.recommendations.length < 4 || value.recommendations.length > 8) throw invalid('recommendation_count');
  if (!value.recommendations.every(item => item && allowed.has(item.productId) && validText(item.reason, 350))) throw invalid('recommendation_product');
  // Repeated suggestions do not invalidate the distinct, correctly explained suggestions.
  const recommendations = value.recommendations.filter((item, index, all) => all.findIndex(other => other.productId === item.productId) === index);
  if (recommendations.length < 4) throw invalid('recommendation_duplicates');
  if (!Array.isArray(value.evidenceProductIds) || value.evidenceProductIds.length > 12 || !value.evidenceProductIds.every(id => observed.has(id))) throw invalid('evidence');
  if (!value.ad || !allowed.has(value.ad.productId) || !recommendations.some(item => item.productId === value.ad.productId)) throw invalid('ad_product');
  for (const key of ['headline', 'body', 'persuasiveHeadline', 'persuasiveBody']) {
    if (!validText(value.ad[key], key.includes('Headline') || key === 'headline' ? 120 : 350)) throw invalid('ad_text');
  }
  const signals = reflectionSignals(persuasionSummary(session));
  if (!Array.isArray(value.reflectionQuestions) || (signals.length > 0 && value.reflectionQuestions.length === 0) || value.reflectionQuestions.length > 3 || !value.reflectionQuestions.every(item => item && signals.includes(item.signal) && validText(item.question, 220))) throw invalid('reflection');
  const reflectionQuestions = value.reflectionQuestions.filter((item, index, all) => all.findIndex(other => other.signal === item.signal) === index);
  return { ...value, reflectionQuestions, recommendations, evidenceProductIds: [...new Set(value.evidenceProductIds)] };
}

export async function generateAnalysis(session, signal, fetcher = fetch) {
  const response = await fetcher('https://api.openai.com/v1/responses', {
    method: 'POST', signal,
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: aiModel, store: false, max_output_tokens: 3000,
      ...(/^gpt-6/.test(aiModel) ? { reasoning: { effort: 'none' } } : {}),
      instructions: 'Du wertest Interaktionen eines fiktiven Lernshops auf Deutsch aus. Erstelle ein individuelles Interessenprofil als kurze Zusammenfassung samt Unsicherheit. Nutze beobachtete Aktionen, ausdrücklich angegebene Interessen und Einkaufsziel sowie Merkliste und bewusst ausgewählte Warenkorbartikel. Unterscheide ausdrücklich angegebene Interessen von bloßen Vermutungen. Leite keine sensiblen Eigenschaften, Alter, Geschlecht, finanzielle Lage oder Persönlichkeit ab. Ein Klick kann Neugier oder ein Geschenk bedeuten; das Einkaufsziel „Ein Geschenk suchen“ ist kein Beleg für eigene Interessen. shoppingGoal ist ein lesbarer deutscher Text; gib keine technischen Feldnamen oder internen Codes aus. deliberateCart bezeichnet ausschließlich den aktuellen Warenkorb. deliberatePurchases enthält aggregierte, bewusst bestellte Produktmengen, ohne automatisch ergänzte Artikel. Nach einem Checkout kann der aktuelle Warenkorb leer sein, obwohl bewusst ausgewählte Produkte bereits bestellt wurden. Unterscheide frühere Warenkorbaktionen, aktuelle Auswahl und bereits bestellte Produkte; ein leerer Warenkorb ist kein Beleg dafür, dass es keine bewusste Auswahl gab. assignedMission ist eine zufällig zugeteilte Workshop-Aufgabe, keine selbst angegebene Vorliebe. Berücksichtige sie als Kontext für Empfehlungen und Werbung. Erfüllung der Aufgabe belegt keine dauerhaften eigenen Interessen; unterscheide aufgabenbedingte Auswahl und vorsichtige Interessenvermutungen. Beziehe Reflexionsfragen darauf, ob die Auswahl noch zur Aufgabe passt oder durch beobachtete Werbe- und Verkaufssignale darüber hinausging. Beginne das Profil mit beobachteten Interessenschwerpunkten und konkreten Belegen, nicht mit fehlenden freiwilligen Angaben. Formuliere die Zusammenfassung in zwei bis drei kurzen Sätzen mit direkter Du-Ansprache; fasse Unsicherheit in höchstens zwei kurzen Sätzen zusammen. Wähle acht verschiedene verfügbare Produkte aus nicht ausgeschlossenen Kategorien: passende Produkte, sinnvolle Ergänzungen und mindestens zwei neue Entdeckungen aus anderen Kategorien. Begründe jede Empfehlung; kennzeichne Entdeckungen als solche, ohne dafür Beobachtungen zu erfinden. Ohne Signale nur allgemeine Entdeckungen und keine behaupteten Interessen. Formuliere eine sachliche Anzeige und eine persönlich ansprechende Variante. Nenne keine Preise oder zeitlichen Rabatte im Werbetext; der Shop zeigt aktuelle Preise separat an. Erfinde keine Bewertungen, Rabatte, Lagerbestände oder Live-Aktivitäten. Die Anzeige bewirbt eines der empfohlenen Produkte. evidenceProductIds enthält nur tatsächlich übermittelte Produkt-IDs aus interactions, favorites, deliberateCart oder deliberatePurchases, höchstens zwölf; ohne solche Belege leeres Array. Beachte alle Längengrenzen im Antwortschema. Schreibe knappe, verständliche Texte: summary höchstens 800 Zeichen, uncertainty höchstens 500, Begründungen und Anzeigentexte höchstens 350, Überschriften höchstens 120. Nutze verschiedene Produkt-IDs ohne Wiederholungen. persuasion enthält gezählte Anzeigenkontakte, Anzeigenklicks, sichtbare Dark Patterns, innerhalb von fünf Minuten nachfolgende bewusste Produktaktionen, geöffnete Hinweise, deaktivierte Patterns und automatisch ergänzte, entfernte oder bestellte Artikel. Verwende diese Angaben für mindestens eine und höchstens drei kurze, offene Reflexionsfragen in reflectionQuestions zu tatsächlich vorhandenen Signalen. Frage etwa nach Zeitdruck, sozialer Bestätigung oder einem unbewusst übernommenen Zusatzartikel. Behaupte keine Kausalität, Manipulierbarkeit oder bewiesene Werbewirkung. Verwende keine Schwachstellen oder vermutete Beeinflussbarkeit für die Produktauswahl oder Werbung. Ohne entsprechende Signale liefere ein leeres Fragenarray. Verändere oder erfinde keine beobachteten Zahlen.',
      input: JSON.stringify({ ...recommendationInput(session),
        catalog: products.map(({ id, name, subtitle, category, price }) => ({ id, name, subtitle, category, price }))
      }),
      text: { format: { type: 'json_schema', name: 'shop_analysis', strict: true, schema: schemaFor(session) } }
    })
  });
  if (!response.ok) throw new Error(response.status === 401 ? 'auth' : response.status === 429 ? 'rate_limit' : 'provider');
  const result = await response.json();
  if (result.status !== 'completed') throw new Error('incomplete');
  const output = result.output?.flatMap(item => item.content || []).filter(item => item.type === 'output_text').map(item => item.text).join('');
  let parsed;
  try { parsed = JSON.parse(output); } catch { throw invalid('json'); }
  return validateAnalysis(parsed, session);
}

export function cancelAnalysis(session) {
  const job = jobs.get(session);
  if (job) {
    clearTimeout(job.timer);
    job.controller?.abort();
    jobs.delete(session);
  }
  session.analysis = null;
  session.aiError = null; session.aiErrorCode = null;
}

const messages = {
  auth: 'Der API-Schlüssel wurde abgelehnt.', rate_limit: 'Das API-Limit ist erreicht.',
  budget: 'Das Anfragelimit ist erreicht. Die lokale Auswertung übernimmt.',
  busy: 'Die KI ist ausgelastet. Bitte versuche es gleich erneut.',
  invalid_output: 'Die KI-Antwort passte nicht zu den Produktdaten. Bitte versuche die Auswertung erneut.', incomplete: 'Die Modellantwort war unvollständig.'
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
    job.signature = inputSignature; job.status = 'ready'; session.aiError = null; session.aiErrorCode = null;
  } finally { clearTimeout(timeout); running -= 1; }
}
function failed(session, job, error) {
  if (jobs.get(session) !== job) return;
  session.aiError = messages[error.message] || 'Die KI ist gerade nicht erreichbar. Die lokale Auswertung übernimmt.';
  session.aiErrorCode = error.message === 'invalid_output' ? `invalid_output:${error.validationReason || 'unknown'}` : Object.hasOwn(messages, error.message) ? error.message : 'provider';
  job.status = 'error';
}
export function scheduleAnalysis(session, force = false) {
  const previous = jobs.get(session);
  if (!eligible(session)) { cancelAnalysis(session); return; }
  // Do not abort paid requests on each click or discard the last usable answer.
  if (previous?.status === 'processing' || previous?.status === 'pending' || (!force && previous?.signature === signature(session))) return;
  // Reserve the last call of a participation for its final report.
  if ((usage.get(session) || 0) >= Math.max(0, sessionLimit - 1)) return;
  const job = { lastStartedAt: previous?.lastStartedAt || 0, status: 'pending' };
  jobs.set(session, job);
  session.aiError = null; session.aiErrorCode = null;
  job.timer = setTimeout(async () => {
    job.promise = runAnalysis(session, job);
    try { await job.promise; } catch (error) { failed(session, job, error); }
    finally {
      if (jobs.get(session) === job) {
        persistAnalysis(session);
        if (job.status === 'ready' && !session.finishing && job.signature !== signature(session)) scheduleAnalysis(session);
      }
    }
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
  const remainingLiveRequests = Math.max(0, sessionLimit - 1 - (usage.get(session) || 0));
  return { configured: aiConfigured, model: aiModel, status, error: session.aiError || null, errorCode: session.aiErrorCode || null,
    canRefresh: Boolean(eligible(session) && remainingLiveRequests > 0 && requests < requestLimit && !['pending', 'processing'].includes(status)), remainingLiveRequests };
}
