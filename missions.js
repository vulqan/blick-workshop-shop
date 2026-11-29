import { createHmac, randomBytes } from 'node:crypto';

const assignmentSecret = randomBytes(32);
export const missions = Object.freeze([
  { id: 'free-afternoon', title: 'Dein perfekter freier Nachmittag', task: 'Stelle einen freien Nachmittag für dich zusammen. Kaufe zwei oder drei Dinge, mit denen du ihn gern verbringen würdest.' },
  { id: 'small-getaway', title: 'Ein kleiner Ausflug', task: 'Du bist einen Tag unterwegs. Suche zwei oder drei praktische Begleiter aus, die du dafür wirklich gebrauchen kannst.' },
  { id: 'gift-and-self', title: 'Eine kleine Freude', task: 'Finde ein Geschenk für eine Person deiner Wahl und eine Kleinigkeit für dich. Entscheide selbst, was zu euch passt.' },
  { id: 'cozy-evening', title: 'Ein gemütlicher Abend', task: 'Plane einen entspannten Abend zu Hause. Wähle zwei oder drei Dinge, die ihn für dich schöner machen würden.' },
  { id: 'try-something', title: 'Etwas Neues ausprobieren', task: 'Wähle eine Freizeitbeschäftigung, die du ausprobieren möchtest. Kaufe ein kleines Starter-Set aus zwei oder drei passenden Artikeln.' },
  { id: 'everyday-upgrade', title: 'Dein Alltag, ein bisschen besser', task: 'Überlege, was dir im Alltag fehlt. Wähle zwei oder drei Produkte, die dir dabei tatsächlich helfen könnten.' }
].map(mission => Object.freeze({ ...mission, attention: 'Bleib in deinem Budget. Achte beim Stöbern darauf, ob Werbung, Zeitdruck oder andere Shop-Signale deine Auswahl verändern.' })));

// A random session seed gives a stable preview without allocating an anonymous profile.
// The assignment changes only for a new participation/round or a server restart.
export function missionFor(roundId, seed) {
  const digest = createHmac('sha256', assignmentSecret).update(JSON.stringify([roundId, seed])).digest();
  return missions[digest.readUInt32BE(0) % missions.length];
}
