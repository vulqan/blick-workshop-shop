import { randomUUID } from 'node:crypto';
import { defaultSettings } from './experiment.js';

// Deliberately memory-only. No database, file writes or external storage.
export const inactivityLimit = 30 * 60 * 1000;
export const participationLimit = 2 * 60 * 60 * 1000;
export class WorkshopStore {
  constructor() {
    this.participants = new Map();
    this.completed = new Map();
    this.roundData = new Map();
    this.activeId = null;
    this.createRound({ name: 'Workshop', budget: 10000, budgetMode: 'soft', ownBudget: true });
  }
  rounds() { return [...this.roundData.values()].reverse(); }
  round(id) { return this.roundData.get(id) || null; }
  activeRound() { return this.round(this.activeId); }
  createRound(options) {
    const round = { id: randomUUID(), createdAt: new Date().toISOString(), open: true, settings: defaultSettings(), ...options };
    this.roundData.set(round.id, round); this.activeId = round.id;
    return round;
  }
  saveRound(round) { if (this.roundData.has(round.id)) this.roundData.set(round.id, round); }
  insert(session) { this.participants.set(session.id, session); }
  save(session) {
    // Existing entries only: delayed callbacks cannot resurrect erased sessions.
    if (this.participants.has(session.id)) this.participants.set(session.id, session);
  }
  sessions() { return [...this.participants.values()]; }
  completedReports(roundId) { return [...this.completed.values()].filter(item => item.report.participant.roundId === roundId).map(item => item.report); }
  archive(report, eraseToken) {
    const snapshot = structuredClone(report);
    snapshot.events = []; snapshot.observations = []; snapshot.rawDeleted = true;
    this.completed.set(report.participant.id, { report: snapshot, eraseToken });
  }
  eraseCompleted(token) {
    if (!token) return;
    for (const [id, item] of this.completed) if (item.eraseToken === token) this.completed.delete(id);
  }
  delete(publicId) {
    this.completed.delete(publicId);
    for (const [id, session] of this.participants) if (session.participant.id === publicId) this.participants.delete(id);
  }
  deleteRound(roundId) {
    for (const [id, item] of this.completed) if (item.report.participant.roundId === roundId) this.completed.delete(id);
    for (const [id, session] of this.participants) if (session.participant.roundId === roundId) this.participants.delete(id);
  }
  expired(now = Date.now()) {
    return this.sessions().filter(session => now - session.touchedAt >= inactivityLimit || now - session.createdAt >= participationLimit);
  }
  close() { this.completed.clear(); this.participants.clear(); this.roundData.clear(); }
}
