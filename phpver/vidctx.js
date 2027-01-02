// The video editor of CCA Generator Studio on this site. Files are read, edited and written inside the browser.
import { api } from "./scripts/api.js";
import { pickFromLibrary } from "./scripts/library.js";
import { T } from "./ui/web/cca_i18n.js";
import { askDialog } from "./ui/web/cca_shapes.js";
import { openVideoEditor } from "./ui/web/cca_videoedit.js";

const st = document.createElement("style");
// parts that need ComfyUI or the server
st.textContent = `#cca-vedit [data-c="wm"],#cca-vedit .aibadge,#cca-hbox [data-open],#cca-vedit [data-a="fontdir"],#cca-vedit [data-a="fontre"]{display:none !important}`;
document.head.appendChild(st);

async function upload(file, made) {
  const fd = new FormData();
  fd.append("image", file, file.name || "file");
  api.lastFile = file; api.lastMade = !!made; // made: drawn by the editor itself (not put in the library)
  let r;
  try { r = await api.fetchApi("/upload/image", { method: "POST", body: fd }); } finally { api.lastFile = null; }
  const j = await r.json();
  return `${j.name} [input]`;
}
async function onExport({ blob, ext, notes }, title) {
  const stem = String(title || "video").replace(/ \+ \d+$/, "").replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]/g, "_").trim() || "video";
  const file = new File([blob], `${stem}_edit${ext}`, { type: blob.type });
  const share = !!navigator.canShare?.({ files: [file] });
  const mb = (blob.size / 1048576).toFixed(1);
  for (;;) {
    const a = await askDialog([T("書き出しました({0} MB)。まだ保存していません。", mb), ...notes].join("\n"), {
      T, cancel: "none", buttons: [...(share ? [{ k: "share", label: "共有・写真に保存" }] : []), { k: "dl", label: "ダウンロード", pri: true }, { k: "close", label: "閉じる" }],
    });
    if (a === "dl") {
      const l = document.createElement("a"), url = URL.createObjectURL(file);
      l.href = url; l.download = file.name; document.body.appendChild(l); l.click(); l.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } else if (a === "share") await navigator.share({ files: [file] }).catch(() => {});
    else if (a === "close") return;
  }
}
// signed-in users: choose from the library, or from this device
const TITLE = { image: "画像を選ぶ", audio: "音声を選ぶ(音声ファイル・音のある動画)", video: "動画を選ぶ" };
async function pickFiles(kind, fromDevice, notify) {
  const r = await pickFromLibrary({ title: TITLE[kind], fits: (it) => it.kind === kind || (kind === "audio" && it.kind === "video"), fromDevice: () => fromDevice(kind), open: (it) => api.library.open(it), notify });
  return r?.files || (r?.file ? [r.file] : []);
}
export function openVideoEditorHere({ notify }) {
  window.addEventListener("cca-library", (e) => { if (!e.detail.ok) notify(`${T("ライブラリに保存できませんでした: {0}", e.detail.name)} (${e.detail.error})`, "error"); });
  return openVideoEditor({ history: typeof indexedDB !== "undefined", upload, onExport, pickFiles: api.library ? (kind, fromDevice) => pickFiles(kind, fromDevice, notify) : null, notify: (msg, kind, el, opts) => notify(T(String(msg)), kind, el, opts) });
}
