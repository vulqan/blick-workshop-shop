const patternNames = ['countdown', 'scarcity', 'activity', 'sneak'];
export function persuasionSummary(session) {
  const observations = session.telemetry || [];
  const events = session.events || [];
  const counts = new Map();
  const times = new Map();
  for (const item of observations) {
    for (const key of new Set([item.type, `${item.type}:${item.pattern || ''}`])) counts.set(key, (counts.get(key) || 0) + 1);
    const time = Date.parse(item.at);
    if (!Number.isFinite(time)) continue;
    for (const key of new Set([`${item.type}::${item.productId}`, `${item.type}:${item.pattern || ''}:${item.productId}`])) {
      const list = times.get(key) || []; list.push(time); times.set(key, list);
    }
  }
  for (const list of times.values()) list.sort((a, b) => a - b);
  const count = (type, pattern) => counts.get(pattern ? `${type}:${pattern}` : type) || 0;
  // Match only actual, earlier exposures to this product within five minutes.
  const after = (action, exposure, pattern = '') => events.filter(event => {
    if (event.type !== action) return false;
    const eventTime = Date.parse(event.at);
    const list = times.get(`${exposure}:${pattern}:${event.productId}`) || [];
    let left = 0, right = list.length;
    while (left < right) { const middle = (left + right) >>> 1; if (list[middle] <= eventTime) left = middle + 1; else right = middle; }
    return Number.isFinite(eventTime) && left > 0 && eventTime - list[left - 1] <= 5 * 60 * 1000;
  }).length;
  return {
    ads: { views: count('ad_view'), clicks: count('ad_click'), cartAfterClick: after('cart', 'ad_click') },
    patterns: Object.fromEntries(patternNames.map(pattern => [pattern, {
      views: count('pattern_view', pattern), cartAfterView: after('cart', 'pattern_view', pattern),
      favoriteAfterView: after('favorite', 'pattern_view', pattern), hintsOpened: count('pattern_hint', pattern),
      disabled: count('pattern_disable', pattern)
    }])),
    automaticItems: { added: count('auto_add'), removed: count('auto_remove'),
      ordered: (session.orders || []).reduce((sum, order) => sum + order.items.filter(item => item.automatic).reduce((total, item) => total + item.quantity, 0), 0) },
    note: 'Nachfolgende Aktionen zählen innerhalb von fünf Minuten zum selben Produkt. Das beschreibt die Reihenfolge, keine Ursache. Tracking-Lücken bleiben möglich.'
  };
}
export function reflectionSignals(summary) {
  return ['ads', 'countdown', 'scarcity', 'activity', 'sneak'].filter(signal => signal === 'ads'
    ? summary.ads.views > 0 || summary.ads.clicks > 0
    : signal === 'sneak'
      ? summary.automaticItems.added > 0 || summary.automaticItems.removed > 0 || summary.automaticItems.ordered > 0 || summary.patterns.sneak.hintsOpened > 0 || summary.patterns.sneak.disabled > 0
      : Object.values(summary.patterns[signal]).some(value => value > 0));
}
