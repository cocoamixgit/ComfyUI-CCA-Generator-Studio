// Copy brush (clone stamp): paints pixels taken from a source point of the same image.
const TOOLS = ["clone", "clonesrc"];

export function cloneSectionHtml(range) {
  return `<section class="sec-folded" data-sec="clone"><h4>コピーブラシ</h4>
          <div class="row"><button data-tool="clonesrc" title="コピーする元の場所をクリックで決めます(Alt + クリックでも指定できます)">＋ コピー元を指定</button>
            <button data-tool="clone" title="コピー元の絵を、なぞった所に写します">🖌 コピーブラシで塗る</button></div>
          <label class="fl">ブラシの形<select data-c="cbshape">
            <option value="circle">● 丸</option>
            <option value="diamond">◆ ダイヤ</option>
            <option value="square">■ 四角</option></select></label>
          ${range("cbsize", "太さ(px)", 2, 400, 1, 40)}
          ${range("cbalpha", "不透明度(%)", 1, 100, 1, 100)}
          ${range("cbfeather", "輪郭ぼかし(%)", 0, 100, 1, 30)}
          <div class="note">「コピー元を指定」を押してから写したい元の場所をクリックし、貼りたい所をなぞります。塗るツールのときは Alt を押している間のクリックでもコピー元を指定できます。</div></section>`;
}

export function initClone(c) {
  const { $, cv } = c;
  let src = null, off = null, stroke = null, alt = false;
  const val = (k) => Number($(`[data-n="${k}"]`).value);
  const active = () => TOOLS.includes(c.st.tool);
  const picking = () => c.st.tool === "clonesrc" || alt;

  for (const k of ["cbsize", "cbalpha", "cbfeather"]) {
    const r = $(`[data-c="${k}"]`), n = $(`[data-n="${k}"]`);
    r.addEventListener("input", () => { n.value = r.value; c.draw(); });
    n.addEventListener("input", () => { r.value = n.value; c.draw(); });
  }
  $('[data-c="cbshape"]').addEventListener("change", () => c.draw());

  const onAlt = (e, down) => {
    if (e.key !== "Alt" || !cv.offsetParent || !active()) return;
    e.preventDefault();
    alt = down;
    cv.style.cursor = picking() ? "crosshair" : "none";
    c.draw();
  };
  window.addEventListener("keydown", (e) => onAlt(e, true), true);
  window.addEventListener("keyup", (e) => onAlt(e, false), true);
  window.addEventListener("blur", () => { alt = false; });

  const dist = {
    circle: (x, y) => Math.hypot(x, y),
    square: (x, y) => Math.max(Math.abs(x), Math.abs(y)),
    diamond: (x, y) => Math.abs(x) + Math.abs(y),
  };

  function dab(px, py) {
    const S = stroke, { r, feather, d, w, h } = S;
    const x0 = Math.max(0, Math.floor(px - r - 1)), y0 = Math.max(0, Math.floor(py - r - 1));
    const x1 = Math.min(w, Math.ceil(px + r + 1)), y1 = Math.min(h, Math.ceil(py + r + 1));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const q = d(x + 0.5 - px, y + 0.5 - py);
      let m = Math.min(1, Math.max(0, r - q + 0.5));
      if (feather > 0) m *= Math.min(1, Math.max(0, (r - q) / (r * feather)));
      const i = y * w + x;
      if (m > S.cov[i]) S.cov[i] = m;
    }
    if (x1 > x0 && y1 > y0) S.box = S.box ? [Math.min(S.box[0], x0), Math.min(S.box[1], y0), Math.max(S.box[2], x1), Math.max(S.box[3], y1)] : [x0, y0, x1, y1];
  }

  function apply() {
    const S = stroke;
    if (!S.box) return;
    const [x0, y0, x1, y1] = S.box, { w, h, base: B } = S;
    const g = S.img.getContext("2d"), out = g.getImageData(x0, y0, x1 - x0, y1 - y0), D = out.data;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const sx = x + off.x, sy = y + off.y, m = S.cov[y * w + x] * S.alpha;
      if (m <= 0 || sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
      const i = ((y - y0) * (x1 - x0) + (x - x0)) * 4, j = (y * w + x) * 4, k = (sy * w + sx) * 4;
      const ba = B[j + 3] * (1 - m), sa = B[k + 3] * m, na = ba + sa;
      if (na <= 0) { D[i + 3] = 0; continue; }
      for (let n = 0; n < 3; n++) D[i + n] = Math.round((B[j + n] * ba + B[k + n] * sa) / na);
      D[i + 3] = Math.round(na);
    }
    g.putImageData(out, x0, y0);
    S.box = null;
    c.st.pxv = (c.st.pxv || 0) + 1;
  }

  // カーソルの中に、いまの場所を押したら写る絵を見せる(形・ぼかし・不透明度も、塗るときと同じ)
  let mask = null, tip = null;
  function preview(g, m, r, shape) {
    const img = c.st.img; if (!img || !src) return;
    const o = off || { x: Math.round(src.x - m.x), y: Math.round(src.y - m.y) }, feather = val("cbfeather") / 100, n = Math.max(2, Math.ceil(r * 2) + 2), key = [shape, r, feather, n].join();
    if (mask?.key !== key) {
      const cv2 = document.createElement("canvas"), d = dist[shape]; cv2.width = cv2.height = n; const x = cv2.getContext("2d"), im = x.createImageData(n, n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = d(i + 0.5 - n / 2, j + 0.5 - n / 2); let a = Math.min(1, Math.max(0, r - q + 0.5)); if (feather > 0) a *= Math.min(1, Math.max(0, (r - q) / (r * feather))); im.data[(j * n + i) * 4 + 3] = a * 255; }
      x.putImageData(im, 0, 0); mask = { key, cv: cv2 };
    }
    tip ||= document.createElement("canvas"); tip.width = tip.height = n; const t = tip.getContext("2d"), x0 = m.x - n / 2, y0 = m.y - n / 2;
    t.drawImage(img, -(x0 + o.x), -(y0 + o.y)); t.globalCompositeOperation = "destination-in"; t.drawImage(mask.cv, 0, 0);
    g.save(); g.globalAlpha = val("cbalpha") / 100; g.drawImage(tip, x0, y0); g.restore();
  }

  return {
    active,
    // returns true when the press was handled here
    down(q, e) {
      if (!active()) return false;
      if (c.st.tool === "clonesrc" || e.altKey) {
        src = { x: q.x, y: q.y };
        off = null;
        if (c.st.tool === "clonesrc") { c.st.tool = "clone"; c.refreshTool(); }
        c.draw();
        return true;
      }
      if (!src) { c.notify("先にコピー元を指定してください(「コピー元を指定」か Alt + クリック)"); return true; }
      if (!off) off = { x: Math.round(src.x - q.x), y: Math.round(src.y - q.y) };
      c.endBg();
      c.pushUndo();
      const A = c.activeImg();
      if (A.blank) delete A.blank;
      const img = c.st.img, w = img.width, h = img.height;
      stroke = {
        img, w, h, base: img.getContext("2d").getImageData(0, 0, w, h).data, cov: new Float32Array(w * h), box: null, last: q,
        r: val("cbsize") / 2, alpha: val("cbalpha") / 100, feather: val("cbfeather") / 100, d: dist[$('[data-c="cbshape"]').value],
      };
      c.st.drag = { mode: "clone" };
      dab(q.x, q.y);
      apply();
      c.draw();
      return true;
    },
    move(q) {
      const L = stroke.last, step = Math.max(1, stroke.r / 16), n = Math.max(1, Math.ceil(Math.hypot(q.x - L.x, q.y - L.y) / step));
      for (let i = 1; i <= n; i++) dab(L.x + ((q.x - L.x) * i) / n, L.y + ((q.y - L.y) * i) / n);
      stroke.last = q;
      apply();
    },
    end() { stroke = null; },
    // g is already in image pixel coordinates; px = size of one screen pixel there
    cursor(g, m, px) {
      const line = (path) => {
        for (const [color, width] of [["#000", 3], ["#fff", 1]]) {
          g.strokeStyle = color; g.lineWidth = width * px; g.beginPath(); path(); g.stroke();
        }
      };
      const cross = (x, y) => line(() => { const a = 7 * px; g.moveTo(x - a, y); g.lineTo(x + a, y); g.moveTo(x, y - a); g.lineTo(x, y + a); });
      if (picking()) { if (m) cross(m.x, m.y); else if (src) cross(src.x, src.y); return; }
      if (m) {
        const r = val("cbsize") / 2, shape = $('[data-c="cbshape"]').value;
        preview(g, m, r, shape);
        line(() => {
          if (shape === "square") g.rect(m.x - r, m.y - r, r * 2, r * 2);
          else if (shape === "diamond") { g.moveTo(m.x, m.y - r); g.lineTo(m.x + r, m.y); g.lineTo(m.x, m.y + r); g.lineTo(m.x - r, m.y); g.closePath(); }
          else g.arc(m.x, m.y, r, 0, Math.PI * 2);
        });
      }
      if (off && m) cross(m.x + off.x, m.y + off.y);
      else if (src) cross(src.x, src.y);
    },
  };
}
