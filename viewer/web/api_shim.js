// Stand-in for ComfyUI's scripts/api.js, so that the CCA modules (theme, language) work in the viewer.
export const api = {
  clientId: "",
  initialClientId: "",
  apiURL: (route) => "/api" + route,
  fetchApi: (route, opts = {}) => fetch("/api" + route, { credentials: "same-origin", ...opts }),
  addEventListener() {},
  removeEventListener() {},
};
