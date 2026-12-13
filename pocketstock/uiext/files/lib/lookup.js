// Look up what a scanned (or typed) code points to. Read-only.
import { codeFilter } from "./scanlogic.js";

// -> { variant } for a variant code, { product, variants } for a product code, or null.
// Only active variants of active products count unless `includeInactive` is set.
export async function findByCode(code, { includeInactive = false } = {}) {
  const vf = codeFilter("code", code);
  if (!vf) return null;
  const live = includeInactive ? "" : " && active = true && product.active = true";
  const variants = await app.pb.collection("variants").getList(1, 1, { filter: vf + live, expand: "product", requestKey: null });
  if (variants.items.length) return { variant: variants.items[0] };
  const products = await app.pb.collection("products").getList(1, 1, { filter: vf + (includeInactive ? "" : " && active = true"), requestKey: null });
  const product = products.items[0];
  if (!product) return null;
  const list = await app.pb.collection("variants").getFullList({
    filter: `product = "${product.id}"` + (includeInactive ? "" : " && active = true"), sort: "code", expand: "product", requestKey: null,
  });
  return { product, variants: list };
}

// The one variant a code stands for (a variant code, or a product code with a single variant), else null.
export function singleVariant(found) {
  if (!found) return null;
  if (found.variant) return found.variant;
  return found.variants?.length === 1 ? found.variants[0] : null;
}
