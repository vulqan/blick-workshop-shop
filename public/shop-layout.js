// Shared presentation rules keep the UI small without altering AI results or cart prices.
export function separateCartItems(items) {
  return { selected: items.filter(item => !item.automatic), automatic: items.filter(item => item.automatic) };
}
export function visibleRecommendations(recommended, excludedIds = [], limit = 3) {
  const seen = new Set(excludedIds.filter(Boolean));
  return recommended.filter(product => {
    if (seen.has(product.id)) return false;
    seen.add(product.id); return true;
  }).slice(0, limit);
}
