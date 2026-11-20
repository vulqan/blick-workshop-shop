import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export function adminAuth(password) {
  const salt = randomBytes(16);
  const expected = password ? scryptSync(password, salt, 32) : null;
  const sessions = new Map();
  // One global bounded limiter avoids trusting forged proxy IP headers.
  let failures = 0;
  let windowEnds = Date.now() + 60000;
  return {
    configured: Boolean(expected),
    login(value) {
      if (Date.now() > windowEnds) { failures = 0; windowEnds = Date.now() + 60000; }
      if (failures >= 10) throw Object.assign(new Error('Zu viele Anmeldeversuche. Bitte warte eine Minute.'), { status: 429 });
      failures += 1;
      if (!expected || typeof value !== 'string' || value.length > 256 || !timingSafeEqual(scryptSync(value, salt, 32), expected)) throw Object.assign(new Error('Anmeldung fehlgeschlagen.'), { status: 401 });
      const token = randomBytes(32).toString('hex');
      sessions.set(token, Date.now() + 8 * 60 * 60 * 1000);
      return token;
    },
    check(token) {
      const expires = sessions.get(token);
      if (!expires || expires < Date.now()) { sessions.delete(token); return false; }
      return true;
    },
    logout(token) { sessions.delete(token); },
    clean() { for (const [token, expires] of sessions) if (expires < Date.now()) sessions.delete(token); }
  };
}
