// The image editor of CCA Generator Studio on this site: what it needs from the page (ctx) and the parts that need ComfyUI hidden.
import { api } from "./scripts/api.js";
import { libraryForSelects, pictureGrid } from "./scripts/library.js";
import { T } from "./ui/web/cca_i18n.js";
import { openImageEditor } from "./ui/web/cca_imgedit.js";

// background removal (AI) and "use as input image 1" need ComfyUI
const st = document.createElement("style");
st.textContent = `
#cca-imged [data-c="use"],#cca-imged [data-c="bg"],#cca-imged [data-rg="thr"],#cca-imged [data-rg="grow"],#cca-imged [data-rg="feather"],
#cca-imged [data-c="bgnote"],#cca-imged [data-c="bgguide"],#cca-imged [data-c="rmguide"]{display:none !important}
`;
if (document.querySelector('meta[name="cca-guest"]')) st.textContent += `#cca-imged [data-c="save"],#cca-imged [data-c="hist"],#cca-imged [data-c="hsave"]{display:none !important}`;
document.head.appendChild(st);

// values are "name [input]" (opened from this device) or "name [output]" (saved in the image folder), as in ComfyUI
const parse = (v) => { const m = /^(.*?)\s*\[(input|output|temp)\]$/.exec(String(v || "")); return m ? { name: m[1], type: m[2] } : { name: String(v || ""), type: "input" }; };
const viewUrl = (v) => { const p = parse(v); return api.apiURL(`/view?${new URLSearchParams({ filename: p.name, subfolder: "", type: p.type })}`); };
async function upload(file) {
  const fd = new FormData();
  fd.append("image", file, file.name || "image.png");
  const r = await api.fetchApi("/upload/image", { method: "POST", body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.name) throw new Error(j.error || `${r.status}`);
  const v = `${j.name} [input]`;
  if (!saved.includes(v)) saved = [...saved, v];
  return v;
}
libraryForSelects();
let saved = [];
export const libraryImages = () => saved;
export async function refreshImages() {
  try {
    const r = await api.fetchApi("/cca_editor/images", { cache: "no-store" });
    const j = await r.json();
    if (r.ok && j.ok) saved = j.images || [];
  } catch { }
}

// opens the image editor over the page. apply(blob, hist): "apply to the text editor" (free pages)
export async function openImageEditorHere({ value = "", file = null, apply = null, hist = "", notify, onSaved = null }) {
  await refreshImages();
  await openImageEditor({
    value, file, applyImage: apply, histId: hist,
    images: () => saved,
    pictureGrid: api.library ? pictureGrid : null,
    imageUrl: (v) => viewUrl(v),
    upload,
    notify: (msg, kind, el, opts) => notify(T(String(msg)), kind, el, opts),
    choices: () => ({}),
    fileHelp: () => null,
    fileCheck: async () => null,
    renderFileHelp: () => {},
    refreshChoices: () => refreshImages(),
    runMini: async () => { throw new Error(T("この機能は使えません")); },
    useAsImage1: async () => { throw new Error(T("この機能は使えません")); },
    onSaved: (info) => { refreshImages(); onSaved?.(info); },
  });
  // the buttons explain where the picture goes on this site
  const ed = document.getElementById("cca-imged");
  const save = ed?.querySelector('[data-c="save"]');
  if (save) save.title = T("保存先フォルダの image フォルダに「元の名前_edit.png」で保存します(同じ名前があれば _edit_1、_edit_2 …)");
  const pick = ed?.querySelector('[data-c="placepick"]');
  if (pick) pick.title = T("ライブラリの画像を選んで、新しいレイヤーとして挿入します(何も開いていなければ、その画像で開きます)");
  const rf = ed?.querySelector('[data-c="placerf"]');
  if (rf) rf.title = T("ライブラリの一覧を読み直して、最新にします");
}
export const imageValueUrl = viewUrl;
export { upload as uploadImage };
