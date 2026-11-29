import { products } from './catalog.js';

const snapshots = new WeakMap();
export function priceFor(session, product, now = Date.now()) {
  const originalPrice = Math.round(product.price * 100);
  const discounted = session.settings.techniques && session.settings.countdown &&
    session.patternAssignments?.[product.id] === 'countdown' &&
    !session.disabledProductPatterns?.includes(product.id) && now < session.offerEndsAt;
  const discountPercent = discounted ? 20 : 0;
  const price = discounted ? Math.round(originalPrice * 80 / 100) : originalPrice;
  return { price, originalPrice, discountPercent, saving: originalPrice - price };
}
export function syncPriceVersion(session, now = Date.now()) {
  const prices = Object.fromEntries(products.map(product => [product.id, priceFor(session, product, now)]));
  const previous = snapshots.get(session);
  if (previous && Object.keys(session.cart).some(lineId => {
    const id = lineId.split('@')[0];
    return previous[id]?.price !== prices[id]?.price;
  })) session.cartVersion += 1;
  snapshots.set(session, prices);
  return prices;
}
