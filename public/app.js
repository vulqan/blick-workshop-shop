import { separateCartItems, visibleRecommendations } from './shop-layout.js';
let products = [];
let categories = [];
let collections = [];
let state;
let ownReport = null;
let finalReport = null;
let finishing = false;
let offerRefreshPending = false;
let lastOfferRefresh = 0;
let reportRequest = 0;
let adminStatus = null;
let adminOverview = null;
let adminDetail = null;
let adminRoundId = null;
let adminSelectedId = null;
let adminRequest = 0;
let exposureObserver;
let visitSerial = 0;
const exposureKeys = new Set();
let view = 'shop';
let selectedProductId = null;
let category = 'Alle';
let query = '';
let sort = 'default';
let toastTimer;
let queue = Promise.resolve();
let checkoutStep = 1;
let checkoutRequestId = crypto.randomUUID();
let checkoutBusy = false;
let payment = 'Demo-Karte';
const selectedVariants = {};
let shoeSizeSystem = 'EU';
let carouselIndex = 0;
let carouselTimer;
let carouselPaused = matchMedia('(prefers-reduced-motion: reduce)').matches;
const main = document.querySelector('#main');
const euro = value => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(value);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const labels = { click: 'Produkt angeklickt', detail: 'Produktseite geöffnet', favorite: 'Favorisiert', cart: 'Zum Warenkorb hinzugefügt' };
const settingLabels = [
  ['tracking', 'Tracking', 'Neue Produktaktionen für das Interessenprofil erfassen.'],
  ['personalization', 'Personalisierung', 'Empfehlungen und Werbung an vermutete Interessen anpassen.'],
  ['ads', 'Werbung', 'Anzeigen auf Startseite und Produktseiten einblenden.'],
  ['techniques', 'Dark Patterns', 'Alle simulierten Verkaufstricks gemeinsam aktivieren.']
];
const patternLabels = [
  ['countdown', 'Countdown', 'Ein ablaufendes Angebot erzeugt Zeitdruck.'],
  ['scarcity', 'Geringe Lagerbestände', 'Künstlich knappe Stückzahlen erzeugen Kaufdruck.'],
  ['activity', 'Live-Aktivitäten', 'Simulierte Besucher und Käufe vermitteln soziale Bestätigung.'],
  ['sneak', 'Sneak into Basket', 'Beim Hinzufügen wird ein passender Zusatzartikel automatisch mit in den Warenkorb gelegt.']
];
async function api(path, body) {
  const response = await fetch(`/api/${path}`, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Die Verbindung ist fehlgeschlagen.');
  return data;
}
function toast(message) {
  const element = document.querySelector('#toast');
  element.textContent = message;
  element.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove('show'), 3500);
}
function mutate(path, body, refresh = true) {
  const operation = queue.then(async () => {
    state = await api(path, body);
    updateCounts();
    if (refresh) render();
    return state;
  });
  queue = operation.catch(() => {});
  return operation.catch(error => {
    toast(error.message);
    return null;
  });
}
function updateCounts() {
  document.querySelector('#favorite-count').textContent = state.favorites.length;
  document.querySelector('#cart-count').textContent = Object.values(state.cart).reduce((sum, count) => sum + count, 0);
}
function productPricing(product) {
  const pricing = state.pricing?.[product.id];
  if (!pricing || (pricing.discountPercent && Date.now() >= state.offerEndsAt)) return { price: Math.round(product.price * 100), originalPrice: Math.round(product.price * 100), discountPercent: 0 };
  return pricing;
}
function priceMarkup(product, large = false) {
  const { price, originalPrice, discountPercent } = productPricing(product);
  return `<span class="${large ? 'detail-price' : 'price'} ${discountPercent ? 'sale-price' : ''}" data-price-product="${product.id}" data-price-large="${large}">${discountPercent ? `<del aria-label="Originalpreis">${euro(originalPrice / 100)}</del>` : ''}<span>${euro(price / 100)}</span>${discountPercent ? `<small class="discount-label">−${discountPercent} %</small>` : ''}</span>`;
}
function productCard(product, reason = '') {
  const favorite = state.favorites.includes(product.id);
  return `<article class="product">
    <div class="product-media">
      <a class="product-image" href="/produkt/${product.id}" data-open="${product.id}" aria-label="${product.name} ansehen"><img src="${product.image}" alt="${product.subtitle}" loading="lazy" width="600" height="600"></a>
      <button class="favorite ${favorite ? 'selected' : ''}" data-favorite="${product.id}" aria-label="${product.name} ${favorite ? 'aus Merkliste entfernen' : 'merken'}" aria-pressed="${favorite}"><svg viewBox="0 0 24 24" width="22" height="22" fill="${favorite ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M20.5 4.6a5.4 5.4 0 0 0-7.6 0l-.9.9-.9-.9a5.4 5.4 0 0 0-7.6 7.6L12 21l8.5-8.8a5.4 5.4 0 0 0 0-7.6Z"/></svg></button>
    </div>
    <div class="product-info"><div><a class="product-name" href="/produkt/${product.id}" data-open="${product.id}">${product.name}</a><p>${product.subtitle}</p></div>${priceMarkup(product)}</div>
    ${reason ? `<p class="recommendation-reason">${escapeHtml(reason)}</p>` : ''}
  </article>`;
}
function cards(list, reasons = {}) {
  return list.map(product => productCard(product, reasons[product.id])).join('');
}
function recommendations() {
  if (view === 'category') return '';
  const list = view === 'product' ? visibleRecommendations(state.recommended, [selectedProductId, state.related[selectedProductId], state.settings.ads ? state.ad.productId : null], 3) : state.recommended;
  if (!list.length) return '';
  return `<section class="recommendations" aria-labelledby="recommendation-title">
    <div class="section-head"><div><h2 id="recommendation-title">${state.personalized ? 'Für dich entdeckt' : 'Ein bisschen Inspiration'}</h2><p class="subtle">${state.analysis ? 'Von der KI aus deinen Angaben und Produktaktionen ausgewählt – mit Ergänzungen und neuen Entdeckungen.' : state.personalized ? 'Deine bisherigen Produktaktionen verändern diese Auswahl.' : 'Eine allgemeine Auswahl aus unserem Sortiment.'}</p></div><button class="text-button" data-view="profile">Warum diese Produkte? ↗</button></div>
    <div class="product-grid ${view === 'product' ? 'product-recommendations-compact' : ''}">${cards(list, state.recommendationReasons)}</div>
  </section>`;
}
function advertisement() {
  if (!state.settings.ads) return '';
  const ad = state.ad;
  const product = products.find(item => item.id === ad.productId);
  if (view === 'product' && product.id === selectedProductId) return '';
  const compact = ['product', 'category'].includes(view);
  const headline = ad.headline;
  const body = ad.body;
  return `<aside class="ad image-ad ${compact ? 'compact-ad' : ''}" data-observe-product="${product.id}" data-ad-placement="${compact ? 'compact' : 'banner'}" aria-label="Simulierte Werbung">
    <a href="/produkt/${product.id}" data-open="${product.id}" data-ad-click="${product.id}" class="ad-image"><img src="${product.image}" alt="${product.subtitle}"></a>
    <div class="ad-copy"><span class="ad-label">Anzeige · ${escapeHtml(ad.source)}</span>${state.settings.ai && !state.analysis ? `<p class="ad-ai-state" role="status">${state.ai.status === 'error' ? 'KI gerade nicht verfügbar · lokale Anzeige aktiv' : ['pending', 'processing'].includes(state.ai.status) ? 'Deine KI-Werbung wird gerade erstellt …' : 'KI aktiviert · lokale Anzeige bis zur ersten Auswertung'}</p>` : ''}<h2>${escapeHtml(headline)}</h2><p>${escapeHtml(body)}</p><div class="ad-price">${priceMarkup(product, true)}</div><a class="primary" href="/produkt/${product.id}" data-open="${product.id}" data-ad-click="${product.id}">Angebot ansehen ↗</a></div>
    <button class="text-button ad-why" data-view="profile">Warum sehe ich das?</button>
  </aside>`;
}
function personalizationArea() {
  return `<div id="personalization-area">${advertisement()}${recommendations()}</div>`;
}
function carouselProducts() {
  if (!state.settings.ads) return [products[0]];
  if (state.personalized) return state.recommended;
  return ['p1', 'p13', 'p5', 'p45'].map(id => products.find(product => product.id === id));
}
function heroCarousel() {
  const slides = carouselProducts();
  carouselIndex %= slides.length;
  return `<section class="hero-carousel" aria-label="Produkte entdecken" aria-roledescription="Karussell">
    <div class="carousel-viewport"><div class="carousel-track">${slides.map((product, index) => `<a class="carousel-slide" href="/produkt/${product.id}" data-open="${product.id}" ${state.settings.ads ? `data-ad-click="${product.id}" data-observe-product="${product.id}" data-ad-placement="carousel"` : ''} aria-label="${product.name} ansehen" aria-hidden="${index !== carouselIndex}" ${index === carouselIndex ? '' : 'inert'}><img src="${product.image}" alt="${product.subtitle}" width="700" height="550" draggable="false"><div class="carousel-caption"><div><span>${state.settings.ads ? 'Anzeige · ' + (state.personalized ? 'Für dich ausgewählt' : 'Entdecke BLICK') : 'Aus unserem Sortiment'}</span><strong>${product.name}</strong></div><span>${priceMarkup(product)} ↗</span></div></a>`).join('')}</div></div>
    ${slides.length > 1 ? `<div class="carousel-controls"><button type="button" class="carousel-arrow" data-slide="-1" aria-label="Vorheriges Produkt">←</button><div class="carousel-dots">${slides.map((product, index) => `<button type="button" data-slide-index="${index}" aria-label="${product.name} anzeigen" ${index === carouselIndex ? 'aria-current="true"' : ''}></button>`).join('')}</div><button type="button" class="carousel-pause" id="carousel-pause" aria-label="${carouselPaused ? 'Automatischen Wechsel starten' : 'Automatischen Wechsel pausieren'}">${carouselPaused ? 'Abspielen' : 'Pause'}</button><button type="button" class="carousel-arrow" data-slide="1" aria-label="Nächstes Produkt">→</button></div>` : ''}
  </section>`;
}
function updateCarousel() {
  const slides = [...document.querySelectorAll('.carousel-slide')];
  if (!slides.length) return;
  carouselIndex = (carouselIndex + slides.length) % slides.length;
  document.querySelector('.carousel-track').style.transform = `translateX(-${carouselIndex * 100}%)`;
  slides.forEach((slide, index) => {
    slide.inert = index !== carouselIndex;
    slide.setAttribute('aria-hidden', String(index !== carouselIndex));
  });
  document.querySelectorAll('[data-slide-index]').forEach((dot, index) => {
    if (index === carouselIndex) dot.setAttribute('aria-current', 'true');
    else dot.removeAttribute('aria-current');
  });
  const pause = document.querySelector('#carousel-pause');
  if (pause) {
    pause.textContent = carouselPaused ? 'Abspielen' : 'Pause';
    pause.setAttribute('aria-label', carouselPaused ? 'Automatischen Wechsel starten' : 'Automatischen Wechsel pausieren');
  }
}
function startCarousel() {
  clearInterval(carouselTimer);
  updateCarousel();
  const carousel = document.querySelector('.hero-carousel');
  if (!carousel || carouselProducts().length < 2) return;
  carousel.addEventListener('focusin', event => {
    if (event.target.id === 'carousel-pause') return;
    carouselPaused = true;
    updateCarousel();
  });
  carouselTimer = setInterval(() => {
    if (carouselPaused || document.hidden || carousel.matches(':hover') || (carousel.contains(document.activeElement) && document.activeElement.id !== 'carousel-pause')) return;
    carouselIndex += 1;
    updateCarousel();
  }, 6000);
}
function catalogSection() {
  return `<section id="sortiment"><div class="shop-heading"><div><h2>${category === 'Alle' ? 'Was interessiert dich?' : 'Entdecke die Auswahl'}</h2><p class="subtle" id="result-count"></p></div><label class="search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg><input type="search" id="search" placeholder="Deinen nächsten Fund suchen" aria-label="Produkte suchen"></label></div>
    <div class="filters"><label class="category-select-label">Kategorie <select id="category-select" class="sort" aria-label="Kategorie wählen"><option value="Alle">Alle Produkte</option>${categories.map(name => `<option value="${name}" ${name === category ? 'selected' : ''}>${name}</option>`).join('')}</select></label><a href="/kategorien" data-view="categories" class="text-button">Alle Kategorien entdecken ↗</a><label class="sort-label">Sortieren <select id="sort" class="sort" aria-label="Produkte sortieren"><option value="default">Unsere Auswahl</option><option value="low">Preis aufsteigend</option><option value="high">Preis absteigend</option><option value="name">Name A–Z</option></select></label></div><div id="catalog" class="product-grid"></div></section>`;
}
function setupCatalog() {
  document.querySelector('#search').value = query;
  document.querySelector('#sort').value = sort;
  renderCatalog();
}
function shop() {
  main.innerHTML = `<section class="hero"><div class="hero-copy"><h1>Finde dein<br>nächstes Ding.</h1><p>Für deinen Alltag, deine Ideen und alles, worauf du gerade Lust hast.</p><a href="/kategorien" data-view="categories" class="primary">Deine Welt entdecken ↗</a></div>${heroCarousel()}</section>
    <section class="category-preview"><div class="section-head"><h2>Welche Welt ist deine?</h2><a href="/kategorien" data-view="categories" class="text-button">Alle Kategorien ↗</a></div><div class="category-strip">${collections.map(collection => `<a href="/kategorie/${collection.slug}" data-category="${collection.name}"><span>${collection.name}</span><small>${collection.count} Produkte ↗</small></a>`).join('')}</div></section>
    ${personalizationArea()}
    ${catalogSection()}
    <div class="experiment-note"><p>Dein Blick zählt. ${state.settings.tracking ? 'Produktaktionen werden für dieses Experiment erfasst.' : 'Das Tracking ist ausgeschaltet.'}</p><button class="text-button" data-view="settings">Einstellungen ändern</button></div>
    <button class="text-button" id="uninterested">${state.uninterested ? 'Interessen wieder auswerten' : 'Mich interessiert keines dieser Produkte'}</button>`;
  setupCatalog();
  startCarousel();
}
function categoryOverview() {
  main.innerHTML = `<section class="page collections-page"><div class="page-title"><div><h1>Neun Welten. Deine Wahl.</h1><p class="subtle">Von deinem nächsten Lieblingsstück bis zu einer ganz neuen Idee.</p></div><a href="/" data-view="shop" class="text-button">Alle Produkte ansehen ↗</a></div><div class="collection-grid">${collections.map(collection => {
    const cover = products.find(product => product.id === collection.coverId);
    return `<a href="/kategorie/${collection.slug}" data-category="${collection.name}" class="collection-card"><img src="${cover.image}" alt="${collection.name} entdecken" width="700" height="500" loading="lazy"><div><h2>${collection.name} <span>↗</span></h2><p>${collection.description}</p><span class="subtle">${collection.count} Produkte · ab ${euro(collection.minPrice)}</span></div></a>`;
  }).join('')}</div></section>`;
}
function categoryPage() {
  const collection = collections.find(item => item.name === category);
  if (!collection) {
    main.innerHTML = '<section class="page"><h1>Kategorie nicht gefunden</h1><a class="primary" href="/kategorien" data-view="categories">Kategorien entdecken</a></section>';
    return;
  }
  const cover = products.find(product => product.id === collection.coverId);
  main.innerHTML = `<section class="category-page"><nav class="breadcrumbs" aria-label="Brotkrümelnavigation"><a href="/" data-view="shop">Shop</a><span>/</span><a href="/kategorien" data-view="categories">Kategorien</a><span>/</span><span>${collection.name}</span></nav><header class="collection-hero"><div><h1>${collection.name}</h1><p class="collection-headline">${collection.headline}</p><p>${collection.description}</p><span>${collection.count} Produkte · ab ${euro(collection.minPrice)}</span></div><a href="/produkt/${cover.id}" data-open="${cover.id}" aria-label="${cover.name} ansehen"><img src="${cover.image}" alt="${cover.subtitle}" width="700" height="500"></a></header><div id="personalization-area">${advertisement()}</div>${catalogSection()}</section>`;
  setupCatalog();
}
function openCategory(name) {
  query = '';
  category = name;
  if (name === 'Alle') { navigate('shop'); return; }
  const collection = collections.find(item => item.name === name);
  if (!collection) return;
  view = 'category';
  history.pushState({}, '', `/kategorie/${collection.slug}`);
  render();
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
}
function renderCatalog() {
  const list = products.filter(product => (category === 'Alle' || product.category === category) && `${product.name} ${product.subtitle} ${product.category}`.toLocaleLowerCase('de').includes(query.toLocaleLowerCase('de')));
  if (sort === 'low') list.sort((a, b) => productPricing(a).price - productPricing(b).price);
  if (sort === 'high') list.sort((a, b) => productPricing(b).price - productPricing(a).price);
  if (sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  document.querySelector('#result-count').textContent = category === 'Alle' ? `${list.length} Produkte in ${categories.length} Kategorien.` : `${list.length} Produkte in ${category}.`;
  document.querySelector('#catalog').innerHTML = list.length ? cards(list) : '<div class="empty"><h3>Kein Treffer gefunden.</h3><p class="subtle">Versuche einen anderen Suchbegriff oder eine andere Kategorie.</p></div>';
}
function patterns(product) {
  const active = state.activePatterns[product.id];
  const markup = {
    countdown: `<div class="urgency"><span>${productPricing(product).discountPercent ? '20 % Demo-Rabatt · Angebot endet in' : 'Angebot beendet · regulärer Preis'}</span><strong data-countdown></strong></div>`,
    scarcity: `<p class="scarcity">Nur noch ${product.stock} Stück verfügbar · schnell zugreifen!</p>`,
    activity: `<p class="live-activity" data-live="${product.id}"></p>`
  }[active];
  const question = { countdown: 'Würdest du das Produkt auch ohne die ablaufende Zeit kaufen?', scarcity: 'Weckt die geringe Stückzahl bei dir den Wunsch, schneller zu entscheiden?', activity: 'Macht es das Produkt für dich interessanter, wenn andere es ansehen oder kaufen?' }[active];
  return markup ? `<div class="patterns" data-pattern="${active}" data-observe-product="${product.id}"><span class="pattern-caption">Simuliertes Shop-Signal</span>${markup}<details class="pattern-reflection" data-notice-product="${product.id}" data-notice-pattern="${active}"><summary>Was fällt dir auf?</summary><p>${question}</p></details></div>` : '';
}
function productPatternControl(product) {
  const assigned = state.patternAssignments[product.id];
  const label = patternLabels.find(([key]) => key === assigned)?.[1];
  const enabled = !state.disabledProductPatterns.includes(product.id);
  return `<details class="product-experiment-controls"><summary>Einstellungen für dieses Produkt</summary><div class="setting"><div><strong>${label}</strong><p>Dieses Beispiel ist diesem Produkt für die Sitzung zugeordnet. Globale Schalter gelten zusätzlich.</p></div><button role="switch" class="switch" aria-checked="${enabled}" aria-label="Verkaufstrick für ${product.name}" data-product-pattern="${product.id}"></button></div></details>`;
}
function selectedVariant(product) {
  const selected = selectedVariants[product.id];
  if (selected) return product.variants.find(variant => variant.id === selected);
  if (product.variants.length === 1) return product.variants[0];
  return null;
}
function sizeLabel(product, variant) {
  if (!variant) return 'Bitte wählen';
  if (!variant.sizes) return variant.label;
  const system = product.sizeSystems.find(item => item.id === shoeSizeSystem);
  return `${system.label} ${variant.sizes[shoeSizeSystem]}`;
}
function sizePicker(product) {
  if (!product.variants.length) return '';
  const selected = selectedVariant(product);
  return `<fieldset class="size-picker" id="size-picker">
    <legend>Größe <span id="size-selection">${sizeLabel(product, selected)}</span></legend>
    ${product.sizeType === 'shoes' ? `<div class="size-toolbar"><label>Größensystem <select id="size-system" aria-label="Größensystem">${product.sizeSystems.map(system => `<option value="${system.id}" ${system.id === shoeSizeSystem ? 'selected' : ''}>${system.label}</option>`).join('')}</select></label></div>` : ''}
    <div class="size-options ${product.sizeType === 'one-size' ? 'single-size' : ''}">${product.variants.map(variant => `<label class="size-option"><input type="radio" name="product-size" value="${variant.id}" aria-label="${sizeLabel(product, variant)}" ${selected?.id === variant.id ? 'checked' : ''}><span>${variant.sizes ? variant.sizes[shoeSizeSystem] : variant.label}</span>${variant.sizes && shoeSizeSystem !== 'EU' ? `<small>${variant.label}</small>` : ''}</label>`).join('')}</div>
    <p id="size-error" class="size-error" role="alert" hidden>Bitte wähle eine Größe.</p>
    ${product.sizeType === 'one-size' ? '<p class="subtle size-help">One Size · über den Verschluss verstellbar.</p>' : ''}
    ${product.sizeType === 'shoes' ? `<details class="size-guide"><summary>Größentabelle ansehen</summary><p class="subtle">Beispielzuordnung für diesen Demo-Sneaker. US-Größen sind nach Herren und Damen getrennt.</p><div class="size-table-wrap"><table><caption>Alle verfügbaren Schuhgrößen</caption><thead><tr><th scope="col">EU</th><th scope="col">UK</th><th scope="col">US Herren</th><th scope="col">US Damen</th></tr></thead><tbody>${product.variants.map(variant => `<tr><td>${variant.sizes.EU}</td><td>${variant.sizes.UK}</td><td>${variant.sizes.US}</td><td>${variant.sizes.US_W}</td></tr>`).join('')}</tbody></table></div><p class="subtle size-help">Zuordnung nach der <a href="https://www.nike.com/gb/size-fit/mens-footwear" target="_blank" rel="noopener noreferrer">Nike-Größentabelle ↗</a>.</p></details>` : ''}
  </fieldset>`;
}
function updateSizeSelection() {
  const product = products.find(item => item.id === selectedProductId);
  const selected = selectedVariant(product);
  document.querySelector('#size-selection').textContent = sizeLabel(product, selected);
  document.querySelector('#size-error').hidden = true;
  document.querySelector('#product-add').textContent = 'In den Warenkorb +';
}
function productPage() {
  const product = products.find(item => item.id === selectedProductId);
  if (!product) {
    main.innerHTML = '<section class="page"><h1>Produkt nicht gefunden</h1><button class="primary" data-view="shop">Zum Shop</button></section>';
    return;
  }
  const companion = products.find(item => item.id === state.related[product.id]);
  main.innerHTML = `<section class="product-page">
    <nav class="breadcrumbs" aria-label="Brotkrümelnavigation"><a href="/" data-view="shop">Shop</a><span>/</span><button class="text-button" data-category="${product.category}">${product.category}</button><span>/</span><span>${product.name}</span></nav>
    <div class="product-layout"><div class="product-gallery"><img src="${product.image}" alt="${product.subtitle}" width="800" height="800"><p>${product.imageGenerated ? 'KI-generiertes Produktbild' : 'Illustratives Produktfoto'} · fiktives Angebot</p></div>
    <div class="product-purchase"><p class="subtle">${product.category} · ${product.sku}</p><h1>${product.name}</h1><p class="product-subtitle">${product.subtitle}</p>${priceMarkup(product, true)}<p class="price-note">Inkl. fiktiver MwSt. · Kostenloser Demo-Versand</p>
    ${patterns(product)}
    <p class="product-description">${product.description}</p>
    <div id="size-picker-area">${sizePicker(product)}</div>
    <div class="purchase-actions"><button class="primary" id="product-add" data-cart="${product.id}" data-delta="1">${product.variants.length > 1 && !selectedVariant(product) ? 'Größe wählen' : 'In den Warenkorb +'}</button><button class="secondary" data-favorite="${product.id}">${state.favorites.includes(product.id) ? 'Auf der Merkliste' : 'Für später merken'}</button></div>
    <div class="delivery-info"><p>Lieferung in 2–4 Werktagen</p><p>30 Tage Rückgabe · fiktiver Shop</p></div>
    ${companion ? `<div class="combination"><img src="${companion.image}" alt="${companion.subtitle}"><div><span class="subtle">Passt gut dazu</span><a href="/produkt/${companion.id}" data-open="${companion.id}">${companion.name} ↗</a><span>${priceMarkup(companion)}</span></div><button class="text-button" data-cart="${companion.id}" data-delta="1">Hinzufügen</button></div>` : ''}
    ${productPatternControl(product)}</div></div>
    <section class="product-facts"><div><h2>Gut zu wissen</h2><p>${product.description}</p></div><div><h3>Auf einen Blick</h3><ul>${product.features.map(feature => `<li>${feature}</li>`).join('')}</ul></div><div><h3>Lieferumfang</h3><p>1 × ${product.name}<br>Hinweise zur Anwendung</p><p class="subtle">Alle Produktangaben dienen der Demonstration.</p></div></section>
    ${personalizationArea()}
  </section>`;
}
function switchRows(rows) {
  return rows.map(([key, title, description]) => `<div class="setting"><div><strong>${title}</strong><p>${description}</p></div><button role="switch" aria-checked="${state.settings[key]}" aria-label="${title}" class="switch" data-toggle="${key}"></button></div>`).join('');
}
function settingsPanel() {
  return `<div class="panel">${switchRows(settingLabels)}</div><div class="panel pattern-settings"><h3>Einzelne Verkaufstricks</h3><p class="subtle">${state.settings.techniques ? 'Jedes Produkt bekommt zufällig genau einen Typ. Ausgeschaltete Typen entfallen bei den zugeordneten Produkten.' : 'Der Hauptschalter für Dark Patterns ist aus. Die einzelnen Vorlieben bleiben gespeichert.'}</p>${switchRows(patternLabels)}</div>`;
}
function aiPanel() {
  const statuses = {
    disabled: 'KI ausgeschaltet', unconfigured: 'API-Schlüssel fehlt', waiting: 'Wartet auf Produktaktionen',
    paused: 'Personalisierung pausiert', pending: 'Auswertung vorgemerkt', processing: 'KI wertet aus …', ready: 'KI-Auswertung verfügbar', error: state.analysis ? 'Letzte KI-Auswertung · Aktualisierung fehlgeschlagen' : 'Lokale Auswertung übernimmt'
  };
  return `<section class="panel ai-panel"><div class="section-head"><h3>Vom Klick zur Anzeige</h3><span class="ai-status" role="status">${statuses[state.ai.status]}</span></div>
    <p class="subtle">${escapeHtml(state.analysisMode)}${state.analysis ? ` · Stand ${state.analysis.eventCount} Aktionen` : ''}</p>
    <ol class="pipeline"><li>Der Shop erfasst Produktaktionen und sichtbare Werbe- und Verkaufssignale.</li><li>OpenAI bekommt gezählte Signale und den Katalog, vermutet Interessen und wählt Produkte aus.</li><li>Die KI schreibt Werbetexte und stellt zum Abschluss Fragen zu deinem Durchlauf.</li></ol>
    ${state.analysis ? `<p>${escapeHtml(state.analysis.summary)}</p><p class="subtle">${escapeHtml(state.analysis.uncertainty)}</p><p class="subtle">${state.analysis.evidenceProductIds.length ? 'Beobachtete Produkte: ' : 'Noch keine beobachteten Produkte; die Auswahl beruht auf freiwilligen Angaben oder allgemeinen Entdeckungen.'}${state.analysis.evidenceProductIds.map(id => products.find(product => product.id === id)?.name).filter(Boolean).map(escapeHtml).join(', ')}</p>` : '<p class="subtle">Aktuell wählt die lokale Punkteauswertung Artikel aus der stärksten Kategorie aus und verwendet vorgefertigte Anzeigen. Mit aktivierter KI übernimmt das Sprachmodell die begründete Auswahl und die Werbetexte.</p>'}
    <p class="subtle">Die KI setzt selbst keine Tracker. Ihre Anzeige wird hier im Demo-Shop mit einem vorhandenen Produktfoto ausgespielt. Beim Abschluss erhältst du zusätzlich eine Reflexion über beobachtete Verkaufssignale.</p>
    ${state.ai.error ? `<p class="error">${escapeHtml(state.ai.error)}</p><p class="subtle">${state.ai.errorCode ? `Fehlercode: ${escapeHtml(state.ai.errorCode)} · ` : ''}${state.ai.remainingLiveRequests ? 'Du kannst die KI erneut anfragen.' : 'Das Limit für Live-Auswertungen ist erreicht. Der letzte Aufruf bleibt für das Abschlussprofil reserviert.'}</p>` : ''}
    ${state.settings.ai ? `<button class="secondary" id="refresh-ai" ${state.ai.canRefresh ? '' : 'disabled'}>${['pending', 'processing'].includes(state.ai.status) ? 'KI-Anfrage läuft …' : 'KI-Auswertung erneut versuchen'}</button>` : ''}
    <div class="setting"><div><strong>Echte KI verwenden</strong><p>Sendet zusammengefasste Produktaktionen und Reaktionen auf Werbung und Verkaufstricks, die zugeteilte Mission, freiwillige Interessen, Merkliste und bewusst gewählte Artikel an OpenAI. Ohne Spitznamen, Sitzungs-ID, Cookies oder Budget. Modell ${escapeHtml(state.ai.model)}.</p></div><button role="switch" aria-checked="${state.settings.ai}" aria-label="Echte KI verwenden" class="switch" data-toggle="ai" ${state.ai.configured ? '' : 'disabled'}></button></div>
    <p class="subtle">OpenAI kann Inhalte trotz store: false bis zu 30 Tage in Missbrauchsschutz-Protokollen aufbewahren. Du kannst die KI jederzeit ausschalten. Anzeigen und Empfehlungen erscheinen nur in diesem Demo-Shop; es wird keine externe Werbekampagne gebucht.</p>
  </section>`;
}
function settings() {
  main.innerHTML = `<section class="page"><div class="page-title"><div><h1>Du hast die Kontrolle.</h1><p class="subtle">Ändere eine Einstellung und beobachte ihre Wirkung. Die Auswahl gilt für deine aktuelle Teilnahme.</p></div><button class="secondary" data-view="shop">Zum Shop ↗</button></div><div class="settings-grid"><div><h3>Dein Experiment</h3><p class="subtle">Tracking aus stoppt neue Profil-Ereignisse. Das bisherige Profil kannst du löschen. Merkliste und Warenkorb funktionieren weiter.</p><p class="subtle">Personalisierung aus zeigt allgemeine Empfehlungen und Anzeigen. Dark Patterns lassen sich gemeinsam oder einzeln ausschalten.</p><p class="subtle">Wird Sneak into Basket ausgeschaltet, entfernt der Shop automatisch ergänzte Artikel aus dem Warenkorb.</p></div><div>${settingsPanel()}</div></div><div id="ai-panel-area">${aiPanel()}</div><div class="actions"><button class="secondary" data-delete-profile>Profil und Klickverlauf löschen</button></div></section>`;
}
function interestPanel() {
  const total = state.profile.reduce((sum, item) => sum + item.score, 0);
  return `<div class="panel"><h3>Vermutete Interessen</h3><p class="subtle">${total ? 'Anteil an den erfassten Aktionspunkten. Die Werte sind keine Wahrscheinlichkeiten für deine tatsächlichen Interessen.' : 'Öffne ein Produkt oder merke dir einen Fund. Dann erscheinen hier erste Vermutungen.'}</p>${state.uninterested ? '<p>Du hast angegeben, dass dich keines der Produkte interessiert. Die Empfehlungen sind deshalb allgemein.</p>' : ''}${state.profile.map(item => `<div class="interest"><div class="interest-title"><span>${item.category}${item.excluded ? ' · korrigiert' : ''}</span><span>${item.score} Pkt. · ${item.share} %</span></div><div class="bar"><span style="width:${item.share}%"></span></div><button class="text-button" data-exclude="${item.category}">${item.excluded ? 'Wieder berücksichtigen' : 'Trifft auf mich nicht zu'}</button></div>`).join('')}</div>`;
}
function eventsPanel() {
  return `<div class="panel"><h3>Worauf beruht die Vermutung?</h3><p class="subtle">Klick +1 · Produktseite +2 · Favorit +3 · Warenkorb +5</p><p class="subtle">Ein Produktaufruf zählt als Klick und geöffnete Produktseite. Automatisch ergänzte Warenkorbartikel fließen in das Interessenprofil nicht ein.</p><div class="event-list">${state.events.length ? [...state.events].reverse().map(event => `<div class="event"><div>${event.productName}<small>${labels[event.type]} · ${event.category}</small></div><span>+${state.weights[event.type]}<small>${new Date(event.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</small></span></div>`).join('') : '<p class="subtle">Bisher wurden keine Produktaktionen erfasst.</p>'}</div></div>`;
}
function profile() {
  main.innerHTML = `<section class="page"><div class="page-title"><div><h1>Dein Interessenprofil</h1><p class="subtle">${state.events.length < 8 ? 'Bisher gibt es wenige Signale. Die Vermutungen sind besonders unsicher.' : 'Deine Klicks zeigen mögliche Interessen. Deine Gründe für einen Klick bleiben offen.'}</p></div><button class="secondary" data-view="shop">Weiter stöbern ↗</button></div><div id="ai-panel-area">${aiPanel()}</div><div class="profile-grid">${interestPanel()}${eventsPanel()}</div>${personalizationArea()}<div class="actions"><button class="primary" data-view="report">Meine Auswertung ansehen →</button><button class="secondary danger" id="delete-participation">Gesamte Teilnahme löschen</button><button class="text-button" data-view="settings">Einstellungen öffnen</button></div></section>`;
}
function patternDistribution() {
  return `<details class="pattern-distribution"><summary>Zufällige Produktzuordnung ansehen</summary><p class="subtle">Pro Sitzung erhält jedes Produkt einen Typ. Eine neue Demonstration verteilt die Beispiele neu.</p><div class="event-list">${products.map(product => `<div class="event"><a href="/produkt/${product.id}" data-open="${product.id}">${product.name}</a><span>${patternLabels.find(([key]) => key === state.patternAssignments[product.id])?.[1]}${state.activePatterns[product.id] ? '' : ' · aus'}</span></div>`).join('')}</div></details>`;
}
function favorites() {
  const list = products.filter(product => state.favorites.includes(product.id));
  main.innerHTML = `<section class="page"><div class="page-title"><div><h1>Deine Merkliste</h1><p class="subtle">${list.length} Funde für später.</p></div><button class="secondary" data-view="shop">Weiter entdecken ↗</button></div><div class="product-grid">${list.length ? cards(list) : '<div class="empty"><h3>Noch nichts gemerkt?</h3><p class="subtle">Mit dem Herz am Produkt sammelst du deine Lieblingsfunde.</p></div>'}</div></section>`;
}
function cartRows(items = state.cartItems) {
  return items.map(item => {
    const product = products.find(product => product.id === item.productId);
    const sizeName = item.variantLabel ? ` · ${item.variantLabel}` : '';
    return `<div class="cart-row">
      <a href="/produkt/${product.id}" data-open="${product.id}" data-variant="${item.variantId || ''}"><img src="${product.image}" alt="${product.subtitle}"></a>
      <div><a class="product-name" href="/produkt/${product.id}" data-open="${product.id}" data-variant="${item.variantId || ''}">${product.name}</a><p class="subtle">${priceMarkup(product)} / Stück</p>
      ${item.variantDescription ? `<p class="cart-size-note">${item.variantDescription}</p>` : ''}
      ${item.needsSize ? '<p class="size-error">Größe fehlt · bitte auswählen</p>' : ''}
      ${product.variants.length > 1 || item.needsSize ? `<label class="cart-size-label">Größe <select data-cart-variant="${item.lineId}" aria-label="Größe für ${product.name}${sizeName}">${item.needsSize ? '<option value="" selected disabled>Bitte wählen</option>' : ''}${product.variants.map(variant => `<option value="${variant.id}" ${variant.id === item.variantId ? 'selected' : ''}>${variant.label}</option>`).join('')}</select></label>` : ''}
      ${item.automatic ? '<span class="automatic-label">Automatisch ergänzt · Sneak into Basket</span>' : ''}<button class="text-button" data-remove="${item.lineId}">Entfernen</button></div>
      <div class="quantity"><button data-cart="${product.id}" data-variant="${item.variantId || ''}" data-delta="-1" aria-label="Ein ${product.name}${sizeName} entfernen">−</button><span>${item.quantity}</span><button data-cart="${product.id}" data-variant="${item.variantId || ''}" data-delta="1" aria-label="Ein ${product.name}${sizeName} hinzufügen" ${item.needsSize ? 'disabled' : ''}>+</button></div>
      <span class="price">${euro(item.total / 100)}</span>
    </div>`;
  }).join('');
}
function cartSections() {
  const { selected, automatic } = separateCartItems(state.cartItems);
  const origin = automatic.length ? state.autoAdded[automatic[0].lineId] : null;
  return `<section class="selected-cart-items" aria-labelledby="selected-cart-title"><h2 id="selected-cart-title">Von dir ausgewählt</h2>${selected.length ? cartRows(selected) : '<p class="subtle">Du hast gerade keine selbst ausgewählten Artikel im Warenkorb.</p>'}</section>${automatic.length ? `<section class="automatic-cart-items" aria-labelledby="automatic-cart-title"><div class="section-head"><div><h2 id="automatic-cart-title">Vom Shop ergänzt</h2><p>Diese Artikel hast du nicht selbst ausgewählt. Sie sind bereits in der Gesamtsumme enthalten.</p></div><button class="text-button" id="remove-all-automatic">Alle Ergänzungen entfernen</button></div>${cartRows(automatic)}${origin ? `<details class="pattern-reflection" data-notice-product="${origin}" data-notice-pattern="sneak"><summary>Was fällt dir auf?</summary><p>Ein passendes Produkt ist ohne deine ausdrückliche Auswahl im Warenkorb gelandet. Möchtest du es wirklich mitbestellen?</p></details>` : ''}</section>` : ''}`;
}
function totalsMarkup() {
  return `<dl class="totals"><div><dt>Zwischensumme</dt><dd>${euro(state.totals.subtotal / 100)}</dd></div>${state.totals.savings ? `<div class="discount-total"><dt>Enthaltener Demo-Rabatt</dt><dd>−${euro(state.totals.savings / 100)}</dd></div>` : ''}<div><dt>Demo-Versand</dt><dd>Kostenlos</dd></div><div class="total-line"><dt>Gesamt</dt><dd>${euro(state.totals.total / 100)}</dd></div></dl>`;
}
function cart() {
  const hasItems = Object.keys(state.cart).length > 0;
  main.innerHTML = `<section class="page"><div class="page-title"><div><h1>Dein Warenkorb</h1><p class="subtle">Alle Produkte und Käufe sind fiktiv.</p></div><button class="secondary" data-view="shop">Weiter stöbern ↗</button></div>${hasItems ? `<div class="cart-layout"><div>${cartSections()}</div><aside class="panel order-summary"><h2>Deine Auswahl</h2>${totalsMarkup()}${budgetMarkup()}<button class="primary" data-view="checkout">Zum Demo-Checkout →</button><p class="subtle">Es entstehen keine Kosten.</p>${Object.keys(state.autoAdded).length ? '<p class="automatic-note">Der Shop hat passende Zusatzartikel automatisch ergänzt. Prüfe deine Auswahl vor dem Abschluss.</p>' : ''}</aside></div>` : '<div class="empty"><h3>Platz für deine nächsten Funde.</h3><p class="subtle">Öffne ein Produkt und lege es in den Warenkorb.</p></div>'}</section>`;
}
function checkoutPage() {
  if (!Object.keys(state.cart).length) {
    main.innerHTML = '<section class="page"><h1>Dein Warenkorb ist leer.</h1><button class="primary" data-view="shop">Produkte entdecken →</button></section>';
    return;
  }
  const delivery = '<h2>Deine Demo-Lieferung</h2><p>Alex Beispiel<br>Musterweg 12<br>12345 Musterstadt</p><p class="subtle">Für diesen Probekauf verwenden wir eine erfundene Adresse.</p><div class="delivery-option"><strong>Kostenloser Demo-Versand</strong><span>Lieferung in 2–4 Werktagen · Simulation</span></div>';
  const paymentMarkup = `<h2>Demo-Zahlungsart</h2><p class="subtle">Wähle eine fiktive Zahlungsart für den Ablauf.</p>${['Demo-Karte', 'Demo-Rechnung'].map(name => `<label class="payment-option"><input type="radio" name="payment" value="${name}" ${payment === name ? 'checked' : ''}><span>${name}${name === 'Demo-Karte' ? ' · •••• 4242' : ' · 14 Tage'}</span></label>`).join('')}`;
  const review = `<h2>Prüfe deine Auswahl</h2>${cartSections()}<p class="subtle">Lieferung an Alex Beispiel · Zahlung per ${payment}.</p>${Object.keys(state.autoAdded).length ? '<p class="automatic-note">Automatisch ergänzte Artikel sind Teil dieser Summe. Du kannst sie vor dem Abschluss entfernen.</p>' : ''}`;
  main.innerHTML = `<section class="page"><div class="page-title"><div><h1>Demo-Checkout</h1><p class="subtle">Ein fiktiver Kaufablauf für das Experiment.</p></div><button class="text-button" data-view="cart">Zurück zum Warenkorb</button></div><ol class="checkout-steps">${['Lieferung', 'Zahlung', 'Prüfen'].map((name, index) => `<li ${checkoutStep === index + 1 ? 'aria-current="step"' : ''}>${name}</li>`).join('')}</ol><div class="checkout-layout"><section class="panel checkout-content">${checkoutStep === 1 ? delivery : checkoutStep === 2 ? paymentMarkup : review}<div class="actions">${checkoutStep > 1 ? '<button class="secondary" id="checkout-back">Zurück</button>' : ''}${checkoutStep < 3 ? '<button class="primary" id="checkout-next">Weiter →</button>' : `<button class="primary" id="place-order" ${checkoutBusy ? 'disabled' : ''}>${checkoutBusy ? 'Wird abgeschlossen …' : 'Demo-Bestellung abschließen'}</button>`}</div><p class="subtle">Es wird keine Zahlung ausgelöst.</p></section><aside class="panel order-summary"><h2>Bestellübersicht</h2>${totalsMarkup()}${budgetMarkup()}<p class="subtle">${Object.values(state.cart).reduce((sum, count) => sum + count, 0)} Artikel im Warenkorb</p></aside></div></section>`;
}
function receipt() {
  const order = state.lastOrder;
  if (!order) {
    main.innerHTML = '<section class="page"><h1>Noch keine Demo-Bestellung</h1><button class="primary" data-view="shop">Zum Shop →</button></section>';
    return;
  }
  main.innerHTML = `<section class="page receipt"><div class="receipt-intro"><span class="receipt-check" aria-hidden="true"><svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m5 12 4 4L19 6"/></svg></span><h1>Dein Probekauf ist abgeschlossen.</h1><p class="subtle">${order.id} · ${new Date(order.at).toLocaleString('de-DE')}</p><p>Wie viel von deiner Auswahl hast du selbst gewählt?</p></div><div class="panel"><h2>Dein Demo-Einkauf</h2>${order.items.map(item => `<div class="receipt-row"><div>${item.quantity} × ${item.name}${item.variantDescription ? `<small class="receipt-size">${item.variantDescription}</small>` : ''}${item.automatic ? '<small>Automatisch ergänzt</small>' : ''}</div><span>${euro(item.price * item.quantity / 100)}</span></div>`).join('')}<p class="cart-total">Gesamt ${euro(order.totals.total / 100)}</p><p class="subtle">Alle Angaben sind fiktiv. Es erfolgt keine Zahlung oder Lieferung.</p></div><div class="actions"><button class="primary" id="finish-participation">Teilnahme beenden & auswerten →</button><button class="secondary" data-view="shop">Weiter entdecken</button></div></section>`;
}
function render() {
  clearInterval(carouselTimer);
  exposureObserver?.disconnect();
  updateCounts();
  if (view !== 'admin' && finalReport) view = 'report';
  else if (view !== 'admin' && !state.participant) { ownReport = null; view = 'join'; }
  if (view === 'join' && state.participant) view = 'shop';
  if (view !== 'admin' && state.participant?.completedAt) view = 'report';
  participationBanner();
  document.querySelectorAll('.nav-button').forEach(button => button.classList.toggle('active', button.dataset.view === view || (view === 'category' && button.dataset.view === 'categories')));
  const product = products.find(item => item.id === selectedProductId);
  document.title = view === 'product' && product ? `${product.name} — BLICK` : view === 'category' ? `${category || 'Kategorie'} — BLICK` : view === 'categories' ? 'Kategorien — BLICK' : 'BLICK — Finde dein nächstes Ding.';
  const pages = { shop, categories: categoryOverview, category: categoryPage, settings, profile, admin, favorites, cart, product: productPage, checkout: checkoutPage, receipt, join: joinPage, report: reportPage };
  (pages[view] || shop)();
  syncOnboarding();
  updateDynamicSignals();
  observeShopSignals();
}
function navigate(next) {
  if (next === 'checkout' && view !== 'checkout') {
    checkoutStep = 1;
    checkoutRequestId = crypto.randomUUID();
  }
  view = next;
  visitSerial += 1; exposureKeys.clear();
  if (next === 'admin') void loadAdmin();
  if (next === 'report' && !finalReport) { ownReport = null; void loadReport(); }
  const routes = { admin: '/admin', shop: '/', categories: '/kategorien', checkout: '/checkout', receipt: '/bestellung', report: '/auswertung', join: '/teilnehmen' };
  if (next === 'shop') category = 'Alle';
  history.pushState({}, '', routes[next] || `/#${next}`);
  render();
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
}
async function recordProductVisit(id) {
  if (!state.participant || state.participant.completedAt || !products.some(product => product.id === id)) return;
  await mutate('event', { type: 'click', productId: id }, false);
  await mutate('event', { type: 'detail', productId: id }, false);
}
async function openProduct(id, variantId) {
  if (variantId) selectedVariants[id] = variantId;
  selectedProductId = id;
  visitSerial += 1; exposureKeys.clear();
  view = 'product';
  history.pushState({}, '', `/produkt/${id}`);
  render();
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
  await recordProductVisit(id);
  if (view === 'product' && selectedProductId === id) refreshPersonalization();
}
function routeFromLocation() {
  selectedProductId = /^\/produkt\/(p\d+)$/.exec(location.pathname)?.[1] || null;
  const collectionSlug = /^\/kategorie\/([a-z-]+)$/.exec(location.pathname)?.[1];
  if (collectionSlug) {
    category = collections.find(item => item.slug === collectionSlug)?.name || '';
    view = 'category';
    return;
  }
  category = 'Alle';
  const routes = { '/admin': 'admin', '/kategorien': 'categories', '/checkout': 'checkout', '/bestellung': 'receipt', '/teilnehmen': 'join', '/auswertung': 'report' };
  view = selectedProductId ? 'product' : routes[location.pathname] || (['profile', 'settings', 'favorites', 'cart'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'shop');
}
function refreshPersonalization() {
  const area = document.querySelector('#personalization-area');
  if (area) area.innerHTML = `${advertisement()}${recommendations()}`;
  const panel = document.querySelector('#ai-panel-area');
  if (panel) panel.innerHTML = aiPanel();
  const carousel = document.querySelector('.hero-carousel');
  if (carousel) { carousel.outerHTML = heroCarousel(); updateCarousel(); }
  observeShopSignals();
}
function updateDynamicSignals() {
  if (!state) return;
  const remaining = Math.max(0, Math.ceil((state.offerEndsAt - Date.now()) / 1000));
  if (!remaining && state.participant && !finishing && !finalReport && !offerRefreshPending && Date.now() - lastOfferRefresh > 5000 && Object.values(state.pricing || {}).some(item => item.discountPercent)) {
    offerRefreshPending = true; lastOfferRefresh = Date.now();
    const participantId = state.participant.id;
    queue = queue.then(async () => {
      const updated = await api('state');
      if (finalReport || state?.participant?.id !== participantId) return;
      state = updated; render();
      toast('Die Angebotszeit ist abgelaufen. Es gelten wieder die regulären Preise.');
    }).catch(() => {}).finally(() => { offerRefreshPending = false; });
  }
  document.querySelectorAll('[data-countdown]').forEach(element => {
    element.textContent = remaining ? `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}` : 'Angebotszeit abgelaufen';
  });
  document.querySelectorAll('[data-live]').forEach(element => {
    const product = products.find(item => item.id === element.dataset.live);
    const phase = Math.floor(Date.now() / 15000) % 3;
    const messages = [`${product.viewers} Personen sehen sich dieses Produkt gerade an.`, 'Gerade wurde dieses Produkt gekauft.', 'Vor 2 Minuten zum Warenkorb hinzugefügt.'];
    element.textContent = messages[phase];
  });
}
async function handleButton(button) {
  if (await handleWorkshopButton(button)) return;
  if (button.dataset.category) { openCategory(button.dataset.category); return; }
  if (button.dataset.slide) {
    carouselPaused = true;
    carouselIndex += Number(button.dataset.slide);
    updateCarousel();
  }
  if (button.dataset.slideIndex !== undefined) {
    carouselPaused = true;
    carouselIndex = Number(button.dataset.slideIndex);
    updateCarousel();
  }
  if (button.id === 'carousel-pause') { carouselPaused = !carouselPaused; updateCarousel(); }
  if (button.dataset.productPattern) {
    const productId = button.dataset.productPattern;
    await mutate('pattern', { productId, enabled: state.disabledProductPatterns.includes(productId) });
  }
  if (button.dataset.favorite) {
    if (await mutate('favorite', { productId: button.dataset.favorite })) toast('Merkliste aktualisiert.');
  }
  if (button.dataset.cart) {
    const product = products.find(item => item.id === button.dataset.cart);
    const delta = Number(button.dataset.delta);
    const variantId = button.hasAttribute('data-variant') ? button.dataset.variant || undefined : selectedVariant(product)?.id;
    if (delta > 0 && product.variants.length > 1 && !variantId) {
      if (view !== 'product' || selectedProductId !== product.id) {
        await openProduct(product.id);
      }
      document.querySelector('#size-error').hidden = false;
      document.querySelector('#size-picker').scrollIntoView({ block: 'center' });
      document.querySelector('input[name="product-size"]').focus({ preventScroll: true });
      return;
    }
    if (await mutate('cart', { productId: product.id, variantId, delta })) toast(delta > 0 ? 'Im fiktiven Warenkorb.' : 'Warenkorb aktualisiert.');
  }
  if (button.id === 'remove-all-automatic') await mutate('cart/automatic/remove', {});
  if (button.dataset.remove) await mutate('cart/remove', { lineId: button.dataset.remove });
  if (button.dataset.toggle) {
    const enableAI = button.dataset.toggle === 'ai' && !state.settings.ai;
    if (enableAI && !confirm('Zusammengefasste Produktaktionen und Reaktionen auf Werbung und Verkaufstricks, die zugeteilte Mission, freiwillige Interessen, Merkliste und bewusst gewählte Artikel an OpenAI senden? Ohne Namen, Cookies und Budget. OpenAI kann Inhalte bis zu 30 Tage in Missbrauchsschutz-Protokollen aufbewahren.')) return;
    button.disabled = true;
    await mutate('settings', { [button.dataset.toggle]: !state.settings[button.dataset.toggle], ...(enableAI ? { aiConsent: true } : {}) });
    button.disabled = false;
  }
  if (button.dataset.exclude) {
    const selected = button.dataset.exclude;
    await mutate('profile', { excluded: state.excluded.includes(selected) ? state.excluded.filter(item => item !== selected) : [...state.excluded, selected] });
  }
  if (button.hasAttribute('data-delete-profile')) {
    if (await mutate('profile/delete', {})) toast('Profil und Klickverlauf gelöscht.');
  }
  if (button.id === 'uninterested') await mutate('uninterested', { value: !state.uninterested });
  if (button.id === 'refresh-ai') await mutate('ai/refresh', {});
  if (button.id === 'reset-session' && confirm('Alle Aktionen, Einstellungen, Favoriten und den Warenkorb dieser Sitzung zurücksetzen?')) {
    if (await mutate('reset', {})) toast('Eine neue Demonstration kann beginnen.');
  }
  if (button.id === 'start-private') await mutate('settings', { tracking: false });
  if (button.id === 'checkout-next') { checkoutStep += 1; render(); }
  if (button.id === 'checkout-back') { checkoutStep -= 1; render(); }
  if (button.id === 'place-order' && !checkoutBusy) {
    checkoutBusy = true;
    button.disabled = true;
    const result = await mutate('checkout', { requestId: checkoutRequestId, cartVersion: state.cartVersion }, false);
    checkoutBusy = false;
    if (result) navigate('receipt');
    else {
      try { state = await api('state'); } catch { /* Die bestehende Übersicht bleibt bei einem Verbindungsfehler erhalten. */ }
      if (state.lastOrder?.requestId === checkoutRequestId) navigate('receipt');
      else render();
    }
  }
}
document.addEventListener('click', async event => {
  const control = event.target.closest('button, a[data-open], a[data-view], a[data-category]');
  if (!control || control.disabled) return;
  if (control.tagName === 'A' && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)) return;
  if (control.dataset.category) { event.preventDefault(); openCategory(control.dataset.category); return; }
  if (control.dataset.open) {
    event.preventDefault();
    if (control.dataset.adClick) trackObservation('ad_click', control.dataset.adClick);
    await openProduct(control.dataset.open, control.dataset.variant);
    return;
  }
  if (control.dataset.view) {
    event.preventDefault();
    navigate(control.dataset.view);
    return;
  }
  try { await handleButton(control); } catch (error) { toast(error.message); }
});
document.addEventListener('input', event => {
  if (event.target.id === 'search') { query = event.target.value; renderCatalog(); }
});
document.addEventListener('change', async event => {
  if (event.target.id === 'admin-round') { adminRoundId = event.target.value; adminSelectedId = null; await loadAdmin(); }
  if (event.target.name === 'product-size') {
    selectedVariants[selectedProductId] = event.target.value;
    updateSizeSelection();
  }
  if (event.target.id === 'size-system') {
    shoeSizeSystem = event.target.value;
    const product = products.find(item => item.id === selectedProductId);
    document.querySelector('#size-picker-area').innerHTML = sizePicker(product);
    document.querySelector('#size-system').focus({ preventScroll: true });
  }
  if (event.target.dataset.cartVariant) {
    await mutate('cart/variant', { lineId: event.target.dataset.cartVariant, variantId: event.target.value });
  }
  if (event.target.id === 'category-select') openCategory(event.target.value);
  if (event.target.id === 'sort') { sort = event.target.value; renderCatalog(); }
  if (event.target.name === 'payment') payment = event.target.value;
});
window.addEventListener('popstate', async () => {
  routeFromLocation();
  visitSerial += 1; exposureKeys.clear();
  if (view === 'admin') void loadAdmin();
  if (view === 'report' || state.participant?.completedAt) void loadReport();
  render();
  if (view === 'product') {
    await recordProductVisit(selectedProductId);
    refreshPersonalization();
  }
});
window.addEventListener('focus', async () => {
  if (!state || finalReport || finishing || checkoutBusy || document.activeElement?.matches('input, select, textarea')) return;
  try { state = await api('state'); if (view === 'admin') await loadAdmin(); else if (view === 'report' || state.participant?.completedAt) await loadReport(); render(); } catch (error) { toast(error.message); }
});
setInterval(updateDynamicSignals, 1000);
let polling = false;
setInterval(async () => {
  if (!state || finalReport || finishing || polling || !['pending', 'processing'].includes(state.ai.status)) return;
  polling = true;
  try {
    state = await api('state');
    refreshPersonalization();
  } catch { /* Ein späterer Poll kann die Verbindung wiederherstellen. */ }
  finally { polling = false; }
}, 2000);
async function init() {
  try {
    const catalog = await api('catalog');
    products = catalog.products;
    categories = catalog.categories;
    collections = catalog.collections;
    state = await api('state');
    routeFromLocation();
    render();
    if (view === 'admin') await loadAdmin();
    if (view === 'report') await loadReport();
    if (view === 'product') { await recordProductVisit(selectedProductId); refreshPersonalization(); }
  } catch {
    main.innerHTML = '<div class="error"><h1>Der Shop ist gerade nicht erreichbar.</h1><p>Prüfe die Verbindung und lade die Seite erneut.</p><button class="secondary" id="retry">Erneut versuchen</button></div>';
    document.querySelector('#retry').onclick = init;
  }
}
function budgetMarkup(compact = false) {
  const budget = state.budget;
  if (!budget) return '';
  const remainder = budget.remaining;
  return `<div class="budget-display ${compact ? 'compact' : ''} ${remainder < 0 ? 'over-budget' : ''}"><strong>${remainder < 0 ? `${euro(-remainder / 100)} über Budget` : `${euro(remainder / 100)} übrig`}</strong><span>Budget ${euro(budget.limit / 100)} · bestellt ${euro(budget.spent / 100)} · Warenkorb ${euro(budget.cart / 100)}</span>${compact ? '' : `<p>${budget.mode === 'hard' ? 'Festes Limit: Bestellungen über dem verbleibenden Budget werden verhindert.' : 'Orientierungsbudget: Du kannst es im Experiment überschreiten.'}</p>`}</div>`;
}
function missionCard(mission, expanded = false) {
  if (!mission) return '';
  return `<div class="mission-card"><span class="mission-label">Deine zufällige Einkaufsmission</span><h2 ${expanded ? 'id="mission-title"' : ''}>${escapeHtml(mission.title)}</h2><p>${escapeHtml(mission.task)}</p>${expanded ? `<p class="mission-attention">${escapeHtml(mission.attention)}</p><p class="subtle">Welche Artikel brauchst du für dein Ziel wirklich? Welche würdest du ohne die Shop-Signale wählen? Es gibt keine vorgegebene richtige Produktauswahl.</p>` : '<p class="mission-attention">Achte darauf, was deine Kaufentscheidung beeinflusst.</p>'}</div>`;
}
function missionReport(report) {
  const mission = report.participant.mission;
  if (!mission) return '';
  const items = report.orders.flatMap(order => order.items);
  const names = automatic => [...new Set(items.filter(item => Boolean(item.automatic) === automatic).map(item => item.name))].map(escapeHtml).join(', ');
  return `<section class="panel mission-report"><span class="mission-label">Deine Mission · deine Auswahl</span><h2>${escapeHtml(mission.title)}</h2><p>${escapeHtml(mission.task)}</p><dl class="report-facts"><div><dt>Bewusst bestellt</dt><dd>${names(false) || 'Noch keine selbst gewählten Produkte bestellt.'}</dd></div><div><dt>Automatische Ergänzungen mitbestellt</dt><dd>${names(true) || 'Keine automatischen Ergänzungen mitbestellt.'}</dd></div></dl><p><strong>Dein Rückblick:</strong> Passt dein Einkauf zu deiner Mission? Was war nötig, was kam unterwegs dazu? Welche Rolle hatten Werbung, Angebote oder automatische Ergänzungen?</p><p class="subtle">Die Mission wurde zufällig zugeteilt. Ein dafür gekauftes Produkt muss keine persönliche Vorliebe sein. Auch bewusst auf einen Kauf zu verzichten ist eine Entscheidung.</p></section>`;
}
function participationBanner() {
  const banner = document.querySelector('#participation-banner');
  if (!state.participant || view === 'admin') { banner.hidden = true; return; }
  banner.hidden = false;
  banner.innerHTML = `<div><strong>${escapeHtml(state.participant.alias)}</strong><span>${escapeHtml(state.participant.roundName)} · ${state.participant.id.slice(0, 8)}</span></div>${budgetMarkup(true)}<button class="text-button mission-reminder" id="show-mission">Deine Mission ↗</button><button class="secondary" ${state.participant.completedAt ? 'data-view="report"' : 'id="finish-participation"'}>${state.participant.completedAt ? 'Meine Auswertung' : 'Teilnahme beenden'}</button>`;
}
let onboardingStep = 0;
function joinPage() {
  // The shop is the real background of the entry dialog, not a separate landing page.
  shop();
}
function syncOnboarding() {
  const missionDialog = document.querySelector('#mission-dialog');
  if (!state.participant && missionDialog.open) missionDialog.close();
  const dialog = document.querySelector('#onboarding-dialog');
  const needed = view !== 'admin' && !state.participant && !finalReport;
  if (!needed) {
    if (dialog.open) dialog.close();
    document.body.classList.remove('onboarding-open');
    if (state.participant || finalReport) { dialog.replaceChildren(); delete dialog.dataset.round; onboardingStep = 0; }
    return;
  }
  const round = state.workshop;
  const roundKey = `${round?.id}:${round?.open}:${state.mission?.id}`;
  if (dialog.dataset.round !== roundKey) {
    onboardingStep = 0;
    dialog.dataset.round = roundKey;
    dialog.innerHTML = round?.open ? `<form id="join-form" class="onboarding-form" novalidate>
      <div class="onboarding-top"><span class="wordmark">blick<span>®</span></span><span id="onboarding-progress" aria-live="polite">Schritt 1 von 3</span></div>
      <div class="onboarding-progress" aria-hidden="true"><span></span><span></span><span></span></div>
      <section data-onboarding-step="0"><h1 id="onboarding-title" tabindex="-1">Wie dürfen wir dich nennen?</h1><p>Für diese Runde bekommst du eine zufällige Aufgabe.</p>${missionCard(state.mission)}<label for="join-alias">Dein Spitzname</label><input id="join-alias" name="alias" required minlength="2" maxlength="32" autocomplete="off" placeholder="Zum Beispiel Sonnenfuchs"><p class="subtle">Ein Spitzname reicht. Bitte keinen vollständigen Namen verwenden.</p></section>
      <section data-onboarding-step="1" hidden><h1 tabindex="-1">Dein Budget. Deine Auswahl.</h1><p>Wähle passende Produkte für deine Mission innerhalb dieses Budgets. Alles im Shop ist fiktiv.</p><label for="join-budget">Dein Einkaufsbudget in Euro</label><div class="onboarding-budget"><input id="join-budget" name="budget" type="number" min="1" max="10000" step="0.01" value="${(round.budget / 100).toFixed(2)}" ${round.ownBudget ? '' : 'readonly'} required><span aria-hidden="true">€</span></div><p class="subtle">${round.budgetMode === 'hard' ? 'Festes Limit: Bestellungen über deinem Gesamtbudget werden verhindert.' : 'Ein Orientierungsbudget: Du darfst es überschreiten und siehst das später in deiner Auswertung.'}${round.ownBudget ? '' : ' Die Workshop-Leitung gibt den Betrag vor.'}</p>
      <details class="onboarding-preferences"><summary>Deine Interessen angeben <span>freiwillig</span></summary><p>Damit Empfehlungen auch auf deinen eigenen Angaben beruhen können.</p><fieldset><legend>Was interessiert dich?</legend>${categories.map(item => `<label class="check-label"><input type="checkbox" name="interests" value="${escapeHtml(item)}"><span>${escapeHtml(item)}</span></label>`).join('')}</fieldset><label for="join-goal">Wofür stöberst du?</label><select id="join-goal" name="goal"><option value="explore">Einfach entdecken</option><option value="self">Für mich selbst</option><option value="gift">Ein Geschenk suchen</option></select></details></section>
      <section data-onboarding-step="2" hidden><h1 tabindex="-1">Du hast die Kontrolle.</h1><p>Der Shop ist ein Experiment mit Werbung, Empfehlungen und simulierten Verkaufstricks. Dein Profil ist eine Vermutung über Produktinteressen.</p><div class="onboarding-notice"><p>Deine Teilnahme liegt nur im RAM. Beim Abschluss werden einzelne Klickereignisse gelöscht; dein Profil bleibt für die Leitung bis zum Rundenende sichtbar und wird dann gelöscht.</p>${state.ai.configured ? '<p>Mit KI gehen zusammengefasste Produktaktionen und Reaktionen auf Werbung und Verkaufstricks, die zugeteilte Mission, freiwillige Interessen, Merkliste und bewusst gewählte Artikel an OpenAI – ohne Spitznamen, Cookies oder Budget. OpenAI kann Inhalte bis zu 30 Tage in Missbrauchsschutz-Protokollen aufbewahren.</p>' : ''}</div>
      <label class="check-label"><input type="checkbox" name="tracking" checked><span>Produktaktionen und sichtbare Werbung für meine Auswertung erfassen.</span></label>${state.ai.configured ? '<p class="onboarding-ai-choice">Mit <strong>„Mit KI starten“</strong> stimmst du der oben beschriebenen Übermittlung an OpenAI zu. Die KI startet dann direkt für Werbung, Empfehlungen und dein Abschlussprofil. Du kannst auch ohne externe KI teilnehmen.</p>' : '<p class="subtle">Die lokale Punkteauswertung ist aktiv. Eine externe KI ist gerade nicht eingerichtet.</p>'}
      <details class="onboarding-details"><summary>Alle Hinweise zum Experiment</summary><p>Countdown, Lagerknappheit und Live-Aktivitäten sind simuliert. Automatische Zusatzartikel können im Warenkorb landen. Alle Verkaufstricks, Werbung und Personalisierung lassen sich ausschalten; Tracking lässt sich stoppen und die Teilnahme löschen.</p><p>Admins können Profile einzeln löschen oder die Runde beenden und alle Daten entfernen. Ein Serverneustart löscht die Daten ebenfalls. Verlassene laufende Teilnahmen verfallen nach 30 Minuten ohne Aktivität, spätestens nach zwei Stunden. Logo-Klicks und Neuladen setzen deine laufende Teilnahme nicht zurück.</p><p>Die ausführliche Abschlussauswertung bleibt nur im offenen Tab. Beim Schließen oder Neuladen wird sie verworfen. Die Zusammenfassung für die Leitung bleibt bis zum Rundenende im RAM. Du kannst auch diese selbst löschen.</p></details>
      <label class="check-label onboarding-informed"><input type="checkbox" name="informed" required><span>Ich habe die Hinweise gelesen und möchte am fiktiven Experiment teilnehmen.</span></label></section>
      <p class="form-error" role="alert" hidden></p><div class="onboarding-actions"><button class="text-button" type="button" id="onboarding-back" hidden>← Zurück</button><button class="primary" type="submit" id="onboarding-next" data-ai-start="true" aria-label="Weiter zum Budget">Weiter <span aria-hidden="true">→</span></button></div>${state.ai.configured ? '<button class="text-button onboarding-without-ai" type="submit" data-ai-start="false" id="onboarding-local" hidden>Ohne KI starten</button>' : ''}<div class="onboarding-footer"><span>${escapeHtml(round.name)}</span><button class="text-button" type="button" data-view="admin">Workshop verwalten</button></div>
    </form>` : `<div class="onboarding-form"><span class="wordmark">blick<span>®</span></span><h1 id="onboarding-title">Die Runde ist gerade geschlossen.</h1><p>Die Workshop-Leitung kann eine Runde öffnen. Dann kannst du direkt hier mitmachen.</p><div class="actions"><button class="primary" id="reload-participation">Erneut prüfen →</button><button class="text-button" data-view="admin">Workshop verwalten</button></div></div>`;
    dialog.querySelector('.onboarding-progress span')?.classList.add('reached');
    dialog.oncancel = event => event.preventDefault();
  }
  if (!dialog.open) {
    dialog.showModal();
    document.body.classList.add('onboarding-open');
    (dialog.querySelector('[data-onboarding-step]:not([hidden]) input') || dialog.querySelector('button'))?.focus({ preventScroll: true });
  }
}
function showOnboardingStep(step) {
  onboardingStep = step;
  const dialog = document.querySelector('#onboarding-dialog');
  const sections = [...dialog.querySelectorAll('[data-onboarding-step]')];
  for (const [index, section] of sections.entries()) { section.hidden = index !== step; section.querySelector('h1').id = index === step ? 'onboarding-title' : ''; }
  dialog.querySelector('#onboarding-progress').textContent = `Schritt ${step + 1} von 3`;
  dialog.querySelectorAll('.onboarding-progress span').forEach((part, index) => part.classList.toggle('reached', index <= step));
  dialog.querySelector('#onboarding-back').hidden = step === 0;
  const local = dialog.querySelector('#onboarding-local');
  if (local) local.hidden = step !== 2;
  const next = dialog.querySelector('#onboarding-next');
  next.innerHTML = step === 2 ? `${state.ai.configured ? 'Mit KI starten' : 'Shoppen starten'} <span aria-hidden="true">→</span>` : 'Weiter <span aria-hidden="true">→</span>';
  next.setAttribute('aria-label', ['Weiter zum Budget', 'Weiter zu den Hinweisen', state.ai.configured ? 'Mit KI starten' : 'Teilnahme starten'][step]);
  dialog.querySelector('.form-error').hidden = true;
  dialog.scrollTop = 0;
  const current = sections[step];
  (step < 2 ? current.querySelector('input') : current.querySelector('h1')).focus({ preventScroll: true });
}
function validateOnboardingStep() {
  const section = document.querySelector(`[data-onboarding-step="${onboardingStep}"]`);
  for (const input of section.querySelectorAll('input, select')) {
    if (!input.checkValidity()) { input.reportValidity(); return false; }
  }
  const alias = document.querySelector('#join-alias');
  if (onboardingStep === 0 && !/^[\p{L}\p{N} _.-]{2,32}$/u.test(alias.value.trim())) {
    alias.setCustomValidity('Bitte verwende 2–32 Zeichen: Buchstaben, Zahlen, Leerzeichen, Punkt oder Bindestrich.');
    alias.reportValidity();
    alias.oninput = () => alias.setCustomValidity('');
    return false;
  }
  return true;
}
function influenceReport(report) {
  const summary = report.persuasion;
  if (!summary) return '';
  const names = { ads: 'Werbung', countdown: 'Zeitdruck', scarcity: 'Knappheit', activity: 'Soziale Bestätigung', sneak: 'Automatische Ergänzungen' };
  const questions = report.analysis?.reflectionQuestions || [];
  const rows = ['countdown', 'scarcity', 'activity'].map(key => {
    const signal = summary.patterns[key];
    return `<div><dt>${names[key]} gesehen</dt><dd>${signal.views}<small>${signal.cartAfterView} spätere Warenkorbaktionen · ${signal.hintsOpened} Hinweise geöffnet · ${signal.disabled} × ausgeschaltet</small></dd></div>`;
  }).join('');
  return `<section class="panel influence-report"><h2>Werbung und deine Reaktionen</h2><dl class="report-facts"><div><dt>Anzeigen gesehen / angeklickt</dt><dd>${summary.ads.views} / ${summary.ads.clicks}<small>${summary.ads.cartAfterClick} spätere Warenkorbaktionen am beworbenen Produkt</small></dd></div>${rows}<div><dt>Automatische Artikel</dt><dd>${summary.automaticItems.added} ergänzt · ${summary.automaticItems.removed} entfernt<small>${summary.automaticItems.ordered} Stück bestellt</small></dd></div></dl><p class="subtle">${escapeHtml(summary.note)}</p>${questions.length ? `<h3>Fragen der KI zu deinem Durchlauf</h3>${questions.map(item => `<p><strong>${names[item.signal]}:</strong> ${escapeHtml(item.question)}</p>`).join('')}` : '<p class="subtle">Frage dich: Hättest du dieselbe Auswahl ohne Werbung, Zeitdruck oder automatische Ergänzungen getroffen?</p>'}<p>Diese Beobachtungen zeigen keine bewiesene Manipulation. Du kennst deine Kaufgründe besser als die KI.</p></section>`;
}
function reportMarkup(report, adminView = false) {
  const participant = report.participant;
  const money = report.budget;
  const productNames = ids => ids.map(id => products.find(item => item.id === id)?.name).filter(Boolean).map(escapeHtml).join(', ') || 'Keine';
  const signalText = report.settings.tracking ? 'Erfasst bei eingeschaltetem Tracking. Frühere Lücken bleiben möglich.' : 'Tracking ist ausgeschaltet. Diese Zahlen können unvollständig sein.';
  return `<div class="report-content" data-ui>${missionReport(report)}<div class="report-metrics"><div><span>Ursprüngliches Budget</span><strong>${euro(money.limit / 100)}</strong></div><div><span>Bestellte Artikel</span><strong>${euro(money.spent / 100)}</strong></div><div class="${money.overspent ? 'over-budget' : ''}"><span>${money.overspent ? 'Budget überschritten um' : 'Vom Budget verbleibend'}</span><strong>${euro((money.overspent || money.limit - money.spent) / 100)}</strong></div><div><span>Automatische Artikel bestellt</span><strong>${euro(report.automaticTotal / 100)}</strong></div></div>
  ${money.cart ? `<p class="automatic-note">Noch nicht bestellt: ${euro(money.cart / 100)} im Warenkorb. Diese Summe zählt nicht zu den Ausgaben.</p>` : ''}
  <div class="report-columns"><section class="panel"><h2>Vermutete Interessen</h2><p>${escapeHtml(report.explanation)}</p>${report.profile.filter(item => item.score > 0).map(item => `<div class="report-interest"><div><span>${escapeHtml(item.category)}${item.excluded ? ' · ausgeschlossen' : ''}</span><span>${item.score} Pkt. · ${item.share} %</span></div><div class="bar"><span style="width:${item.share}%"></span></div></div>`).join('')}<p class="subtle">Anteile an Aktionspunkten, keine Wahrscheinlichkeiten.</p>${report.aiError ? `<p class="error">${escapeHtml(report.aiError)}</p>` : ''}${report.analysis ? `<h3>Dein KI-Interessenprofil</h3><p class="subtle">${escapeHtml(report.analysis.model)} · Stand: ${report.analysis.eventCount} erfasste Aktionen</p><p>${escapeHtml(report.analysis.summary)}</p><p>${escapeHtml(report.analysis.uncertainty)}</p>` : '<p class="subtle">Lokale Punkteauswertung · keine KI-Auswertung verfügbar.</p>'}</section>
  ${influenceReport(report)}</div>
  <section class="panel"><h2>Deine Auswahl</h2><p><strong>Freiwillige Interessen:</strong> ${escapeHtml(report.preferences?.interests.join(', ') || 'Keine angegeben')}</p><p><strong>Einkaufsziel:</strong> ${{ self: 'Für mich selbst', gift: 'Ein Geschenk suchen', explore: 'Einfach entdecken' }[report.preferences?.goal] || 'Nicht angegeben'}</p><p><strong>Angesehen:</strong> ${productNames(report.viewedProducts)}</p><p><strong>Merkliste:</strong> ${productNames(report.favorites)}</p>${report.orders.length ? report.orders.map(order => `<details class="order-detail"><summary>${escapeHtml(order.id)} · ${euro(order.totals.total / 100)}</summary>${order.items.map(item => `<div class="receipt-row"><div>${item.quantity} × ${escapeHtml(item.name)}${item.variantDescription ? `<small>${escapeHtml(item.variantDescription)}</small>` : ''}${item.automatic ? '<small>Automatisch ergänzt</small>' : ''}</div><span>${euro(item.price * item.quantity / 100)}</span></div>`).join('')}</details>`).join('') : '<p>Bisher keine Demo-Bestellung abgeschlossen.</p>'}</section>
  <section class="panel"><h2>Wie gut passt das Profil?</h2>${adminView ? `<p>Selbsteinschätzung: ${({ yes: 'Trifft zu', partly: 'Teilweise', no: 'Trifft nicht zu' })[participant.feedback] || 'Noch keine Rückmeldung'}.</p>` : `<div class="actions">${[['yes', 'Trifft zu'], ['partly', 'Teilweise'], ['no', 'Trifft nicht zu']].map(([value, label]) => `<button class="secondary" data-feedback="${value}" aria-pressed="${participant.feedback === value}">${label}</button>`).join('')}</div>`}<p>${escapeHtml(report.uncertainty)}</p></section>
  <details class="panel"><summary>Erfasste Aktionen ansehen (${report.actions})</summary><div class="event-list">${report.rawDeleted ? '<p>Einzelne Klickereignisse wurden beim Abschluss gelöscht; nur die Zusammenfassung bleibt bis zum Rundenende.</p>' : ''}${[...report.events].reverse().map(event => `<div class="event"><div>${escapeHtml(event.productName)}<small>${labels[event.type]} · ${escapeHtml(event.category)}</small></div><span>${new Date(event.at).toLocaleTimeString('de-DE')}</span></div>`).join('') || '<p>Keine Produktaktionen erfasst.</p>'}</div></details></div>`;
}
async function loadReport() {
  if (finalReport) return;
  const request = ++reportRequest;
  try { const report = await api('report'); if (request !== reportRequest || finalReport) return; ownReport = report; if (view === 'report') render(); }
  catch (error) { toast(error.message); }
}
function reportPage() {
  const report = finalReport || ownReport;
  if (!report) {
    main.innerHTML = '<section class="page"><h1>Deine Auswertung</h1><p role="status">Wird geladen …</p></section>'; return;
  }
  const participant = report.participant;
  main.innerHTML = `<section class="page report-page"><div class="page-title"><div><h1>Deine Auswertung</h1><p>${escapeHtml(participant.alias)} · ${escapeHtml(participant.roundName)}</p><p class="subtle">${finalReport ? 'Dein Interessenprofil und die Zusammenfassung bleiben für die Workshop-Leitung bis zum Rundenende im RAM. Die einzelnen Klickereignisse sind auf dem Server gelöscht. Diese ausführliche Tab-Auswertung wird beim Schließen oder Neuladen verworfen.' : 'Zwischenstand deiner laufenden Teilnahme'}</p></div>${finalReport ? '' : '<button class="secondary" id="refresh-report">Aktualisieren</button>'}</div>${reportMarkup(report)}<div class="actions">${finalReport ? '<button class="primary" id="close-final-report">Tab-Auswertung schließen →</button><button class="secondary danger" id="erase-completed">Auch mein Profil beim Admin löschen</button>' : '<button class="primary" data-view="shop">Weiter stöbern →</button><button class="secondary" id="finish-participation">Teilnahme beenden</button><button class="secondary danger" id="delete-participation">Meine gesamte Teilnahme löschen</button>'}</div></section>`;
}

async function loadAdmin(roundId = adminRoundId, participantId = adminSelectedId) {
  const request = ++adminRequest;
  try {
    const status = await api('admin/status');
    let data = null, detail = null;
    if (status.authenticated) {
      data = await api(`admin/overview${roundId ? `?round=${encodeURIComponent(roundId)}` : ''}`);
      if (participantId) detail = await api(`admin/participant?id=${encodeURIComponent(participantId)}`);
    }
    if (request !== adminRequest) return;
    adminStatus = status; adminOverview = data; adminDetail = detail;
    adminRoundId = data?.round.id || null; adminSelectedId = detail?.participant.id || null;
    if (view === 'admin') render();
  } catch (error) { if (request === adminRequest) { adminDetail = null; adminSelectedId = null; adminOverview = null; toast(error.message); if (view === 'admin') { main.innerHTML = '<section class="page"><h1>Live-Auswertung nicht verfügbar</h1><p>Die Teilnahme wurde möglicherweise beendet oder gelöscht.</p><button class="secondary" id="refresh-admin">Aktualisieren</button></section>'; } } }
}
function admin() {
  if (!adminStatus) { main.innerHTML = '<section class="page"><h1>Workshop-Verwaltung</h1><p role="status">Wird geladen …</p></section>'; return; }
  if (!adminStatus.authenticated) {
    main.innerHTML = `<section class="page admin-page"><div class="page-title"><div><h1>Workshop-Verwaltung</h1><p>Laufende und fertige Interessenprofile dieser Runde. Nur im RAM; beim Rundenende alle löschen.</p></div></div><form id="admin-login" class="panel workshop-form login-form"><h2>Als Admin anmelden</h2>${adminStatus.configured ? '<label>Admin-Passwort<input type="password" name="password" required autocomplete="current-password" maxlength="256"></label><p class="form-error" role="alert" hidden></p><button class="primary" type="submit">Anmelden →</button>' : '<p>Die Verwaltung ist gesperrt. Hinterlege zuerst ADMIN_PASSWORD in der Server-Konfiguration und starte den Server neu.</p>'}</form></section>`; return;
  }
  if (!adminOverview) return;
  const { round, rounds, summary, participants } = adminOverview;
  main.innerHTML = `<section class="page admin-page" data-ui><div class="page-title"><div><h1>Workshop-Verwaltung</h1><p>${participants.length} Teilnahmen · ${summary.completed} abgeschlossen · ${escapeHtml(round.name)}</p></div><div class="actions"><button class="secondary" id="refresh-admin">Aktualisieren</button><button class="text-button" id="admin-logout">Abmelden</button></div></div><div class="admin-toolbar"><label>Workshop-Runde<select id="admin-round">${rounds.map(item => `<option value="${item.id}" ${round.id === item.id ? 'selected' : ''}>${escapeHtml(item.name)}</option>`).join('')}</select></label><button class="secondary" id="round-open" data-round-open="${!round.open}">${round.open ? 'Teilnahme schließen' : 'Teilnahme öffnen'}</button><a href="/teilnehmen" class="text-button">Teilnahme-Seite ↗</a></div>
  ${adminDetail ? `<section class="admin-profile-detail"><div class="section-head"><div><h2>${escapeHtml(adminDetail.participant.alias)} · ${adminDetail.participant.id.slice(0, 8)}</h2><p>${adminDetail.participant.completedAt ? 'Abgeschlossen' : 'Laufende Teilnahme'}</p></div><button class="secondary" id="close-admin-profile">Zur Übersicht</button></div>${!adminDetail.participant.completedAt ? `<details class="panel"><summary>Schalter dieser Person ändern</summary><p class="subtle">Wirkt nur auf diese Teilnahme. Die Person sieht die Änderung beim nächsten Seitenaufruf.</p>${settingLabels.map(([key, label, description]) => `<div class="setting"><div><strong>${label}</strong><p>${description}</p></div><button class="switch" role="switch" aria-label="${label} für diese Person" aria-checked="${adminDetail.settings[key]}" data-admin-setting="${key}"></button></div>`).join('')}</details>` : ''}${reportMarkup(adminDetail, true)}<button class="secondary danger" data-delete-participant="${adminDetail.participant.id}">Diese Teilnahme löschen</button></section>` : `<div class="report-metrics"><div><span>Ausgaben insgesamt</span><strong>${euro(summary.spent / 100)}</strong></div><div><span>Ausgaben pro Teilnahme</span><strong>${euro(summary.averageSpent / 100)}</strong></div><div><span>Über Budget</span><strong>${summary.overspent} von ${summary.participants}</strong></div><div><span>Anzeigen angeklickt / gesehen</span><strong>${summary.adClicks} / ${summary.adViews}</strong></div></div><section class="panel"><h2>Alle Interessenprofile ansehen</h2>${participants.length ? `<div class="participant-list">${participants.map(item => `<div class="participant-row"><div><button class="text-button" data-inspect-participant="${item.id}">${escapeHtml(item.alias)} ↗</button><small>${item.id.slice(0, 8)} · ${item.completedAt ? 'Abgeschlossen' : 'Läuft'} · ${item.actions} Aktionen</small></div><div><strong>${euro(item.spent / 100)}</strong><small>${item.overspent ? `${euro(item.overspent / 100)} über Budget` : `Budget ${euro(item.budget / 100)}`}</small></div><span>${escapeHtml(item.topCategory || 'Noch keine Vermutung')}</span><button class="text-button danger" data-delete-participant="${item.id}" aria-label="Teilnahme ${escapeHtml(item.alias)} löschen">Löschen</button></div>`).join('')}</div>` : '<p>Noch keine Teilnahmen. Öffne die Teilnahme-Seite auf einem zweiten Gerät oder in einem anderen Browserprofil.</p>'}</section>
  <div class="report-columns"><section class="panel"><h2>Kategorien im Vergleich</h2><p>Geöffnete Produktseiten · laufende und abgeschlossene Teilnahmen dieser Runde.</p>${summary.categories.map(item => `<div class="report-interest"><div><span>${item.category}</span><span>${item.views} Aufrufe</span></div><div class="bar"><span style="width:${summary.categories[0]?.views ? item.views / summary.categories[0].views * 100 : 0}%"></span></div></div>`).join('')}</section><section class="panel"><h2>Automatische Zusatzartikel</h2><dl class="report-facts"><div><dt>Automatisch ergänzt</dt><dd>${summary.autoAdded}</dd></div><div><dt>Aus Warenkorb entfernt</dt><dd>${summary.autoRemoved}</dd></div><div><dt>Automatische Artikel bestellt</dt><dd>${euro(summary.automaticTotal / 100)}</dd></div></dl><h3>Vergleich der Einstellungen</h3>${summary.groups.map(group => `<p>Personalisierung ${group.personalization ? 'an' : 'aus'} · Dark Patterns ${group.techniques ? 'an' : 'aus'}: ${group.participants} Teilnahmen, ${euro(group.spent / 100)} bestellt, ${group.overspent} über Budget.</p>`).join('') || '<p>Noch keine Daten.</p>'}<p class="subtle">${summary.note}</p><p>Die einzelnen KI-Interessenprofile findest du über „Ansehen“ bei jeder Person. Diese Übersicht vergleicht beobachtete Zahlen, keine KI-Vermutungen. Fertige Profile bleiben bis zum Rundenende ausschließlich im RAM. Über „Alle Teilnahmen löschen“ entfernst du sie gemeinsam.</p></section></div>`}
  <details class="panel"><summary>Vorgaben für neue Teilnahmen</summary><p>Änderungen wirken nur auf neu gestartete Teilnahmen dieser Runde.</p>${settingLabels.map(([key, label, description]) => `<div class="setting"><div><strong>${label}</strong><p>${description}</p></div><button class="switch" role="switch" aria-label="${label} als Vorgabe" aria-checked="${round.settings[key]}" data-round-setting="${key}"></button></div>`).join('')}</details>
  <details class="panel"><summary>Neue Workshop-Runde anlegen</summary><form id="round-form" class="workshop-form"><label>Name der Runde<input name="name" required maxlength="80" placeholder="Workshop am Vormittag"></label><label>Budget in Euro<input name="budget" type="number" value="100" min="1" max="10000" step="0.01" required></label><label>Budget-Regel<select name="budgetMode"><option value="soft">Orientierung · Überschreiten erlaubt</option><option value="hard">Festes Limit im Checkout</option></select></label><label class="check-label"><input type="checkbox" name="ownBudget" checked><span>Teilnehmende dürfen ihr Startbudget selbst wählen</span></label><p class="subtle">Die neue Runde wird zur aktiven Teilnahme-Runde. Laufende Teilnahmen bleiben ihrer ursprünglichen Runde zugeordnet. Sämtliche Runden und Daten gehen beim Server-Neustart verloren.</p><p class="form-error" role="alert" hidden></p><button class="primary" type="submit">Runde erstellen →</button></form></details>
  <details class="panel danger-zone"><summary>Daten dieser Runde löschen</summary><form id="delete-round-form" class="workshop-form"><p>Entfernt alle Teilnahmen samt Klickdaten, Bestellungen und Auswertungen aus „${escapeHtml(round.name)}“. Die Teilnahme wird geschlossen. Dies lässt sich in der Anwendung nicht rückgängig machen.</p><label>Rundennamen zur Bestätigung eingeben<input name="confirmation" required autocomplete="off"></label><p class="form-error" role="alert" hidden></p><button class="secondary danger" type="submit">Alle Teilnahmen dieser Runde löschen</button></form></details></section>`;
}
async function adminAction(path, body) {
  try { await api(`admin/${path}`, body); await loadAdmin(adminRoundId, adminSelectedId); }
  catch (error) { toast(error.message); if (error.message.includes('melde dich')) { adminStatus = null; await loadAdmin(); } }
}
document.addEventListener('submit', async event => {
  const form = event.target;
  if (!['join-form', 'admin-login', 'round-form', 'delete-round-form'].includes(form.id)) return;
  event.preventDefault();
  if (form.id === 'join-form') {
    if (!validateOnboardingStep()) return;
    if (onboardingStep < 2) { showOnboardingStep(onboardingStep + 1); return; }
  }
  if (form.dataset.submitting === 'true') return;
  form.dataset.submitting = 'true';
  const submits = [...form.querySelectorAll('[type="submit"]')];
  submits.forEach(button => { button.disabled = true; });
  const errorBox = form.querySelector('.form-error'); errorBox.hidden = true;
  const values = new FormData(form);
  try {
    if (form.id === 'join-form') {
      state = await api('participation/join', { alias: values.get('alias'), budget: Math.round(Number(values.get('budget')) * 100), informed: values.has('informed'), tracking: values.has('tracking'), aiConsent: state.ai.configured && event.submitter?.dataset.aiStart === 'true', interests: values.getAll('interests'), goal: values.get('goal') });
      ownReport = null; exposureKeys.clear(); navigate('shop');
    }
    if (form.id === 'admin-login') { await api('admin/login', { password: values.get('password') }); form.reset(); await loadAdmin(); }
    if (form.id === 'round-form') {
      const result = await api('admin/round/create', { name: values.get('name'), budget: Math.round(Number(values.get('budget')) * 100), budgetMode: values.get('budgetMode'), ownBudget: values.has('ownBudget') });
      adminRoundId = result.round.id; adminSelectedId = null; await loadAdmin();
    }
    if (form.id === 'delete-round-form') {
      await api('admin/round/delete-data', { roundId: adminRoundId, confirmation: values.get('confirmation') });
      adminSelectedId = null; await loadAdmin(); toast('Teilnahmen gelöscht. Die Runde ist geschlossen.');
    }
  } catch (error) { errorBox.textContent = error.message; errorBox.hidden = false; }
  finally { delete form.dataset.submitting; submits.forEach(button => { button.disabled = false; }); }
});
async function handleWorkshopButton(button) {
  if (button.id === 'show-mission') {
    const dialog = document.querySelector('#mission-dialog');
    dialog.innerHTML = `${missionCard(state.participant?.mission || state.mission, true)}<button class="primary" id="close-mission">Weiter stöbern →</button>`;
    dialog.showModal(); return true;
  }
  if (button.id === 'close-mission') { document.querySelector('#mission-dialog').close(); return true; }
  if (button.id === 'onboarding-back') { showOnboardingStep(Math.max(0, onboardingStep - 1)); return true; }
  if (button.id === 'finish-participation') {
    if (!confirm('Teilnahme beenden und dein Interessenprofil erstellen? Einzelne Klickereignisse werden auf dem Server gelöscht. Interessenprofil und Zusammenfassung bleiben bis zum Ende der Workshop-Runde für die Leitung im RAM sichtbar.')) return true;
    finishing = true;
    button.disabled = true; button.textContent = 'Interessenprofil wird erstellt …';
    await queue;
    try {
      exposureObserver?.disconnect();
      const result = await api('participation/finish', {});
      reportRequest += 1; finalReport = result.report; ownReport = null; state = result.state;
      adminOverview = null; adminDetail = null; adminSelectedId = null; exposureKeys.clear();
      navigate('report');
    } catch (error) { button.disabled = false; button.textContent = 'Teilnahme beenden'; toast(error.message); }
    finally { finishing = false; }
    return true;
  }
  if (button.id === 'delete-participation') {
    if (confirm('Deine gesamte Teilnahme einschließlich Klickdaten, Bestellungen und Auswertung endgültig löschen?')) {
      const freshState = await mutate('participation/delete', {}, false);
      if (freshState) { clearBrowserData(); state = freshState; navigate('join'); }
    } return true;
  }
  if (button.id === 'erase-completed') { await api('participation/erase-completed', {}); clearBrowserData(); state = await api('state'); navigate('join'); toast('Dein fertiges Profil wurde auch beim Admin gelöscht.'); return true; }
  if (button.id === 'close-final-report') { clearBrowserData(); state = await api('state'); navigate('join'); return true; }
  if (button.dataset.feedback) { const report = finalReport || ownReport; if (report) { report.participant.feedback = button.dataset.feedback; render(); } return true; }
  if (button.id === 'refresh-report') { await loadReport(); return true; }
  if (button.id === 'reload-participation') { state = await api('state'); render(); return true; }
  if (button.id === 'refresh-admin') { await loadAdmin(); return true; }
  if (button.id === 'admin-logout') { await api('admin/logout', {}); adminSelectedId = null; adminOverview = null; await loadAdmin(); return true; }
  if (button.id === 'close-admin-profile') { adminSelectedId = null; adminDetail = null; render(); return true; }
  if (button.dataset.inspectParticipant) { await loadAdmin(adminRoundId, button.dataset.inspectParticipant); return true; }
  if (button.dataset.deleteParticipant) {
    if (confirm('Diese Teilnahme samt Klickdaten, Bestellungen und Auswertung endgültig löschen?')) {
      const id = button.dataset.deleteParticipant;
      if (id === adminSelectedId) { adminSelectedId = null; adminDetail = null; }
      await adminAction('participant/delete', { id, roundId: adminRoundId });
    } return true;
  }
  if (button.id === 'round-open') { await adminAction('round/update', { roundId: adminRoundId, open: button.dataset.roundOpen === 'true' }); return true; }
  if (button.dataset.roundSetting) { const key = button.dataset.roundSetting; await adminAction('round/update', { roundId: adminRoundId, settings: { [key]: !adminOverview.round.settings[key] } }); return true; }
  if (button.dataset.adminSetting) { const key = button.dataset.adminSetting; await adminAction('participant/settings', { id: adminSelectedId, roundId: adminRoundId, settings: { [key]: !adminDetail.settings[key] } }); return true; }
  return false;
}
document.addEventListener('toggle', event => {
  const detail = event.target;
  if (detail.matches?.('.pattern-reflection') && detail.open) trackObservation('pattern_hint', detail.dataset.noticeProduct, detail.dataset.noticePattern);
}, true);
function trackObservation(type, productId, pattern) {
  if (!state.participant || state.participant.completedAt || !state.settings.tracking) return;
  void mutate('observe', { id: crypto.randomUUID(), type, productId, pattern }, false);
}
function observeShopSignals() {
  if (view === 'admin' || !state.participant || state.participant.completedAt || !state.settings.tracking) return;
  exposureObserver?.disconnect();
  exposureObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting || entry.intersectionRatio < 0.5 || document.hidden || entry.target.getAttribute('aria-hidden') === 'true') continue;
      const element = entry.target;
      const type = element.dataset.pattern ? 'pattern_view' : 'ad_view';
      const productId = element.dataset.observeProduct;
      const key = `${visitSerial}:${type}:${productId}:${element.dataset.pattern || element.dataset.adPlacement || ''}`;
      if (!exposureKeys.has(key)) { exposureKeys.add(key); trackObservation(type, productId, element.dataset.pattern); }
      exposureObserver.unobserve(element);
    }
  }, { threshold: 0.5 });
  document.querySelectorAll('[data-observe-product]').forEach(element => exposureObserver.observe(element));
}

init();

function clearBrowserData() {
  reportRequest += 1; adminRequest += 1;
  finalReport = null; ownReport = null; state = null;
  adminOverview = null; adminDetail = null; adminSelectedId = null;
  exposureObserver?.disconnect(); exposureKeys.clear();
  for (const id of Object.keys(selectedVariants)) delete selectedVariants[id];
  query = ''; category = 'Alle'; sort = 'default'; selectedProductId = null; shoeSizeSystem = 'EU';
  checkoutStep = 1; checkoutRequestId = crypto.randomUUID(); payment = 'Demo-Karte';
  const missionDialog = document.querySelector('#mission-dialog');
  if (missionDialog.open) missionDialog.close();
  missionDialog.replaceChildren();
  clearTimeout(toastTimer); document.querySelector('#toast').textContent = '';
  main.replaceChildren(); document.querySelector('#participation-banner').replaceChildren();
}
window.addEventListener('pagehide', () => {
  // Reloads and full document navigations must not erase an ongoing participation.
  // Explicit deletion and server-side expiry own the lifecycle.
  clearBrowserData();
});
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
let adminRefreshing = false;
setInterval(async () => {
  if (view !== 'admin' || document.hidden || adminRefreshing || document.activeElement?.closest('form')) return;
  adminRefreshing = true;
  try { await loadAdmin(); } finally { adminRefreshing = false; }
}, 5000);
