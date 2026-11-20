import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

// Der Testprozess verwendet ausschließlich lokale Antworten, auch wenn außen ein Schlüssel gesetzt ist.
process.env.OPENAI_API_KEY = 'local-test-placeholder';
let responder;
globalThis.fetch = (...args) => responder(...args);
const { scheduleAnalysis, cancelAnalysis, aiStatus } = await import('../ai.js');
const { createSession } = await import('../experiment.js');
function sessionWithSignals() {
  const session = createSession();
  session.settings.ai = true;
  session.events = [{ productId: 'p13', type: 'detail', category: 'Gaming' }];
  return session;
}
function response() {
  return {
    ok: true,
    json: async () => ({
      status: 'completed',
      output: [{ content: [{ type: 'output_text', text: JSON.stringify({
        summary: 'Gaming könnte dich interessieren.', uncertainty: 'Bisher gibt es wenige Signale.',
        evidenceProductIds: ['p13'],
        recommendations: ['p14', 'p15', 'p16', 'p31'].map(productId => ({ productId, reason: 'Eine mögliche Ergänzung.' })),
        ad: { productId: 'p14', headline: 'Key Play', body: 'Für dein Setup.', persuasiveHeadline: 'Dein neuer Fund', persuasiveBody: 'Entdecke Key Play.' }
      }) }] }]
    })
  };
}
async function until(condition) {
  const deadline = Date.now() + 3000;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('Zeitlimit bei der KI-Zustandsprüfung');
    await delay(20);
  }
}
test('Veraltete KI-Antworten stellen ein gelöschtes Profil nicht wieder her', async () => {
  const session = sessionWithSignals();
  let complete;
  responder = () => new Promise(resolve => { complete = resolve; });
  scheduleAnalysis(session);
  assert.equal(aiStatus(session).status, 'pending');
  await until(() => Boolean(complete));
  assert.equal(aiStatus(session).status, 'processing');
  cancelAnalysis(session);
  session.events = [];
  session.settings.ai = false;
  complete(response());
  await delay(20);
  assert.equal(session.analysis, null);
  assert.equal(session.aiError, null);
  assert.equal(aiStatus(session).status, 'disabled');
});
test('Eine abgeschlossene Analyse wird bereitgestellt und beim Abschalten verworfen', async () => {
  const session = sessionWithSignals();
  responder = async () => response();
  scheduleAnalysis(session);
  await until(() => aiStatus(session).status === 'ready');
  assert.equal(session.analysis.eventCount, 1);
  assert.equal(session.analysis.recommendations.length, 4);
  cancelAnalysis(session);
  session.settings.ai = false;
  assert.equal(session.analysis, null);
  assert.equal(aiStatus(session).status, 'disabled');
});
