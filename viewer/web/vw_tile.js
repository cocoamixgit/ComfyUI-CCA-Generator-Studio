// Tile image: the pictures of a favorites list put side by side in one picture (or pages), with the same settings
// as the tile output of CCA Generator. The picture is made in the browser and saved by the viewer as a new file.
import { $, $$, esc, T, jpost, fileUrl, thumbUrl, setting, saveSetting, dialog, toast, clamp } from "./vw_util.js";

const DEF = {
  cols: 3, rows: 3, scale: 100, paging: "one", gap: 8, gapColor: "white", gapCustom: "#808080",
  bt: 0, bb: 0, bl: 0, br: 0, borderColor: "white", borderCustom: "#808080", format: "jpg", quality: 90,
};
const COLORS = [["white", "白"], ["black", "黒"], ["transparent", "透明(PNG のときだけ)"], ["custom", "色を選ぶ"]];
const MAX_IMAGES = 400, MAX_SIDE = 32767, MAX_PIXELS = 150_000_000, PDF_DPI = 150;
const cfgOf = () => ({ ...DEF, ...setting("tile", {}) });
const num = (v, lo, hi, d) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? clamp(x, lo, hi) : d; };

function colorOf(c, key, alphaOk) {
  const v = c[key + "Color"];
  if (v === "transparent") return alphaOk ? "rgba(0,0,0,0)" : "#ffffff";
  if (v === "black") return "#000000";
  if (v === "custom" && /^#[0-9a-f]{6}$/i.test(c[key + "Custom"] || "")) return c[key + "Custom"];
  return "#ffffff";
}

// the same arrangement as the tile output of CCA Generator (one group, no labels)
function plan(pics, c) {
  const n = pics.length;
  const scale = num(c.scale, 10, 100, 100) / 100;
  const cols = Math.min(num(c.cols, 1, 50, 3), n);
  const total = Math.ceil(n / cols);
  const per = c.paging === "split" ? Math.min(num(c.rows, 1, 100, total), total) : total;
  const sizes = pics.map((p) => [Math.max(1, Math.round(p.w * scale)), Math.max(1, Math.round(p.h * scale))]);
  const cw = Math.max(...sizes.map((s) => s[0])), ch = Math.max(...sizes.map((s) => s[1]));
  const gap = num(c.gap, 0, 1000, 0);
  const [bt, bb, bl, br] = ["bt", "bb", "bl", "br"].map((k) => num(c[k], 0, 5000, 0));
  const W = bl + br + cols * cw + (cols - 1) * gap;
  const pages = [];
  for (let start = 0; start < total; start += per) {
    const rows = Math.min(per, total - start);
    pages.push({ start, rows, H: bt + bb + rows * ch + (rows - 1) * gap });
  }
  return { n, cols, per, sizes, cw, ch, gap, bt, bb, bl, br, W, pages };
}
function tooBig(L) {
  const H = Math.max(...L.pages.map((p) => p.H));
  return L.W > MAX_SIDE || H > MAX_SIDE || L.W * H > MAX_PIXELS ? { w: L.W, h: H } : null;
}
function draw(ctx, pics, L, page, c, k = 1) {
  const alpha = c.format === "png";
  ctx.save();
  ctx.scale(k, k);
  ctx.clearRect(0, 0, L.W, page.H);
  ctx.fillStyle = colorOf(c, "border", alpha);
  ctx.fillRect(0, 0, L.W, page.H);
  ctx.clearRect(L.bl, L.bt, L.W - L.bl - L.br, page.H - L.bt - L.bb);
  ctx.fillStyle = colorOf(c, "gap", alpha);
  ctx.fillRect(L.bl, L.bt, L.W - L.bl - L.br, page.H - L.bt - L.bb);
  ctx.imageSmoothingQuality = "high";
  for (let r = 0; r < page.rows; r++) {
    for (let col = 0; col < L.cols; col++) {
      const i = (page.start + r) * L.cols + col;
      if (i >= L.n || !pics[i].img) continue;
      const [w, h] = L.sizes[i];
      const x = L.bl + col * (L.cw + L.gap) + Math.floor((L.cw - w) / 2);
      const y = L.bt + r * (L.ch + L.gap) + Math.floor((L.ch - h) / 2);
      ctx.drawImage(pics[i].img, x, y, w, h);
    }
  }
  ctx.restore();
}

// a PDF of JPEG pages (each picture is one page, 150 dpi as in CCA Generator)
function pdfOf(jpegs, title) {
  const enc = new TextEncoder();
  const parts = [], offs = [];
  let size = 0;
  const put = (x) => { const b = typeof x === "string" ? enc.encode(x) : x; parts.push(b); size += b.length; };
  const obj = (n, body) => { offs[n] = size; put(`${n} 0 obj\n`); for (const b of [].concat(body)) put(b); put("\nendobj\n"); };
  const hex = (s) => "<FEFF" + [...String(s)].map((ch) => { const c = ch.codePointAt(0); const u = c > 0xffff ? [0xd800 + ((c - 0x10000) >> 10), 0xdc00 + ((c - 0x10000) & 0x3ff)] : [c]; return u.map((v) => v.toString(16).padStart(4, "0")).join(""); }).join("") + ">";
  put("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const np = jpegs.length, first = 4;
  obj(1, `<< /Type /Catalog /Pages 2 0 R >>`);
  obj(2, `<< /Type /Pages /Count ${np} /Kids [${jpegs.map((_, i) => `${first + i * 3} 0 R`).join(" ")}] >>`);
  obj(3, `<< /Title ${hex(title)} /Creator ${hex("CCA MediaViewer")} >>`);
  jpegs.forEach((j, i) => {
    const pn = first + i * 3, cn = pn + 1, im = pn + 2;
    const w = (j.w * 72) / PDF_DPI, h = (j.h * 72) / PDF_DPI;
    const cs = `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} 0 0 cm /Im0 Do Q`;
    obj(pn, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w.toFixed(2)} ${h.toFixed(2)}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${cn} 0 R >>`);
    obj(cn, [`<< /Length ${cs.length} >>\nstream\n`, cs, "\nendstream"]);
    obj(im, [`<< /Type /XObject /Subtype /Image /Width ${j.w} /Height ${j.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${j.bytes.length} >>\nstream\n`, j.bytes, "\nendstream"]);
  });
  const xref = size, count = first + np * 3;
  put(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let n = 1; n < count; n++) put(`${String(offs[n]).padStart(10, "0")} 00000 n \n`);
  put(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}

async function loadPics(items, note) {
  const pics = items.map((x) => ({ ...x, img: null, w: 0, h: 0 }));
  let done = 0, i = 0;
  const one = async () => {
    while (i < pics.length) {
      const p = pics[i++];
      const img = new Image();
      img.decoding = "async";
      img.src = /\.(tiff?|tga|psd)$/i.test(p.path) ? thumbUrl(p.path, 1024) : fileUrl(p.path);
      try { await img.decode(); p.img = img; p.w = img.naturalWidth; p.h = img.naturalHeight; } catch { /* a picture that cannot be read is left out */ }
      note(T("画像を読み込み中… {0} / {1}", ++done, pics.length));
    }
  };
  await Promise.all([one(), one(), one(), one()]);
  return pics.filter((p) => p.img && p.w && p.h);
}

const safeName = (s) => String(s || "").replace(/[\\/:*?"<>|\s]+/g, "_").replace(/^[_.]+|[_.]+$/g, "") || "CCA_tile";

// items: [{ path, name }] (pictures), name: the first file name, dirs: folders offered for saving
export async function tileDialog(items, { name = "CCA_tile", dirs = [], onSaved = null } = {}) {
  items = items.slice(0, MAX_IMAGES);
  if (items.length < 2) return toast("タイルにする画像を 2 枚以上入れてください");
  const c0 = cfgOf();
  const colorSel = (key) => `<select data-t="${key}Color">${COLORS.map(([v, l]) => `<option value="${v}" ${c0[key + "Color"] === v ? "selected" : ""}>${esc(T(l))}</option>`).join("")}</select>
    <input type="color" data-t="${key}Custom" value="${esc(c0[key + "Custom"])}" title="${esc(T("色"))}" ${c0[key + "Color"] === "custom" ? "" : "hidden"}>`;
  const box = document.createElement("div");
  box.className = "ccav-tile";
  box.innerHTML = `<div class="tw2"><div class="ts">
      <div class="row"><label class="f">${esc(T("横に並べる数"))}<input type="number" data-t="cols" min="1" max="50" value="${c0.cols}"></label>
        <label class="f">${esc(T("縦に並べる数"))}<input type="number" data-t="rows" min="1" max="100" value="${c0.rows}"></label>
        <label class="f">${esc(T("並べる大きさ(%)"))}<input type="number" data-t="scale" min="10" max="100" step="5" value="${c0.scale}"></label></div>
      <div class="f">${esc(T("横 × 縦に入りきらないとき"))}
        <span class="grp"><button data-paging="one" class="${c0.paging === "one" ? "on" : ""}">${esc(T("1 枚に全部入れる(縦に伸ばす)"))}</button><button data-paging="split" class="${c0.paging === "split" ? "on" : ""}">${esc(T("縦の数ごとに次のページにする"))}</button></span></div>
      <div class="row tl"><span class="lb">${esc(T("画像の間の余白"))}</span><input type="number" data-t="gap" min="0" max="1000" value="${c0.gap}"> px ${colorSel("gap")}</div>
      <div class="row tl"><span class="lb">${esc(T("外側の枠"))}</span>${esc(T("上"))} <input type="number" data-t="bt" min="0" max="5000" value="${c0.bt}"> ${esc(T("下"))} <input type="number" data-t="bb" min="0" max="5000" value="${c0.bb}">
        ${esc(T("左"))} <input type="number" data-t="bl" min="0" max="5000" value="${c0.bl}"> ${esc(T("右"))} <input type="number" data-t="br" min="0" max="5000" value="${c0.br}"> px ${colorSel("border")}</div>
      <div class="row tl"><span class="lb">${esc(T("保存の形式"))}</span><select data-t="format"><option value="jpg">JPG</option><option value="png">PNG</option><option value="pdf">${esc(T("PDF(ページごとに 1 ページ)"))}</option></select>
        <span data-show="jpg pdf">${esc(T("画質"))} <input type="number" data-t="quality" min="1" max="100" value="${c0.quality}"> <span class="note">${esc(T("(1〜100。高いほどきれい・ファイルは大きい)"))}</span></span></div>
      <div class="row tl"><span class="lb">${esc(T("ファイル名"))}</span><input type="text" data-n="name" value="${esc(safeName(name))}" style="flex:1;min-width:160px"></div>
      <div class="row tl"><span class="lb">${esc(T("保存先"))}</span><input type="text" data-n="dir" list="ccav-tile-dirs" value="${esc(dirs[0] || "")}" style="flex:1;min-width:200px">
        <datalist id="ccav-tile-dirs">${dirs.map((d) => `<option value="${esc(d)}">`).join("")}</datalist></div>
      <p class="note">${esc(T("ビューアーに登録したフォルダの中に保存できます。同じ名前のファイルがあるときは、名前に番号を付けて別のファイルにします。"))}</p>
    </div>
    <div class="tp"><canvas width="320" height="320"></canvas><div class="note" data-cap></div></div></div>
    <div class="sum" data-sum></div>`;
  const css = document.createElement("style");
  css.textContent = `#cca-vw-dlg .ccav-tile .tw2{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:16px;align-items:start}
#cca-vw-dlg .ccav-tile .tl{align-items:center;gap:6px;flex-wrap:wrap}
#cca-vw-dlg .ccav-tile .tl .lb{min-width:110px}
#cca-vw-dlg .ccav-tile input[type=number]{width:72px}
#cca-vw-dlg .ccav-tile .tp{display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px;border:1px solid #303744;border-radius:8px}
#cca-vw-dlg .ccav-tile .tp canvas{display:block;max-width:100%;background-image:conic-gradient(#8884 25%,transparent 0 50%,#8884 0 75%,transparent 0);background-size:16px 16px}
#cca-vw-dlg .ccav-tile .sum{margin-top:8px;font-weight:700}
#cca-vw-dlg .ccav-tile .sum.bad{color:#e2625f}
@media (max-width:820px){#cca-vw-dlg .ccav-tile .tw2{grid-template-columns:1fr}}`;
  box.appendChild(css);
  const fmtSel = box.querySelector("[data-t=format]");
  fmtSel.value = c0.format;
  const cv = box.querySelector("canvas"), cap = box.querySelector("[data-cap]"), sum = box.querySelector("[data-sum]");
  let pics = [], L = null, saving = false;
  const read = () => {
    const c = { ...cfgOf() };
    for (const el of $$("[data-t]", box)) c[el.dataset.t] = el.type === "number" ? +el.value : el.value;
    c.paging = box.querySelector("[data-paging].on")?.dataset.paging || "one";
    return c;
  };
  const refresh = () => {
    const c = read();
    saveSetting("tile", c);
    for (const k of ["gap", "border"]) box.querySelector(`[data-t=${k}Custom]`).hidden = c[k + "Color"] !== "custom";
    for (const el of $$("[data-show]", box)) el.hidden = !el.dataset.show.split(" ").includes(c.format);
    box.querySelector("[data-t=rows]").disabled = c.paging !== "split";
    if (!pics.length) return;
    L = plan(pics, c);
    const big = tooBig(L);
    const p0 = L.pages[0];
    const k = Math.min(1, 320 / L.W, 320 / p0.H);
    cv.width = Math.max(1, Math.round(L.W * k)); cv.height = Math.max(1, Math.round(p0.H * k));
    draw(cv.getContext("2d"), pics, L, p0, c, k);
    cap.textContent = T("1 ページ目のプレビュー({0} / {1} ページ)", 1, L.pages.length);
    sum.classList.toggle("bad", !!big);
    sum.textContent = big ? T("まとめた画像が大きすぎます({0} × {1})。「縦の数ごとに次のページ」にするか、並べる大きさ(%)を小さくしてください", big.w, big.h)
      : T("{0} 枚の画像を {1} × {2} px で {3} ページにまとめます", L.n, L.W, p0.H, L.pages.length);
  };
  box.addEventListener("input", refresh);
  box.addEventListener("change", refresh);
  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-paging]");
    if (!b) return;
    for (const x of $$("[data-paging]", box)) x.classList.toggle("on", x === b);
    refresh();
  });

  const save = async (close) => {
    if (saving || !L) return;
    const c = read();
    if (tooBig(L)) return toast(sum.textContent, "error");
    const dir = box.querySelector("[data-n=dir]").value.trim();
    const base = safeName(box.querySelector("[data-n=name]").value);
    if (!dir) return toast("保存先のフォルダを入れてください");
    saving = true;
    sum.classList.remove("bad");
    const out = [];
    try {
      const type = c.format === "png" ? "image/png" : "image/jpeg";
      const jpegs = [];
      for (const [i, page] of L.pages.entries()) {
        sum.textContent = T("画像を作っています… {0} / {1}", i + 1, L.pages.length);
        const can = document.createElement("canvas");
        can.width = L.W; can.height = page.H;
        const ctx = can.getContext("2d");
        if (type === "image/jpeg") { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, can.width, can.height); }
        draw(ctx, pics, L, page, c, 1);
        const blob = await new Promise((res) => can.toBlob(res, type, num(c.quality, 1, 100, 90) / 100));
        can.width = can.height = 1;
        if (!blob) throw new Error(T("画像を作れませんでした"));
        if (c.format === "pdf") jpegs.push({ w: L.W, h: page.H, bytes: new Uint8Array(await blob.arrayBuffer()) });
        else out.push({ blob, name: `${base}${L.pages.length > 1 ? `_p${String(i + 1).padStart(2, "0")}` : ""}.${c.format}` });
      }
      if (c.format === "pdf") out.push({ blob: pdfOf(jpegs, base), name: `${base}.pdf` });
      const saved = [];
      for (const f of out) {
        sum.textContent = T("保存しています… {0}", f.name);
        const r = await fetch(`/api/viewer/save_file?dir=${encodeURIComponent(dir)}&name=${encodeURIComponent(f.name)}`, { method: "POST", body: f.blob });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(T(j.error || String(r.status)));
        saved.push(j.path);
      }
      sum.textContent = T("保存しました: {0}", saved.join(", "));
      toast(T("保存しました: {0}", saved[0].split(/[\\/]/).pop()), "info", 8000, onSaved ? { label: T("保存先を開く"), run: () => onSaved(saved) } : null);
      close?.();
    } catch (e) {
      sum.classList.add("bad");
      sum.textContent = e.message || String(e);
    } finally { saving = false; }
  };

  const shown = dialog({
    title: T("タイル画像を作る"), body: box, wide: true,
    buttons: [{ k: "x", label: T("閉じる") }, { k: "save", label: T("名前を付けて保存"), primary: true }],
    onOpen: (bd, close) => {
      // "save" keeps the window open until the files are written
      const ft = bd.parentElement.querySelector(".ft [data-k=save]");
      ft.addEventListener("click", (e) => { e.stopPropagation(); save(() => close("save")); }, true);
    },
  });
  sum.textContent = T("画像を読み込み中… {0} / {1}", 0, items.length);
  refresh();
  pics = await loadPics(items, (t) => { if (!pics.length) sum.textContent = t; });
  if (pics.length < 2) { sum.classList.add("bad"); sum.textContent = T("読み込めた画像が 2 枚より少ないため、まとめられません"); return shown; }
  refresh();
  return shown;
}
