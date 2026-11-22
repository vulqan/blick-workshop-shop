import { extraProducts } from './catalog-extra.js';
const groups = [
  ['Technik', [
    ['Sound Over', 'Kabellose Kopfhörer', 79.90, 'photo-1505740420928-5e560c06d30e', 'Dein Sound. Dein Moment. Mit weichen Ohrpolstern und bis zu 30 Stunden Akkulaufzeit.'],
    ['Pocket Power', 'Powerbank · 10.000 mAh', 29.90, 'photo-1609091839311-d5365f9ff1c5', 'Neue Energie für unterwegs. Kompakt, leicht und mit zwei USB-Anschlüssen.'],
    ['Sound Cube', 'Bluetooth-Lautsprecher', 49.90, 'photo-1608043152269-423dbba4e7e1', 'Musik zum Mitnehmen. Spritzwassergeschützt und bereit für deinen nächsten Ausflug.'],
    ['Focus Light', 'Schreibtischleuchte', 34.90, 'photo-1507473885765-e6ed057f782c', 'Licht für deine Ideen. Drei Helligkeitsstufen und ein flexibel einstellbarer Arm.']
  ]],
  ['Mode', [
    ['Everyday Runner', 'Sneaker · Größe 36–45', 69.90, 'photo-1542291026-7eec264c27ff', 'Leichte Sneaker mit einer federnden Sohle für deinen Alltag.'],
    ['Off Day', 'Oversized Hoodie · XS–XL', 54.90, 'photo-1556821840-3a63f95609a7', 'Ein entspannter Schnitt, weicher Stoff und Platz zum Wohlfühlen.'],
    ['Easy Cap', 'Cap · Verstellbar', 19.90, 'photo-1588850561407-ed78c282e89b', 'Schlicht, bequem und mit verstellbarem Verschluss.'],
    ['Daily Carry', 'Rucksack · 20 Liter', 44.90, 'photo-1553062407-98eeb64c6a62', 'Alles dabei. Mit gepolsterten Trägern und einem separaten Laptopfach.']
  ]],
  ['Sport', [
    ['Move Watch', 'Fitnessuhr', 89.90, 'photo-1523275335684-37898b6baf30', 'Schritte, Training und Zeit im Blick. Für Bewegung in deinem eigenen Tempo.'],
    ['Weekend Bag', 'Sporttasche · 30 Liter', 39.90, 'photo-1553062407-98eeb64c6a62', 'Platz für dein Training. Mit separatem Fach für Schuhe.'],
    ['Stay Hydrated', 'Trinkflasche · 750 ml', 24.90, 'photo-1602143407151-7111542de6e8', 'Wiederbefüllbar, auslaufsicher und immer griffbereit.'],
    ['Slow Flow', 'Trainingsmatte', 32.90, 'photo-1601925260368-ae2f83cf8b7f', 'Eine rutschfeste Unterlage für Stretching und Training zu Hause.']
  ]],
  ['Gaming', [
    ['Next Level', 'Wireless Controller', 59.90, 'photo-1600080972464-8e5f35f63d08', 'Kabellos spielen. Mit ergonomischem Griff und präzisen Tasten.'],
    ['Key Play', 'Mechanische Tastatur', 79.90, 'photo-1541140532154-b024d705b90a', 'Direktes Tippgefühl und beleuchtete Tasten für dein Setup.'],
    ['Color Room', 'LED-Beleuchtung · 5 Meter', 22.90, 'photo-1612198188060-c7c2a3b66eae', 'Dein Zimmer in deiner Farbe. Mit einstellbarer Helligkeit.'],
    ['Game Talk', 'Gaming-Headset', 64.90, 'photo-1599669454699-248893623440', 'Klarer Sound und ein verstellbares Mikrofon für gemeinsame Runden.']
  ]],
  ['Beauty', [
    ['Fresh Start', 'Gesichtspflege · 50 ml', 18.90, 'photo-1608571423902-eed4a5ad8108', 'Eine leichte Feuchtigkeitscreme für deine tägliche Routine.'],
    ['Soft Notes', 'Eau de Parfum · 30 ml', 34.90, 'photo-1541643600914-78b084683601', 'Ein frischer Duft mit sanften, holzigen Noten.'],
    ['Good Hair Day', 'Stylingcreme · 100 ml', 14.90, 'photo-1608248543803-ba4f8c70ae0b', 'Flexibler Halt und ein natürliches Finish für dein Styling.'],
    ['Daily Glow', 'Pflegeset · 3 Teile', 29.90, 'photo-1556229010-6c3f2c9ca5f8', 'Drei kleine Begleiter für deine Pflegeroutine.']
  ]],
  ['Kreativität', [
    ['Blank Space', 'Skizzenbuch · A5', 16.90, 'photo-1531346878377-a5be20888e57', '160 unbedruckte Seiten für große und kleine Ideen.'],
    ['Color Stories', 'Buntstifte · 24 Farben', 22.90, 'photo-1513364776144-60967b0f800f', 'Intensive Farben zum Zeichnen, Ausprobieren und Kombinieren.'],
    ['New Perspective', 'Kompakte Digitalkamera', 129.90, 'photo-1516035069371-29a1b244cc32', 'Halte fest, was dir auffällt. Mit einfachem Automatikmodus.'],
    ['Creative Kit', 'Pinselset · 8 Teile', 19.90, 'photo-1513364776144-60967b0f800f', 'Verschiedene Pinselgrößen für deinen nächsten kreativen Versuch.']
  ]]
];
const additions = [
  ['Technik', 'Desk Dock', 'USB-C-Hub · 6 Anschlüsse', 39.90, 'photo-1609091839311-d5365f9ff1c5', 'Mehr Anschlüsse für deinen Arbeitsplatz. HDMI, USB und Kartenleser in einem kompakten Gehäuse.'],
  ['Technik', 'Quiet Mouse', 'Kabellose Maus', 24.90, 'photo-1527814050087-3793815479db', 'Leise Klicks und eine angenehme Form für deinen Alltag am Laptop.'],
  ['Mode', 'Cloud Socks', 'Socken · 3er-Set', 12.90, 'photo-1586350977771-b3b0abd50c82', 'Drei Paar weiche Baumwollsocken in neutralen Farben.'],
  ['Mode', 'City Tote', 'Baumwolltasche', 14.90, 'photo-1544816155-12df9643f363', 'Die wiederverwendbare Tasche für Bücher, Einkäufe und spontane Pläne.'],
  ['Sport', 'Jump Up', 'Springseil', 14.90, 'photo-1517836357463-d25dfeac3438', 'Ein leichtes Seil mit verstellbarer Länge für dein nächstes Training.'],
  ['Sport', 'Stretch More', 'Widerstandsbänder · 3er-Set', 19.90, 'photo-1517836357463-d25dfeac3438', 'Drei Widerstandsstufen für vielseitige Übungen zu Hause.'],
  ['Gaming', 'Smooth Move', 'Gaming-Mauspad · XL', 19.90, 'photo-1542751371-adc38448a05e', 'Eine große, rutschfeste Fläche für Tastatur und Maus.'],
  ['Gaming', 'Desk Stand', 'Headset-Ständer', 16.90, 'photo-1599669454699-248893623440', 'Ein fester Platz für dein Headset. Mit weicher Auflage und Kabelhalter.'],
  ['Beauty', 'Soft Touch', 'Make-up-Pinsel · 5er-Set', 24.90, 'photo-1596462502278-27bfdc403348', 'Fünf weiche Pinsel mit waschbaren Borsten.'],
  ['Beauty', 'Care Case', 'Kosmetiktasche', 16.90, 'photo-1608248543803-ba4f8c70ae0b', 'Deine Pflegeprodukte ordentlich verstaut, zu Hause und unterwegs.'],
  ['Kreativität', 'Fine Lines', 'Fineliner · 6er-Set', 12.90, 'photo-1513364776144-60967b0f800f', 'Sechs Strichstärken für Skizzen, Notizen und kleine Details.'],
  ['Kreativität', 'Photo Strap', 'Kameragurt', 24.90, 'photo-1516035069371-29a1b244cc32', 'Ein verstellbarer Gurt mit weicher Schulterauflage.'],
  ['Zuhause', 'Morning Cup', 'Keramiktasse · 350 ml', 16.90, 'photo-1514228742587-6b1558fcca3d', 'Eine schlichte Tasse für einen ruhigen Start in den Tag.'],
  ['Zuhause', 'Green Corner', 'Zimmerpflanze mit Topf', 22.90, 'photo-1485955900006-10f4d324d411', 'Ein grüner Akzent für deinen Schreibtisch oder das Fensterbrett.'],
  ['Zuhause', 'Soft Evening', 'Kuscheldecke · 130 × 170 cm', 34.90, 'photo-1600210492486-724fe5c67fb0', 'Eine leichte, weiche Decke für gemütliche Abende.'],
  ['Zuhause', 'Warm Light', 'Tischleuchte', 29.90, 'photo-1507473885765-e6ed057f782c', 'Warmes Licht für deine Leseecke. Mit austauschbarem Leuchtmittel.'],
  ['Outdoor', 'Trail Pack', 'Tagesrucksack · 25 Liter', 59.90, 'photo-1553062407-98eeb64c6a62', 'Ein leichter Begleiter mit vielen Fächern für deinen nächsten Ausflug.'],
  ['Outdoor', 'Trail Bottle', 'Isolierflasche · 500 ml', 27.90, 'photo-1602143407151-7111542de6e8', 'Hält dein Getränk unterwegs warm oder kühl.'],
  ['Outdoor', 'Camp Mug', 'Emaillebecher · 300 ml', 12.90, 'photo-1514228742587-6b1558fcca3d', 'Leicht und robust für eine Pause an der frischen Luft.'],
  ['Outdoor', 'Explore More', 'Picknickdecke', 29.90, 'photo-1523987355523-c7b5b0dd90a7', 'Eine faltbare Decke mit wasserabweisender Unterseite.'],
  ['Musik', 'First Chords', 'Akustikgitarre', 149.90, 'photo-1510915361894-db8b60106cb1', 'Ein akustisches Instrument für deine ersten Songs und neue Ideen.'],
  ['Musik', 'Little Rhythm', 'Kompaktes MIDI-Keyboard', 69.90, 'photo-1520523839897-bd0b52f945a0', '25 Tasten für eigene Melodien am Computer.'],
  ['Musik', 'Pick Mix', 'Plektren · 6er-Set', 6.90, 'photo-1510915361894-db8b60106cb1', 'Sechs Plektren in unterschiedlichen Stärken zum Ausprobieren.'],
  ['Musik', 'Studio Notes', 'Notizbuch für Songideen', 14.90, 'photo-1531346878377-a5be20888e57', 'Platz für Texte, Akkorde und Melodien, die dir unterwegs einfallen.']
];
const base = groups.flatMap(([category, items]) => items.map(item => [category, ...item]));
export const categories = [...new Set([...groups.map(([name]) => name), ...additions.map(([category]) => category)])];
const features = {
  Technik: ['Für deinen digitalen Alltag', 'Kompaktes Design', 'Bedienungsanleitung enthalten'],
  Mode: ['Bequemer Alltagsschnitt', 'Sorgfältig ausgewählte Materialien', 'Pflegehinweise enthalten'],
  Sport: ['Für dein Training zu Hause oder unterwegs', 'Leicht zu transportieren', 'Einfach in der Anwendung'],
  Gaming: ['Für dein persönliches Setup', 'Alltagstaugliche Verarbeitung', 'Schnell einsatzbereit'],
  Beauty: ['Für deine tägliche Routine', 'Kompakte Verpackung', 'Anwendungshinweise enthalten'],
  Kreativität: ['Für neue Ideen und Projekte', 'Für Einsteiger geeignet', 'Vielseitig kombinierbar'],
  Zuhause: ['Ein Akzent für dein Zuhause', 'Schlichtes Design', 'Pflegeleicht im Alltag'],
  Outdoor: ['Für kleine und große Ausflüge', 'Gut zu transportieren', 'Praktisch für unterwegs'],
  Musik: ['Für deine nächsten Musikideen', 'Für Einsteiger geeignet', 'Kompakter Begleiter']
};
// Beispiel-Zuordnung nach der Nike-Größentabelle für Erwachsenenschuhe.
// https://www.nike.com/gb/size-fit/mens-footwear
const shoeSizes = [
  ['36', '3.5', '4', '5.5'], ['36.5', '4', '4.5', '6'],
  ['37.5', '4.5', '5', '6.5'], ['38', '5', '5.5', '7'],
  ['38.5', '5.5', '6', '7.5'], ['39', '6', '6.5', '8'],
  ['40', '6', '7', '8.5'], ['40.5', '6.5', '7.5', '9'],
  ['41', '7', '8', '9.5'], ['42', '7.5', '8.5', '10'],
  ['42.5', '8', '9', '10.5'], ['43', '8.5', '9.5', '11'],
  ['44', '9', '10', '11.5'], ['44.5', '9.5', '10.5', '12'],
  ['45', '10', '11', '12.5']
].map(([EU, UK, US, US_W]) => ({
  id: `eu-${EU.replace('.', '-')}`, label: `EU ${EU}`, sizes: { EU, UK, US, US_W }
}));
const clothingOptions = ['XS', 'S', 'M', 'L', 'XL'].map(label => ({ id: label.toLowerCase(), label }));
const sizeDefinitions = {
  p53: { type: 'clothing', options: clothingOptions },
  p54: { type: 'clothing', options: clothingOptions },
  p55: { type: 'clothing', options: clothingOptions },
  p56: { type: 'one-size', options: [{ id: 'one-size', label: 'One Size' }] },
  p60: { type: 'clothing', options: clothingOptions },
  p5: { type: 'shoes', options: shoeSizes },
  p6: { type: 'clothing', options: ['XS', 'S', 'M', 'L', 'XL'].map(label => ({ id: label.toLowerCase(), label })) },
  p7: { type: 'one-size', options: [{ id: 'one-size', label: 'One Size' }] },
  p27: { type: 'socks', options: [
    { id: '35-38', label: 'EU 35–38', footRange: [35, 38.5] },
    { id: '39-42', label: 'EU 39–42', footRange: [39, 42.5] },
    { id: '43-46', label: 'EU 43–46', footRange: [43, 46.5] }
  ] }
};
export const shoeSizeSystems = [
  { id: 'EU', label: 'EU' }, { id: 'UK', label: 'UK' },
  { id: 'US', label: 'US (Herren)' }, { id: 'US_W', label: 'US (Damen)' }
];
const generatedImageIds = new Set(["p29", "p30", "p43", "p47", "p10", "p24", "p25", "p32", "p34", "p35", "p36", "p40", "p41", "p42", "p48", "p39", "p44", "p46", "p31", "p15", "p22", "p9", "p49", "p50", "p51", "p52", "p53", "p54", "p55", "p56", "p57", "p58", "p59", "p60", "p61", "p62", "p63", "p64", "p65", "p66", "p67", "p68", "p69", "p70", "p71", "p72", "p73", "p74", "p75", "p76", "p77", "p78", "p79", "p80", "p81", "p82", "p83", "p84", "p85", "p86", "p87", "p88", "p89", "p90"]);
export const products = [...base, ...additions, ...extraProducts].map(([category, name, subtitle, price, photo, description], index) => ({
  id: `p${index + 1}`, name, subtitle, price, category, description,
  image: generatedImageIds.has(`p${index + 1}`) ? `/images/p${index + 1}.jpg` : `/images/${photo}.jpg`,
  imageGenerated: generatedImageIds.has(`p${index + 1}`),
  compareAt: index % 3 === 0 ? Math.round((Math.ceil(price * 1.25) - 0.1) * 100) / 100 : null,
  stock: 2 + index % 4,
  viewers: 8 + index * 7 % 24,
  features: features[category],
  sizeType: sizeDefinitions[`p${index + 1}`]?.type || null,
  variants: sizeDefinitions[`p${index + 1}`]?.options || [],
  sizeSystems: sizeDefinitions[`p${index + 1}`]?.type === 'shoes' ? shoeSizeSystems : [],
  sku: `BL-${String(index + 1).padStart(4, '0')}`
}));
const combinations = { p1: 'p2', p5: 'p27', p6: 'p7', p9: 'p11', p13: 'p16', p14: 'p31', p17: 'p20', p21: 'p22', p23: 'p36', p41: 'p42', p45: 'p47', p46: 'p48' };
export function companionFor(productId) {
  const product = products.find(item => item.id === productId);
  if (!product) return null;
  return products.find(item => item.id === combinations[productId]) || products.find(item => item.category === product.category && item.id !== product.id && item.variants.length <= 1)
    || products.find(item => item.category === product.category && item.id !== product.id);
}
export const weights = { click: 1, detail: 2, favorite: 3, cart: 5 };

const collectionContent = [
  ['Technik', 'technik', 'Für deinen digitalen Alltag.', 'Sound, Energie und kleine Helfer für deinen Schreibtisch und unterwegs.', 'p1'],
  ['Mode', 'mode', 'Dein Alltag. Dein Stil.', 'Entspannte Basics, Lieblingsschuhe und Taschen für deine Pläne.', 'p5'],
  ['Sport', 'sport', 'Beweg dich auf deine Art.', 'Für dein Training, kleine Pausen und neue Routinen.', 'p11'],
  ['Gaming', 'gaming', 'Mach dein Setup komplett.', 'Controller, Sound und Zubehör für deine nächste Spielrunde.', 'p13'],
  ['Beauty', 'beauty', 'Zeit für deine Routine.', 'Pflege, Düfte und kleine Begleiter für jeden Tag.', 'p17'],
  ['Kreativität', 'kreativitaet', 'Platz für neue Ideen.', 'Zeichnen, fotografieren und einfach mal etwas ausprobieren.', 'p22'],
  ['Zuhause', 'zuhause', 'Mach es dir gemütlich.', 'Licht, Grün und Lieblingsstücke für deinen eigenen Raum.', 'p37'],
  ['Outdoor', 'outdoor', 'Einfach mal raus.', 'Praktische Begleiter für deinen nächsten Tag im Freien.', 'p41'],
  ['Musik', 'musik', 'Finde deinen eigenen Sound.', 'Instrumente und Zubehör für erste Songs und neue Melodien.', 'p45']
];
export const collections = collectionContent.map(([name, slug, headline, description, coverId]) => ({
  name, slug, headline, description, coverId,
  count: products.filter(product => product.category === name).length,
  minPrice: Math.min(...products.filter(product => product.category === name).map(product => product.price))
}));
