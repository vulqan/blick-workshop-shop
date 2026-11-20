import { mkdirSync, writeFileSync } from 'node:fs';
import { extraProducts } from '../catalog-extra.js';
const shapes = {
  microphone: '<rect x="215" y="100" width="90" height="180" rx="45"/><path d="M190 205v40q0 70 70 70t70-70v-40M260 315v75M210 390h100"/><path d="M235 135h50m-50 30h50m-50 30h50" class="detail"/>',
  charger: '<ellipse cx="260" cy="275" rx="135" ry="55"/><path d="M125 275v15q135 80 270 0v-15M395 280h40q20 0 20 25v55"/><path d="m265 230-24 45h35l-22 42" class="detail"/>',
  reader: '<rect x="165" y="90" width="190" height="310" rx="16"/><rect x="185" y="115" width="150" height="235" class="paper"/><path d="M205 165h110m-110 25h110m-110 25h90m-90 25h110m-110 25h100m-100 25h60" class="detail"/><circle cx="260" cy="375" r="8" class="paper"/>',
  'cable-case': '<rect x="130" y="170" width="260" height="180" rx="35"/><path d="M130 220h260M190 220v-12h25v12" class="detail"/><path d="M210 285q0-60 50-10t55-15" class="detail"/>',
  tshirt: '<path d="m205 115-80 55 50 70 25-20v165h160V220l25 20 50-70-80-55q-55 45-95 0Z"/><path d="M230 130q30 30 60 0M215 355h130" class="detail"/>',
  jacket: '<path d="m215 100-70 55-35 205 65 10 25-150v180h140V220l25 150 65-10-35-205-70-55-55 25Z"/><path d="M270 125v270m-55-110h35m40 0h35m-90-185 35 50 35-50" class="detail"/>',
  joggers: '<path d="M170 100h190l-15 300h-85l-5-195-20 195h-85Z"/><path d="M170 130h185m-100 0-8 60m18-60 12 60m-85-40-15 50m150-50 10 50" class="detail"/>',
  scarf: '<path d="M170 100h100v275H170Zm100 0h90v185h-90Z"/><path d="M180 120h75m-75 30h75m-75 30h75m-75 30h75m-75 30h75m-75 30h75m-75 30h75m-75 30h75m-65 45v30m25-30v30m25-30v30m25-120v30m25-30v30m25-30v30" class="detail"/>',
  dumbbells: '<g transform="rotate(-18 260 250)"><rect x="115" y="210" width="290" height="45" rx="9"/><rect x="115" y="160" width="55" height="145" rx="14"/><rect x="350" y="160" width="55" height="145" rx="14"/></g><path d="M165 365h180" class="detail"/>',
  roller: '<path d="M150 165h220v175H150Z"/><ellipse cx="150" cy="252" rx="45" ry="88"/><ellipse cx="370" cy="252" rx="45" ry="88"/><path d="M195 180v145m45-145v145m45-145v145m45-145v145" class="detail"/>',
  basketball: '<circle cx="260" cy="250" r="140"/><path d="M120 250h280M260 110v280M170 140q175 110 0 220M350 140q-175 110 0 220" class="detail"/>',
  'sport-shirt': '<path d="m210 115-85 55 40 75 35-25v165h130V220l35 25 40-75-85-55q-55 40-110 0Z"/><path d="m210 160 30 185m80-185-30 185m-65-195q40 25 80 0" class="detail"/>',
  'gaming-mouse': '<path d="M170 280V210q0-100 90-100t90 100v70q0 100-90 100t-90-100Z"/><path d="M260 110v145m-90 0h180" class="detail"/><rect x="247" y="160" width="26" height="55" rx="13" class="paper"/>',
  'controller-dock': '<path d="m145 290 230-5 30 75H115Z"/><path d="M165 150q20-30 50-10h90q30-20 50 10l35 120q5 40-30 20l-45-40H205l-45 40q-35 20-30-20Z"/><path d="M185 175v50m-25-25h50" class="detail"/><circle cx="325" cy="185" r="8" class="paper"/><circle cx="345" cy="210" r="8" class="paper"/>',
  'gaming-chair': '<path d="m205 80 110 0 30 70-15 130H190l-15-130Z"/><path d="M180 280h160l15 45H165Z"/><path d="M150 200v110m220-110v110M260 325v65m-80 20 80-20 80 20m-80-20v30"/><path d="m215 145 45 35 45-35m-80 100h70" class="detail"/>',
  webcam: '<rect x="110" y="145" width="300" height="140" rx="35"/><circle cx="260" cy="215" r="48" class="paper"/><circle cx="260" cy="215" r="22"/><path d="M200 290v45h120v-45m-160 65h200"/><circle cx="365" cy="215" r="8" class="paper"/>',
  mirror: '<ellipse cx="260" cy="210" rx="115" ry="130"/><ellipse cx="260" cy="210" rx="95" ry="110" class="paper"/><path d="M260 340v55m-75 5h150m-105-260-30 60m55-60-50 100" class="detail"/>',
  'lip-balm': '<rect x="170" y="160" width="60" height="220" rx="9"/><rect x="285" y="190" width="60" height="190" rx="9"/><path d="M170 245h60m55 30h60" class="detail"/><path d="M180 160v-30q20-35 40 0v30" class="paper"/>',
  cleanser: '<rect x="175" y="175" width="170" height="225" rx="24"/><path d="M230 175v-45h60v45m-30-45V95h85v25h-65"/><rect x="195" y="230" width="130" height="105" class="paper"/><path d="M220 265h80m-65 35h50" class="detail"/>',
  hairbrush: '<ellipse cx="260" cy="180" rx="85" ry="105"/><path d="M235 280v125h50V280"/><path d="M220 125v105m25-125v150m25-150v150m25-130v105m-90-90h110m-110 25h110m-110 25h110m-100 25h90" class="detail"/>',
  watercolor: '<rect x="100" y="155" width="320" height="200" rx="12"/><rect x="110" y="90" width="300" height="65" rx="10" class="paper"/>'+Array.from({length:12},(_,i)=>`<rect x="${125+i%6*48}" y="${180+Math.floor(i/6)*78}" width="32" height="54" rx="8" fill="${['#355a50','#bf765a','#d7b15c','#6a8493','#7b6a59','#c58f91'][i%6]}"/>`).join(''),
  clay: '<path d="m130 205 90-70 170 65v135l-105 55-155-60Z"/><path d="m130 205 155 65 105-70M285 270v120" class="detail"/><path d="M160 300q40-45 85 10m70 0 40-20" class="detail"/>',
  scissors: '<circle cx="180" cy="330" r="50"/><circle cx="335" cy="330" r="50"/><path d="m210 300 130-200-60 195m25 5L175 100l60 195" class="paper"/><circle cx="258" cy="258" r="12"/>',
  easel: '<path d="m150 410 80-310h60l80 310m-110-90v90"/><rect x="155" y="130" width="210" height="175" class="paper"/><path d="m175 275 55-80 55 55 35-35 25 60m-215 35h260" class="detail"/>',
  candle: '<path d="M155 190h210v195H155Z"/><ellipse cx="260" cy="190" rx="105" ry="30" class="paper"/><path d="M260 185v-30m0-10q-35-35 0-70 35 35 0 70Z"/><rect x="190" y="250" width="140" height="80" class="paper"/>',
  cushion: '<path d="M130 115q130 25 260 0-25 130 0 260-130-25-260 0 25-130 0-260Z"/><path d="M155 140q105 20 210 0-20 105 0 210-105-20-210 0 20-105 0-210Z" class="detail"/>',
  clock: '<circle cx="260" cy="250" r="145"/><circle cx="260" cy="250" r="125" class="paper"/><path d="M260 250v-75m0 75 65 35M260 135v15m0 200v15M145 250h15m200 0h15" class="detail"/><circle cx="260" cy="250" r="8"/>',
  basket: '<path d="m125 195 35 185h200l35-185Z"/><ellipse cx="260" cy="195" rx="135" ry="35" class="paper"/><path d="M180 180v-30q0-100 160 0v30M165 240h190m-185 40h175m-167 40h155m-130-105 15 145m42-145v145m55-145-15 145" class="detail"/>',
  bowls: '<path d="M100 230h240q-20 125-120 125T100 230Z"/><ellipse cx="220" cy="230" rx="120" ry="30" class="paper"/><path d="M260 190h170q-15 90-85 90t-85-90Z"/><ellipse cx="345" cy="190" rx="85" ry="22" class="paper"/>',
  bookends: '<path d="M125 140h30v220h90v25H125Zm270 0h-30v220h-90v25h120Z"/><path d="m185 145 45-10 35 205-45 10Z" class="paper"/><path d="M280 130h45v215h-45Z"/><path d="M290 160h25m-25 20h25" class="detail"/>',
  headlamp: '<ellipse cx="260" cy="230" rx="170" ry="80" class="paper"/><path d="M90 230v45q170 135 340 0v-45"/><rect x="175" y="180" width="170" height="130" rx="25"/><circle cx="260" cy="245" r="45" class="paper"/>',
  'camp-chair': '<path d="m155 100 210 0-20 175H175Z"/><path d="M140 275h240l-20 45H160Z"/><path d="m150 190 225 220m-5-220L145 410M140 220h60m120 0h60"/>',
  'dry-bag': '<path d="M180 100h160l30 260q-110 65-220 0Z"/><path d="M165 125h190v40H165Z"/><path d="M230 125v30h60v-30" class="paper"/><path d="m250 230-25 60h70l-25-60Z" class="detail"/>',
  cutlery: '<path d="M155 100v110m25-110v110m25-110v110m-50-40q25 70 50 0m-25 65v165m105-295q-45 0-30 110 30 50 60 0 15-110-30-110Zm0 150v140m85-290v290m0-290q50 90 0 170" class="detail"/>',
  'sleeping-bag': '<path d="M170 175q0-100 90-100t90 100v205q-90 35-180 0Z"/><ellipse cx="260" cy="165" rx="60" ry="55" class="paper"/><path d="M195 250h130m-130 50h130m-130 50h130m-140-145v165" class="detail"/>',
  compass: '<circle cx="260" cy="260" r="130"/><circle cx="260" cy="260" r="110" class="paper"/><path d="M230 130v-40h60v40m-30 40-35 90 35 90 35-90Z"/><path d="M260 170v180m-90-90h20m140 0h20" class="detail"/>',
  tuner: '<path d="m245 270-25 100h65l-15-100Z"/><rect x="145" y="105" width="230" height="175" rx="25"/><rect x="170" y="130" width="180" height="110" class="paper"/><path d="m210 190 35-35h40m-40 0v65m-35-30h70" class="detail"/>',
  cajon: '<path d="m155 120 165-25 55 50v240l-170 25-50-45Z"/><path d="m155 120 50 50 170-25M205 170v240" class="detail"/><circle cx="290" cy="285" r="48" class="paper"/>',
  metronome: '<path d="m215 100 90 0 75 290H140Z"/><rect x="205" y="145" width="110" height="100" class="paper"/><path d="M220 225l80-55M210 320h100" class="detail"/><circle cx="260" cy="275" r="12" class="paper"/>',
  strings: '<rect x="145" y="125" width="230" height="260" rx="10"/><circle cx="260" cy="255" r="80" class="paper"/><circle cx="260" cy="255" r="65" class="detail"/><circle cx="260" cy="255" r="50" class="detail"/><path d="M185 155h150m-120 205h90" class="detail"/>',
  'guitar-stand': '<path d="M260 100v220m-90 80 90-80 90 80m-90-80v90m-75-180 25 65h100l25-65M240 100h40" class="detail"/>',
  shakers: '<g transform="rotate(-20 260 250)"><ellipse cx="190" cy="200" rx="65" ry="90"/><ellipse cx="335" cy="285" rx="65" ry="90"/><path d="M125 200h130m15 85h130" class="detail"/></g>'
};
const tones = { Technik: '#557b70', Mode: '#9b7963', Sport: '#6c8263', Gaming: '#55727c', Beauty: '#a77878', Kreativität: '#b39059', Zuhause: '#8e8a70', Outdoor: '#6f8060', Musik: '#a88258' };
mkdirSync(new URL('../public/images/catalog/', import.meta.url), { recursive: true });
for (const [category, name, , , key] of extraProducts) {
  if (!shapes[key]) throw new Error(`Missing artwork: ${key}`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 520" role="img"><title>${name} – Produktillustration</title><rect width="520" height="520" fill="#f0f2ed"/><ellipse cx="260" cy="435" rx="145" ry="12" fill="#dce1d8"/><g fill="${tones[category]}" stroke="#293d35" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"><style>.paper{fill:#fafbf7}.detail{fill:none;stroke:#293d35;stroke-width:5}</style>${shapes[key]}</g></svg>`;
  writeFileSync(new URL(`../public/images/catalog/${key}.svg`, import.meta.url), svg);
}
console.log(`${extraProducts.length} original product illustrations generated.`);
