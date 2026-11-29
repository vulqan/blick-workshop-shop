import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { missions, missionFor } from '../missions.js';
import { joinRound, personalReport } from '../workshop.js';
import { WorkshopStore } from '../storage.js';
import { recommendationInput, buildLocalAnalysis } from '../ai.js';

test('Missionen bleiben für denselben anonymen Start und dieselbe Runde stabil', () => {
  const seed = randomUUID(), round = randomUUID();
  const first = missionFor(round, seed);
  assert(missions.includes(first));
  assert.deepEqual(missionFor(round, seed), first);
  assert.equal(missions.length, 6);
  assert.equal(new Set(missions.map(mission => mission.id)).size, missions.length);
  assert(missions.every(mission => mission.title && mission.task && mission.attention.includes('Budget')));
});
test('Die angezeigte Mission wird übernommen, ein mitgeschickter Missionswunsch wird ignoriert', () => {
  const round = { id: randomUUID(), name: 'Missionsrunde', open: true, ownBudget: true, budgetMode: 'soft' };
  const preview = missionFor(round.id, randomUUID());
  const session = joinRound(round, { alias: 'Aufgabenfuchs', budget: 10000, informed: true, mission: { title: 'Manipulierter Text' } }, preview);
  assert.deepEqual(session.participant.mission, preview);
  assert.notEqual(session.participant.mission, preview);
  assert.equal(personalReport(session).participant.mission.id, preview.id);
  const input = recommendationInput(session);
  assert.deepEqual(input.assignedMission, { title: preview.title, task: preview.task });
  assert.deepEqual(input.statedInterests, []);
  assert.deepEqual(buildLocalAnalysis(session).evidenceProductIds, []);
  assert(!JSON.stringify(input).includes('Aufgabenfuchs'));
});
test('Mission bleibt im flüchtigen Abschlussbericht und verschwindet beim Löschen der Runde', () => {
  const store = new WorkshopStore();
  const round = store.activeRound();
  const session = joinRound(round, { alias: 'Rundenfuchs', budget: 10000, informed: true });
  const report = personalReport(session);
  store.archive(report, randomUUID());
  assert.deepEqual(store.completedReports(round.id)[0].participant.mission, session.participant.mission);
  store.deleteRound(round.id);
  assert.equal(store.completedReports(round.id).length, 0);
  store.close();
});
