import { priceFor, syncPriceVersion } from './pricing.js';
import { randomUUID, randomInt } from 'node:crypto';
import { products, categories, weights, companionFor } from './catalog.js';
import { aiStatus, cancelAnalysis, scheduleAnalysis } from './ai.js';

export const defaultSettings = () => ({
  tracking: true, personalization: true, ads: true, techniques: true,
  countdown: true, scarcity: true, activity: true, sneak: true, ai: false
});
export const patternTypes = ['countdown', 'scarcity', 'activity', 'sneak'];
export function assignPatterns() {
  const shuffledProducts = [...products];
  for (let index = shuffledProducts.length - 1; index > 0; index -= 1) {
    const other = randomInt(index + 1);
    [shuffledProducts[index], shuffledProducts[other]] = [shuffledProducts[other], shuffledProducts[index]];
  }
  return Object.fromEntries(shuffledProducts.map((product, index) => [product.id, patternTypes[index % patternTypes.length]]));
}
export function patternFor(session, productId) {
  session.patternAssignments ||= assignPatterns();
  const assigned = session.patternAssignments[productId];
  return session.settings.techniques && session.settings[assigned] && !session.disabledProductPatterns?.includes(productId) ? assigned : null;
}
export function createSession() {
  const session = {
    id: randomUUID(), createdAt: Date.now(), touchedAt: Date.now(), settings: defaultSettings(),
    events: [], favorites: [], cart: {}, autoAdded: {}, dismissedAddons: [], excluded: [],
    preferences: { interests: [], goal: 'explore' }, aiConsent: false, uninterested: false, analysis: null, aiError: null, lastOrder: null,
    offerEndsAt: Date.now() + 5 * 60 * 1000, cartVersion: 0, patternAssignments: assignPatterns(), disabledProductPatterns: []
  };
  syncPriceVersion(session);
  return session;
}
export function recordEvent(session, type, product) {
  if (!session.settings.tracking || session.events.length >= 5000) return;
  session.events.push({ id: randomUUID(), type, productId: product.id, productName: product.name, category: product.category, at: new Date().toISOString() });
  scheduleAnalysis(session);
}
export function profile(session) {
  const scores = Object.fromEntries(categories.map(category => [category, 0]));
  for (const event of session.events) scores[event.category] += weights[event.type];
  const total = Object.values(scores).reduce((sum, value) => sum + value, 0);
  return categories.map(category => ({ category, score: scores[category], share: total ? Math.round(scores[category] / total * 100) : 0, excluded: session.excluded.includes(category) })).sort((a, b) => b.score - a.score);
}
export function state(session) {
  const now = Date.now();
  session.patternAssignments ||= assignPatterns();
  session.disabledProductPatterns ||= [];
  const pricing = syncPriceVersion(session, now);
  const interests = profile(session);
  const leading = interests.find(item => item.score > 0 && !item.excluded);
  const analysis = session.settings.personalization && session.settings.ai && !session.uninterested && session.analysis?.recommendations.every(item => !session.excluded.includes(products.find(product => product.id === item.productId)?.category)) ? session.analysis : null;
  const personalized = Boolean(session.settings.personalization && (leading || analysis) && !session.uninterested);
  const general = [products[0], products[4], products[8], products[20]];
  let recommended = general;
  let reasons = {};
  if (personalized && leading) {
    const viewed = new Set(session.events.map(event => event.productId));
    recommended = products.filter(product => product.category === leading.category)
      .sort((a, b) => Number(viewed.has(a.id)) - Number(viewed.has(b.id))).slice(0, 4);
    reasons = Object.fromEntries(recommended.map(product => [product.id, `Deine Aktionen in ${leading.category} haben ${leading.score} Punkte gesammelt.`]));
  }
  if (analysis) {
    recommended = analysis.recommendations.map(item => products.find(product => product.id === item.productId));
    reasons = Object.fromEntries(analysis.recommendations.map(item => [item.productId, item.reason]));
  }
  const advertised = analysis ? products.find(product => product.id === analysis.ad.productId) : recommended[0];
  const ad = {
    productId: advertised.id,
    headline: `${advertised.name} entdecken`,
    body: `${advertised.subtitle} entdecken.`,
    persuasiveHeadline: personalized ? `${advertised.name} passt zu deinen Interessen.` : 'Dein nächster Lieblingsfund wartet.',
    persuasiveBody: personalized ? `Du hast dir Produkte aus ${leading?.category || 'verschiedenen Kategorien'} angesehen. Entdecke deinen nächsten Fund.` : 'Entdecke etwas Neues für deinen Alltag.',
    ...(analysis?.ad || {}),
    source: analysis ? 'KI-generiert' : personalized ? 'Regelbasiert personalisiert' : 'Allgemeine Anzeige'
  };
  return {
    ...session, pricing, profile: interests, recommended, recommendationReasons: reasons, personalized, ad,
    ai: aiStatus(session), analysisMode: analysis ? `KI · ${analysis.model}` : 'Lokale Punkteauswertung', weights,
    activePatterns: Object.fromEntries(products.map(product => [product.id, patternFor(session, product.id)])),
    cartItems: cartItems(session, now), totals: cartTotals(session, now), related: Object.fromEntries(products.map(product => [product.id, companionFor(product.id)?.id]))
  };
}
function cartError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}
function resolveVariant(product, variantId) {
  if (!product.variants.length) {
    if (variantId) throw cartError('Dieses Produkt hat keine auswählbare Größe.');
    return null;
  }
  if (!variantId && product.variants.length === 1) return product.variants[0];
  const variant = product.variants.find(option => option.id === variantId);
  if (!variant) throw cartError(`Bitte wähle eine gültige Größe für ${product.name}.`);
  return variant;
}
function lineIdFor(productId, variant) {
  return variant ? `${productId}@${variant.id}` : productId;
}
function variantDescription(variant) {
  if (!variant?.sizes) return variant?.label || '';
  return `EU ${variant.sizes.EU} · UK ${variant.sizes.UK} · US Herren ${variant.sizes.US} · US Damen ${variant.sizes.US_W}`;
}
export function cartItems(session, now = Date.now()) {
  return Object.entries(session.cart).map(([lineId, quantity]) => {
    const [productId, variantId] = lineId.split('@');
    const product = products.find(item => item.id === productId);
    const variant = product.variants.find(option => option.id === variantId);
    const pricing = priceFor(session, product, now);
    const { price } = pricing;
    return {
      lineId, productId, variantId: variant?.id || null, variantLabel: variant?.label || '',
      variantDescription: variantDescription(variant), quantity, ...pricing, total: price * quantity,
      automatic: Boolean(session.autoAdded[lineId]), needsSize: product.variants.length > 0 && !variant
    };
  });
}
export function cartTotals(session, now = Date.now()) {
  const items = cartItems(session, now);
  const subtotal = items.reduce((sum, item) => sum + item.total, 0);
  const savings = items.reduce((sum, item) => sum + item.saving * item.quantity, 0);
  return { subtotal, savings, shipping: 0, total: subtotal };
}
export function changeCart(session, product, delta, variantId) {
  syncPriceVersion(session);
  // Frühere Warenkörbe können noch eine Produkt-ID ohne Größenangabe enthalten.
  const legacyRemoval = delta < 0 && !variantId && Object.hasOwn(session.cart, product.id);
  const variant = legacyRemoval ? null : resolveVariant(product, variantId);
  const lineId = lineIdFor(product.id, variant);
  const previous = session.cart[lineId] || 0;
  const quantity = Math.max(0, Math.min(99, previous + delta));
  if (quantity === previous) return;
  if (quantity) session.cart[lineId] = quantity;
  else delete session.cart[lineId];
  if (session.autoAdded[lineId]) {
    if (delta < 0) session.dismissedAddons.push(product.id);
    delete session.autoAdded[lineId];
  }
  session.cartVersion += 1;
  if (delta < 0) return;
  recordEvent(session, 'cart', product);
  if (patternFor(session, product.id) !== 'sneak') return;
  const companion = companionFor(product.id);
  if (!companion || cartItems(session).some(item => item.productId === companion.id) || session.dismissedAddons.includes(companion.id)) return;
  let companionVariant = companion.variants[0] || null;
  if (companion.variants.length > 1) {
    const footSize = Number(variant?.sizes?.EU);
    companionVariant = companion.variants.find(option => option.footRange && footSize >= option.footRange[0] && footSize <= option.footRange[1]);
    if (!companionVariant) return;
  }
  const companionLine = lineIdFor(companion.id, companionVariant);
  session.cart[companionLine] = 1;
  session.autoAdded[companionLine] = product.id;
  // Automatisch ergänzte Artikel zählen nicht als selbst gewähltes Interessenssignal.
}
export function removeCartItem(session, lineId) {
  if (!Object.hasOwn(session.cart, lineId)) return;
  if (session.autoAdded[lineId]) session.dismissedAddons.push(lineId.split('@')[0]);
  delete session.cart[lineId];
  delete session.autoAdded[lineId];
  session.cartVersion += 1;
}
export function changeCartVariant(session, lineId, variantId) {
  const previousItem = cartItems(session).find(item => item.lineId === lineId);
  if (!previousItem) throw cartError('Der Warenkorbartikel ist nicht mehr vorhanden.', 409);
  const product = products.find(item => item.id === previousItem.productId);
  const variant = resolveVariant(product, variantId);
  const targetLine = lineIdFor(product.id, variant);
  if (targetLine === lineId) return;
  const quantity = (session.cart[targetLine] || 0) + previousItem.quantity;
  if (quantity > 99) throw cartError('Pro Größe sind höchstens 99 Stück möglich.', 409);
  const allAutomatic = previousItem.automatic && (!session.cart[targetLine] || session.autoAdded[targetLine]);
  const automaticOrigin = session.autoAdded[targetLine] || session.autoAdded[lineId];
  session.cart[targetLine] = quantity;
  delete session.cart[lineId];
  delete session.autoAdded[lineId];
  if (allAutomatic) session.autoAdded[targetLine] = automaticOrigin;
  else delete session.autoAdded[targetLine];
  session.cartVersion += 1;
}
function clearAutomaticItems(session, originId) {
  const ids = Object.keys(session.autoAdded).filter(id => !originId || session.autoAdded[id] === originId);
  for (const id of ids) {
    delete session.cart[id];
    delete session.autoAdded[id];
  }
  if (ids.length) session.cartVersion += 1;
}
export function setProductPattern(session, productId, enabled) {
  session.disabledProductPatterns ||= [];
  session.disabledProductPatterns = session.disabledProductPatterns.filter(id => id !== productId);
  if (!enabled) {
    session.disabledProductPatterns.push(productId);
    clearAutomaticItems(session, productId);
  }
  syncPriceVersion(session);
}
export function updateSettings(session, body) {
  const analysisChanged = ['ai', 'personalization'].some(key => typeof body[key] === 'boolean' && body[key] !== session.settings[key]);
  for (const key of Object.keys(session.settings)) if (typeof body[key] === 'boolean') session.settings[key] = body[key];
  if (!session.settings.techniques || !session.settings.sneak) clearAutomaticItems(session);
  syncPriceVersion(session);
  if (analysisChanged) scheduleAnalysis(session);
}
export function deleteProfile(session) {
  cancelAnalysis(session);
  session.events = [];
  session.preferences = { interests: [], goal: 'explore' };
  session.settings.ai = false; session.aiConsent = false;
  session.excluded = [];
  session.uninterested = false;
}
export function checkout(session, body) {
  if (typeof body.requestId !== 'string' || !/^[a-f0-9-]{36}$/.test(body.requestId)) return { status: 400, error: 'Ungültige Demo-Bestellung.' };
  if ((session.orders || (session.lastOrder ? [session.lastOrder] : [])).some(order => order.requestId === body.requestId)) return null;
  const now = Date.now();
  syncPriceVersion(session, now);
  const items = cartItems(session, now);
  if (body.cartVersion !== session.cartVersion) return { status: 409, error: 'Dein Warenkorb hat sich geändert. Prüfe die aktuelle Übersicht und bestätige erneut.' };
  if (!items.length) return { status: 400, error: 'Der Warenkorb ist leer.' };
  if (items.some(item => item.needsSize)) return { status: 400, error: 'Bitte wähle vor dem Abschluss für alle Kleidungsstücke eine Größe.' };
  const previousOrders = session.orders || (session.lastOrder ? [session.lastOrder] : []);
  const spent = previousOrders.reduce((sum, order) => sum + order.totals.total, 0);
  if (session.participant?.budgetMode === 'hard' && spent + cartTotals(session, now).total > session.participant.budget) return { status: 409, error: 'Dein festes Budget ist überschritten. Entferne Artikel, bevor du abschließt.' };
  session.lastOrder = {
    id: `DEMO-${randomUUID().slice(0, 8).toUpperCase()}`, requestId: body.requestId,
    at: new Date().toISOString(),
    items: items.map(item => ({
      productId: item.productId, name: products.find(product => product.id === item.productId).name,
      variantId: item.variantId, variantLabel: item.variantLabel, variantDescription: item.variantDescription,
      price: item.price, originalPrice: item.originalPrice, discountPercent: item.discountPercent, quantity: item.quantity, automatic: item.automatic
    })), totals: cartTotals(session, now)
  };
  session.orders = [...previousOrders, session.lastOrder];
  session.cart = {};
  session.autoAdded = {};
  session.cartVersion += 1;
  return null;
}
