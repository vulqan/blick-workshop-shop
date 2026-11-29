import { contentStatus, prepareCatalogContent } from './ad-content.js';
import { missionFor } from './missions.js';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { products, categories, collections, weights } from './catalog.js';
import { createSession, state, recordEvent, changeCart, cartItems, changeCartVariant, removeCartItem, setProductPattern, updateSettings, deleteProfile, checkout } from './experiment.js';
import { cancelAnalysis, scheduleAnalysis, finishAnalysis, onAnalysisChange } from './ai.js';
import { WorkshopStore } from './storage.js';
import { joinRound, roundOptions, budgetStatus, personalReport, aggregateReports, recordTelemetry } from './workshop.js';
import { adminAuth } from './auth.js';

const publicDir = path.resolve(fileURLToPath(new URL('./public/', import.meta.url)));
const production = process.env.NODE_ENV === 'production';
const publicOrigin = process.env.PUBLIC_ORIGIN?.replace(/\/$/, '');
if (production && (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 12 || !publicOrigin?.startsWith('https://'))) throw new Error('Für Hosting ADMIN_PASSWORD mit mindestens 12 Zeichen und PUBLIC_ORIGIN=https://deine-domain setzen.');
const store = new WorkshopStore();
const sessions = new Map(store.sessions().map(session => [session.id, session]));
const auth = adminAuth(process.env.ADMIN_PASSWORD);
onAnalysisChange(session => store.save(session));
const cookieValue = (req, key) => new RegExp(`(?:^|;\\s*)${key}=([a-f0-9-]+)`).exec(req.headers.cookie || '')?.[1];
const cookie = (name, value, seconds) => `${name}=${value}; HttpOnly; SameSite=Strict; Path=/${seconds === undefined ? '' : `; Max-Age=${seconds}`}${production ? '; Secure' : ''}`;
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
async function readBody(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) fail('JSON-Anfrage erwartet.', 415);
  let body = '';
  for await (const chunk of req) { body += chunk; if (Buffer.byteLength(body) > 16384) fail('Anfrage zu groß.', 413); }
  try { const value = JSON.parse(body || '{}'); if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(); return value; }
  catch { fail('Ungültige JSON-Anfrage.'); }
}
function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}
function roundPublic(round) {
  return round && { id: round.id, name: round.name, open: round.open, budget: round.budget, budgetMode: round.budgetMode, ownBudget: round.ownBudget };
}
function ownState(session) { return { ...state(session), budget: budgetStatus(session), workshop: roundPublic(store.activeRound()), participant: session.participant || null, mission: session.participant?.mission || missionFor(store.activeRound().id, session.id) }; }
function removeParticipation(session) { cancelAnalysis(session); store.delete(session.participant.id); sessions.delete(session.id); }
function expireParticipations() { for (const session of store.expired()) removeParticipation(session); }
function roundSessions(id) { return [...sessions.values()].filter(session => session.participant?.roundId === id); }
function adminData(roundId) {
  const round = store.round(roundId) || store.activeRound();
  const participants = roundSessions(round.id);
  const reports = [...participants.map(personalReport), ...store.completedReports(round.id)];
  return {
    rounds: store.rounds(), round, content: { ...contentStatus(), hasParticipationData: Boolean(sessions.size || store.completed.size) }, summary: aggregateReports(participants, store.completedReports(round.id)),
    participants: reports.map(report => { return { ...report.participant, actions: report.actions, spent: report.budget.spent, overspent: report.budget.overspent, topCategory: report.profile[0]?.score ? report.profile[0].category : null, adViews: report.adViews, adClicks: report.adClicks }; })
  };
}
const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/healthz') return json(res, 200, { ok: true });
    if (url.pathname.startsWith('/api/')) {
      expireParticipations();
      const origin = publicOrigin || `http://${req.headers.host}`;
      if (req.headers.origin && req.headers.origin !== origin) return json(res, 403, { error: 'Diese Anfrage stammt von einer anderen Website.' });
      if (url.pathname.startsWith('/api/admin/')) {
        const adminToken = cookieValue(req, 'blick_admin');
        if (req.method === 'GET' && url.pathname === '/api/admin/status') return json(res, 200, { configured: auth.configured, authenticated: auth.check(adminToken) });
        if (req.method === 'POST' && url.pathname === '/api/admin/login') {
          const body = await readBody(req);
          const token = auth.login(body.password);
          res.setHeader('Set-Cookie', cookie('blick_admin', token, 8 * 60 * 60));
          return json(res, 200, { authenticated: true });
        }
        if (!auth.check(adminToken)) return json(res, 401, { error: 'Bitte melde dich als Admin an.' });
        if (req.method === 'GET' && url.pathname === '/api/admin/overview') return json(res, 200, adminData(url.searchParams.get('round')));
        if (req.method === 'GET' && url.pathname === '/api/admin/participant') {
          const session = [...sessions.values()].find(item => item.participant?.id === url.searchParams.get('id'));
          const report = session ? personalReport(session) : store.completed.get(url.searchParams.get('id'))?.report;
          if (!report) fail('Teilnahme nicht gefunden.', 404);
          return json(res, 200, report);
        }
        if (req.method !== 'POST') fail('Endpunkt nicht gefunden.', 404);
        const body = await readBody(req);
        switch (url.pathname) {
          case '/api/admin/content/prepare':
            if (sessions.size || store.completed.size) fail('Beende und lösche zuerst alle Teilnahmen. Vorbereitet werden nur Katalogtexte, niemals Sitzungsdaten.', 409);
            await prepareCatalogContent(); break;
          case '/api/admin/logout': auth.logout(adminToken); res.setHeader('Set-Cookie', cookie('blick_admin', '', 0)); return json(res, 200, { authenticated: false });
          case '/api/admin/round/create': store.createRound(roundOptions(body)); break;
          case '/api/admin/round/update': {
            const round = store.round(body.roundId); if (!round) fail('Runde nicht gefunden.', 404);
            if (typeof body.open === 'boolean') round.open = body.open;
            if (body.settings && typeof body.settings === 'object') for (const key of Object.keys(round.settings)) if (typeof body.settings[key] === 'boolean' && key !== 'ai') round.settings[key] = body.settings[key];
            store.saveRound(round); break;
          }
          case '/api/admin/participant/settings': {
            const target = [...sessions.values()].find(item => item.participant?.id === body.id);
            if (!target) fail('Teilnahme nicht gefunden.', 404);
            if (target.finishing) fail('Die Abschlussauswertung läuft bereits.', 409);
            if (target.participant.completedAt) fail('Die Teilnahme ist abgeschlossen.', 409);
            const settings = { ...body.settings }; delete settings.ai;
            updateSettings(target, settings); store.save(target); break;
          }
          case '/api/admin/participant/delete': {
            const target = [...sessions.values()].find(item => item.participant?.id === body.id);
            if (target) removeParticipation(target);
            else if (store.completed.has(body.id)) store.delete(body.id);
            else fail('Teilnahme nicht gefunden.', 404);
            break;
          }
          case '/api/admin/round/delete-data': {
            const round = store.round(body.roundId); if (!round) fail('Runde nicht gefunden.', 404);
            if (body.confirmation !== round.name) fail('Gib den Rundennamen zur Bestätigung ein.');
            // Close entry before erasing data; a stale browser cannot silently recreate its profile.
            round.open = false; store.saveRound(round);
            for (const target of roundSessions(round.id)) { cancelAnalysis(target); sessions.delete(target.id); }
            store.deleteRound(round.id); break;
          }
          default: fail('Endpunkt nicht gefunden.', 404);
        }
        return json(res, 200, adminData(body.roundId));
      }
      if (req.method === 'GET' && url.pathname === '/api/catalog') return json(res, 200, { products, categories, collections });
      const sessionId = cookieValue(req, 'blick_session');
      let session = sessions.get(sessionId) || createSession();
      // Keep a valid anonymous session seed stable; still allocate no server-side profile.
      if (!sessions.has(sessionId) && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(sessionId || '')) session.id = sessionId;
      // Read-only anonymous requests do not allocate or persist sessions.
      res.setHeader('Set-Cookie', cookie('blick_session', session.id));
      session.touchedAt = Date.now();
      if (req.method === 'GET' && url.pathname === '/api/state') return json(res, 200, ownState(session));
      if (req.method === 'GET' && url.pathname === '/api/report') return json(res, 200, session.participant ? personalReport(session) : null);
      if (req.method !== 'POST') fail('Endpunkt nicht gefunden.', 404);
      const body = await readBody(req);
      if (url.pathname === '/api/participation/erase-completed') {
        store.eraseCompleted(cookieValue(req, 'blick_erasure'));
        res.setHeader('Set-Cookie', cookie('blick_erasure', '', 0));
        return json(res, 200, ownState(session));
      }
      if (url.pathname === '/api/participation/join') {
        if (contentStatus().preparing) fail('Werbetexte werden vor dem Workshop vorbereitet. Bitte gleich erneut starten.', 409);
        if (session.participant) fail('Beende oder lösche zuerst deine aktuelle Teilnahme.', 409);
        if (roundSessions(store.activeRound().id).length + store.completedReports(store.activeRound().id).length >= 500) fail('Diese Runde hat ihr Teilnahmelimit erreicht.', 409);
        session = joinRound(store.activeRound(), body, missionFor(store.activeRound().id, session.id));
        store.insert(session); sessions.set(session.id, session); scheduleAnalysis(session);
        res.setHeader('Set-Cookie', cookie('blick_session', session.id));
        return json(res, 200, ownState(session));
      }
      if (!session.participant) fail('Bitte starte zuerst eine Teilnahme.', 401);
      if (url.pathname === '/api/participation/delete' || url.pathname === '/api/reset') {
        removeParticipation(session);
        session = createSession(); res.setHeader('Set-Cookie', cookie('blick_session', session.id));
        return json(res, 200, ownState(session));
      }
      if (url.pathname === '/api/participation/finish') {
        if (session.finishing) fail('Die Abschlussauswertung läuft bereits.', 409);
        session.finishing = true;
        await finishAnalysis(session);
        if (!sessions.has(session.id)) fail('Die Teilnahme wurde bereits gelöscht.', 410);
        session.participant.completedAt = new Date().toISOString();
        const report = personalReport(session);
        const eraseToken = randomUUID();
        removeParticipation(session);
        store.archive(report, eraseToken);
        res.setHeader('Set-Cookie', [cookie('blick_session', '', 0), cookie('blick_erasure', eraseToken)]);
        return json(res, 200, { report, state: ownState(createSession()) });
      }
      if (session.finishing) fail('Die Abschlussauswertung läuft bereits.', 409);
      if (session.participant.completedAt) fail('Deine Teilnahme ist abgeschlossen. Du kannst deine Auswertung ansehen.', 409);
      const product = products.find(item => item.id === body.productId);
      const previousAutomatic = new Set(Object.keys(session.autoAdded));
      switch (url.pathname) {
        case '/api/event':
          if (!product || !Object.hasOwn(weights, body.type)) fail('Unbekanntes Produkt oder unbekannte Aktion.');
          recordEvent(session, body.type, product); break;
        case '/api/observe':
          if (!['ad_view', 'ad_click', 'pattern_view', 'pattern_hint'].includes(body.type)) fail('Ungültiges Beobachtungsereignis.');
          recordTelemetry(session, body); break;
        case '/api/favorite': {
          if (!product) fail('Unbekanntes Produkt.');
          const active = session.favorites.includes(product.id);
          session.favorites = active ? session.favorites.filter(id => id !== product.id) : [...session.favorites, product.id];
          if (!active) recordEvent(session, 'favorite', product); break;
        }
        case '/api/cart':
          if (!product || ![-1, 1].includes(body.delta)) fail('Ungültige Warenkorbaktion.');
          changeCart(session, product, body.delta, body.variantId); break;
        case '/api/cart/remove': {
          const items = cartItems(session).filter(item => body.lineId ? item.lineId === body.lineId : item.productId === product?.id);
          if (!items.length) fail('Warenkorbartikel nicht gefunden.');
          for (const item of items) removeCartItem(session, item.lineId); break;
        }
        case '/api/cart/automatic/remove':
          for (const lineId of Object.keys(session.autoAdded)) removeCartItem(session, lineId); break;
        case '/api/cart/variant':
          if (typeof body.lineId !== 'string' || typeof body.variantId !== 'string') fail('Ungültige Größenauswahl.');
          changeCartVariant(session, body.lineId, body.variantId); break;
        case '/api/pattern':
          if (!product || typeof body.enabled !== 'boolean') fail('Ungültige Pattern-Einstellung.');
          setProductPattern(session, product.id, body.enabled);
          if (!body.enabled) recordTelemetry(session, { id: randomUUID(), type: 'pattern_disable', productId: product.id, pattern: session.patternAssignments[product.id] });
          break;
        case '/api/settings': {
          const settings = { ...body };
          if (settings.ai === true) fail('Persönliche Auswertung läuft ausschließlich lokal. Externe Sitzungsanalyse ist deaktiviert.', 409);
          delete settings.ai;
          updateSettings(session, settings); break;
        }
        case '/api/ai/refresh': scheduleAnalysis(session, true); break;
        case '/api/profile':
          if (!Array.isArray(body.excluded) || body.excluded.some(category => !categories.includes(category))) fail('Ungültige Kategorien.');
          session.excluded = [...new Set(body.excluded)]; scheduleAnalysis(session); break;
        case '/api/uninterested': session.uninterested = body.value === true; scheduleAnalysis(session); break;
        case '/api/profile/delete': deleteProfile(session); session.telemetry = []; break;
        case '/api/checkout': {
          const error = checkout(session, body); if (error) return json(res, error.status, { error: error.error }); break;
        }
        default: fail('Endpunkt nicht gefunden.', 404);
      }

      if (['/api/cart', '/api/cart/remove', '/api/cart/automatic/remove', '/api/pattern', '/api/settings'].includes(url.pathname)) {
        for (const lineId of Object.keys(session.autoAdded)) if (!previousAutomatic.has(lineId)) recordTelemetry(session, { id: randomUUID(), type: 'auto_add', productId: lineId.split('@')[0] });
        for (const lineId of previousAutomatic) if (!session.autoAdded[lineId] && !session.cart[lineId]) recordTelemetry(session, { id: randomUUID(), type: 'auto_remove', productId: lineId.split('@')[0] });
      }
      if (['/api/favorite', '/api/cart', '/api/cart/remove', '/api/cart/automatic/remove', '/api/checkout', '/api/pattern', '/api/observe'].includes(url.pathname)) scheduleAnalysis(session);
      store.save(session);
      return json(res, 200, ownState(session));
    }
    if (!['GET', 'HEAD'].includes(req.method)) fail('Methode nicht erlaubt.', 405);
    const appRoute = ['/', '/admin', '/teilnehmen', '/auswertung', '/checkout', '/bestellung', '/kategorien'].includes(url.pathname) || /^\/produkt\/p\d+$/.test(url.pathname) || /^\/kategorie\/[a-z-]+$/.test(url.pathname);
    let requested;
    try { requested = appRoute ? '/index.html' : decodeURIComponent(url.pathname); } catch { fail('Ungültige Adresse.'); }
    const filename = path.resolve(publicDir, `.${requested}`);
    if (!filename.startsWith(`${publicDir}${path.sep}`)) fail('Zugriff verweigert.', 403);
    const data = await readFile(filename);
    const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8' };
    res.writeHead(200, { 'Content-Type': mime[path.extname(filename)] || 'application/octet-stream', 'Cache-Control': path.extname(filename) === '.html' ? 'no-cache' : 'public, max-age=300' });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch (error) {
    json(res, error.code === 'ENOENT' ? 404 : error.status || 500, { error: error.code === 'ENOENT' ? 'Datei nicht gefunden.' : error.status ? error.message : 'Die Anfrage konnte nicht verarbeitet werden.' });
  }
});
setInterval(() => { auth.clean(); expireParticipations(); }, 1000).unref();
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || (production ? '0.0.0.0' : '127.0.0.1');
server.on('error', error => { console.error(error.code === 'EADDRINUSE' ? `Port ${port} ist bereits belegt. Starte mit PORT=3001 npm start.` : `Server konnte nicht starten (${error.code}).`); process.exitCode = 1; });
server.listen(port, host, () => console.log(`BLICK Shop läuft auf http://${host}:${server.address().port}\nAdmin: /admin${auth.configured ? '' : ' (ADMIN_PASSWORD zum Anmelden setzen)'}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
  server.close(() => { for (const session of sessions.values()) cancelAnalysis(session); store.close(); process.exit(0); });
  server.closeIdleConnections();
});
