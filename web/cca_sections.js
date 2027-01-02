import "./cca_dbg.js";
import { T } from "./cca_i18n.js";

export const LAYOUT_VERSION = 1;
export const LAYOUT_PREFIX = "cca_generator.layout.";
const reg = new Map();

function load(name) {
  try {
    const d = JSON.parse(localStorage.getItem(LAYOUT_PREFIX + name) || "null");
    if (d && typeof d === "object") return { order: Array.isArray(d.order) ? d.order.map(String) : [], fold: d.fold && typeof d.fold === "object" ? d.fold : {} };
  } catch { }
  return { order: [], fold: {} };
}
function save(name, s) {
  try { localStorage.setItem(LAYOUT_PREFIX + name, JSON.stringify({ v: LAYOUT_VERSION, order: s.order, fold: s.fold })); } catch { }
}
export function mergeOrder(defaults, saved) {
  const known = new Set(defaults);
  const out = [];
  for (const id of saved || []) if (known.has(id) && !out.includes(id)) out.push(id);
  defaults.forEach((id, i) => {
    if (out.includes(id)) return;
    let j = i - 1;
    while (j >= 0 && !out.includes(defaults[j])) j--;
    if (j >= 0) { out.splice(out.indexOf(defaults[j]) + 1, 0, id); return; }
    let k = i + 1;
    while (k < defaults.length && !out.includes(defaults[k])) k++;
    if (k < defaults.length) out.splice(out.indexOf(defaults[k]), 0, id); else out.push(id);
  });
  return out;
}
export const PALETTE = {
  teal: ["#3dd6a0", "#8a6cff"], blue: ["#4f9bff", "#b06cff"], orange: ["#f0a040", "#ff5c8a"], purple: ["#a07bff", "#4fc3ff"],
  pink: ["#ff6fae", "#ffb347"], yellow: ["#ffd24d", "#6fe0a0"], cyan: ["#3fd0e0", "#7b8cff"], lime: ["#9fd84d", "#3fb8ff"],
  red: ["#ff7070", "#b07bff"], gray: ["#9aa6b8", "#6c7a90"],
};
export function cardCss(scope, sel, colors = {}, def = "gray") {
  const [d1, d2] = PALETTE[def] || PALETTE.gray;
  return `
${scope} ${sel}{--c1:${d1};--c2:${d2};border:1.5px solid transparent;border-radius:12px;
  background:linear-gradient(160deg,color-mix(in srgb,var(--c1) 13%,#141920),color-mix(in srgb,var(--c2) 10%,#141920)) padding-box,
  linear-gradient(135deg,color-mix(in srgb,var(--c1) 80%,transparent),color-mix(in srgb,var(--c2) 65%,transparent)) border-box}
${scope} ${sel} > .sec-head,${scope} ${sel} > h3,${scope} ${sel} > h4,${scope} ${sel} > summary{color:color-mix(in srgb,var(--c1) 55%,#fff)}
${scope} ${sel} > .sec-head::before{color:var(--c1)}
${Object.entries(colors).map(([id, name]) => { const [a, b] = PALETTE[name] || PALETTE.gray; return `${scope} ${sel}[data-sec="${id}"]{--c1:${a};--c2:${b}}`; }).join("\n")}
`;
}
export const SECTIONS_CSS = (scope) => `
${scope} [data-sec] > .sec-head{cursor:pointer;user-select:none}
${scope} [data-sec] > .sec-head::before{content:"▾";display:inline-block;width:1em;color:#8a94a3;transition:transform .12s}
${scope} [data-sec].sec-folded > .sec-head::before{transform:rotate(-90deg)}
${scope} [data-sec].sec-folded > :not(.sec-head){display:none !important}
${scope} details[data-sec] > summary.sec-head::before{content:none}
${scope} .sec-grip{display:none;cursor:grab;color:#ffd24d;font-style:normal;padding:0 6px 0 0;touch-action:none}
${scope} .sec-editing [data-sec] > .sec-head .sec-grip{display:inline-block}
${scope} .sec-editing [data-sec] > .sec-head{cursor:grab}
${scope} .sec-editing [data-sec]{outline:1px dashed #6b5a1e;outline-offset:2px}
${scope} [data-sec].sec-moving{opacity:.92;box-shadow:0 10px 28px rgba(0,0,0,.55),0 0 0 2px #ffd24d;cursor:grabbing}
${scope} .sec-ph{border:2px dashed #6b5a1e;border-radius:12px;background:rgba(255,210,77,.06);box-sizing:border-box}
${scope} button.sec-edit.on{background:#3a3417;border-color:#ffd24d;color:#ffe9a3}
${scope} button[data-sec-undo],${scope} button[data-sec-reset]{position:relative}
${/cca-imged|cca-vedit/.test(scope) ? "" : `${scope} button[data-sec-undo]::before,${scope} button[data-sec-reset]::before{content:"";position:absolute;left:12px;right:12px;top:4px;height:2px;border-radius:1px;background:var(--text);opacity:.85;pointer-events:none}`}
`;

function keepOthers(saved, now) {
  const others = saved.filter((id) => !now.includes(id));
  if (!others.length) return now;
  const out = [...now];
  saved.forEach((id, i) => {
    if (now.includes(id) || out.includes(id)) return;
    let j = i - 1;
    while (j >= 0 && !out.includes(saved[j])) j--;
    if (j >= 0) out.splice(out.indexOf(saved[j]) + 1, 0, id); else out.unshift(id);
  });
  return out;
}
export function setupSections(box, { name, head = (el) => el.querySelector(":scope > h3, :scope > h4, :scope > summary"), onChange, foldDefault = false } = {}) {
  const items = () => [...box.querySelectorAll(":scope > [data-sec]")];
  let defaults = items().map((el) => el.dataset.sec);
  let state = load(name);
  let editing = false;
  let justMoved = false;
  const api = { name };
  const prepare = () => {
    for (const el of items()) {
      const h = head(el);
      if (!h || h.classList.contains("sec-head")) continue;
      h.classList.add("sec-head");
      const grip = document.createElement("i");
      grip.className = "sec-grip";
      grip.textContent = "⠿";
      grip.title = T("ドラッグで項目の位置を動かす(見出しをドラッグしても動かせます)");
      h.prepend(grip);
      grip.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); });
      h.addEventListener("pointerdown", (e) => {
        if (!editing || e.button !== 0 || e.target.closest("button, input, select, textarea, a")) return;
        startMove(e, el, e.target.closest(".sec-grip") ? 0 : 5);
      });
      h.addEventListener("click", (e) => { if (justMoved) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
      if (el.tagName === "DETAILS") {
        el.addEventListener("toggle", () => { state.fold[el.dataset.sec] = !el.open; save(name, state); });
      } else {
        h.addEventListener("click", (e) => {
          if (e.target.closest("button, input, select, textarea, label, a, .sec-grip")) return;
          el.classList.toggle("sec-folded");
          state.fold[el.dataset.sec] = el.classList.contains("sec-folded");
          save(name, state);
          onChange?.();
        });
      }
    }
  };
  const apply = () => {
    prepare();
    const els = items();
    if (!els.length) return;
    const byId = new Map(els.map((el) => [el.dataset.sec, el]));
    const defs = defaults.filter((id) => byId.has(id)).concat([...byId.keys()].filter((id) => !defaults.includes(id)));
    const order = mergeOrder(defs, state.order);
    if (order.some((id, i) => byId.get(id) !== els[i])) { // 並びが変わるときだけ動かす(動かすと、スクロールの位置が戻ることがある)
      const marker = document.createComment("sec");
      box.insertBefore(marker, els[0]);
      let ref = marker;
      for (const id of order) {
        const el = byId.get(id);
        box.insertBefore(el, ref.nextSibling);
        ref = el;
      }
      marker.remove();
    }
    for (const el of items()) {
      const f = state.fold[el.dataset.sec] ?? (foldDefault || undefined);
      if (f === undefined) continue;
      if (el.tagName === "DETAILS") el.open = !f; else el.classList.toggle("sec-folded", !!f);
    }
  };
  function startMove(e, el, threshold = 0) {
    if (!editing) return;
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX, y0 = e.clientY;
    let moving = false, ph = null, r0 = null;
    let scroller = box;
    while (scroller && scroller !== document.body && !(/(auto|scroll)/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight)) scroller = scroller.parentElement;
    if (scroller === document.body) scroller = null;
    let lastY = e.clientY;
    const others = () => items().filter((q) => q !== el && q.offsetParent);
    const slide = (fn) => {
      const list = others();
      const before = new Map(list.map((x) => [x, x.getBoundingClientRect().top]));
      fn();
      for (const x of list) {
        const d = before.get(x) - x.getBoundingClientRect().top;
        if (Math.abs(d) < 0.5) continue;
        x.style.transition = "none";
        x.style.transform = `translateY(${d}px)`;
        requestAnimationFrame(() => { x.style.transition = "transform .16s ease"; x.style.transform = ""; });
      }
    };
    const place = (y) => {
      let target = null;
      for (const x of others()) { const r = x.getBoundingClientRect(); if (y < r.top + r.height / 2) { target = x; break; } }
      let nx = ph.nextElementSibling;
      while (nx && (nx === el || !nx.matches("[data-sec]"))) nx = nx.nextElementSibling;
      if ((nx || null) === target) return;
      slide(() => { if (target) box.insertBefore(ph, target); else box.appendChild(ph); });
    };
    const follow = (y) => { el.style.top = `${r0.top + (y - y0)}px`; };
    const begin = () => {
      moving = true;
      r0 = el.getBoundingClientRect();
      ph = document.createElement("div");
      ph.className = "sec-ph";
      ph.style.height = `${r0.height}px`;
      box.insertBefore(ph, el);
      el.classList.add("sec-moving");
      Object.assign(el.style, { position: "fixed", left: `${r0.left}px`, top: `${r0.top}px`, width: `${r0.width}px`, zIndex: 10050, pointerEvents: "none", margin: "0" });
      follow(lastY);
    };
    if (threshold <= 0) begin();
    const timer = setInterval(() => {
      if (!scroller || !moving) return;
      const r = scroller.getBoundingClientRect();
      const d = lastY < r.top + 40 ? -14 : lastY > r.bottom - 40 ? 14 : 0;
      if (d) { scroller.scrollTop += d; place(lastY); }
    }, 30);
    const move = (ev) => {
      lastY = ev.clientY;
      if (!moving && Math.hypot(ev.clientX - x0, ev.clientY - y0) < threshold) return;
      if (!moving) begin();
      follow(lastY);
      place(lastY);
    };
    const up = () => {
      clearInterval(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (!moving) return;
      justMoved = true;
      setTimeout(() => { justMoved = false; }, 0);
      const to = ph.getBoundingClientRect().top, from = el.getBoundingClientRect().top;
      box.insertBefore(el, ph);
      ph.remove();
      el.classList.remove("sec-moving");
      for (const k of ["position", "left", "top", "width", "zIndex", "pointerEvents", "margin"]) el.style[k] = "";
      const d = from - to;
      if (Math.abs(d) > 0.5) {
        el.style.transition = "none";
        el.style.transform = `translateY(${d}px)`;
        requestAnimationFrame(() => { el.style.transition = "transform .16s ease"; el.style.transform = ""; });
      }
      for (const x of others()) { x.style.transition = ""; x.style.transform = ""; }
      const now = items().map((x) => x.dataset.sec);
      state.order = keepOthers(state.order, now);
      save(name, state);
      onChange?.();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    if (moving) place(lastY);
  }
  api.apply = apply;
  api.rerendered = () => { defaults = items().map((el) => el.dataset.sec); if (editing) box.classList.add("sec-editing"); apply(); };
  api.reload = () => { state = load(name); apply(); };
  api.editing = () => editing;
  let snap = null;
  api.setEdit = (on) => { editing = !!on; if (editing) snap = items().map((el) => el.dataset.sec); box.classList.toggle("sec-editing", editing); };
  api.undo = () => { if (!snap) return; state.order = keepOthers(state.order, snap); save(name, state); apply(); onChange?.(); };
  api.reset = () => { state.order = []; save(name, state); apply(); onChange?.(); };
  api.foldAll = (fold) => {
    for (const el of items()) {
      state.fold[el.dataset.sec] = !!fold;
      if (el.tagName === "DETAILS") el.open = !fold; else el.classList.toggle("sec-folded", !!fold);
    }
    save(name, state);
  };
  apply();
  reg.set(name, api);
  return api;
}
export const AREAS = ["top", "topR", "left", "right", "bottom", "bottomR"];
const HZ_AREAS = new Set();
const GROUP = ":scope > .sec-stack, :scope > .sec-row";
const isGroup = (c) => c.classList.contains("sec-stack") || c.classList.contains("sec-row");
function loadAreas(name) {
  try {
    const d = JSON.parse(localStorage.getItem(LAYOUT_PREFIX + name) || "null");
    if (d && typeof d === "object") {
      const fold = d.fold && typeof d.fold === "object" ? d.fold : {};
      if (d.areas && typeof d.areas === "object") {
        const areas = {};
        const san = (x) => (Array.isArray(x) ? x.map(san) : String(x));
        for (const a of AREAS) areas[a] = Array.isArray(d.areas[a]) ? d.areas[a].map(san) : [];
        if (!(d.v >= 3)) for (const a of ["bottom", "bottomR"]) areas[a] = areas[a].flat();
        if (!(d.v >= 4)) for (const a of ["top", "topR"]) areas[a] = areas[a].flat();
        return { areas, fold, order: [] };
      }
      return { areas: null, fold, order: Array.isArray(d.order) ? d.order.map(String) : [] };
    }
  } catch { }
  return { areas: null, fold: {}, order: [] };
}
function saveAreas(name, s) {
  try { localStorage.setItem(LAYOUT_PREFIX + name, JSON.stringify({ v: 4, areas: s.areas, fold: s.fold })); } catch { }
}
export const AREAS_CSS = (B) => `
${B} .area{min-width:0;min-height:0}
${B} .area.hz{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start;align-content:flex-start;overflow-y:auto;overscroll-behavior:contain;min-height:0;box-sizing:border-box;border:0;background:none;margin:0;border-radius:0}
${B}:not(.sec-editing) > .hzrow.one{grid-template-columns:minmax(0,1fr)}
${B}:not(.sec-editing) > .hzrow.one > .cca-split,${B}.no-top:not(.sec-editing) > .hzrow[data-row="top"],${B}.no-bottom:not(.sec-editing) > .hzrow[data-row="bottom"]{display:none}
${B} .area .sec-row{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start}
@media (max-width:1000px){${B} .area.hz{flex-direction:column;flex-wrap:nowrap;align-items:stretch}${B} .area.hz > [data-sec],${B} .area.hz > .sec-row{flex:none}${B} > .hzrow > .area.r{display:none !important}
  ${B} .area .sec-row{flex-wrap:nowrap}${B} .area .sec-row > [data-sec],${B} .area .sec-row > .sec-ph,${B} .area .sec-row > .sec-col{flex:1 1 0;min-width:0}}
${B} .area .sec-row > [data-sec],${B} .area .sec-row > .sec-ph,${B} .area .sec-row > .sec-col{flex:1 1 260px;min-width:0}
${B} .area .sec-col{display:flex;flex-direction:column;gap:12px}
${B} .area .sec-col > *{flex:none;min-width:0}
${B} > .mid{min-height:160px}
${B} .area.hz > [data-sec]{flex:1 1 320px;min-width:0}
${B} .area.hz > .sec-stack{flex:1 1 320px;min-width:0;display:flex;flex-direction:column;gap:12px}
${B} .area.hz > .sec-stack > [data-sec]{min-width:0}
${B} .area.hz.top{padding:14px 6px 2px 0}
${B} .area.vt{display:flex;flex-direction:column;flex-wrap:nowrap;align-items:stretch;gap:12px;overflow-y:auto;overscroll-behavior:contain;min-height:0;box-sizing:border-box;padding:2px 6px 14px 0;border:0;background:none;margin:0;border-radius:0}
${B} .area.vt.top{padding:14px 6px 2px 0}
${B} .area.vt > *{flex-shrink:0}
${B}:not(.sec-editing) .area.empty{display:none}
${B}.sec-editing .area{outline:1px dashed var(--line);outline-offset:-1px;border-radius:12px}
${B}.sec-editing .area.empty{display:flex;min-height:90px;align-items:center;justify-content:center}
${B}.sec-editing .area.empty:not(:has(> .sec-ph))::before{content:attr(data-drop-label);color:var(--muted);font-size:13px;pointer-events:none}
${B} .area .sec-bar{display:none;align-items:center;gap:4px;font-size:12px;color:var(--muted);margin:-4px 0 6px;user-select:none}
${B}.sec-editing .area .sec-bar{display:flex;flex-wrap:wrap;row-gap:4px;cursor:grab}
${B} .area .sec-bar-t{white-space:nowrap}
${B} .area .sec-bar::before{content:none !important}
${B} .sec-ph.hz{flex:1 1 320px;min-height:80px}
${B} > .cca-hsplit{flex:none;height:8px;margin:1px 0;cursor:row-resize;border-radius:4px}
${B} > .cca-hsplit:hover,${B} > .cca-hsplit.on{background:color-mix(in srgb,var(--accent) 35%,transparent)}
${B}.no-top:not(.sec-editing) > .cca-hsplit[data-for="top"],${B}.no-bottom:not(.sec-editing) > .cca-hsplit[data-for="bottom"]{display:none}
${B}.one-col:not(.sec-editing) > .mid{grid-template-columns:minmax(0,1fr) !important}
${B}.one-col:not(.sec-editing) > .mid > .cca-split{display:none}
`;
export function setupAreas(body, { name, head = (el) => el.querySelector(":scope > h3, :scope > h4, :scope > summary"), onChange, narrow = null, narrowDefaults = null } = {}) {
  const isNarrow = () => !!narrow?.matches;
  const nm = () => (isNarrow() ? `${name}.narrow` : name);
  const hzA = (a) => HZ_AREAS.has(a) && !isNarrow();
  const boxes = Object.fromEntries(AREAS.map((a) => [a, body.querySelector(`[data-area="${a}"]`)]));
  const rowOf = (a) => body.querySelector(`:scope > .hzrow > [data-area="${a}"]`)?.parentElement || null;
  const itemsOf = (a) => [...boxes[a].querySelectorAll(":scope > [data-sec], :scope > .sec-stack > [data-sec], :scope > .sec-row > [data-sec], :scope > .sec-row > .sec-col > [data-sec]")];
  const cellOf = (c) => (c.matches("[data-sec]") ? c.dataset.sec : c.classList.contains("sec-col") ? [...c.querySelectorAll(":scope > [data-sec]")].map((x) => x.dataset.sec) : null);
  const structOf = (a) => [...boxes[a].children].flatMap((c) => (c.matches("[data-sec]") ? [c.dataset.sec]
    : isGroup(c) ? [[...c.children].map(cellOf).filter((x) => x && (!Array.isArray(x) || x.length)).map((x) => (Array.isArray(x) && x.length === 1 ? x[0] : x))].filter((l) => l.length).map((l) => (l.length === 1 && !Array.isArray(l[0]) ? l[0] : l)) : []));
  const cleanStacks = (ph = null) => {
    for (const a of AREAS) for (const c of [...boxes[a].querySelectorAll(":scope > .sec-row > .sec-col")]) {
      const kids = [...c.children].filter((x) => x.matches("[data-sec]") || x === ph);
      if (!kids.length) c.remove();
      else if (kids.length === 1 && kids[0] !== ph) { c.parentElement.insertBefore(kids[0], c); c.remove(); }
    }
    for (const a of AREAS) for (const r of [...boxes[a].querySelectorAll(":scope > .sec-row")]) {
      const cells = [...r.children].filter((x) => x.matches("[data-sec]") || x === ph || x.classList.contains("sec-col"));
      if (cells.length === 1 && cells[0].classList.contains("sec-col")) { for (const k of [...cells[0].children]) r.parentElement.insertBefore(k, r); r.remove(); }
    }
    for (const a of AREAS) for (const s of [...boxes[a].querySelectorAll(GROUP)]) {
      const kids = [...s.children].filter((c) => c.matches("[data-sec]") || c === ph || c.classList.contains("sec-col"));
      if (!kids.length) s.remove();
      else if (kids.length === 1 && kids[0] !== ph) { s.parentElement.insertBefore(kids[0], s); s.remove(); }
    }
  };
  const all = () => AREAS.flatMap(itemsOf);
  const defaults = Object.fromEntries(AREAS.map((a) => [a, itemsOf(a).map((el) => el.dataset.sec)]));
  const defArea = new Map(AREAS.flatMap((a) => defaults[a].map((id) => [id, a])));
  let state = loadAreas(nm());
  let editing = false;
  let justMoved = false;
  const api = { name };
  for (const a of AREAS) boxes[a].dataset.dropLabel = T("ここに項目を入れられます");
  const prepare = () => {
    for (const el of all()) {
      let h = head(el) || el.querySelector(":scope > .sec-bar");
      if (!h) {
        h = document.createElement("div");
        h.className = "sec-bar";
        const t = document.createElement("span");
        t.className = "sec-bar-t";
        t.textContent = T(el.dataset.title || "");
        h.append(t);
        el.prepend(h);
      }
      if (h.classList.contains("sec-head")) continue;
      h.classList.add("sec-head");
      const grip = document.createElement("i");
      grip.className = "sec-grip";
      grip.textContent = "⠿";
      grip.title = T("ドラッグで項目の位置を動かす(見出しをドラッグしても動かせます)");
      h.prepend(grip);
      grip.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); });
      h.addEventListener("pointerdown", (e) => {
        if (!editing || e.button !== 0 || e.target.closest("button, input, select, textarea, a, label, [data-nodrag]")) return;
        startMove(e, el, e.target.closest(".sec-grip") ? 0 : 5);
      });
      h.addEventListener("click", (e) => { if (justMoved) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
      if (h.classList.contains("sec-bar")) continue;
      if (el.tagName === "DETAILS") {
        el.addEventListener("toggle", () => { state.fold[el.dataset.sec] = !el.open; saveAreas(nm(), state); });
      } else {
        h.addEventListener("click", (e) => {
          if (e.target.closest("button, input, select, textarea, label, a, .sec-grip")) return;
          el.classList.toggle("sec-folded");
          state.fold[el.dataset.sec] = el.classList.contains("sec-folded");
          saveAreas(nm(), state);
          onChange?.();
        });
      }
    }
  };
  const resolve = () => {
    const known = new Set(all().map((el) => el.dataset.sec));
    const saved = state.areas || (isNarrow() && narrowDefaults ? narrowDefaults : { ...defaults, left: state.order.filter((id) => defArea.get(id) === "left") });
    const out = {}, used = new Set();
    const pos = (L, id) => L.findIndex((e) => e === id || (Array.isArray(e) && e.flat().includes(id)));
    for (const a of AREAS) {
      out[a] = [];
      const take = (id) => (known.has(id) && !used.has(id) ? (used.add(id), id) : null);
      for (const e of saved[a] || []) {
        if (!Array.isArray(e)) { if (take(e)) out[a].push(e); continue; }
        const cells = e.map((c) => (Array.isArray(c) ? c.map(take).filter(Boolean) : take(c))).filter((c) => c && (!Array.isArray(c) || c.length)).map((c) => (Array.isArray(c) && c.length === 1 ? c[0] : c));
        if (cells.length > 1) out[a].push(cells);
        else if (cells.length === 1) out[a].push(...(Array.isArray(cells[0]) ? cells[0] : [cells[0]]));
      }
    }
    for (const a of AREAS) {
      const D = defaults[a];
      D.forEach((id, i) => {
        if (used.has(id) || !known.has(id)) return;
        const L = out[a];
        let j = i - 1;
        while (j >= 0 && pos(L, D[j]) < 0) j--;
        if (j >= 0) L.splice(pos(L, D[j]) + 1, 0, id);
        else {
          let k = i + 1;
          while (k < D.length && pos(L, D[k]) < 0) k++;
          if (k < D.length) L.splice(pos(L, D[k]), 0, id); else L.push(id);
        }
        used.add(id);
      });
    }
    if (isNarrow()) for (const [l, r] of [["top", "topR"], ["bottom", "bottomR"]]) { out[l].push(...out[r]); out[r] = []; }
    return out;
  };
  const visible = (el) => !el.classList.contains("hide") && el.style.display !== "none";
  const updateEmpty = () => {
    for (const a of AREAS) boxes[a].classList.toggle("empty", !itemsOf(a).some(visible) && !boxes[a].querySelector(":scope > .sec-ph"));
    const E = (a) => boxes[a].classList.contains("empty");
    body.classList.toggle("no-top", E("top") && E("topR"));
    body.classList.toggle("no-bottom", E("bottom") && E("bottomR"));
    rowOf("top")?.classList.toggle("one", E("top") || E("topR"));
    rowOf("bottom")?.classList.toggle("one", E("bottom") || E("bottomR"));
    body.classList.toggle("one-col", boxes.left.classList.contains("empty") || boxes.right.classList.contains("empty"));
  };
  let pend = 0;
  new MutationObserver((ms) => {
    if (pend || !ms.some((m) => m.target.matches?.("[data-sec]"))) return;
    pend = requestAnimationFrame(() => { pend = 0; updateEmpty(); });
  }).observe(body, { subtree: true, attributes: true, attributeFilter: ["class", "style"] });
  const apply = () => {
    prepare();
    const byId = new Map(all().map((el) => [el.dataset.sec, el]));
    const out = resolve();
    for (const a of AREAS) for (const e of out[a]) {
      if (!Array.isArray(e)) { boxes[a].appendChild(byId.get(e)); continue; }
      const s = document.createElement("div");
      s.className = hzA(a) ? "sec-stack" : "sec-row";
      boxes[a].appendChild(s);
      for (const c of e) {
        if (!Array.isArray(c)) { s.appendChild(byId.get(c)); continue; }
        const col = document.createElement("div");
        col.className = "sec-col";
        s.appendChild(col);
        for (const id of c) col.appendChild(byId.get(id));
      }
    }
    cleanStacks();
    for (const el of all()) {
      const f = state.fold[el.dataset.sec];
      if (f === undefined) continue;
      if (el.tagName === "DETAILS") el.open = !f; else el.classList.toggle("sec-folded", !!f);
    }
    updateEmpty();
    window.dispatchEvent(new Event("resize"));
  };
  const areaAt = (x, y) => {
    const hit = document.elementsFromPoint(x, y).find((e) => e.matches?.("[data-area]") && body.contains(e));
    if (hit) return hit.dataset.area;
    return AREAS.find((a) => {
      const b = boxes[a];
      if (!b.offsetParent) return false;
      const r = b.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    }) || null;
  };
  function startMove(e, el, threshold = 0) {
    if (!editing) return;
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX, y0 = e.clientY;
    let moving = false, ph = null, r0 = null, lastX = x0, lastY = y0;
    const others = () => all().filter((q) => q !== el && q.offsetParent);
    const slide = (fn) => {
      const list = others();
      const before = new Map(list.map((x) => { const r = x.getBoundingClientRect(); return [x, [r.left, r.top]]; }));
      fn();
      for (const x of list) {
        const r = x.getBoundingClientRect(), [bl, bt] = before.get(x), dx = bl - r.left, dy = bt - r.top;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
        x.style.transition = "none";
        x.style.transform = `translate(${dx}px,${dy}px)`;
        requestAnimationFrame(() => { x.style.transition = "transform .16s ease"; x.style.transform = ""; });
      }
    };
    const place = (x, y) => {
      const a = areaAt(x, y);
      if (!a) return;
      const box = boxes[a], hz = hzA(a);
      if (ph.parentElement && document.elementsFromPoint(x, y).includes(ph)) return;
      if (hz) { placeHz(box, x, y); return; }
      let hit = null;
      for (const q of itemsOf(a).filter((q) => q !== el && q.offsetParent)) {
        const r = q.getBoundingClientRect();
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) { hit = q; break; }
      }
      if (hit) {
        const r = hit.getBoundingClientRect(), edge = r.width / 3;
        const cell = hit.parentElement.classList.contains("sec-col") ? hit.parentElement : hit;
        if (x < r.left + edge || x > r.right - edge) {
          const right = x > r.right - edge;
          if (cell.parentElement.classList.contains("sec-row") && ph.parentElement === cell.parentElement && (right ? ph.previousElementSibling === cell : ph.nextElementSibling === cell)) return;
          slide(() => {
            let rw = cell.parentElement.classList.contains("sec-row") ? cell.parentElement : null;
            if (!rw) { rw = document.createElement("div"); rw.className = "sec-row"; box.insertBefore(rw, cell); rw.appendChild(cell); }
            ph.classList.remove("hz");
            ph.style.height = `${Math.min(r0.height, 240)}px`;
            if (right) cell.after(ph); else cell.before(ph);
            cleanStacks(ph);
            updateEmpty();
          });
          return;
        }
        if (cell.parentElement.classList.contains("sec-row")) {
          const below = y > r.top + r.height / 2;
          if (ph.parentElement === hit.parentElement && hit.parentElement.classList.contains("sec-col") && (below ? ph.previousElementSibling === hit : ph.nextElementSibling === hit)) return;
          slide(() => {
            let col = hit.parentElement.classList.contains("sec-col") ? hit.parentElement : null;
            if (!col) { col = document.createElement("div"); col.className = "sec-col"; hit.before(col); col.appendChild(hit); }
            ph.classList.remove("hz");
            ph.style.height = `${Math.min(r0.height, 240)}px`;
            if (below) hit.after(ph); else hit.before(ph);
            cleanStacks(ph);
            updateEmpty();
          });
          return;
        }
      }
      const units = [...box.children].filter((c) => c !== ph && c !== el && (c.matches("[data-sec]") || isGroup(c)) && c.getBoundingClientRect().height > 0);
      let target = null;
      if (hit) {
        const u = hit, r = hit.getBoundingClientRect();
        target = y < r.top + r.height / 2 ? u : units[units.indexOf(u) + 1] || null;
      } else {
        if (units.some((c) => { if (!c.classList.contains("sec-row")) return false; const r = c.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; })) return;
        for (const c of units) { const r = c.getBoundingClientRect(); if (y < r.top + r.height / 2) { target = c; break; } }
      }
      if (ph.parentElement === box) {
        let nx = ph.nextElementSibling;
        while (nx && (nx === el || !(nx.matches("[data-sec]") || isGroup(nx)))) nx = nx.nextElementSibling;
        if ((nx || null) === target) return;
      }
      slide(() => {
        ph.classList.remove("hz");
        ph.style.height = `${r0.height}px`;
        if (target) box.insertBefore(ph, target); else box.appendChild(ph);
        cleanStacks(ph);
        updateEmpty();
      });
    };
    const placeHz = (box, x, y) => {
      let hit = null;
      for (const q of [...box.querySelectorAll(":scope > [data-sec], :scope > .sec-stack > [data-sec], :scope > .sec-row > [data-sec]")].filter((q) => q !== el && q.offsetParent)) {
        const r = q.getBoundingClientRect();
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) { hit = q; break; }
      }
      if (hit) {
        const r = hit.getBoundingClientRect(), edge = Math.min(70, r.height * 0.3);
        if (y < r.top + edge || y > r.bottom - edge) {
          const below = y > r.bottom - edge;
          if (hit.parentElement.classList.contains("sec-stack") && ph.parentElement === hit.parentElement && (below ? ph.previousElementSibling === hit : ph.nextElementSibling === hit)) return;
          slide(() => {
            let st = hit.parentElement.classList.contains("sec-stack") ? hit.parentElement : null;
            if (!st) { st = document.createElement("div"); st.className = "sec-stack"; box.insertBefore(st, hit); st.appendChild(hit); }
            ph.classList.remove("hz");
            ph.style.height = `${Math.min(r0.height, 240)}px`;
            if (below) hit.after(ph); else hit.before(ph);
            cleanStacks(ph);
            updateEmpty();
          });
          return;
        }
      }
      const cols = [...box.children].filter((c) => c !== ph && c !== el && (c.matches("[data-sec]") || isGroup(c)) && c.getBoundingClientRect().width > 0);
      let target = null;
      for (const c of cols) { const r = c.getBoundingClientRect(); if (y < r.bottom && x < r.left + r.width / 2) { target = c; break; } }
      if (ph.parentElement === box) {
        let nx = ph.nextElementSibling;
        while (nx && (nx === el || !(nx.matches("[data-sec]") || isGroup(nx)))) nx = nx.nextElementSibling;
        if ((nx || null) === target) return;
      }
      slide(() => {
        ph.classList.add("hz");
        ph.style.height = `${Math.min(r0.height, 240)}px`;
        if (target) box.insertBefore(ph, target); else box.appendChild(ph);
        cleanStacks(ph);
        updateEmpty();
      });
    };
    const follow = () => { el.style.left = `${r0.left + (lastX - x0)}px`; el.style.top = `${r0.top + (lastY - y0)}px`; };
    const begin = () => {
      moving = true;
      r0 = el.getBoundingClientRect();
      ph = document.createElement("div");
      ph.className = "sec-ph";
      ph.style.height = `${r0.height}px`;
      el.parentElement.insertBefore(ph, el);
      if (el.parentElement.classList.contains("hz")) ph.classList.add("hz");
      el.classList.add("sec-moving");
      Object.assign(el.style, { position: "fixed", left: `${r0.left}px`, top: `${r0.top}px`, width: `${Math.min(r0.width, 560)}px`, zIndex: 10050, pointerEvents: "none", margin: "0" });
      follow();
    };
    if (threshold <= 0) begin();
    const timer = setInterval(() => {
      if (!moving) return;
      const a = areaAt(lastX, lastY), sc = a && boxes[a];
      if (!sc || sc.scrollHeight <= sc.clientHeight) return;
      const r = sc.getBoundingClientRect();
      const d = lastY < r.top + 40 ? -14 : lastY > r.bottom - 40 ? 14 : 0;
      if (d) { sc.scrollTop += d; place(lastX, lastY); }
    }, 30);
    const move = (ev) => {
      lastX = ev.clientX; lastY = ev.clientY;
      if (!moving && Math.hypot(lastX - x0, lastY - y0) < threshold) return;
      if (!moving) begin();
      follow();
      place(lastX, lastY);
    };
    const up = () => {
      clearInterval(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (!moving) return;
      justMoved = true;
      setTimeout(() => { justMoved = false; }, 0);
      ph.parentElement.insertBefore(el, ph);
      ph.remove();
      cleanStacks();
      el.classList.remove("sec-moving");
      for (const k of ["position", "left", "top", "width", "zIndex", "pointerEvents", "margin"]) el.style[k] = "";
      for (const x of others()) { x.style.transition = ""; x.style.transform = ""; }
      state.areas = current();
      saveAreas(nm(), state);
      updateEmpty();
      window.dispatchEvent(new Event("resize"));
      window.dispatchEvent(new CustomEvent("cca-layout-change", { detail: { key: isNarrow() ? `${name}.narrow` : name } }));
      onChange?.();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    if (moving) place(lastX, lastY);
  }
  for (const sp of body.querySelectorAll(":scope > .cca-hsplit")) {
    const a = sp.dataset.for, box = rowOf(a) || boxes[a], lsk = () => `cca_generator.areah.${nm()}.${a}`;
    sp.title = T("ドラッグで枠の高さを変えます(ダブルクリックで元の高さ)");
    const set = (h) => { if (h) { box.style.height = `${Math.round(h)}px`; box.style.maxHeight = "none"; } else { box.style.height = ""; box.style.maxHeight = ""; } };
    const load = () => { try { set(Number(localStorage.getItem(lsk())) || 0); } catch { } };
    load();
    narrow?.addEventListener?.("change", load);
    sp.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      sp.setPointerCapture(e.pointerId);
      sp.classList.add("on");
      const move = (ev) => {
        const r = box.getBoundingClientRect(), max = body.clientHeight - 160;
        set(Math.max(60, Math.min(max, a === "top" ? ev.clientY - r.top : r.bottom - ev.clientY)));
      };
      const up = () => {
        sp.classList.remove("on");
        sp.removeEventListener("pointermove", move); sp.removeEventListener("pointerup", up);
        try { localStorage.setItem(lsk(), String(parseFloat(box.style.height) || 0)); } catch { }
        window.dispatchEvent(new Event("resize"));
        window.dispatchEvent(new CustomEvent("cca-layout-change", { detail: { key: name } }));
      };
      sp.addEventListener("pointermove", move);
      sp.addEventListener("pointerup", up);
    });
    sp.addEventListener("dblclick", () => { set(0); try { localStorage.removeItem(lsk()); } catch { } window.dispatchEvent(new Event("resize")); window.dispatchEvent(new CustomEvent("cca-layout-change", { detail: { key: name } })); });
  }
  api.apply = apply;
  api.reload = () => { state = loadAreas(nm()); apply(); };
  api.narrow = isNarrow;
  narrow?.addEventListener?.("change", () => { state = loadAreas(nm()); apply(); });
  api.editing = () => editing;
  let snap = null;
  const current = () => Object.fromEntries(AREAS.map((a) => [a, structOf(a)]));
  api.setEdit = (on) => { editing = !!on; if (editing) snap = current(); body.classList.toggle("sec-editing", editing); updateEmpty(); window.dispatchEvent(new Event("resize")); };
  api.undo = () => { if (!snap) return; state.areas = JSON.parse(JSON.stringify(snap)); saveAreas(nm(), state); apply(); onChange?.(); };
  api.reset = () => {
    state.areas = null; state.order = []; saveAreas(nm(), state);
    for (const sp of body.querySelectorAll(".cca-hsplit, .mid > .cca-split, .hzrow > .cca-split")) sp.dispatchEvent(new MouseEvent("dblclick"));
    apply(); onChange?.();
  };
  apply();
  reg.set(name, api);
  return api;
}
// メニュー(.side)を画面の左右どちらに置くか。編集画面ごとに覚える
const SIDE_LS = "cca_generator.sideleft.";
export const sideCss = (scope, width, not = "") => `
${scope}${not} .main.sidel{grid-template-columns:var(--sidew,${width}) minmax(0,1fr)}
${scope}${not} .main.sidel > .side{order:-1;border-left:0;border-right:1px solid #303744}`;
function sideButton(bar, main, name) {
  const put = (on) => { main.classList.toggle("sidel", on); main.dispatchEvent(new CustomEvent("cca-side")); };
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.sideSwitch = "";
  b.textContent = T("⇄ メニュー左右切替");
  b.title = T("メニューの位置を、画面の右と左で入れ替えます(編集画面ごとに覚えます)");
  b.onclick = () => {
    const on = !main.classList.contains("sidel");
    put(on);
    try { localStorage.setItem(SIDE_LS + name, on ? "1" : "0"); } catch { }
    window.dispatchEvent(new Event("resize"));
  };
  bar.append(b);
  let left = false;
  try { left = localStorage.getItem(SIDE_LS + name) === "1"; } catch { }
  put(left);
}
export function sectionEditBar(bar, parts, { onSet, noReset = false, main = null, name = "" } = {}) {
  bar.innerHTML = `<button class="sec-edit" data-sec-edit title="押すと、項目の見出し(⠿)をドラッグして位置を変えられます。もう一度押すと固定します">⇅ 並べ替え</button>`
    + `<button data-sec-cancel hidden title="並べ替えをやめて、始める前の並びに戻します">キャンセル</button>`
    + `<button data-sec-undo hidden title="並べ替えを始める前の並びに戻します">移動を戻す</button>`
    + `<button data-sec-reset hidden title="項目の並び(生成パネルでは枠の大きさも)を最初の状態に戻します">デフォルトの状態に戻す</button>`;
  if (main) sideButton(bar, main, name);
  const btn = bar.querySelector("[data-sec-edit]"), rst = bar.querySelector("[data-sec-reset]"), und = bar.querySelector("[data-sec-undo]"), cnl = bar.querySelector("[data-sec-cancel]");
  const set = (on) => {
    for (const p of parts) p.setEdit(on);
    btn.classList.toggle("on", on);
    btn.textContent = on ? `✔ 完了` : `⇅ 並べ替え`;
    rst.hidden = !on || noReset;
    und.hidden = !on;
    cnl.hidden = !on;
    onSet?.(on);
  };
  cnl.onclick = () => { for (const p of parts) p.undo?.(); set(false); };
  btn.onclick = () => set(!parts[0]?.editing());
  rst.onclick = () => { for (const p of parts) p.reset(); };
  und.onclick = () => { for (const p of parts) p.undo?.(); };
  return { set };
}
export function reloadAllSections() { for (const p of reg.values()) p.reload(); }
// 上のボタンを、メニューのブロックの中にも出す。処理は持たず、上のボタンを押すだけ。文字・説明・押せるか・表示も上のボタンに合わせる
export function mirrorButtons(row, tops) {
  for (const top of tops) {
    const b = document.createElement("button");
    b.type = "button";
    const sync = () => {
      b.className = top.className;
      if (b.textContent !== top.textContent) b.textContent = top.textContent;
      b.title = top.title;
      b.disabled = top.disabled;
      b.hidden = top.hidden || getComputedStyle(top).display === "none";
    };
    b.onclick = () => top.click();
    new MutationObserver(sync).observe(top, { attributes: true, childList: true, characterData: true, subtree: true });
    sync();
    row.append(b);
  }
}
