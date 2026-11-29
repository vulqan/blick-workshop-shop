import { products, categories, weights, companionFor } from './catalog.js';
import { persuasionSummary, reflectionSignals } from './signals.js';
import { preparedAd, preparedQuestion } from './ad-content.js';

const missionCategories = {
  'free-afternoon': ['Kreativität', 'Musik', 'Sport'], 'small-getaway': ['Outdoor', 'Sport', 'Technik'],
  'gift-and-self': ['Zuhause', 'Beauty', 'Musik'], 'cozy-evening': ['Zuhause', 'Gaming', 'Musik'],
  'try-something': ['Kreativität', 'Musik', 'Sport'], 'everyday-upgrade': ['Technik', 'Zuhause', 'Mode']
};
export function localFacts(session) {
  const events = session.events || [];
  const recent = type => new Set(events.filter(event => event.type === type).map(event => event.productId));
  const purchases = new Map();
  if (session.settings.tracking) {
    const orders = session.orders || (session.lastOrder ? [session.lastOrder] : []);
    for (const order of orders.slice(session.profileOrdersOffset || 0)) {
      for (const item of order.items) if (!item.automatic) purchases.set(item.productId, (purchases.get(item.productId) || 0) + item.quantity);
    }
  }
  return {
    events, statedInterests: session.preferences?.interests || [],
    favorites: session.settings.tracking ? session.favorites.filter(id => !session.profileHasBeenCleared || recent('favorite').has(id)) : [],
    deliberateCart: session.settings.tracking ? [...new Set(Object.keys(session.cart).filter(line => !session.autoAdded[line]).map(line => line.split('@')[0]))].filter(id => !session.profileHasBeenCleared || recent('cart').has(id)) : [],
    deliberatePurchases: [...purchases].map(([productId, quantity]) => ({ productId, quantity }))
  };
}
export function localProfile(session) {
  const facts = localFacts(session);
  const scores = Object.fromEntries(categories.map(category => [category, 0]));
  const add = (id, score) => { const product = products.find(item => item.id === id); if (product) scores[product.category] += score; };
  for (const event of facts.events) if (scores[event.category] !== undefined) scores[event.category] += weights[event.type] || 0;
  for (const category of facts.statedInterests) if (scores[category] !== undefined) scores[category] += 3;
  for (const item of facts.deliberatePurchases) add(item.productId, 4);
  for (const id of facts.favorites) if (!facts.events.some(event => event.type === 'favorite' && event.productId === id)) add(id, 3);
  for (const id of facts.deliberateCart) if (!facts.events.some(event => event.type === 'cart' && event.productId === id)) add(id, 5);
  const total = Object.values(scores).reduce((sum, value) => sum + value, 0);
  return categories.map(category => ({ category, score: scores[category], share: total ? Math.round(scores[category] / total * 100) : 0, excluded: session.excluded.includes(category) })).sort((a, b) => b.score - a.score);
}
export function buildLocalAnalysis(session) {
  const facts = localFacts(session);
  const profile = localProfile(session);
  const leading = profile.filter(item => item.score > 0 && !item.excluded);
  const customized = session.settings.personalization && !session.uninterested;
  const mission = session.participant?.mission;
  const missionFocus = customized ? missionCategories[mission?.id] || [] : [];
  const available = products.filter(product => !session.excluded.includes(product.category));
  const observed = new Set(facts.events.map(event => event.productId));
  const evidence = [...new Set([...observed, ...facts.favorites, ...facts.deliberateCart, ...facts.deliberatePurchases.map(item => item.productId)])].filter(id => products.some(product => product.id === id));
  const selected = [];
  const reasons = new Map();
  const choose = (product, reason) => { if (product && available.some(item => item.id === product.id) && !selected.some(item => item.id === product.id)) { selected.push(product); reasons.set(product.id, reason); } };
  const sort = list => [...list].sort((a, b) => Number(observed.has(a.id)) - Number(observed.has(b.id)) || Number(a.id.slice(1)) - Number(b.id.slice(1)));
  if (customized && leading.length) {
    for (const product of sort(available.filter(product => product.category === leading[0].category)).slice(0, 3)) choose(product, `Deine bisherigen Produktfunde liegen besonders in ${leading[0].category}.`);
    if (leading[1]) for (const product of sort(available.filter(product => product.category === leading[1].category)).slice(0, 2)) choose(product, `Weitere Signale aus ${leading[1].category}.`);
    const last = [...facts.events].reverse().find(event => ['cart', 'detail', 'favorite'].includes(event.type));
    choose(last && companionFor(last.productId), 'Eine mögliche Ergänzung zu einem angesehenen oder ausgewählten Produkt.');
  } else if (missionFocus.length) {
    for (const category of missionFocus) for (const product of sort(available.filter(product => product.category === category)).slice(0, 2)) choose(product, `Ein Vorschlag für deine zufällige Mission „${mission.title}“.`);
  }
  // Reserve room for discoveries across categories; no signal is invented for these.
  const exploration = categories.filter(category => !customized || !leading.some(item => item.category === category));
  for (const category of [...exploration, ...categories]) {
    if (selected.length >= 8) break;
    choose(sort(available.filter(product => product.category === category)).find(product => !selected.some(item => item.id === product.id)), 'Neue Entdeckung aus dem Sortiment, kein abgeleitetes Interesse.');
  }
  for (const product of sort(available)) { if (selected.length >= 8) break; choose(product, 'Eine weitere Entdeckung aus dem Sortiment.'); }
  const names = ids => ids.map(id => products.find(product => product.id === id)?.name).filter(Boolean).slice(0, 3).join(', ');
  const focus = leading.slice(0, 2).map(item => item.category).join(' und ');
  let summary = focus ? `Deine erfassten Produktaktionen und Angaben zeigen Schwerpunkte bei ${focus}.` : 'Bisher gibt es keine ausreichenden erfassten Signale für einen Interessenschwerpunkt.';
  if (facts.deliberatePurchases.length) summary += ` Bewusst bestellt hast du ${names(facts.deliberatePurchases.map(item => item.productId))}.`;
  else if (facts.deliberateCart.length) summary += ` Bewusst im Warenkorb liegen ${names(facts.deliberateCart)}.`;
  if (mission) summary += ` Deine Auswahl gehört zur zufällig zugeteilten Aufgabe „${mission.title}“.`;
  const persuasion = persuasionSummary(session);
  const reflectionQuestions = reflectionSignals(persuasion).slice(0, 3).map(signal => ({ signal, question: preparedQuestion(signal) }));
  const adProduct = selected[0];
  return { mode: 'local', model: 'Lokale Regeln', generatedAt: null, eventCount: facts.events.length,
    summary, uncertainty: `${mission ? 'Die Aufgabe kann deine Auswahl erklären. ' : ''}${session.preferences?.goal === 'gift' ? 'Ein Geschenk muss keine eigene Vorliebe sein. ' : ''}Das sind vorläufige Vermutungen über Produktinteressen. Die beobachtete Reihenfolge beweist keine Werbewirkung.`,
    evidenceProductIds: evidence.slice(0, 12), recommendations: selected.slice(0, 8).map(product => ({ productId: product.id, reason: reasons.get(product.id) })),
    ad: adProduct ? preparedAd(adProduct) : null, reflectionQuestions, personalized: customized && leading.length > 0, missionContext: customized && missionFocus.length > 0 };
}
