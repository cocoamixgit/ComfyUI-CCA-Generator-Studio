// Writes the edited movie inside the browser: draws every frame on a canvas and encodes it (WebCodecs).
import "./cca_ctxfilter.js";
import { T } from "./cca_i18n.js";
import { loadLib, frameReader } from "./cca_vmedia.js";
import { mixAudio, RATE } from "./cca_vaudio.js";
import { adjustCanvas, adjSig, adjActive, selOn, selSig, keepOutsideSel } from "./cca_adjust.js";
import { applyShapeMask, SHAPE_KEYS } from "./cca_shapes.js";
import { blendOf, textLayout, drawTextAt, clipShape } from "./cca_text.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const newCv = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const rad = (d) => (d * Math.PI) / 180;
const CLIPS = new Set(["wipe_h", "wipe_v", "split_h", "split_v", "iris_circle", "iris_box", "iris_diamond", "clock"]);
const MAX = 2880;
// iPhone・iPad のブラウザー(WebKit)は、動画の 1 コマを描くときに「元のどこを切り取るか」の指定を無視して、全体を縮めて描いてしまう。
// そのため、切り取りの指定は使わず、1 コマの全体を大きく置いて、描く枠の外を隠す(どのブラウザーでも同じ絵になる)
const cutOf = (whole, vw, vh) => (g, sx, sy, sw, sh, dx, dy, dw, dh) => {
  const kx = dw / sw, ky = dh / sh, x = dx - sx * kx, y = dy - sy * ky, w = vw * kx, h = vh * ky;
  if (Math.abs(sx) < 0.01 && Math.abs(sy) < 0.01 && Math.abs(sw - vw) < 0.01 && Math.abs(sh - vh) < 0.01) { whole(g, dx, dy, dw, dh); return; }
  g.save(); g.beginPath(); g.rect(dx, dy, dw, dh); g.clip(); whole(g, x, y, w, h); g.restore();
};

export class Painter {
  // ed: the drawing helpers of the editor (positions, motion, outlines ...)
  constructor(ed, W, H) { this.ed = ed; this.W = W; this.H = H; this.pool = new Map(); this.kept = new Map(); }
  cv(name, w, h) {
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    let c = this.pool.get(name);
    if (!c) this.pool.set(name, (c = newCv(w, h)));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; g.filter = "none"; g.clearRect(0, 0, w, h);
    return c;
  }
  // src(item): { draw(g, sx, sy, sw, sh, dx, dy, dw, dh), w, h } of the picture or the video frame
  frame(g, items, t, bg, src) {
    const { W, H } = this;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
    g.clearRect(0, 0, W, H);
    if (bg !== "transparent") { g.fillStyle = bg === "white" ? "#fff" : "#000"; g.fillRect(0, 0, W, H); }
    const vis = items.filter((o) => t >= o.start && t < o.end);
    const base = new Map(), hide = new Set(), layer = new Map();
    let last = null;
    for (const o of vis) {
      if ((o.clip === "in" || o.clip === "out") && ["image", "video", "shape"].includes(o.kind)) {
        if (last) { base.set(o, last); if (o.clipHide || o.clip === "out") hide.add(last); }
      } else if (o.kind !== "mosaic") last = o;
    }
    const need = new Set(base.values());
    for (const o of vis) {
      const b = base.get(o);
      if (!b && !need.has(o)) { this.item(g, o, t - o.start, src, g.canvas); continue; }
      const c = this.cv(b ? "clip" : `base${o.id}`, W, H), cg = c.getContext("2d");
      this.item(cg, b ? { ...o, blend: null } : o, t - o.start, src, g.canvas);
      if (b) {
        cg.setTransform(1, 0, 0, 1, 0, 0); cg.globalAlpha = 1; cg.globalCompositeOperation = o.clip === "out" ? "destination-out" : "destination-in";
        cg.drawImage(layer.get(b), 0, 0); cg.globalCompositeOperation = "source-over";
        g.drawImage(c, 0, 0);
      } else { layer.set(o, c); if (!hide.has(o)) g.drawImage(c, 0, 0); }
    }
    for (const o of vis) if (need.has(o) === false) this.pool.delete(`base${o.id}`);
  }
  item(g, o, tl, src, below) {
    const { ed, W, H } = this, len = o.end - o.start, { stt, dip, trs } = ed.lookAt(o, "ov", tl, len);
    const key = o.kind === "text" ? "text" : "media";
    let w0, h0, sp = null;
    if (o.kind === "text") {
      sp = this.text(o, stt, tl);
      if (!sp) return;
      w0 = sp.w; h0 = sp.h;
    } else { w0 = stt.w * W; h0 = stt.h * H; }
    let [cx, cy] = ed.slidePos(stt, stt.x * W, stt.y * H, w0, h0, W, H), w, h;
    [cx, cy, w, h] = ed.applyMotion(stt, cx, cy, w0, h0, W, H);
    [cx, cy, w, h] = ed.applyLoop(stt, o, tl, cx, cy, w, h);
    const op = clamp(stt.opacity, 0, 1);
    if (op <= 0.001 || w < 0.5 || h < 0.5) return;
    const clips = trs.filter(({ tr }) => CLIPS.has(tr.type) && !ed.pcOn(tr, key)).map(({ tr, p }) => [tr, p]);
    const blur = (stt.blur || 0) * H;
    let cv = null, pad = [0, 0], s = null;
    if (o.kind === "text") {
      cv = sp.cv;
      if (clips.length || dip) { const c = this.cv("t2", cv.width, cv.height), cg = c.getContext("2d"); cg.drawImage(cv, 0, 0); this.cut(cg, c, clips); this.dip(cg, c, dip); cv = c; }
    } else if (o.kind === "mosaic") {
      cv = this.mosaic(o, below, cx, cy, w, h, stt.rot); this.finish(cv, o, tl, clips, dip, true);
    } else {
      s = o.kind === "shape" ? null : src(o);
      if (o.kind !== "shape" && !s) return;
      const adj = ed.adjAt(o, tl), sel = o.adjOff ? null : o.asel, isAdj = o.kind !== "shape" && adjActive(adj, sel);
      const mask = o.mask && (SHAPE_KEYS.has(o.mask.shape) || (o.mask.shape === "path" && o.mask.pts?.length > 2));
      const plain = o.kind !== "shape" && o.key?.mode !== "chroma" && !isAdj && !mask && !ed.edgeOf(o) && !o.ol?.on && !dip && !blur && !clips.length;
      if (!plain) {
        const k = Math.min(1, MAX / Math.max(w, h)), sw = Math.max(1, Math.round(w * k)), sh = Math.max(1, Math.round(h * k));
        const still = o.kind !== "video" && !mask && !dip && !clips.length;
        const sig = still ? JSON.stringify([sw, sh, o.src, o.key, isAdj ? adjSig(adj) + selSig(sel) : 0, o.key?.area ? selSig(sel) : 0, o.edge, o.ol, o.shape, o.fill, o.fillA, o.pts, o.radius, o.points, o.strokeW, ed.patSig(o)]) : "";
        const hit = still && this.kept.get(o.id);
        if (hit && hit.sig === sig) { cv = hit.cv; pad = hit.pad; } else {
          cv = still ? newCv(sw, sh) : this.cv("spr", sw, sh);
          const cg = cv.getContext("2d", { willReadFrequently: o.key?.mode === "chroma" });
          if (o.kind === "shape") { const c = document.createElement("canvas"); ed.drawShapeSrc(c, o, sw, sh, H * k); cg.drawImage(c, 0, 0, sw, sh); }
          else { const cr = o.crop || [0, 0, s.w, s.h]; cg.imageSmoothingQuality = "high"; s.draw(cg, cr[0], cr[1], cr[2], cr[3], 0, 0, sw, sh); }
          if (o.key?.mode === "chroma") {
            let orig = null;
            if (o.key.area && selOn(sel)) { orig = newCv(sw, sh); orig.getContext("2d").drawImage(cv, 0, 0); }
            const im = cg.getImageData(0, 0, sw, sh); ed.keyPixels(im.data, o.key); cg.putImageData(im, 0, 0);
            if (orig) keepOutsideSel(cv, orig, sel);
          }
          if (isAdj) adjustCanvas(cv, adj, sel);
          this.finish(cv, o, tl, clips, dip, false);
          if (o.ol?.on) { const r = this.outline(cv, o.ol, sw, sh, H * k, still); cv = r.cv; pad = r.pad; }
          if (still) this.kept.set(o.id, { sig, cv, pad });
        }
      }
    }
    const tr = trs.find((x) => x.tr.vis)?.tr;
    const box = tr ? ed.visRect(stt.x * W, stt.y * H, sp ? sp.bw : stt.w * W, sp ? sp.bh : stt.h * H, tr) : null;
    const soft = box && box[4] > 0.5;
    const out = soft ? this.cv("vis", W, H).getContext("2d") : g;
    out.save();
    if (!soft) out.globalCompositeOperation = blendOf(o) === "normal" ? "source-over" : blendOf(o);
    if (box && !soft) { out.beginPath(); out.rect(box[0], box[1], box[2] - box[0], box[3] - box[1]); out.clip(); }
    out.globalAlpha = op;
    out.imageSmoothingQuality = "high";
    if (blur > 0.3) out.filter = `blur(${blur}px)`;
    out.translate(cx, cy);
    if (Math.abs(stt.rot) > 0.01) out.rotate(rad(stt.rot));
    if (cv) { const ex = w * pad[0], ey = h * pad[1]; out.drawImage(cv, -w / 2 - ex, -h / 2 - ey, w + ex * 2, h + ey * 2); }
    else { const cr = o.crop || [0, 0, s.w, s.h]; s.draw(out, cr[0], cr[1], cr[2], cr[3], -w / 2, -h / 2, w, h); }
    out.restore();
    if (soft) {
      this.ramp(out, box);
      g.save(); g.globalCompositeOperation = blendOf(o) === "normal" ? "source-over" : blendOf(o); g.drawImage(out.canvas, 0, 0); g.restore();
    }
  }
  ramp(g, [x0, y0, x1, y1, f]) {
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "destination-in";
    for (const v of [0, 1]) {
      const a = v ? y0 : x0, b = v ? y1 : x1, L = Math.max(1e-6, b - a), r = v ? g.createLinearGradient(0, a, 0, b) : g.createLinearGradient(a, 0, b, 0);
      for (const [p, c] of [[0, 0], [Math.min(0.5, f / L), 1], [Math.max(0.5, 1 - f / L), 1], [1, 0]]) r.addColorStop(p, `rgba(0,0,0,${c})`);
      g.fillStyle = r; g.fillRect(0, 0, this.W, this.H);
    }
    g.restore();
  }
  cut(g, c, clips) {
    for (const [tr, p] of clips) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "destination-in"; g.fillStyle = "#000"; const rule = clipShape(g, tr, p, 0, 0, c.width, c.height); g.fill(rule); g.restore(); }
  }
  dip(g, c, dip) {
    if (!dip) return;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "source-atop"; g.globalAlpha = clamp(dip.amt, 0, 1); g.fillStyle = dip.color; g.fillRect(0, 0, c.width, c.height); g.restore();
  }
  // edge, masks, transitions
  finish(cv, o, tl, clips, dip, mosaic) {
    const g = cv.getContext("2d"), w = cv.width, h = cv.height, eg = this.ed.edgeOf(o);
    if (eg && (!mosaic || eg.mode === "feather")) {
      const f = clamp(Number(eg.size ?? 0.15), 0, 0.5) * Math.min(w, h);
      let soft = null;
      if (eg.mode === "blur") {
        const r = this.ed.edgeBlurPx(eg, w, h), m = Math.ceil(r * 3), big = this.cv("eb1", w + m * 2, h + m * 2), bg = big.getContext("2d");
        for (const [sx, sy, sw, sh, dx, dy, dw, dh] of [[0, 0, w, 1, m, 0, w, m], [0, h - 1, w, 1, m, m + h, w, m], [0, 0, 1, h, 0, m, m, h], [w - 1, 0, 1, h, m + w, m, m, h], [0, 0, w, h, m, m, w, h]]) bg.drawImage(cv, sx, sy, sw, sh, dx, dy, dw, dh);
        soft = this.cv("eb2", w, h); const sg = soft.getContext("2d"); sg.filter = `blur(${r}px)`; sg.drawImage(big, -m, -m); sg.filter = "none";
      }
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "destination-in";
      for (const v of [0, 1]) {
        const L = v ? h : w, r = v ? g.createLinearGradient(0, 0, 0, h) : g.createLinearGradient(0, 0, w, 0);
        for (const [p, c] of [[0, 0], [Math.min(0.5, f / L), 1], [Math.max(0.5, 1 - f / L), 1], [1, 0]]) r.addColorStop(p, `rgba(0,0,0,${c})`);
        g.fillStyle = r; g.fillRect(0, 0, w, h);
      }
      if (soft) { g.globalCompositeOperation = "destination-over"; g.drawImage(soft, 0, 0); }
      g.restore();
    }
    if (o.mask && (SHAPE_KEYS.has(o.mask.shape) || (o.mask.shape === "path" && o.mask.pts?.length > 2))) applyShapeMask(cv, o.mask, tl);
    this.cut(g, cv, clips);
    this.dip(g, cv, dip);
  }
  outline(cv, ol, w, h, fh, keep) {
    const { ed } = this, a = document.createElement("canvas"), b = document.createElement("canvas");
    if (Number(ol.iw) > 0) { ed.drawInner(b, cv, ol, w, h, fh); if (b._on) cv.getContext("2d").drawImage(b, 0, 0, w, h); }
    ed.drawOutline(a, cv, ol, w, h, fh, 0);
    if (!a._on) return { cv, pad: [0, 0] };
    const c = keep ? newCv(a.width, a.height) : this.cv("ol", a.width, a.height), g = c.getContext("2d");
    g.drawImage(a, 0, 0); g.drawImage(cv, a._px, a._py);
    return { cv: c, pad: [a._px / w, a._py / h] };
  }
  text(o, stt, tl) {
    const { ed, W, H } = this;
    if (!String(o.text ?? "").trim()) return null;
    const px = Math.max(6, stt.size * H), face = ed.textFace(o, W, H), font = face.font(px), lineH = px * 1.2;
    const t = { ...o, text: face.lines.join("\n"), wrap: 0 }, m = this.measure ||= newCv(1, 1).getContext("2d");
    const L = textLayout(m, t, px, font, 0), bw = Math.max(1, ...L.widths), bh = L.lines.length * lineH;
    const pcs = stt._pc?.length ? stt._pc : null, moving = !!(pcs || ed.pcLoop(o));
    const M = Math.ceil(Math.max(L.w - bw, L.h - bh, 0) / 2 + (moving ? 2 * px : 0) + 4), w = bw + M * 2, h = bh + M * 2;
    const sig = moving ? "" : JSON.stringify([t.text, font, stt._reveal, W, H, Object.entries(o).filter(([k]) => /^(color|stroke|bg|align)/.test(k))]);
    const hit = this.kept.get(o.id);
    if (sig && hit?.sig === sig) return hit.sp;
    const k = Math.min(1.5, 4096 / Math.max(w, h)), c = moving ? this.cv("txt", w * k, h * k) : newCv(w * k, h * k), g = c.getContext("2d");
    g.setTransform(c.width / w, 0, 0, c.height / h, c.width / 2, c.height / 2);
    if (L.ba > 0) {
      const w2 = bw + L.padx * 2, h2 = bh + L.pady * 2;
      g.save(); g.globalAlpha = clamp(L.ba, 0, 1); g.fillStyle = o.bg || "#000000"; g.beginPath();
      const x = -w2 / 2 + L.bgx, y = -h2 / 2 + L.bgy, r = (clamp(Number(o.bgRadius || 0), 0, 1) * Math.min(w2, h2)) / 2;
      if (g.roundRect) g.roundRect(x, y, w2, h2, r); else g.rect(x, y, w2, h2);
      g.fill(); g.restore();
    }
    drawTextAt(g, t, L, font, { noBg: true, lineH, reveal: stt._reveal, margin: moving ? 2 * px : 0, fx: moving ? (i, n, it) => ed.charFx(pcs || [], i, n, px, it, o, tl) : null });
    const sp = { cv: c, w, h, bw, bh };
    if (sig) this.kept.set(o.id, { sig, sp });
    return sp;
  }
  mosaic(o, below, cx, cy, w, h, rot) {
    const { W, H } = this, sw = Math.max(1, Math.round(w)), sh = Math.max(1, Math.round(h)), out = this.cv("mz", sw, sh), g = out.getContext("2d");
    if (o.mosaic === "fill") { g.fillStyle = o.color || "#000000"; g.fillRect(0, 0, sw, sh); } else {
      const blk = Math.max(2, Math.round(clamp(Number(o.block ?? 0.03), 0.005, 0.2) * Math.min(W, H)));
      const pix = o.mosaic !== "blur", nx = Math.ceil(sw / blk), ny = Math.ceil(sh / blk), m = pix ? 0 : Math.ceil(blk * 3);
      const rw = pix ? nx * blk : sw + m * 2, rh = pix ? ny * blk : sh + m * 2, r = this.cv("mzs", rw, rh), rg = r.getContext("2d", { willReadFrequently: true });
      rg.translate(m + sw / 2, m + sh / 2); rg.rotate(-rad(rot)); rg.translate(-cx, -cy); rg.drawImage(below, 0, 0); rg.setTransform(1, 0, 0, 1, 0, 0);
      if (pix) {
        const d = rg.getImageData(0, 0, rw, rh).data;
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
          let R = 0, G = 0, B = 0, A = 0;
          for (let y = j * blk; y < (j + 1) * blk; y++) for (let x = i * blk, k = (y * rw + x) * 4, e = k + blk * 4; k < e; k += 4) { const a = d[k + 3]; R += d[k] * a; G += d[k + 1] * a; B += d[k + 2] * a; A += a; }
          if (!A) continue;
          g.fillStyle = `rgba(${Math.round(R / A)},${Math.round(G / A)},${Math.round(B / A)},${this.clear ? A / (blk * blk * 255) : 1})`;
          g.fillRect(i * blk, j * blk, blk, blk);
        }
      } else {
        g.filter = `blur(${blk}px)`; g.drawImage(r, -m, -m); g.filter = "none";
        if (!this.clear) { g.globalCompositeOperation = "destination-over"; for (let i = 0; i < 6; i++) g.drawImage(out, 0, 0); g.globalCompositeOperation = "source-over"; }
      }
    }
    if (o.shape === "ellipse") { g.globalCompositeOperation = "destination-in"; g.beginPath(); g.ellipse(sw / 2, sh / 2, sw / 2, sh / 2, 0, 0, Math.PI * 2); g.fill(); g.globalCompositeOperation = "source-over"; }
    return out;
  }
}

const EXT = { mp4: ".mp4", webm: ".webm", gif: ".gif", wav: ".wav" };
const MIME = { mp4: "video/mp4", webm: "video/webm", gif: "image/gif", wav: "audio/wav" };

// job: { size, fps, bg, format, opts, items, audios, total, ed, viewUrl }. Returns { blob, name extension, notes }
export async function exportMovie(job, progress, signal) {
  const L = await loadLib(), fmt = EXT[job.format] ? job.format : "mp4", [W, H] = job.size, notes = [];
  const bg = fmt === "mp4" && job.bg === "transparent" ? "black" : job.bg;
  const fps = clamp(Number(job.opts.fps) || job.fps, 1, fmt === "gif" ? Math.min(job.fps, 50) : job.fps);
  let tick = performance.now();
  const step = async () => {
    if (signal.aborted) throw new Error(T("中止しました"));
    if (performance.now() - tick > 120) { await new Promise((r) => setTimeout(r)); tick = performance.now(); }
  };
  const frames = Math.max(1, Math.round(job.total * fps)), total = fmt === "wav" ? job.total : frames / fps;
  if (fmt !== "gif") progress(0, frames, "audio");
  const sound = fmt === "gif" ? null : await mixAudio(job.audios, total, step);
  if (fmt === "wav") {
    if (!sound) throw new Error(T("書き出す音がありません"));
    const out = new L.Output({ format: new L.WavOutputFormat(), target: new L.BufferTarget() }), as = new L.AudioBufferSource({ codec: "pcm-s16" });
    out.addAudioTrack(as); await out.start(); await as.add(sound); await out.finalize();
    return { blob: new Blob([out.target.buffer], { type: MIME.wav }), ext: EXT.wav, notes };
  }
  const canvas = newCv(W, H), g = canvas.getContext("2d", { alpha: true });
  const pt = new Painter(job.ed, W, H), readers = new Map(), pics = new Map();
  pt.clear = bg === "transparent";
  const items = job.items.filter((o) => !o.hidden && o.end > o.start);
  for (const o of items) if (o.kind === "image" && !pics.has(o.src)) {
    const im = new Image(); im.crossOrigin = "anonymous"; im.src = job.viewUrl(o.src); await im.decode();
    pics.set(o.src, { w: im.naturalWidth, h: im.naturalHeight, draw: (c, ...a) => c.drawImage(im, ...a) });
  }
  let out = null, vs = null, gif = null;
  if (fmt === "gif") gif = new (await import("./cca_gif.js")).GifWriter(W, H, fps, Number(job.opts.loop) || 0, bg === "transparent");
  else {
    if (typeof VideoEncoder === "undefined") throw new Error(T("このブラウザーは動画の書き出しに対応していません。iPhone・iPad は iOS 26 以降、Android は Chrome を使ってください。"));
    const q = L.QUALITY_HIGH, codec = await L.getFirstEncodableVideoCodec(fmt === "webm" ? ["vp9", "vp8", "av1"] : ["avc", "hevc", "vp9", "av1"], { width: W, height: H, quality: q, frameRate: fps });
    if (!codec) throw new Error(T("この端末では、この大きさ({0}×{1})の {2} を書き出せません。書き出す大きさを小さくしてください。", W, H, fmt === "webm" ? "WebM" : "MP4"));
    out = new L.Output({ format: fmt === "webm" ? new L.WebMOutputFormat() : new L.Mp4OutputFormat(), target: new L.BufferTarget() });
    vs = new L.CanvasSource(canvas, { codec, quality: q, ...(bg === "transparent" ? { alpha: "keep" } : {}) });
    out.addVideoTrack(vs, { frameRate: fps });
  }
  let as = null;
  if (sound && out) {
    const ac = typeof AudioEncoder === "undefined" ? null : await L.getFirstEncodableAudioCodec(fmt === "webm" ? ["opus", "vorbis"] : ["aac", "opus"], { numberOfChannels: 2, sampleRate: RATE, quality: L.QUALITY_HIGH });
    if (ac) { as = new L.AudioBufferSource({ codec: ac, quality: L.QUALITY_HIGH }); out.addAudioTrack(as); if (fmt === "mp4" && ac === "opus") notes.push(T("このブラウザーは AAC で書き出せないので、音は Opus で入れました。再生できないアプリがあります。")); }
    else notes.push(T("このブラウザーは音の書き出しに対応していないので、音のない動画になりました。"));
  }
  const now = new Map();
  try {
    if (out) await out.start();
    if (as) for (let i = 0, n = sound.length, s = RATE * 5; i < n; i += s) {
      const b = new AudioBuffer({ length: Math.min(s, n - i), numberOfChannels: 2, sampleRate: RATE });
      for (let c = 0; c < 2; c++) b.copyToChannel(sound.getChannelData(c).subarray(i, i + b.length), c);
      await as.add(b); await step();
    }
    as?.close?.();
    for (let n = 0; n < frames; n++) {
      const t = (n + 0.5) / fps;
      for (const o of items) {
        if (o.kind !== "video") continue;
        const on = t >= o.start && t < o.end;
        if (!on) { if (readers.has(o)) { await readers.get(o).close(); readers.delete(o); now.delete(o); } continue; }
        if (!readers.has(o)) {
          const times = [], sp = job.ed.spd(o);
          for (let k = n; k < frames && (k + 0.5) / fps < o.end; k++) times.push((o.in || 0) + ((k + 0.5) / fps - o.start) * sp);
          readers.set(o, await frameReader(o.src, times));
        }
        const s = await readers.get(o).next();
        now.set(o, s && { w: o.vw, h: o.vh, draw: cutOf(s.whole, o.vw, o.vh) });
      }
      pt.frame(g, items, t, bg, (o) => (o.kind === "video" ? now.get(items.find((x) => x.id === o.id)) : pics.get(o.src)));
      if (gif) gif.add(g.getImageData(0, 0, W, H).data); else await vs.add(n / fps, 1 / fps);
      progress(n + 1, frames, "video");
      await step();
    }
    vs?.close?.();
    if (gif) return { blob: new Blob([gif.end()], { type: MIME.gif }), ext: EXT.gif, notes };
    await out.finalize();
    return { blob: new Blob([out.target.buffer], { type: MIME[fmt] }), ext: EXT[fmt], notes };
  } catch (e) {
    await out?.cancel().catch(() => {});
    throw e;
  } finally { for (const r of readers.values()) await r.close().catch(() => {}); }
}
