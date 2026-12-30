// 編集画面のメニューで、選択・チェック・数値・ボタンを変えたとき、メニューの中身が作り直されても、押した項目が画面の同じ高さに見えるようにする。
// (作り直すと、ブラウザーによってはスクロールが一番上へ戻ったり、上の欄の高さが変わって押した所からずれたりする)
const SKIP = "#cca-ui,.cca-select-menu,button.ib";
const CTL = "button,summary,select,input,label,[role=button],[data-a],[data-k],[data-i],[data-id]";
const TYPING = /^(text|search|password|url|email|tel|number)$/;
let cur = null;

const scrollers = (el) => { const L = []; for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) L.push(p); return L; };
const face = (el) => (el.tagName === "SELECT" && el.closest(".cca-select-wrap")) || el;
const shown = (el) => !!el && el.getClientRects().length > 0;
const top = (el) => el.getBoundingClientRect().top;
const rootOf = (el) => { let r = el; while (r.parentElement && r.parentElement !== document.body) r = r.parentElement; return r; };
const keyOf = (el) => [el.tagName, el.type || "", el.name || "", Object.keys(el.dataset).filter((k) => !/^(for|src|v)$/.test(k)).sort().map((k) => `${k}=${el.dataset[k]}`).join("&") || (/^(BUTTON|SUMMARY|LABEL)$/.test(el.tagName) ? el.textContent.trim().slice(0, 40) : el.className)].join("|");
const same = (root, tag, key) => [...root.getElementsByTagName(tag)].filter((e) => keyOf(e) === key);

// 中身が短くなって、同じ高さに出せないときの下の余白(上へスクロールすると無くなる)
function pad(c, more) {
  let p = [...c.children].find((e) => e.classList.contains("cca-keeppad"));
  if (!p) {
    if (more <= 0 || ![...c.children].some((e) => e.dataset?.sec)) return false;
    p = document.createElement("div"); p.className = "cca-keeppad"; p.style.cssText = "flex:none;grid-column:1/-1;height:0;pointer-events:none"; c.append(p);
    if (!c._ccaKeepPad) { c._ccaKeepPad = true; c.addEventListener("scroll", () => pad(c, 0), { passive: true }); }
  }
  const h = p.offsetHeight, n = Math.max(0, Math.ceil(more > 0 ? h + more : Math.min(h, c.scrollTop + c.clientHeight - (c.scrollHeight - h))));
  if (n === 0 && more <= 0) { p.remove(); return false; }
  if (n !== h) p.style.height = `${n}px`;
  if (c.lastElementChild !== p) c.append(p);
  return true;
}
function hold(k) {
  let el = k.el;
  if (!el.isConnected) { if (!k.root.isConnected) return false; const L = same(k.root, k.tag, k.key); el = L[Math.min(k.at, L.length - 1)] || null; if (el) k.el = el; }
  if (el && shown(face(el))) {
    const f = face(el), now = k.box.every((b) => b.c.isConnected && b.c.contains(el)) ? null : scrollers(el);
    for (const [i, b] of k.box.entries()) {
      if (now) { if (!now[i]) break; b.c = now[i]; }
      let d = top(f) - top(b.c) - b.y; if (Math.abs(d) <= 0.5) continue;
      b.c.scrollTop += d; d = top(f) - top(b.c) - b.y;
      if (d > 1 && pad(b.c, d)) b.c.scrollTop += d;
    }
  } else for (const b of k.box) if (b.c.isConnected && Math.abs(b.c.scrollTop - b.s) > 1) b.c.scrollTop = b.s;
  return true;
}
function stop() { if (cur) { cancelAnimationFrame(cur.raf); clearTimeout(cur.tm); cur = null; } }
function begin(el) {
  const now = performance.now();
  if (cur && (cur.el === el || !el.isConnected) && now - cur.t < 400) { cur.t = now; return; }
  if (!el.isConnected) return;
  const f = face(el), box = shown(f) ? scrollers(el).filter((c) => c.scrollHeight > c.clientHeight + 1).map((c) => ({ c, y: top(f) - top(c), s: c.scrollTop })) : [];
  stop(); if (!box.length) return;
  const root = rootOf(el), key = keyOf(el), k = { el, root, tag: el.tagName, key, at: same(root, el.tagName, key).indexOf(el), box, t: now };
  const step = () => {
    if (cur !== k || !hold(k)) { if (cur === k) cur = null; return; }
    const a = performance.now() - k.t;
    if (a < 800) k.raf = requestAnimationFrame(step); else if (a < 6000) k.tm = setTimeout(step, 100); else cur = null;
  };
  cur = k; k.raf = requestAnimationFrame(step);
}
function onEdit(e) {
  const el = e.target;
  if (!(el instanceof HTMLElement) || !/^(SELECT|INPUT|TEXTAREA)$/.test(el.tagName) || el.closest(SKIP)) return;
  if (e.type === "input" && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && TYPING.test(el.type) && el.type !== "number"))) return;
  begin(el);
}
function onClick(e) {
  const t = e.target; if (!(t instanceof Element) || t.isContentEditable || t.closest(SKIP)) return;
  const el = t.closest(CTL); if (!(el instanceof HTMLElement) || el.isContentEditable || el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && TYPING.test(el.type))) return;
  begin(el);
}
if (!window.__ccaKeepScroll) {
  window.__ccaKeepScroll = true;
  document.addEventListener("input", onEdit, true);
  document.addEventListener("change", onEdit, true);
  document.addEventListener("click", onClick, true);
  for (const n of ["pointerdown", "wheel", "touchmove", "keydown"]) window.addEventListener(n, stop, { capture: true, passive: true });
}
