// CCA で同じ状態に読み戻せるファイル(ZIP / データを埋め込んだ PDF)
import { buildPdf } from "./cca_pdftext.js";
import { isPdf } from "./cca_pdf.js";
const LIB = new URL("../../cca_generator/third_party/pdfjs/", import.meta.url).href;
export const isZip = (f) => !!f && /\.zip$/i.test(f.name || "");
const TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

// files: { 名前: Blob }(無圧縮で入れる)
export async function zipBlob(files) {
  const enc = new TextEncoder(), parts = [], cen = [];
  let off = 0;
  for (const [name, blob] of Object.entries(files)) {
    const data = new Uint8Array(await blob.arrayBuffer()), nm = enc.encode(name), cs = crc(data);
    const h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint32(14, cs, true);
    h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nm.length, true);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint32(16, cs, true);
    c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
    parts.push(new Uint8Array(h.buffer), nm, data);
    cen.push(new Uint8Array(c.buffer), nm);
    off += 30 + nm.length + data.length;
  }
  const e = new DataView(new ArrayBuffer(22)), n = Object.keys(files).length;
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, n, true); e.setUint16(10, n, true);
  e.setUint32(12, cen.reduce((a, b) => a + b.length, 0), true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cen, new Uint8Array(e.buffer)], { type: "application/zip" });
}

async function unzip(u) {
  const d = new DataView(u.buffer, u.byteOffset, u.byteLength), dec = new TextDecoder(), out = new Map();
  let e = u.length - 22;
  while (e >= 0 && d.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) return out;
  let p = d.getUint32(e + 16, true);
  for (let i = d.getUint16(e + 10, true); i > 0; i--) {
    const method = d.getUint16(p + 10, true), size = d.getUint32(p + 20, true), nl = d.getUint16(p + 28, true), off = d.getUint32(p + 42, true);
    const name = dec.decode(u.subarray(p + 46, p + 46 + nl));
    const at = off + 30 + d.getUint16(off + 26, true) + d.getUint16(off + 28, true);
    let data = u.subarray(at, at + size);
    if (method === 8) data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
    out.set(name.split("/").pop(), data);
    p += 46 + nl + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
  }
  return out;
}

// CCA のファイルでなければ null
export async function readProject(file) {
  let u = null;
  if (isZip(file)) u = new Uint8Array(await file.arrayBuffer());
  else if (isPdf(file)) {
    const P = await import(`${LIB}pdf.min.mjs`);
    P.GlobalWorkerOptions.workerSrc = `${LIB}pdf.worker.min.mjs`;
    const doc = await P.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
    try { u = (await doc.getAttachments())?.["cca.zip"]?.content || null; } finally { doc.destroy(); }
  }
  if (!u) return null;
  const files = await unzip(u);
  return files.has("project.json") ? { data: JSON.parse(new TextDecoder().decode(files.get("project.json"))), files } : null;
}

// pic: 紙の絵(cca_pdftext.js の buildPdf に渡す絵)。透けた所は白にする
export async function projectPdf(zip, pic, step = null) {
  const draw = (g, dx, dy) => {
    pic.draw(g, dx, dy);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1; g.globalCompositeOperation = "destination-over"; g.fillStyle = "#fff";
    g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  };
  return buildPdf({ W: pic.w, H: pic.h, parts: [{ ...pic, draw }], quality: 100, step, attach: { name: "cca.zip", data: new Uint8Array(await zip.arrayBuffer()) } });
}
