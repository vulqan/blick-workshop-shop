import { missionFor } from './missions.js';
import { persuasionSummary } from './signals.js';
import { aiConfigured } from './ai.js';
import { randomUUID } from 'node:crypto';
import { products, categories } from './catalog.js';
import { createSession, profile, cartTotals, patternFor } from './experiment.js';

const failure = (message, status = 400) => Object.assign(new Error(message), { status });
export function roundOptions(body) {
  if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 80) throw failure('Bitte gib einen Rundennamen mit höchstens 80 Zeichen ein.');
  if (!Number.isSafeInteger(body.budget) || body.budget < 100 || body.budget > 1000000) throw failure('Das Budget muss zwischen 1 und 10.000 Euro liegen.');
  if (!['soft', 'hard'].includes(body.budgetMode) || typeof body.ownBudget !== 'boolean') throw failure('Ungültige Budgeteinstellung.');
  return { name: body.name.trim(), budget: body.budget, budgetMode: body.budgetMode, ownBudget: body.ownBudget };
}
export function joinRound(round, body, assignedMission) {
  if (!round?.open) throw failure('Die Teilnahme ist gerade geschlossen.', 409);
  if (typeof body.alias !== 'string' || !/^[\p{L}\p{N} _.-]{2,32}$/u.test(body.alias.trim())) throw failure('Bitte verwende 2–32 Zeichen für deinen Spitznamen (Buchstaben, Zahlen, Leerzeichen, Punkt, Bindestrich).');
  if (body.informed !== true) throw failure('Bitte lies die Hinweise zur Teilnahme.');
  const budget = round.ownBudget ? body.budget : round.budget;
  if (!Number.isSafeInteger(budget) || budget < 100 || budget > 1000000) throw failure('Bitte wähle ein Budget zwischen 1 und 10.000 Euro.');
  const session = createSession();
  if (body.interests !== undefined && (!Array.isArray(body.interests) || body.interests.length > categories.length || body.interests.some(category => !categories.includes(category)))) throw failure('Ungültige Interessen.');
  if (body.goal !== undefined && !['self', 'gift', 'explore'].includes(body.goal)) throw failure('Ungültiges Einkaufsziel.');
  session.preferences = { interests: [...new Set(body.interests || [])], goal: body.goal || 'explore' };
  session.aiConsent = body.aiConsent === true;
  session.settings = { ...session.settings, ...round.settings, ai: aiConfigured && session.aiConsent };
  if (body.tracking === false) session.settings.tracking = false;
  session.participant = { id: randomUUID(), alias: body.alias.trim(), roundId: round.id, roundName: round.name, joinedAt: new Date().toISOString(), completedAt: null, budget, budgetMode: round.budgetMode, feedback: null, mission: { ...(assignedMission || missionFor(round.id, session.id)) } };
  session.telemetry = [];
  session.orders = [];
  return session;
}
export function ordersFor(session) { return session.orders || (session.lastOrder ? [session.lastOrder] : []); }
export function budgetStatus(session) {
  if (!session.participant) return null;
  const spent = ordersFor(session).reduce((sum, order) => sum + order.totals.total, 0);
  const cart = cartTotals(session).total;
  const { budget: limit, budgetMode: mode } = session.participant;
  return { limit, mode, spent, cart, remaining: limit - spent - cart, exceeded: spent + cart > limit, overspent: Math.max(0, spent - limit) };
}
export function recordTelemetry(session, body) {
  if (!session.settings.tracking || session.participant?.completedAt) return;
  const types = ['ad_view', 'ad_click', 'pattern_view', 'auto_add', 'auto_remove', 'pattern_hint', 'pattern_disable'];
  const product = products.find(product => product.id === body.productId);
  if (!product || !types.includes(body.type) || typeof body.id !== 'string' || !/^[a-f0-9-]{36}$/.test(body.id)) throw failure('Ungültiges Beobachtungsereignis.');
  if (body.type === 'pattern_view' && (!['countdown', 'scarcity', 'activity'].includes(body.pattern) || patternFor(session, product.id) !== body.pattern)) return;
  if (['pattern_hint', 'pattern_disable'].includes(body.type) && (!['countdown', 'scarcity', 'activity', 'sneak'].includes(body.pattern) || session.patternAssignments[product.id] !== body.pattern)) throw failure('Ungültiger Pattern-Hinweis.');
  if (body.type.startsWith('ad_') && !session.settings.ads) return;
  session.telemetry ||= [];
  if (session.telemetry.length >= 10000 || session.telemetry.some(item => item.id === body.id)) return;
  session.telemetry.push({ id: body.id, type: body.type, productId: product.id, productName: product.name, category: product.category, pattern: body.type.startsWith('pattern_') ? body.pattern : null, at: new Date().toISOString() });
}
export function personalReport(session) {
  const orders = ordersFor(session);
  const observations = session.telemetry || [];
  const count = type => observations.filter(event => event.type === type).length;
  const automaticTotal = orders.reduce((sum, order) => sum + order.items.filter(item => item.automatic).reduce((total, item) => total + item.price * item.quantity, 0), 0);
  const interests = profile(session);
  const views = session.events.filter(event => event.type === 'detail');
  return {
    participant: session.participant, settings: session.settings, budget: budgetStatus(session),
    actions: session.events.length, viewedProducts: [...new Set(views.map(event => event.productId))], favorites: session.favorites,
    profile: interests, orders, automaticTotal, persuasion: persuasionSummary(session),
    adViews: count('ad_view'), adClicks: count('ad_click'), autoAdded: count('auto_add'), autoRemoved: count('auto_remove'),
    patterns: Object.fromEntries(['countdown', 'scarcity', 'activity'].map(pattern => [pattern, observations.filter(event => event.type === 'pattern_view' && event.pattern === pattern).length])),
    categoryViews: Object.fromEntries(categories.map(category => [category, views.filter(event => event.category === category).length])),
    events: session.events, observations, analysis: session.analysis, aiError: session.aiError, preferences: session.preferences,
    explanation: interests[0]?.score ? `Die meisten Aktionspunkte entfallen auf ${interests[0].category}. Das ist eine Vermutung über Produktinteressen, keine Aussage über deine Persönlichkeit.` : 'Bisher liegen keine Produktaktionen für eine Interessenvermutung vor.',
    uncertainty: 'Klicks können Neugier, Geschenke oder Zufall bedeuten. Die Zahlen zeigen beobachtete Aktionen und belegen keine Wirkung von Werbung oder Verkaufstricks.'
  };
}
export function aggregateReports(sessions, completed = []) {
  const reports = [...sessions.map(personalReport), ...completed];
  const sum = key => reports.reduce((total, report) => total + report[key], 0);
  const spent = reports.reduce((total, report) => total + report.budget.spent, 0);
  const grouped = new Map();
  for (const report of reports) {
    const key = JSON.stringify([report.settings.personalization, report.settings.techniques]);
    const group = grouped.get(key) || { personalization: report.settings.personalization, techniques: report.settings.techniques, participants: 0, spent: 0, overspent: 0 };
    group.participants += 1;
    group.spent += report.budget.spent;
    group.overspent += Number(report.budget.overspent > 0);
    grouped.set(key, group);
  }
  return {
    participants: reports.length, completed: reports.filter(report => report.participant.completedAt).length,
    spent, averageSpent: reports.length ? Math.round(spent / reports.length) : 0,
    overspent: reports.filter(report => report.budget.overspent > 0).length,
    adViews: sum('adViews'), adClicks: sum('adClicks'), autoAdded: sum('autoAdded'), autoRemoved: sum('autoRemoved'), automaticTotal: sum('automaticTotal'),
    categories: categories.map(category => ({ category, views: reports.reduce((total, report) => total + (report.categoryViews?.[category] || 0), 0) })).sort((a, b) => b.views - a.views),
    groups: [...grouped.values()],
    note: 'Vergleich nach den aktuellen Einstellungen der Teilnahme. Einstellungen können während des Durchlaufs wechseln. Keine zufällige Gruppenzuteilung, kein Nachweis einer Ursache.'
  };
}
