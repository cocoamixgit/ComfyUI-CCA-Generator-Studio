import { api } from "../../scripts/api.js";

const IMG = /\.(png|jpe?g|webp|gif|bmp|avif)$/i;
const VID = /\.(mp4|webm|mov|mkv|m4v)$/i;
const split = (value) => {
  const m = /^(.*?)\s*\[(input|output|temp)\]$/.exec(String(value || "").trim());
  return { path: (m ? m[1] : String(value || "").trim()).replace(/\\/g, "/"), type: m ? m[2] : "input" };
};
export function mediaKind(value) {
  const { path } = split(value);
  return IMG.test(path) ? "image" : VID.test(path) ? "video" : "";
}
function viewUrl(value) {
  const { path, type } = split(value);
  const i = path.lastIndexOf("/");
  return api.apiURL(`/view?${new URLSearchParams({ filename: path.slice(i + 1), subfolder: i >= 0 ? path.slice(0, i) : "", type })}`);
}

let pv = null;
function box() {
  if (pv) return pv;
  pv = document.createElement("div");
  pv.id = "cca-hoverpv";
  pv.setAttribute("data-no-theme", "");
  Object.assign(pv.style, { position: "fixed", zIndex: "2147483001", pointerEvents: "none", display: "none", padding: "4px", borderRadius: "8px",
    border: "1px solid", boxShadow: "0 8px 24px #0006" });
  document.body.appendChild(pv);
  return pv;
}
export function hidePreview() { if (pv) pv.style.display = "none"; }
function colorsOf(el) {
  for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
    const c = getComputedStyle(e);
    if (c.backgroundColor && !/^(transparent|rgba\(.*,\s*0\))$/.test(c.backgroundColor)) return { bg: c.backgroundColor, bd: c.borderTopColor };
  }
  return { bg: "#1a1e25", bd: "#3a4250" };
}
function place(x, y) {
  const w = pv.offsetWidth, h = pv.offsetHeight, g = 18;
  pv.style.left = `${x + g + w > window.innerWidth ? Math.max(4, x - g - w) : x + g}px`;
  pv.style.top = `${y + g + h > window.innerHeight ? Math.max(4, y - g - h) : y + g}px`;
}
export function hoverPreview(list, itemSel, valueOf) {
  if (list._ccaPv) return;
  list._ccaPv = true;
  list.addEventListener("mousemove", (e) => {
    const it = e.target.closest?.(itemSel);
    const v = it && list.contains(it) ? valueOf(it) : "";
    const kind = v ? mediaKind(v) : "";
    if (!kind) { if (!it?.hasAttribute?.("data-pvt")) hidePreview(); return; }
    box();
    if (pv.dataset.v !== v) {
      pv.dataset.v = v;
      const url = viewUrl(v);
      const m = document.createElement(kind === "image" ? "img" : "video");
      Object.assign(m.style, { display: "block", maxWidth: "260px", maxHeight: "260px", borderRadius: "4px" });
      if (kind === "video") { m.muted = true; m.preload = "metadata"; m.src = `${url}#t=0.1`; } else { m.alt = ""; m.src = url; }
      const x = e.clientX, y = e.clientY;
      m.onload = m.onloadeddata = () => { if (pv.dataset.v === v) place(x, y); };
      pv.replaceChildren(m);
    }
    const c = colorsOf(list);
    pv.style.background = c.bg;
    pv.style.borderColor = c.bd;
    pv.style.display = "block";
    place(e.clientX, e.clientY);
  });
  list.addEventListener("mouseleave", hidePreview);
  list.addEventListener("scroll", hidePreview);
}

export function hoverText(list, itemSel, getText) {
  if (list._ccaPvT) return;
  list._ccaPvT = true;
  let key = 0;
  list.addEventListener("mousemove", (e) => {
    const it = e.target.closest?.(itemSel);
    if (!it || !list.contains(it)) { key++; if (!e.target.closest?.("[data-pv]")) hidePreview(); return; }
    box();
    const x = e.clientX, y = e.clientY;
    if (it._ccaPvK && it._ccaPvK === pv.dataset.t && pv.style.display === "block") { place(x, y); return; }
    const my = ++key;
    Promise.resolve(getText(it)).then((r) => {
      if (my !== key) return;
      if (!r || !(r.title || r.text)) { hidePreview(); return; }
      const c = colorsOf(list);
      pv.style.background = c.bg; pv.style.borderColor = c.bd;
      const d = document.createElement("div");
      Object.assign(d.style, { maxWidth: "340px", fontSize: "13px", lineHeight: "1.7", whiteSpace: "pre-wrap", overflowWrap: "anywhere", padding: "4px 6px", color: getComputedStyle(list).color });
      if (r.title) { const b = document.createElement("b"); b.textContent = r.title; b.style.display = "block"; b.style.marginBottom = "4px"; d.appendChild(b); }
      const body = document.createElement("span"); body.textContent = String(r.text || "").replace(/\s+/g, " ").slice(0, 200) + (String(r.text || "").length > 200 ? "…" : ""); d.appendChild(body);
      pv.replaceChildren(d);
      pv.dataset.t = it._ccaPvK = String(Math.random());
      pv.style.display = "block";
      place(x, y);
    }).catch(() => {});
  });
  list.addEventListener("mouseleave", () => { key++; hidePreview(); });
  list.addEventListener("scroll", () => { key++; hidePreview(); });
}
