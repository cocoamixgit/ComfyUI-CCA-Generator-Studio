// Stand-in for ComfyUI's scripts/api.js: sends the CCA screens' requests to api.php.
const BASE = new URL("../", import.meta.url);
const TOKEN = document.querySelector('meta[name="cca-token"]')?.content || "";

function url(route) {
  const s = String(route || "");
  const i = s.indexOf("?");
  const path = i < 0 ? s : s.slice(0, i), q = i < 0 ? "" : s.slice(i + 1);
  return new URL(`api.php?r=${encodeURIComponent(path)}${q ? "&" + q : ""}`, BASE).href;
}

let nAll = 0, nPost = 0;
function busy(dPost, dAll) {
  nPost += dPost; nAll += dAll;
  window.dispatchEvent(new CustomEvent("cca-busy", { detail: { count: nAll, saving: nPost > 0 } }));
}

export const api = {
  clientId: "",
  initialClientId: "",
  apiURL: (route) => url(route),
  async fetchApi(route, opts = {}) {
    const headers = new Headers(opts.headers || {});
    headers.set("X-CCA-Token", TOKEN);
    // the page shows a "loading" message while requests are running (app.js listens)
    const post = String(opts.method || "GET").toUpperCase() !== "GET";
    busy(post ? 1 : 0, 1);
    let r;
    try { r = await fetch(url(route), { credentials: "same-origin", ...opts, headers }); } finally { busy(post ? -1 : 0, -1); }
    if (r.status === 401) {
      const j = await r.clone().json().catch(() => ({}));
      const home = new URL("./", BASE);
      // the editor keeps the page (unsaved text stays) and asks to sign in again in another tab; other pages go to the sign-in page
      if (j.relogin || /ログイン/.test(j.error || "")) {
        if (window.ccaOnAuthLost) window.ccaOnAuthLost(home.href);
        else if (location.pathname !== home.pathname) location.href = home.href;
      }
    }
    return r;
  },
  addEventListener() {},
  removeEventListener() {},
};
