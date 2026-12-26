// Passes one item from a page to the next ("Sell this item" on the scan page opens New sale with the
// item already in the list). Kept in memory only: a reload starts clean.
const waiting = {};

export function handOff(target, variant) {
  waiting[target] = variant;
}

// the item waiting for this page, once
export function takeHandOff(target) {
  const v = waiting[target] || null;
  delete waiting[target];
  return v;
}
