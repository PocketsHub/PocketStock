// Role gating. Superusers can do everything. `hub` is loaded once per login (see loadHub).
const hubState = typeof store === "function" ? store({ hub: null }) : { hub: null };

function rec() {
  return app.store.superuser;
}
const isSuper = () => rec()?.collectionName === "_superusers";
const hasRole = (r) => rec()?.collectionName === "staff" && (rec().roles || []).includes(r);
const isAdmin = () => isSuper() || hasRole("admin");

export const can = {
  get manageAdmin() { return isAdmin(); },
  get editProducts() { return isAdmin() || hasRole("stock_keeper"); },
  get stockIn() { return isAdmin() || (hasRole("stock_keeper") && hubState.hub?.type === "main"); },
  get transfer() { return isAdmin() || hasRole("stock_keeper"); },
  get sell() { return isAdmin() || hasRole("seller"); },
  get cancelSale() { return isAdmin(); },
  get adjust() { return isAdmin(); },
  get reports() { return isAdmin(); },
};

export function currentHub() {
  return hubState.hub;
}

// Loads the signed-in staff member's hub into app.store.psHub (null for superusers).
export async function loadHub() {
  const r = rec();
  let hub = null;
  if (r?.collectionName === "staff" && r.hub) {
    try {
      hub = await app.pb.collection("hubs").getOne(r.hub);
    } catch (e) {
      console.warn("hub load failed", e);
    }
  }
  hubState.hub = hub;
  app.store.psHub = hub;
}
