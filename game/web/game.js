// CCA 3D ゲーム: 3D 編集で作った人物を、ゲームパッドやキーボードで動かす(ComfyUI なしで動く)
// 人物・物の作り方は 3D 編集と同じもの(web/cca_3d_doll.js・cca_3d_lib.js・cca_3d_act.js)を使う
// (C) CCA Generator Studio / GPL-3.0
import * as D from "/w/cca_3d_doll.js";
import { buildLib, LIB_MAP, LIGHT_DEF, syncLight } from "/w/cca_3d_lib.js";
import { ACT_KEYS, ACT_OPT, ACTIONS, defaultBinds, setBinds, actInput, actStep, newActState, motionOf } from "/w/cca_3d_act.js";
import { makeSky, aimSky, makeGround, skyFog, disposeMesh } from "/w/cca_3d_sky.js";

const LIBP = "/cca_generator/third_party/three/";
// 言葉: 日本語のほかは CCA Generator の言語ファイルを使う(3D 編集から開いたときはその言語、ほかはブラウザの言語)
let TR = {};
const T = (s, ...a) => String(TR[s] || s).replace(/\{(\d+)\}/g, (_, i) => a[i] ?? "");
async function loadLang() {
  const cfg = await fetch("/api/config").then((r) => r.json()).catch(() => ({}));
  const lang = String(cfg.lang || navigator.language || "ja");
  if (/^ja/i.test(lang)) return;
  TR = await fetch("/api/i18n?l=" + encodeURIComponent(lang)).then((r) => r.json()).catch(() => ({}));
  if (!Object.keys(TR).length) TR = await fetch("/api/i18n?l=en").then((r) => r.json()).catch(() => ({}));
  document.documentElement.lang = lang;
  document.title = T(document.title);
  const walk = (el) => { for (const n of el.childNodes) { if (n.nodeType === 3) { const t = n.nodeValue.trim(); if (t && TR[t]) n.nodeValue = n.nodeValue.replace(t, TR[t]); } else if (n.nodeType === 1) { if (n.title) n.title = T(n.title); walk(n); } } };
  walk(document.body);
}
const $ = (s) => document.querySelector(s);
const enc = (f) => String(f).split("/").map(encodeURIComponent).join("/");
let THREE, L, renderer, scene, cam, sun, hemi, fill, floor;
const G = { sunOff: null, dolls: [], boxes: [], who: 0, A: null, down: new Set(), tap: new Set(), last: 0, tgt: null, lastMotion: null, look: { x: 0, y: 0, zoom: 0 } };

function msg(t, ms = 2500) { const m = $("#msg"); m.textContent = t; m.classList.add("on"); clearTimeout(msg.t); if (ms) msg.t = setTimeout(() => m.classList.remove("on"), ms); }

async function init() {
  await loadLang();
  const files = ["three.module.min.mjs", "GLTFLoader.mjs", "SkeletonUtils.mjs", "BufferGeometryUtils.mjs", "../three-vrm/three-vrm.module.min.mjs"];
  const [three, gl, su, bu, vrm] = await Promise.all(files.map((f) => import(LIBP + f)));
  THREE = three; L = { ...gl, SU: su, BU: bu, VRM: vrm };
  D.initDolls({ GLTFLoader: L.GLTFLoader, VRMLoaderPlugin: vrm.VRMLoaderPlugin, VRMUtils: vrm.VRMUtils, VRMSpringBoneManager: vrm.VRMSpringBoneManager, VRMSpringBoneJoint: vrm.VRMSpringBoneJoint, SU: su });
  // 人物のモデル: 同梱のもの・素材(3d_addpack/assets3d)・ComfyUI の input などのフォルダのもの
  const fileUrl = (v) => (String(v).startsWith("asset:") ? "/cca_generator/3d_addpack/assets3d/" + enc(String(v).slice(6)) : "/model?v=" + encodeURIComponent(v));
  D.setModelFileUrl(fileUrl);
  D.setInnerUrl((f) => "/cca_generator/3d_addpack/assets3d/" + enc(f));
  D.setAccAssets((f) => "/cca_generator/3d_addpack/assets3d/" + enc(f), () => refillAll());
  renderer = new THREE.WebGLRenderer({ canvas: $("#cv"), antialias: true, stencil: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene(); scene.background = new THREE.Color("#b9c7d6");
  cam = new THREE.PerspectiveCamera(40, 1, 0.05, 400);
  hemi = new THREE.HemisphereLight("#ffffff", "#8a8070", 1.6); scene.add(hemi);
  fill = new THREE.DirectionalLight("#ffffff", 0); fill.target.position.set(0, 0, -1); cam.add(fill, fill.target); scene.add(cam);
  sun = new THREE.DirectionalLight("#ffffff", 2.2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 0.5, far: 60 }); sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);
  const gr = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: "#c9c3b4", roughness: 1 }));
  gr.rotation.x = -Math.PI / 2; gr.position.y = -0.002; gr.receiveShadow = true; scene.add(gr); floor = gr;
  addEventListener("resize", resize); resize();
  bindKeys();
  await loadScene(await fetch("/api/scene").then((r) => r.json()).catch(() => ({})));
  setInterval(() => fetch("/api/ping", { method: "POST", body: "{}" }).catch(() => {}), 3000);
  addEventListener("pagehide", () => navigator.sendBeacon?.("/api/bye", "{}"));
  fetch("/api/ping", { method: "POST", body: "{}" }).catch(() => {});
  requestAnimationFrame(tick);
  if (new URLSearchParams(location.search).has("debug")) { window.__G = G; G.cam = cam; G.THREE = THREE; G.renderer = renderer; G.scene = scene; }
}
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }

// ---------------------------------------------------------------- 3D ファイル(3D 編集と同じ置き方: 底を床に、真ん中を原点に。素材は一覧に書いた実物の大きさに)
const FILES = new Map();
let catalogP = null;
const catalog = () => (catalogP ||= fetch("/cca_generator/3d_addpack/assets3d/catalog.json").then((r) => (r.ok ? r.json() : { items: [] })).catch(() => ({ items: [] })));
async function fileNode(v) {
  v = String(v);
  if (!FILES.has(v)) {
    const url = v.startsWith("asset:") ? "/cca_generator/3d_addpack/assets3d/" + enc(v.slice(6)) : "/model?v=" + encodeURIComponent(v);
    const p = new L.GLTFLoader().loadAsync(url).then((gl) => { gl.scene.traverse((n) => { if (n.isMesh) n.castShadow = n.receiveShadow = true; }); return gl.scene; });
    p.catch(() => FILES.delete(v));
    FILES.set(v, p);
  }
  const src = await FILES.get(v);
  let skin = false; src.traverse((n) => { if (n.isSkinnedMesh) skin = true; });
  const inner = skin ? L.SU.clone(src) : src.clone(true);
  inner.traverse((n) => { if (n.isMesh) n.material = Array.isArray(n.material) ? n.material.map((m) => m.clone()) : n.material.clone(); });
  const b = new THREE.Box3().setFromObject(inner), sz = b.getSize(new THREE.Vector3()), mx = Math.max(sz.x, sz.y, sz.z) || 1;
  const ai = v.startsWith("asset:") ? (await catalog()).items?.find((x) => "asset:" + x.file === v) : null;
  const k = ai?.size ? ai.size / mx : mx < 0.05 || mx > 50 ? 1 / mx : 1;
  inner.scale.multiplyScalar(k);
  inner.position.set(-(b.min.x + b.max.x) / 2 * k, -b.min.y * k, -(b.min.z + b.max.z) / 2 * k);
  const node = new THREE.Group(); node.add(inner);
  return node;
}

// ---------------------------------------------------------------- シーン(3D 編集の保存と同じ形: { objs: [{ kind, spec, raw, t, libId, src, mats }] })
function setT(n, t) { if (!Array.isArray(t)) return; n.position.fromArray(t, 0); n.quaternion.fromArray(t, 3); n.scale.fromArray(t, 7); }
// 色・つや(3D 編集の「色」と同じ: mats = { 材質の名前: 色 }、matp = { r: ざらつき, m: 金属, a: 不透明 })
function applyMats(node, mats = {}, p = {}) {
  node.traverse((n) => {
    if (!n.isMesh) return;
    n.castShadow = n.receiveShadow = true;
    for (const m of [].concat(n.material)) {
      if (!m) continue;
      const c = mats[m.name || "本体"];
      if (c && m.color) m.color.set(c);
      if (p.r != null && m.roughness != null) m.roughness = p.r;
      if (p.m != null && m.metalness != null) m.metalness = p.m;
      if (p.a != null) { m.opacity = p.a * m.opacity; m.transparent = m.transparent || m.opacity < 1; }
    }
  });
}
// 3D 編集の照明と背景(空・地面)を、そのまま使う
function applyLight(L) {
  disposeMesh(G.sky); disposeMesh(G.gnd); G.sky = G.gnd = null; G.sunOff = null;
  if (!L) { scene.fog = null; floor.visible = true; return; }
  const a = ((L.az ?? 35) * Math.PI) / 180, e = ((L.el ?? 55) * Math.PI) / 180;
  G.sunOff = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(11);
  sun.intensity = L.sun ?? 2.2; sun.color.set(L.sunC || "#ffffff");
  hemi.intensity = (L.amb ?? 1) * 1.4; hemi.color.set(L.ambC || "#ffffff"); hemi.groundColor.set(L.ambC || "#ffffff").multiplyScalar(0.42);
  fill.intensity = +L.fill || 0;
  G.sky = makeSky(THREE, L.sky); if (G.sky) scene.add(G.sky);
  G.gnd = makeGround(THREE, L.ground); if (G.gnd) scene.add(G.gnd);
  floor.visible = !G.gnd;
  aimSky(G.sky, L.az ?? 35, L.el ?? 55); skyFog(THREE, scene, G.sky, G.gnd);
}
async function loadScene(d) {
  applyLight(d?.light);
  for (const o of [...G.dolls, ...(G.others || [])]) o.node.parent?.remove(o.node);
  G.dolls = []; G.others = []; G.boxes = [];
  let objs = Array.isArray(d?.objs) ? d.objs.filter((o) => !o.hidden) : [];
  if (!objs.length) objs = [{ kind: "lib", libId: "ground_grass", t: [0, 0, 0, 0, 0, 0, 1, 1, 1, 1] }, { kind: "doll", spec: { sex: "f", model: "chibi_snow" }, t: [0, 0, 0, 0, 0, 0, 1, 1, 1, 1] }];
  msg(T("読み込み中です…"), 0);
  for (const s of objs) {
    try {
      if (s.kind === "doll" && s.spec) {
        const spec = { ...D.dollDefaults(s.spec.sex), ...s.spec };
        try { await D.loadModel(THREE, spec.model); } catch (e) { console.warn("[CCA game]", spec.model, e); msg(T("読み込めませんでした") + ": " + D.modelName(spec.model)); }
        // 髪型・素体で使うほかのモデル(3D 編集で開くときと同じ)
        const more = [spec.hair, spec.cloth, spec.eyes, spec.hairTie ? D.HAIR_TIE_SRC : null, spec.look === "doll" || spec.cloth || spec.fillBody === "on" || Object.values(spec.parts || {}).some((v) => v?.hide) ? D.dollBodyFor(spec.model) : null];
        for (const k of more) if (k && D.isBuiltinModel(k) && !D.modelReady(k)) { try { await D.loadModel(THREE, k); } catch (e) { console.warn("[CCA game]", k, e); } }
        const node = D.buildDoll(THREE, spec);
        if (s.raw) D.setRaw(node, s.raw, { reset: true }); else D.applyPose(node, D.POSE_MAP.get("stand").p, THREE);
        setT(node, s.t); scene.add(node); node.updateMatrixWorld(true);
        G.dolls.push({ node, spec, base: node.position.y, name: s.name || "" });
      } else if (s.kind === "lib" && LIB_MAP.has(s.libId)) {
        const node = new THREE.Group(); node.add(buildLib(THREE, s.libId)); setT(node, s.t); applyMats(node, s.mats, s.matp); scene.add(node); G.others.push({ node, libId: s.libId });
        // 照明: 光らせ、光だけの道具の目印は隠す
        if (LIGHT_DEF[s.libId]) { syncLight(THREE, node, s.libId, s.spec?.lt); if (LIGHT_DEF[s.libId].mark) node.traverse((n) => { if (n.isMesh) n.visible = false; }); }
      } else if (s.kind === "file" && s.src) {
        const node = await fileNode(s.src);
        setT(node, s.t); applyMats(node, s.mats, s.matp); scene.add(node); G.others.push({ node });
      }
    } catch (e) { console.warn("[CCA game]", s.name, e); }
  }
  // ぶつかる物: 低い物(床・地面・ラグ・座布団)は通れる
  G.fly = []; G.held = null;
  for (const d of G.dolls) d.held = null;
  makeBoxes();
  G.who = 0; startAct();
  msg(T(G.dolls.length ? "ゲームパッドかキーボードで動かせます" : "人物がいません。3D 編集で人物を置いてから「🕹 ゲーム」を押してください"), 3500);
}
function makeBoxes() {
  // 当たり判定に使うメッシュ: 置いた物(持っている物・飛んでいる物・光の目印は除く)
  G.colMeshes = [];
  for (const o of G.others) { if (o.held || o.fly || LIGHT_DEF[o.libId]?.mark) continue; o.node.updateMatrixWorld(true); o.node.traverse((n) => { if (n.isMesh && n.visible && n.geometry) G.colMeshes.push(n); }); }
  G.boxes = [];
  for (const o of G.others) { if (o.held || o.fly || LIGHT_DEF[o.libId]?.mark) continue; const b = new THREE.Box3().setFromObject(o.node); if (!b.isEmpty() && b.max.y - b.min.y > 0.12 && b.max.y > 0.12) G.boxes.push(b); }
}
// ---------------------------------------------------------------- 物を拾う・持つ・置く・投げる
// 持てる物: 人物の背の半分くらいまでの大きさの物(床・地面・大きな家具は持てない)
const CARRY = { aR: [-62, 38, 0], eR: 78, wR: [0, 0, 0] };
function canCarry(o, H) {
  const b = new THREE.Box3().setFromObject(o.node); if (b.isEmpty()) return null;
  const sz = b.getSize(new THREE.Vector3());
  if (Math.max(sz.x, sz.y, sz.z) > H * 0.55 || sz.y < 0.004 || sz.x * sz.z > H * H * 0.12) return null;
  return b;
}
function grabOrDrop(d) {
  if (d.held) { dropHeld(d, d.run); return; }
  const H = d.node.userData.dm?.H || 1.6, p = d.node.position, fw = new THREE.Vector3(Math.sin(d.node.rotation.y), 0, Math.cos(d.node.rotation.y));
  let best = null, bd = Infinity;
  for (const o of G.others) {
    if (o.held || o.fly || LIGHT_DEF[o.libId]?.mark) continue;
    const b = canCarry(o, H); if (!b) continue;
    const c = b.getCenter(new THREE.Vector3()), to = c.clone().sub(p).setY(0);
    const dist = Math.max(0, b.distanceToPoint(new THREE.Vector3(p.x, c.y, p.z)));
    if (dist > H * 0.42 || b.min.y > p.y + H * 0.75 || b.max.y < p.y - 0.05) continue;
    const score = dist - (to.lengthSq() > 1e-6 ? to.normalize().dot(fw) : 1) * H * 0.15; // 前にある物を先に
    if (score < bd) { bd = score; best = o; }
  }
  if (!best) { msg(T("近くに持てる物がありません。小さな物に近づいてから拾ってください")); return; }
  holdObj(d, best);
}
// クリック: 物を持っていれば置く。近くに持てる物があればつかむ。なければランダムな動き
function clickAct(d) {
  if (d.held) { dropHeld(d, d.run); return; }
  const o = nearCarry(d);
  if (o) { holdObj(d, o); return; }
  const E = G.A?.poses?.emo || [];
  if (!E.length) return;
  let i = Math.floor(Math.random() * E.length); if (E.length > 1 && i === G.lastEmo) i = (i + 1) % E.length; G.lastEmo = i;
  G.A.emote = { raw: E[i], t: 0, len: 1.8 };
}
function nearCarry(d) {
  const H = d.node.userData.dm?.H || 1.6, p = d.node.position, fw = new THREE.Vector3(Math.sin(d.node.rotation.y), 0, Math.cos(d.node.rotation.y));
  let best = null, bd = Infinity;
  for (const o of G.others) {
    if (o.held || o.fly || LIGHT_DEF[o.libId]?.mark) continue;
    const b = canCarry(o, H); if (!b) continue;
    const c = b.getCenter(new THREE.Vector3()), to = c.clone().sub(p).setY(0);
    const dist = Math.max(0, b.distanceToPoint(new THREE.Vector3(p.x, c.y, p.z)));
    if (dist > H * 0.42 || b.min.y > p.y + H * 0.75 || b.max.y < p.y - 0.05) continue;
    const score = dist - (to.lengthSq() > 1e-6 ? to.normalize().dot(fw) : 1) * H * 0.15;
    if (score < bd) { bd = score; best = o; }
  }
  return best;
}
function holdObj(d, o) {
  const n = d.node, hand = n.userData.dj?.handR; if (!hand) return;
  // 持つ形にしてから、物の真ん中を手のひらの前に寄せ、指を物に当たるまで曲げる
  D.setRaw(n, D.poseToRaw(CARRY)); n.updateMatrixWorld(true);
  const pm = D.palmOf(THREE, n, "R"), b = new THREE.Box3().setFromObject(o.node), c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
  const half = Math.min(sz.x, sz.y, sz.z) * 0.5;
  o.node.position.add(pm.p.clone().addScaledVector(pm.n, half).sub(c)); o.node.updateMatrixWorld(true);
  D.gripObject(THREE, n, "R", o.node);
  const raw = D.getRaw(n), keep = { ...D.poseToRaw(CARRY) };
  for (const k of Object.keys(raw)) if (/^f\d\dR$/.test(k)) keep[k] = raw[k];
  o.q0 ??= o.node.quaternion.clone(); o.ry0 ??= d.node.rotation.y;
  hand.attach(o.node);
  o.held = d; d.held = o; d.hold = keep;
  if (G.dolls[G.who] === d && G.A) G.A.over = (r) => ({ ...r, ...d.hold });
  makeBoxes();
  msg(T("拾いました。もう一度「{0}」で置きます。走りながらだと投げます", [...(G.binds.keys.use || []).map(keyName), ...(G.binds.pad.use || []).map(padName)].join("・")));
}
// 置く: 前の、一番高い面(机など)か床へ。投げる: 前へ飛ばし、落ちた所で止まる
function dropHeld(d, throwIt) {
  const o = d.held; if (!o) return;
  scene.attach(o.node);
  o.held = null; d.held = null; d.hold = null;
  if (G.dolls[G.who] === d && G.A) G.A.over = null;
  D.setRaw(d.node, D.handRaw("R", "relax"));
  // 立てて置く: 拾う前の向き(上下)にもどす
  const e = new THREE.Euler().setFromQuaternion(o.node.quaternion, "YXZ"); o.node.quaternion.setFromEuler(new THREE.Euler(0, e.y, 0, "YXZ"));
  if (o.q0) { const q = o.q0.clone(); o.node.quaternion.copy(q).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), d.node.rotation.y - (o.ry0 || 0))); }
  o.node.updateMatrixWorld(true);
  const H = d.node.userData.dm?.H || 1.6, fw = new THREE.Vector3(Math.sin(d.node.rotation.y), 0, Math.cos(d.node.rotation.y));
  if (throwIt) { o.fly = { v: fw.multiplyScalar(H * 2.2).add(new THREE.Vector3(0, H * 1.6, 0)), base: d.base }; G.fly.push(o); msg(T("投げました")); return; }
  const b = new THREE.Box3().setFromObject(o.node), c = b.getCenter(new THREE.Vector3());
  const at = d.node.position.clone().addScaledVector(fw, H * 0.3);
  o.node.position.add(new THREE.Vector3(at.x - c.x, 0, at.z - c.z)); o.node.updateMatrixWorld(true);
  land(o, d.base, H);
  makeBoxes();
}
// 物の下にある一番高い面(ほかの物の上・床)に降ろす
function floorUnder(o, base) {
  const b = new THREE.Box3().setFromObject(o.node); let y = base;
  for (const x of G.others) {
    if (x === o || x.held || x.fly || LIGHT_DEF[x.libId]?.mark) continue;
    const bx = new THREE.Box3().setFromObject(x.node); if (bx.isEmpty()) continue;
    if (bx.max.x < b.min.x || bx.min.x > b.max.x || bx.max.z < b.min.z || bx.min.z > b.max.z) continue;
    if (bx.max.y <= b.min.y + 0.05 && bx.max.y > y) y = bx.max.y;
  }
  return { y, b };
}
function land(o, base) { const { y, b } = floorUnder(o, base); o.node.position.y += y - b.min.y; o.node.updateMatrixWorld(true); }
function flyTick(dt) {
  for (const o of [...G.fly]) {
    const f = o.fly; f.v.y -= 9.8 * dt; o.node.position.addScaledVector(f.v, dt); o.node.updateMatrixWorld(true);
    const { y, b } = floorUnder(o, f.base);
    if (b.min.y <= y && f.v.y < 0) { o.node.position.y += y - b.min.y; o.node.updateMatrixWorld(true); o.fly = null; G.fly.splice(G.fly.indexOf(o), 1); makeBoxes(); }
  }
}
function refillAll() { for (const d of G.dolls) { try { D.fillDoll(THREE, d.node, d.spec); } catch (e) { console.warn(e); } } }
function startAct() {
  const d = G.dolls[G.who]; if (!d) return;
  G.A = newActState(D);
  const H = d.node.userData.dm?.H || 1.6;
  const cur = G.dolls[G.who]; G.A.over = cur?.held ? (r) => ({ ...r, ...cur.hold }) : null;
  // 物に入りこまない(はじめから重なっている物からは出られる)。10 cm より低い段はまたげる
  const inBox = (b, p, h) => p.x > b.min.x - 0.15 && p.x < b.max.x + 0.15 && p.z > b.min.z - 0.15 && p.z < b.max.z + 0.15 && b.min.y < p.y + h * 0.5 && b.max.y > p.y + 0.1;
  // 当たり判定: 進む向きへ、ひざ・腰・胸の高さから光線を出し、物の形(メッシュ)に当たったら止まる(家や大きな物の中も、壁で止まる)
  const ray = new THREE.Raycaster(), V = new THREE.Vector3();
  G.A.block = (p, h) => {
    const cur = d.node.position, dir = V.copy(p).sub(cur).setY(0), dist = dir.length();
    if (dist < 1e-6) return false;
    dir.divideScalar(dist);
    const R = h * 0.12, meshes = G.colMeshes || [];
    for (const k of [0.2, 0.45, 0.75]) {
      const o = new THREE.Vector3(cur.x, cur.y + Math.max(0.11, h * k), cur.z);
      for (const a of [0, 0.5, -0.5]) {
        ray.set(o, dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), a)); ray.far = (a ? R * 0.8 : R) + dist;
        if (ray.intersectObjects(meshes, false).length) return true;
      }
    }
    // ほかの人物
    return G.dolls.some((x) => x !== d && (() => { const b = D.boxOf(THREE, x.node); b.expandByScalar(-0.02); return inBox(b, p, h) && !inBox(b, cur, h); })());
  };
  // 動かす人物の後ろから見る
  const n = d.node, back = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), n.rotation.y);
  G.tgt = n.position.clone().setY(d.base + H * 0.55);
  cam.position.copy(G.tgt).addScaledVector(back, H * 2.2).add(new THREE.Vector3(0, H * 0.4, 0));
  cam.lookAt(G.tgt);
}

// ---------------------------------------------------------------- 操作
function bindKeys() {
  loadBinds();
  addEventListener("keydown", (e) => {
    if (G.cap) { capKey(e); return; }
    if (G.cfgOpen) return;
    const b = ACT_KEYS[e.code]; if (!b) return;
    e.preventDefault();
    if (b === "rec") { if (!e.repeat) toggleRec(); return; }
    // カーソルを出す(マウスでカメラを回すのをやめる。画面をクリックすると戻る)
    if (b === "cursor") { if (document.pointerLockElement) document.exitPointerLock(); return; }
    G.down.add(b); if (!e.repeat) G.tap.add(b);
  });
  addEventListener("keyup", (e) => { const b = ACT_KEYS[e.code]; if (b) { G.down.delete(b); e.preventDefault(); } });
  addEventListener("blur", () => G.down.clear());
  // マウスでカメラ: 画面をクリックするとカーソルを隠して、動かした分だけ回す。ホイールで近づく・離れる
  const cv = $("#cv");
  // はじめのクリックでマウスのカメラにする(カーソルが消えます)。そのあとのクリックは、割り当てた操作(初めは「クリック」)
  cv.addEventListener("mousedown", (e) => {
    if (G.cfgOpen) return;
    if (document.pointerLockElement !== cv) { cv.requestPointerLock?.(); return; }
    const b = ACT_KEYS["Mouse" + e.button]; if (!b) return;
    e.preventDefault(); G.down.add(b); G.tap.add(b);
  });
  addEventListener("mouseup", (e) => { const b = ACT_KEYS["Mouse" + e.button]; if (b) G.down.delete(b); });
  cv.addEventListener("contextmenu", (e) => e.preventDefault());
  // 操作の設定: マウスのボタンも割り当てられる
  addEventListener("mousedown", (e) => { if (G.cap?.t === "k" && G.cap.armed && !e.target.closest?.("#cfg button, #cfg input")) { e.preventDefault(); assign("k", "Mouse" + e.button); } }, true);
  addEventListener("mousemove", (e) => { if (document.pointerLockElement !== cv) return; const k = 0.0035 * ACT_OPT.sens; G.look.x += e.movementX * k; G.look.y += e.movementY * k * (ACT_OPT.invY ? -1 : 1); });
  cv.addEventListener("wheel", (e) => { e.preventDefault(); G.look.zoom += Math.sign(e.deltaY) * 0.1; }, { passive: false });
  $("#open").addEventListener("change", async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; try { const d = JSON.parse(await f.text()); await loadScene(d.data?.objs ? d.data : d); } catch { msg(T("シーンのファイルを読めませんでした")); } });
  $("#rec").addEventListener("click", toggleRec);
  $("#save").addEventListener("click", saveMotion);
  $("#who").addEventListener("click", nextWho);
  $("#cfgbtn").addEventListener("click", () => openCfg(!G.cfgOpen));
}
// ---------------------------------------------------------------- 操作の設定(キー・パッドの割り当て、カメラの感度・上下反転。このブラウザに覚える)
const BIND_KEY = "ccaGameBinds";
const PAD_NAMES = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "ビュー", "メニュー", "左スティック押しこみ", "右スティック押しこみ", "十字キー↑", "十字キー↓", "十字キー←", "十字キー→", "ホーム"];
function keyName(c) {
  const ms = { Mouse0: "左クリック", Mouse1: "ホイールクリック", Mouse2: "右クリック", Mouse3: "マウスの戻る", Mouse4: "マウスの進む" };
  if (ms[c]) return T(ms[c]);
  const m = { Space: "Space", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", ShiftLeft: "左 Shift", ShiftRight: "右 Shift", ControlLeft: "左 Ctrl", ControlRight: "右 Ctrl", AltLeft: "左 Alt", AltRight: "右 Alt", Enter: "Enter", Tab: "Tab", Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/", Backslash: "\\" };
  if (m[c]) return /[左右]/.test(m[c]) ? T(m[c]) : m[c];
  return c.replace(/^Key|^Digit/, "").replace(/^Numpad/, "Num ");
}
const padName = (i) => (PAD_NAMES[i] ? T(PAD_NAMES[i]) : T("ボタン {0}", i));
function loadBinds() {
  let b = null; try { b = JSON.parse(localStorage.getItem(BIND_KEY) || "null"); } catch { b = null; }
  G.binds = setBinds(b || defaultBinds());
  helpText();
}
function saveBinds() { G.binds = setBinds(G.binds); try { localStorage.setItem(BIND_KEY, JSON.stringify(G.binds)); } catch { /* 覚えられないときは、この窓の間だけ */ } helpText(); renderCfg(); }
function helpText() {
  const k = (id) => (G.binds.keys[id] || []).map(keyName).join("・"), pd = (id) => (G.binds.pad[id] || []).map(padName).join("・");
  const one = (id) => { const a = ACTIONS.find((x) => x.id === id), ks = k(id), ps = a.pad ? pd(id) : ""; return ks || ps ? `${T(a.name)}: ${[ks, ps ? `(${ps})` : ""].filter(Boolean).join(" ")}` : ""; };
  const mv = [0, 1].map((i) => ["up", "left", "down", "right"].map((id) => G.binds.keys[id]?.[i]).filter(Boolean).map(keyName).join(" ")).filter(Boolean).join("・");
  $("#help").textContent = [`${T("移動")}: ${mv} / ${T("左スティック")}`, `${T("カメラ")}: ${T("マウス")} / ${T("右スティック")}`, `${T("近づく・離れる")}: ${T("ホイール")}`,
    ...["jump", "run", "sprint", "crouch", "use", "click", "wave", "next", "cursor", "rec"].map(one)].filter(Boolean).join("\u3000");
}
function openCfg(on) {
  G.cfgOpen = on; G.cap = null; G.down.clear();
  if (on && document.pointerLockElement) document.exitPointerLock();
  $("#cfg").hidden = !on; $("#help").hidden = on; $("#cfgbtn").classList.toggle("on", on);
  if (on) renderCfg();
}
function renderCfg() {
  if (!G.cfgOpen) return;
  const b = G.binds, cap = G.cap;
  const cell = (a, t, i) => {
    if (t === "p" && !a.pad) return `<td class="na">—</td>`;
    const v = (t === "k" ? b.keys : b.pad)[a.id]?.[i];
    const wait = cap && cap.a === a.id && cap.t === t && cap.i === i;
    const txt = wait ? T(t === "k" ? "キーを押してください" : "ボタンを押してください") : v == null ? "—" : t === "k" ? keyName(v) : padName(v);
    return `<td><button data-a="${a.id}" data-t="${t}" data-i="${i}" class="${wait ? "on" : ""}">${txt}</button></td>`;
  };
  $("#cfg").innerHTML = `<div class="hd"><b>${T("操作の設定")}</b><span>${T("ボタンを押してから、割り当てるキー・マウスのボタン(ボタンの外をクリック)・パッドのボタンを押します。Esc でやめる、Delete で外す")}</span></div>
    <table><tr><th>${T("操作")}</th><th colspan="2">${T("キー")}</th><th colspan="2">${T("パッド")}</th></tr>
    ${ACTIONS.map((a) => `<tr><td>${T(a.name)}</td>${cell(a, "k", 0)}${cell(a, "k", 1)}${cell(a, "p", 0)}${cell(a, "p", 1)}</tr>`).join("")}</table>
    <div class="row"><label>${T("カメラの速さ")} <input type="range" id="sens" min="0.2" max="3" step="0.1" value="${b.sens}"> <span>${(+b.sens).toFixed(1)}</span></label>
    <label><input type="checkbox" id="invy"${b.invY ? " checked" : ""}> ${T("カメラの上下を反転")}</label></div>
    <div class="row"><button id="cfgreset">${T("初期に戻す")}</button><button id="cfgclose">${T("閉じる")}</button></div>`;
  for (const bt of $("#cfg").querySelectorAll("button[data-a]")) bt.onclick = () => { const { a, t, i } = bt.dataset; G.cap = { a, t, i: +i, pads: padNow() }; renderCfg(); setTimeout(() => { if (G.cap) G.cap.armed = true; }, 0); };
  $("#sens").oninput = (e) => { G.binds.sens = +e.target.value; saveBinds(); };
  $("#invy").onchange = (e) => { G.binds.invY = e.target.checked; saveBinds(); };
  $("#cfgreset").onclick = () => { G.binds = defaultBinds(); G.cap = null; saveBinds(); };
  $("#cfgclose").onclick = () => openCfg(false);
}
// 割り当てる: ほかの操作に同じキー・ボタンがあれば、そちらから外す
function assign(t, v) {
  const c = G.cap; G.cap = null;
  const m = t === "k" ? G.binds.keys : G.binds.pad;
  if (v != null) for (const id of Object.keys(m)) m[id] = (m[id] || []).filter((x) => x !== v);
  const list = [...(m[c.a] || [])]; list[c.i] = v; m[c.a] = list.filter((x) => x != null);
  saveBinds();
}
function capKey(e) {
  e.preventDefault(); e.stopPropagation();
  if (G.cap.t !== "k") { if (e.code === "Escape") { G.cap = null; renderCfg(); } return; }
  if (e.code === "Escape") { G.cap = null; renderCfg(); return; }
  if (e.code === "Delete" || e.code === "Backspace") { assign("k", null); return; }
  assign("k", e.code);
}
const padNow = () => { const on = new Set(); for (const gp of navigator.getGamepads ? navigator.getGamepads() : []) if (gp) gp.buttons.forEach((b, i) => { if (b.pressed) on.add(i); }); return on; };
function capPad() {
  const now = padNow(), hit = [...now].find((i) => !G.cap.pads.has(i));
  G.cap.pads = now;
  if (hit != null) assign("p", hit);
}
function nextWho() { if (G.dolls.length < 2) return; if (G.A?.rec) toggleRec(); G.who = (G.who + 1) % G.dolls.length; startAct(); msg(T("動かす人物: {0} / {1}", G.who + 1, G.dolls.length)); }
function toggleRec() {
  if (!G.A) return;
  if (!G.A.rec) { G.A.rec = { fps: 30, frames: [] }; msg(T("記録しています(もう一度 R でやめます)"), 0); }
  else { const r = G.A.rec; G.A.rec = null; if (r.frames.length > 1) { G.lastMotion = motionOf(r); msg(T("{0} コマ記録しました。「💾 動きを保存」で保存できます", r.frames.length), 4000); } else msg(T("記録をやめました")); }
  $("#rec").classList.toggle("on", !!G.A.rec);
}
function saveMotion() {
  if (!G.lastMotion) { msg(T("まだ動きを記録していません。「⏺ 記録」か R で記録できます")); return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(G.lastMotion)], { type: "application/json" })); a.download = "motion.ccamotion.json";
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function tick(t) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.1, (t - (G.last || t)) / 1000); G.last = t;
  if (G.cap?.t === "p") capPad();
  const d = G.dolls[G.who];
  if (d && G.A && !G.cfgOpen) {
    const r = actStep(THREE, D, G.A, d.node, d.base, cam.position, G.tgt, actInput(new Set([...G.down, ...G.tap]), G.look), dt);
    G.tap.clear(); // 短く押したキーも 1 コマは押したことにする
    d.run = !!G.A.run && G.A.mv > 0.3;
    if (r.next) nextWho();
    else if (r.use) grabOrDrop(d);
    else if (r.click) clickAct(d);
    // 壁や建物がカメラと人物の間にあるときは、カメラを手前に寄せる(部屋の中でも壁の外が見えないように)
    const off = cam.position.clone().sub(G.tgt), len = off.length();
    if (len > 0.01) {
      const ray = new THREE.Ray(G.tgt, off.clone().divideScalar(len)), hp = new THREE.Vector3();
      let near = len;
      for (const b of G.boxes) { if (b.containsPoint(G.tgt)) continue; if (ray.intersectBox(b, hp)) { const dd = hp.distanceTo(G.tgt); if (dd < near) near = dd; } }
      if (near < len) G.camView = G.tgt.clone().addScaledVector(off, Math.max(0.5, near - 0.25) / len); else G.camView = null;
    }
    if (G.camView) { G.camSave = cam.position.clone(); cam.position.copy(G.camView); }
    cam.lookAt(G.tgt);
    sun.position.copy(G.tgt).add(G.sunOff || new THREE.Vector3(4, 9, 5)); sun.target.position.copy(G.tgt);
  }
  if (G.fly?.length) flyTick(dt);
  renderer.render(scene, cam);
  if (G.camSave) { cam.position.copy(G.camSave); G.camSave = null; } // 次のコマの操作は、もとのカメラの距離から
}
init().catch((e) => { console.error(e); msg(T("始められませんでした") + ": " + e.message, 0); });
