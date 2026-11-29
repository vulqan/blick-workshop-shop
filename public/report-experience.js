const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const names = { ads: 'Werbung', countdown: 'Zeitdruck', scarcity: 'Knappheit', activity: 'Soziale Bestätigung', sneak: 'Automatische Ergänzungen' };

export function reportExperience(report, products) {
  const interests = (report.profile || []).filter(item => item.score > 0);
  const focus = interests.filter(item => !item.excluded)[0];
  const events = report.events || [];
  const observations = report.observations || report.telemetry || [];
  const questions = report.analysis?.reflectionQuestions || [];
  const evidence = new Set(report.analysis?.evidenceProductIds || events.map(event => event.productId));
  const finds = products.filter(product => evidence.has(product.id) && (!focus || product.category === focus.category)).slice(0, 3);
  const viewed = report.viewedProducts || [...new Set(events.filter(event => event.type === 'detail').map(event => event.productId))];
  const ads = report.persuasion?.ads.views ?? observations.filter(event => event.type === 'ad_view').length;
  const cart = events.filter(event => event.type === 'cart').length;
  const bought = (report.orders || []).flatMap(order => order.items).filter(item => !item.automatic).reduce((sum, item) => sum + item.quantity, 0);
  const mission = report.participant?.mission;
  const signalNames = [...new Set(observations.map(item => names[item.type.startsWith('ad_') ? 'ads' : item.type.startsWith('auto_') ? 'sneak' : item.pattern]).filter(Boolean))];
  return `<section class="profile-story" aria-label="Dein interaktiver Shopping-Rückblick">
    <div class="story-heading"><h2>Was dein Einkauf erzählt.</h2><p>Deine Auswahl. Eine Spur. Mehrere mögliche Geschichten.</p></div>
    <nav class="story-navigation" aria-label="Kapitel deiner Auswertung">${['Dein Fokus', 'Deine Spur', 'Dein Rückblick'].map((label, index) => `<button type="button" data-story-chapter="${index}" aria-controls="story-chapter-${index}" aria-expanded="${index === 0}"><span aria-hidden="true">${index + 1}</span>${label}</button>`).join('')}</nav>
    <div class="story-chapter" id="story-chapter-0">
      <div class="story-focus"><div class="story-focus-copy"><h3>${focus ? `Dein Blick blieb bei <em>${escape(focus.category)}.</em>` : 'Deine Geschichte ist noch offen.'}</h3><p>${focus ? `${focus.share} % deiner Interessenpunkte liegen hier. Das beschreibt deine erfasste Auswahl – deine Gründe kennst du selbst am besten.` : 'Es gibt noch keinen auswertbaren Schwerpunkt. Du musst kein Interesse haben, nur weil du ein Produkt ansiehst.'}</p>${mission ? `<p class="story-mission">Deine Mission: <strong>${escape(mission.title)}</strong>. Sie kann deine Auswahl erklären und zählt selbst nicht als Interesse.</p>` : ''}</div><div class="story-interest-map" aria-label="Verteilung deiner Interessenpunkte">${interests.length ? interests.map((item, index) => `<div class="story-interest" style="--entry:${Math.min(index, 5)}"><div><span>${escape(item.category)}${item.excluded ? ' · ausgeschlossen' : ''}</span><strong>${item.share} %</strong></div><div class="story-track"><span style="--share:${Math.max(0, Math.min(100, item.share)) / 100}"></span></div></div>`).join('') : '<p class="story-empty">Noch keine Interessenpunkte.<br>Auch eine leere Spur ist ein Ergebnis.</p>'}<small>Anteile an Punkten, keine Wahrscheinlichkeiten.</small></div></div>
      ${finds.length ? `<div class="story-finds"><p>Diese Produkte gehören zu deiner Spur.</p><div>${finds.map(product => `<figure><img src="${escape(product.image)}" alt="${escape(product.name)}" loading="lazy" width="180" height="180"><figcaption>${escape(product.name)}</figcaption></figure>`).join('')}</div></div>` : ''}
    </div>
    <div class="story-chapter" id="story-chapter-1" hidden>
      <h3>So sah deine Spur aus.</h3><p>Vier Perspektiven auf deinen Durchlauf. Du entscheidest, was dahintersteckt.</p>
      <ol class="story-path"><li><strong>${viewed.length}</strong><span>verschiedene Produkte angesehen</span></li><li><strong>${ads}</strong><span>Anzeigenkontakte erfasst</span></li><li><strong>${report.rawDeleted ? '–' : cart}</strong><span>${report.rawDeleted ? 'Einzelne Warenkorbaktionen bereits gelöscht' : 'bewusste Warenkorbaktionen'}</span></li><li><strong>${bought}</strong><span>selbst gewählte Artikel bestellt</span></li></ol>
      <div class="story-observation"><h4>Was war unterwegs sichtbar?</h4><p>${signalNames.length ? signalNames.map(escape).join(' · ') : 'Keine Werbe- oder Verkaufssignale erfasst.'}</p><p>Ein Kontakt bedeutet nicht, dass du beeinflusst wurdest. Vielleicht hast du verglichen, ein Geschenk gesucht oder etwas bewusst ignoriert.</p></div>
    </div>
    <div class="story-chapter" id="story-chapter-2" hidden><h3>Und was ist deine Version?</h3><p>Die Zahlen kennen deine Gründe nicht. Decke eine Frage auf und blick auf deine Entscheidung zurück.</p><div class="story-questions">${(questions.length ? questions : [{ signal: null, question: 'Welche Auswahl passte zu deiner Aufgabe – und was hat dich unterwegs abgelenkt?' }]).map(item => `<details><summary><span>${escape(names[item.signal] || 'Deine Entscheidung')}</span><span class="story-question-action">Frage aufdecken <span aria-hidden="true">+</span></span></summary><p>${escape(item.question)}</p></details>`).join('')}</div><p class="story-local">Dieser Rückblick entsteht nach lokalen Regeln auf dem Shop-Server. Deine Teilnahmedaten werden nicht an OpenAI gesendet.</p></div>
    <div class="story-footer"><span>Eine Momentaufnahme, kein Persönlichkeitstest.</span><button type="button" class="story-next" data-story-next>Deine Spur ansehen <span aria-hidden="true">→</span></button></div>
  </section>`;
}

export function selectStoryChapter(story, index) {
  const current = Math.max(0, Math.min(2, Number(index) || 0));
  story.querySelectorAll('[data-story-chapter]').forEach((button, i) => button.setAttribute('aria-expanded', String(i === current)));
  story.querySelectorAll('.story-chapter').forEach((panel, i) => { panel.hidden = i !== current; });
  const next = story.querySelector('[data-story-next]');
  next.dataset.current = String(current);
  next.innerHTML = `${['Deine Spur ansehen', 'Fragen entdecken', 'Zurück zum Fokus'][current]} <span aria-hidden="true">→</span>`;
}
