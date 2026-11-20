import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { defaultSettings } from './experiment.js';

export class WorkshopStore {
  constructor(filename = process.env.DATABASE_PATH || './data/blick.sqlite') {
    if (filename !== ':memory:') mkdirSync(path.dirname(path.resolve(filename)), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(filename);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;
      CREATE TABLE IF NOT EXISTS rounds (id TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS participants (session_id TEXT PRIMARY KEY, public_id TEXT UNIQUE NOT NULL, round_id TEXT NOT NULL REFERENCES rounds(id), data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS participants_round ON participants(round_id);
      CREATE TABLE IF NOT EXISTS config (key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
    if (!this.rounds().length) this.createRound({ name: 'Workshop', budget: 10000, budgetMode: 'soft', ownBudget: true });
  }
  rounds() { return this.db.prepare('SELECT data FROM rounds ORDER BY rowid DESC').all().map(row => JSON.parse(row.data)); }
  round(id) { if (!id) return null; const row = this.db.prepare('SELECT data FROM rounds WHERE id = ?').get(id); return row ? JSON.parse(row.data) : null; }
  activeRound() { return this.round(this.db.prepare("SELECT value FROM config WHERE key = 'activeRound'").get()?.value); }
  createRound(options) {
    const round = { id: randomUUID(), createdAt: new Date().toISOString(), open: true, settings: defaultSettings(), ...options };
    this.db.prepare('INSERT INTO rounds (id, data) VALUES (?, ?)').run(round.id, JSON.stringify(round));
    this.db.prepare("INSERT INTO config (key, value) VALUES ('activeRound', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(round.id);
    return round;
  }
  saveRound(round) { this.db.prepare('UPDATE rounds SET data = ? WHERE id = ?').run(JSON.stringify(round), round.id); }
  insert(session) {
    this.db.prepare('INSERT INTO participants (session_id, public_id, round_id, data) VALUES (?, ?, ?, ?)').run(session.id, session.participant.id, session.participant.roundId, JSON.stringify(session));
  }
  save(session) {
    // UPDATE only: delayed callbacks cannot resurrect a deleted participation.
    if (session.participant) this.db.prepare('UPDATE participants SET data = ? WHERE session_id = ?').run(JSON.stringify(session), session.id);
  }
  sessions() { return this.db.prepare('SELECT data FROM participants').all().map(row => JSON.parse(row.data)); }
  delete(publicId) { this.db.prepare('DELETE FROM participants WHERE public_id = ?').run(publicId); this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); }
  deleteRound(roundId) { this.db.prepare('DELETE FROM participants WHERE round_id = ?').run(roundId); this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); }
  close() { this.db.close(); }
}
