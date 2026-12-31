// Reads the video and sound files opened on this device. Nothing is sent to the server.
import { api } from "../../scripts/api.js";
import { T } from "./cca_i18n.js";

const LIB = new URL("../../third_party/mediabunny/mediabunny.min.js", import.meta.url).href;
let lib = null;
export const loadLib = () => (lib ||= import(LIB).catch((e) => { lib = null; throw e; }));

const opened = new Map();
// value -> { input, video, audio, canVideo, canAudio, first } (null parts when there is none)
export function openMedia(value) {
  let p = opened.get(value);
  if (!p) {
    p = (async () => {
      const file = api.fileOf(value);
      if (!file) throw new Error(T("ファイルが見つかりません: {0}", value));
      const L = await loadLib();
      const input = new L.Input({ source: new L.BlobSource(file), formats: L.ALL_FORMATS });
      const m = { file, input: null, video: null, audio: null, canVideo: false, canAudio: false, first: 0 };
      try {
        if (!await input.canRead()) return m;
        m.input = input;
        m.video = await input.getPrimaryVideoTrack();
        m.audio = await input.getPrimaryAudioTrack();
        m.canVideo = !!m.video && await m.video.canDecode();
        m.canAudio = !!m.audio && await m.audio.canDecode();
        if (m.video) m.first = await m.video.getFirstTimestamp();
      } catch (e) { console.warn(e); }
      return m;
    })();
    opened.set(value, p);
    p.catch(() => opened.delete(value));
  }
  return p;
}

function viaElement(value) {
  return new Promise((res, ng) => {
    const v = document.createElement("video");
    v.preload = "metadata"; v.muted = true; v.playsInline = true;
    const t = setTimeout(() => ng(new Error(T("この端末のブラウザーでは読めない形式です"))), 15000);
    v.onloadedmetadata = () => { clearTimeout(t); res({ w: v.videoWidth, h: v.videoHeight, dur: v.duration }); };
    v.onerror = () => { clearTimeout(t); ng(new Error(T("この端末のブラウザーでは読めない形式です"))); };
    v.src = URL.createObjectURL(api.fileOf(value));
  });
}

const RATES = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60, 120];
export async function probe(value) {
  const m = await openMedia(value);
  const el = await viaElement(value).catch((e) => { if (!m.canVideo && !m.canAudio) throw e; return null; });
  const video = m.video ? true : !!el?.w;
  let fps = 30;
  if (m.video) {
    const s = await m.video.computePacketStats(200).catch(() => null);
    const f = s?.averagePacketRate || 30;
    fps = RATES.find((r) => Math.abs(r - f) < 0.02) || (Math.abs(f - Math.round(f)) < 0.6 ? Math.round(f) : Math.round(f * 1000) / 1000);
  }
  let dur = Number.isFinite(el?.dur) ? el.dur : 0;
  if (!dur && m.input) dur = await m.input.computeDuration();
  if (!(dur > 0)) throw new Error(T("長さが分からないファイルです"));
  return {
    video, duration: Math.floor(dur * 1000) / 1000, fps: Math.max(1, Math.min(120, fps)),
    width: el?.w || (m.video ? await m.video.getDisplayWidth() : 0), height: el?.h || (m.video ? await m.video.getDisplayHeight() : 0),
    audio: m.input ? !!m.audio : true, alpha: m.video ? await m.video.canBeTransparent().catch(() => false) : false,
  };
}

// AudioBuffer of [from, from + len) in the file's own rate
export async function readAudio(value, from, len) {
  const m = await openMedia(value);
  if (m.canAudio) {
    const L = await loadLib(), sr = await m.audio.getSampleRate(), nc = Math.min(8, await m.audio.getNumberOfChannels());
    const n = Math.max(1, Math.round(len * sr)), out = new AudioBuffer({ length: n, numberOfChannels: nc, sampleRate: sr });
    const to = Array.from({ length: nc }, (_, c) => out.getChannelData(c));
    for await (const { buffer, timestamp } of new L.AudioBufferSink(m.audio).buffers(Math.max(0, from), from + len)) {
      const at = Math.round((timestamp - from) * sr);
      for (let c = 0; c < nc; c++) {
        const src = buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1)), a = Math.max(0, -at), b = Math.min(src.length, n - at);
        if (b > a) to[c].set(src.subarray(a, b), at + a);
      }
    }
    return out;
  }
  if (m.input && !m.audio) return null;
  const C = new OfflineAudioContext(2, 1, 48000);
  const all = await C.decodeAudioData(await m.file.arrayBuffer());
  const sr = all.sampleRate, n = Math.max(1, Math.round(len * sr)), at = Math.round(from * sr);
  const out = new AudioBuffer({ length: n, numberOfChannels: all.numberOfChannels, sampleRate: sr });
  for (let c = 0; c < all.numberOfChannels; c++) out.copyToChannel(all.getChannelData(c).subarray(at, at + n), c);
  return out;
}

export async function peaks(value) {
  const m = await openMedia(value), rate = 200, info = await probe(value), N = Math.ceil(info.duration * rate) + 1;
  const peak = new Array(N).fill(0), sq = new Float64Array(N), cnt = new Uint32Array(N);
  const put = (buf, t0) => {
    const sr = buf.sampleRate, d = buf.getChannelData(0).slice();
    for (let c = 1; c < buf.numberOfChannels; c++) buf.getChannelData(c).forEach((x, i) => { if (Math.abs(x) > Math.abs(d[i])) d[i] = x; });
    for (let i = 0; i < d.length; i++) { const k = Math.floor((t0 + i / sr) * rate); if (k < 0 || k >= N) continue; const v = Math.abs(d[i]); if (v > peak[k]) peak[k] = v; sq[k] += v * v; cnt[k]++; }
  };
  if (m.canAudio) { const L = await loadLib(); for await (const { buffer, timestamp } of new L.AudioBufferSink(m.audio).buffers()) put(buffer, timestamp); }
  else { const b = await readAudio(value, 0, info.duration); if (b) put(b, 0); }
  return { rate, peak, rms: Array.from(sq, (v, i) => (cnt[i] ? Math.sqrt(v / cnt[i]) : 0)) };
}

// frames of one video at rising times. next(t) gives { whole(g, dx, dy, dw, dh) }: draws the whole frame into that box
export async function frameReader(value, times) {
  const m = await openMedia(value);
  if (m.canVideo) {
    const L = await loadLib(), sink = new L.VideoSampleSink(m.video);
    const it = sink.samplesAtTimestamps(times.map((t) => Math.max(m.first, t)));
    let last = null;
    return {
      async next() {
        const r = await it.next(), s = r.value;
        if (s) { last?.close(); last = s; }
        return last && { whole: (g, dx, dy, dw, dh) => last.draw(g, dx, dy, dw, dh) };
      },
      async close() { last?.close(); last = null; await it.return?.().catch(() => {}); },
    };
  }
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto";
  const url = URL.createObjectURL(m.file);
  await new Promise((res, ng) => { v.onloadeddata = res; v.onerror = () => ng(new Error(T("この端末のブラウザーでは読めない形式です"))); v.src = url; v.load(); });
  let i = 0;
  return {
    async next() {
      const t = Math.min(times[i++], Math.max(0, v.duration - 0.001));
      if (Math.abs(v.currentTime - t) > 1e-4) await new Promise((res) => { const w = setTimeout(res, 3000); v.onseeked = () => { clearTimeout(w); res(); }; v.currentTime = t; });
      return { whole: (g, dx, dy, dw, dh) => g.drawImage(v, dx, dy, dw, dh) };
    },
    async close() { v.removeAttribute("src"); v.load(); URL.revokeObjectURL(url); },
  };
}
