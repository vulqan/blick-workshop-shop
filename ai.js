// Compatibility facade: participation routes contain no external model call.
// Only the separately authenticated catalogue preparation uses the OpenAI API.
import { buildLocalAnalysis, localFacts } from './local-analysis.js';
export { buildLocalAnalysis } from './local-analysis.js';
export const aiConfigured = false;
export const aiModel = 'Lokale Regeln';
export function onAnalysisChange() {}
export function cancelAnalysis(session) { session.analysis = null; session.aiError = null; session.aiErrorCode = null; }
export function scheduleAnalysis(session) {
  session.settings.ai = false; session.aiConsent = false;
  session.analysis = buildLocalAnalysis(session); session.aiError = null; session.aiErrorCode = null;
}
export async function finishAnalysis(session) { scheduleAnalysis(session); }
export function aiStatus() { return { mode: 'local', configured: false, model: aiModel, status: 'local', error: null, canRefresh: false, externalSessionAnalysis: false }; }
// Pure local snapshot used by tests and diagnostics; never passed to a network request.
export function recommendationInput(session) {
  const facts = localFacts(session);
  const counts = new Map();
  for (const event of facts.events) { const key = `${event.productId}:${event.type}`; const item = counts.get(key) || { productId: event.productId, category: event.category, action: event.type, count: 0 }; item.count += 1; counts.set(key, item); }
  return { interactions: [...counts.values()], assignedMission: session.participant?.mission ? { title: session.participant.mission.title, task: session.participant.mission.task } : null,
    statedInterests: facts.statedInterests, shoppingGoal: ({self:'Für mich selbst',gift:'Ein Geschenk suchen',explore:'Einfach entdecken'})[session.preferences?.goal] || 'Einfach entdecken',
    favorites: facts.favorites, deliberateCart: facts.deliberateCart, deliberatePurchases: facts.deliberatePurchases };
}
export function interactionSummary(session) { return recommendationInput(session).interactions; }
