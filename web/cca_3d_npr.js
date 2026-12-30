// 3D 編集: 物をアニメ調(NPR)で描く。形と材質はそのまま残し、描き方だけを足します(切ると元の見た目に戻る)。
//  - 陰影を数段に分ける・陰の色・つや・ふちの光・網点
//  - 陰影に使う面の向きだけをならす(形のでこぼこが陰影に出ない)
//  - 絵のざらつきをならす・色の数を減らす
//  - 輪郭線(形を少しふくらませて裏側だけを描く)
let THREE = null, H = null, lines = null, quad = null;
const VIEW = new WeakMap(), PATCH = new WeakMap(), LINE = new Map(), SOFT = new WeakMap(), PAINTED = new WeakMap(), SHOWN = new WeakMap();
// host: { need, worker(op, data, opts) → Promise, renderer() }
export function initNpr(T, scene, host) { if (THREE) return; THREE = T; H = host; lines = new T.Group(); lines.name = "npr"; lines.matrixAutoUpdate = false; scene.add(lines); }

export const NPR_DEF = { on: true, steps: 2, pos: 50, gap: 22, soft: 4, shade: "#b7a2c4", shadeA: 70, flat: true, light: 100, sat: 105, blur: 1.2, ball: 0, ballTop: 15, tex: 2, cols: 0, fill: "map", tone: "none", tonePx: 6, line: true, lineW: 1.6, lineU: "mm", lineC: "tex", lineCol: "#2a2030", lineIn: 40, spec: 0, specS: 40, specC: "#ffffff", rim: 0, rimW: 35, rimC: "#ffffff", shadow: false, nmap: false };
export const NPR_SETS = [
  ["anime", "アニメ(おすすめ)", {}],
  ["soft", "やわらかいアニメ", { soft: 16, shade: "#d9b8c8", shadeA: 60, lineW: 1.1, rim: 25 }],
  ["game", "ゲーム(3 段・ふちの光)", { steps: 3, gap: 20, spec: 25, specS: 18, rim: 45, lineC: "col", lineW: 1.8 }],
  ["pic", "絵本(線なし・色を少なく)", { soft: 10, tex: 5, cols: 9, line: false, shade: "#c3b1a0", shadeA: 55 }],
  ["manga", "漫画(白黒・網点)", { fill: "gray", cols: 4, tex: 4, tone: "dot", shade: "#8a8a8a", shadeA: 100, lineC: "col", lineCol: "#000000", lineW: 2 }],
  ["linear", "線画(白く塗る)", { fill: "white", shadeA: 0, lineC: "col", lineCol: "#000000", lineW: 1.8, lineIn: 60 }],
];
const col = (c) => new THREE.Color(c || "#ffffff"), n01 = (v, d) => (Number.isFinite(+v) ? +v : d);

// ---------------------------------------------------------------- 絵のざらつきをならす(ふちを残して、まわりの色にそろえる)。元の絵は変えない
export function smoothTex(tx, level) {
  if (!(level > 0) || !tx?.image) return null; let m = PAINTED.get(tx); if (!m) PAINTED.set(tx, (m = new Map())); const key = level + "/" + tx.version; if (m.has(key)) return m.get(key); for (const [k, r] of m) if (!k.endsWith("/" + tx.version)) { r.dispose(); m.delete(k); }
  const r = H.renderer(), w = Math.min(4096, tx.image.width || tx.image.videoWidth || 1), h = Math.min(4096, tx.image.height || 1), rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: tx.wrapS, wrapT: tx.wrapT, colorSpace: THREE.SRGBColorSpace, anisotropy: 4 });
  quad ||= new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, px: { value: new THREE.Vector2() }, rad: { value: 2 } }, vertexShader: "varying vec2 q; void main(){ q = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    // 4 つの向きの小さな四角のうち、いちばん色のそろっている所の平均にする
    fragmentShader: "uniform sampler2D t; uniform vec2 px; uniform float rad; varying vec2 q; void main(){ vec4 c0 = texture2D(t, q); vec3 best = c0.rgb; float bv = 1e9; for (int k = 0; k < 4; k++) { vec2 sg = vec2(k == 0 || k == 2 ? 1.0 : -1.0, k < 2 ? 1.0 : -1.0); vec3 m = vec3(0.0), s = vec3(0.0); float n = 0.0; for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { vec4 c = texture2D(t, q + sg * vec2(float(x), float(y)) * px * rad / 3.0); float a = c.a > 0.02 ? 1.0 : 0.0; m += c.rgb * a; s += c.rgb * c.rgb * a; n += a; } if (n < 0.5) continue; m /= n; vec3 v = abs(s / n - m * m); float d = v.r + v.g + v.b; if (d < bv) { bv = d; best = m; } } gl_FragColor = vec4(best, c0.a);\n#include <colorspace_fragment>\n}" }));
  const cam = new THREE.Camera(), sc = new THREE.Scene(), ort = r.getRenderTarget(), ac = r.autoClear, xr = r.shadowMap.autoUpdate, xn = r.shadowMap.needsUpdate; sc.add(quad); quad.frustumCulled = false; r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false;
  const u = quad.material.uniforms, fy = tx.flipY; let src = tx, tmp = null; const vp = r.getViewport(new THREE.Vector4()), scs = r.getScissorTest(); r.setScissorTest(false);
  try { const pass = level > 3 ? 2 : 1; for (let i = 0; i < pass; i++) { const to = i === pass - 1 ? rt : (tmp = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, colorSpace: THREE.SRGBColorSpace, wrapS: tx.wrapS, wrapT: tx.wrapT })); u.t.value = src; u.px.value.set(1 / w, 1 / h); u.rad.value = level * Math.max(1, w / 2048) * 1.3; r.setRenderTarget(to); r.render(sc, cam); src = to.texture; } } finally { r.setRenderTarget(ort); r.setViewport(vp); r.setScissorTest(scs); r.autoClear = ac; r.shadowMap.autoUpdate = xr; r.shadowMap.needsUpdate = xn; tmp?.dispose(); sc.remove(quad); }
  rt.texture.channel = tx.channel; rt.texture.repeat = tx.repeat; rt.texture.offset = tx.offset; rt.texture.matrixAutoUpdate = tx.matrixAutoUpdate; m.set(key, rt); void fy; return rt;
}

// ---------------------------------------------------------------- 描き方を足す
const PARS = `
uniform int nN; uniform float nPos, nGap, nSoft, nFlat, nLight, nSat, nCols, nSpec, nSpecS, nRim, nRimW, nTone, nTonePx, nFill; uniform vec3 nShade, nSpecC, nRimC; uniform sampler2D nTex; float nprSh = 1.0;
vec3 nprSpecSum = vec3(0.0); float nprLit = 0.0, nprLitW = 0.0;
vec3 nprBase(vec3 c) {
  if (nFill > 1.5) return vec3(0.93); float g = dot(c, vec3(0.2126, 0.7152, 0.0722)); if (nFill > 0.5) c = vec3(g); else c = max(vec3(0.0), mix(vec3(g), c, nSat));
  if (nCols > 1.5) { vec3 e = pow(max(c, vec3(1e-4)), vec3(1.0 / 2.2)); float v = max(max(e.r, e.g), max(e.b, 1e-3)), x = v * (nCols - 1.0), f = fract(x), q = (floor(x) + smoothstep(0.42, 0.58, f)) / (nCols - 1.0); e *= max(q, 0.35 / nCols) / v; c = pow(e, vec3(2.2)); }
  return c * nLight;
}
void nprDirect(vec3 dir, vec3 lc, vec3 n, vec3 v, vec3 base, inout ReflectedLight rl) {
  float x = dot(n, dir) * 0.5 + 0.5, s = 0.0; for (int i = 0; i < 4; i++) { if (i >= nN) break; float t = nPos + (float(i) - float(nN - 1) * 0.5) * nGap; s += smoothstep(t - nSoft, t + nSoft, x); } s /= float(nN);
  s = min(s, smoothstep(0.35, 0.65, nprSh)); nprSh = 1.0;
  if (nTone > 0.5) { vec2 p = gl_FragCoord.xy / nTonePx; float d; if (nTone < 1.5) { p = mat2(0.7071, -0.7071, 0.7071, 0.7071) * p; vec2 c = fract(p) - 0.5; d = 1.0 - length(c) * 1.5; } else { d = abs(fract((p.x + p.y) * 0.7071) - 0.5) * 2.0; } float k = fwidth(p.x) * 1.5; s = max(s, smoothstep(0.5 - k, 0.5 + k, d + s * 0.6 - 0.15)); }
  rl.directDiffuse += lc * mix(nShade, vec3(1.0), s) * base * RECIPROCAL_PI; float w = max(lc.r, max(lc.g, lc.b)); nprLit += s * w; nprLitW += w;
  if (nSpec > 0.0) { float h = max(0.0, dot(n, normalize(dir + v))); float t = 1.0 - nSpecS * 0.12; nprSpecSum += nSpecC * lc * nSpec * smoothstep(t - 0.004, t + 0.004, h) * s * RECIPROCAL_PI; }
}`;
const LFB = () => THREE.ShaderChunk.lights_fragment_begin.replace(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (.*?) : 1\.0;/g, "nprSh = ( directLight.visible && receiveShadow ) ? $1 : 1.0;").replace(/getHemisphereLightIrradiance\( hemisphereLights\[ i \], geometryNormal \)/g, "getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal * ( 1.0 - nFlat ) )");
function shader(sh, U) {
  Object.assign(sh.uniforms, U);
  sh.fragmentShader = sh.fragmentShader.replace("void main() {", PARS + "\nvoid main() {")
    .replace("#include <map_fragment>", "#ifdef USE_MAP\n#ifdef NPR_TEX\n\tdiffuseColor *= texture2D( nTex, vMapUv );\n#else\n\tdiffuseColor *= texture2D( map, vMapUv );\n#endif\n#endif")
    .replace("#include <normal_fragment_maps>", "#ifndef NPR_FLATMAP\n#include <normal_fragment_maps>\n#endif")
    .replace("#include <lights_fragment_begin>", "vec3 nprB = nprBase( diffuseColor.rgb ); material.diffuseColor = nprB;\n#undef RE_Direct\n#define RE_Direct( dl, gp, gn, gv, gc, mt, rl ) nprDirect( dl.direction, dl.color, gn, gv, nprB, rl )\n" + LFB())
    .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n\treflectedLight.directSpecular = nprSpecSum; reflectedLight.indirectSpecular = vec3( 0.0 );\n\tif ( nRim > 0.0 ) { float nr = 1.0 - max( 0.0, dot( normal, normalize( vViewPosition ) ) ), t = 1.0 - nRimW * 0.7; reflectedLight.directSpecular += nRimC * nRim * smoothstep( t - 0.03, t + 0.03, nr ) * ( 0.35 + 0.65 * ( nprLitW > 0.0 ? nprLit / nprLitW : 1.0 ) ); }");
}
const uniforms = () => ({ nN: { value: 1 }, nPos: { value: 0.5 }, nGap: { value: 0.2 }, nSoft: { value: 0.02 }, nFlat: { value: 1 }, nLight: { value: 1 }, nSat: { value: 1 }, nCols: { value: 0 }, nSpec: { value: 0 }, nSpecS: { value: 0.4 }, nRim: { value: 0 }, nRimW: { value: 0.3 }, nTone: { value: 0 }, nTonePx: { value: 6 }, nFill: { value: 0 }, nShade: { value: new THREE.Color() }, nSpecC: { value: new THREE.Color() }, nRimC: { value: new THREE.Color() } });
const okMat = (m) => m && (m.isMeshStandardMaterial || m.isMeshPhongMaterial || m.isMeshLambertMaterial);
function patch(m, U, p) {
  let s = PATCH.get(m); if (!s) { PATCH.set(m, (s = { tex: { value: null }, on: false })); }
  const rt = p.tex > 0 && m.map ? smoothTex(m.map, p.tex) : null; s.tex.value = rt ? rt.texture : null; const key = `npr|${rt ? 1 : 0}|${p.nmap ? 1 : 0}`;
  if (s.on && s.key === key && s.U === U) return; s.on = true; s.key = key; s.U = U;
  m.defines = { ...(m.defines || {}) }; if (rt) m.defines.NPR_TEX = ""; else delete m.defines.NPR_TEX; if (!p.nmap) m.defines.NPR_FLATMAP = ""; else delete m.defines.NPR_FLATMAP;
  m.onBeforeCompile = (sh) => shader(sh, { ...U, nTex: s.tex }); m.customProgramCacheKey = () => key; m.needsUpdate = true;
}
function unpatch(m) { const s = PATCH.get(m); if (!s?.on) return; s.on = false; delete m.onBeforeCompile; delete m.customProgramCacheKey; if (m.defines) { delete m.defines.NPR_TEX; delete m.defines.NPR_FLATMAP; } m.needsUpdate = true; }

// ---------------------------------------------------------------- 陰影に使う向き: 位置や面は元の形のものを使い、向きだけを入れ替えた形
export const baseGeo = (m) => { const v = VIEW.get(m); return v && m.geometry === v.view ? v.geo : m.geometry; };
export function geoOff(meshes) { for (const m of meshes) { const v = VIEW.get(m); if (v && m.geometry === v.view) m.geometry = v.geo; } }
function setSoft(m, N) {
  const geo = baseGeo(m); let v = VIEW.get(m); if (v?.geo === geo && v.N === N) { m.geometry = v.view; return; }
  const view = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(geo.attributes)) if (k !== "normal") view.setAttribute(k, a); view.setAttribute("normal", new THREE.BufferAttribute(N, 3)); view.setIndex(geo.index); for (const g of geo.groups) view.addGroup(g.start, g.count, g.materialIndex); view.morphAttributes = geo.morphAttributes; view.morphTargetsRelative = geo.morphTargetsRelative; view.boundingBox = geo.boundingBox; view.boundingSphere = geo.boundingSphere;
  if (v) v.view.dispose(); VIEW.set(m, { geo, view, N }); m.geometry = view;
}
function plainArr(a, n) { if (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute && !a.normalized && a.itemSize === n) return a.array.slice(); const o = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) { o[i * n] = a.getX(i); o[i * n + 1] = a.getY(i); if (n > 2) o[i * n + 2] = a.getZ(i); } return o; }
async function soften(m, p, live) {
  const geo = baseGeo(m), P = geo.attributes.position; if (!P) return; const key = [p.blur, p.ball > 0 ? p.ball : 0, p.ball > 0 ? p.ballTop : 0, P.version, geo.index?.version].join("/"); let c = SOFT.get(geo); if (!c) SOFT.set(geo, (c = {}));
  if (c.key !== key) {
    if (c.wait !== key) { c.wait = key; const I = geo.index ? Uint32Array.from(geo.index.array) : Uint32Array.from({ length: P.count }, (_, i) => i); c.job = H.worker("softN", { P: plainArr(P, 3), I }, { size: p.blur, ball: p.ball, top: p.ballTop }).then((N) => { if (c.wait === key) { c.key = key; c.N = N; c.wait = null; } }).catch((e) => { c.wait = null; console.warn("[CCA 3D] npr", e); }); }
    await c.job;
  }
  if (c.N && live() && baseGeo(m) === geo) { setSoft(m, c.N); const l = LINE.get(m); if (l) l.ln.geometry = m.geometry; H.need(); }
}

// ---------------------------------------------------------------- 輪郭線
const inScene = (n) => { let r = n; for (let p = n; p; p = p.parent) { if (!p.visible) return false; r = p; } return !!r.isScene; };
function lineMat(src) {
  const U = { lW: { value: 0.002 }, lPx: { value: 0 }, lZ: { value: 0 }, lTex: { value: 0 }, lH: { value: 1000 }, lS: { value: 1 } }, m = new THREE.MeshBasicMaterial({ side: THREE.BackSide, color: "#000000" }); m.userData.U = U; m.name = "npr_line"; m.toneMapped = false;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U); sh.vertexShader = sh.vertexShader.replace("void main() {", "uniform float lW, lPx, lZ, lH, lS;\nvoid main() {").replace("#include <begin_vertex>", "#include <begin_vertex>\n{ float d = 1.0; if (lPx > 0.5) { vec4 q = modelViewMatrix * vec4(position, 1.0); d = (projectionMatrix[2][3] < -0.5 ? -q.z : 1.0) * 2.0 / (projectionMatrix[1][1] * lH); } transformed += normalize(normal + 1e-6) * lW * d / lS; }").replace("#include <project_vertex>", "#include <project_vertex>\nmvPosition.z -= lZ; gl_Position = projectionMatrix * mvPosition;");
    sh.fragmentShader = sh.fragmentShader.replace("void main() {", "uniform float lTex;\nvoid main() {").replace("#include <map_fragment>", "#ifdef USE_MAP\n{ vec4 q = texture2D( map, vMapUv ); if (lTex > 0.5) { float g = dot(q.rgb, vec3(0.2126, 0.7152, 0.0722)); diffuseColor.rgb = clamp(mix(vec3(g), q.rgb, 1.35), 0.0, 1.0) * diffuse; } diffuseColor.a *= q.a; }\n#endif");
  };
  m.customProgramCacheKey = () => "npr_line"; void src; return m;
}
function setLine(m, p) {
  const mats = [].concat(m.material), base = mats.find(okMat); let l = LINE.get(m); if (!p.line || !base || !(p.lineW > 0) || m.userData.nprNoLine) { if (l) dropLine(m); return; }
  if (!l || l.skin !== !!m.isSkinnedMesh) {
    if (l) dropLine(m); const mt = lineMat(), ln = m.isSkinnedMesh ? new THREE.SkinnedMesh(m.geometry, mt) : new THREE.Mesh(m.geometry, mt); ln.matrixAutoUpdate = false; ln.frustumCulled = false; ln.raycast = () => {}; ln.castShadow = false; ln.receiveShadow = false; ln.userData.helper = "npr"; const sc = new THREE.Vector3();
    ln.updateMatrixWorld = function () { this.visible = !!m.parent && inScene(m) && !m.layers.off; if (!this.visible) return; if (this.geometry !== m.geometry) this.geometry = m.geometry; if (m.morphTargetInfluences) { this.morphTargetInfluences = m.morphTargetInfluences; this.morphTargetDictionary = m.morphTargetDictionary; } this.matrixWorld.copy(m.matrixWorld); if (this.isSkinnedMesh) { this.skeleton = m.skeleton; this.bindMatrix.copy(m.bindMatrix); this.bindMatrixInverse.copy(m.matrixWorld).invert(); } const u = mt.userData.U; sc.setFromMatrixScale(m.matrixWorld); u.lS.value = (Math.abs(sc.x) + Math.abs(sc.y) + Math.abs(sc.z)) / 3 || 1; u.lH.value = H.renderer().domElement.height || 1000; };
    lines.add(ln); LINE.set(m, (l = { ln, mt, skin: !!m.isSkinnedMesh }));
  }
  l.ln.geometry = m.geometry; if (l.skin && l.ln.skeleton !== m.skeleton) l.ln.bind(m.skeleton, m.bindMatrix);
  const U = l.mt.userData.U, tx = base.map || null, px = p.lineU === "px", al = base.alphaTest || 0; U.lPx.value = px ? 1 : 0; U.lW.value = px ? +p.lineW : +p.lineW / 1000; U.lZ.value = Math.pow(1 - Math.max(0, Math.min(100, n01(p.lineIn, 40))) / 100, 2) * 0.05; U.lTex.value = p.lineC === "tex" && tx ? 1 : 0;
  l.mt.color.set(p.lineC === "tex" ? (tx ? "#6e5f66" : base.color).valueOf() : p.lineCol); if (p.lineC === "tex" && !tx) l.mt.color.multiplyScalar(0.3); if (l.mt.map !== tx || l.mt.alphaTest !== al) { l.mt.map = tx; l.mt.alphaTest = al; l.mt.needsUpdate = true; }
}
function dropLine(m) { const l = LINE.get(m); if (!l) return; lines.remove(l.ln); l.mt.dispose(); LINE.delete(m); }

// 画面から外れた物の線を片付ける
export function nprSweep() { for (const [m] of LINE) { let r = m; while (r.parent) r = r.parent; if (!r.isScene) dropLine(m); } }

// ---------------------------------------------------------------- 物に当てる・外す。meshes: その物の形の一覧
export function nprApply(o, meshes, p0) {
  if (!THREE) return; const on = !!p0?.on; if (!on) { if (SHOWN.has(o)) nprOff(o, meshes); return; }
  const p = { ...NPR_DEF, ...p0 }; let S = SHOWN.get(o); if (!S) SHOWN.set(o, (S = { U: uniforms(), ms: new Set(), n: 0 })); const U = S.U; S.p = p; const tok = ++S.n;
  U.nN.value = Math.max(1, Math.min(4, Math.round(n01(p.steps, 2)) - 1)); U.nPos.value = n01(p.pos, 50) / 100; U.nGap.value = n01(p.gap, 22) / 100; U.nSoft.value = Math.max(0.003, n01(p.soft, 4) / 200); U.nFlat.value = p.flat ? 1 : 0; U.nLight.value = n01(p.light, 100) / 100; U.nSat.value = n01(p.sat, 100) / 100; U.nCols.value = Math.round(n01(p.cols, 0)); U.nSpec.value = n01(p.spec, 0) / 100; U.nSpecS.value = n01(p.specS, 40) / 100; U.nRim.value = n01(p.rim, 0) / 100; U.nRimW.value = n01(p.rimW, 35) / 100; U.nTone.value = p.tone === "dot" ? 1 : p.tone === "line" ? 2 : 0; U.nTonePx.value = Math.max(2, n01(p.tonePx, 6)); U.nFill.value = p.fill === "white" ? 2 : p.fill === "gray" ? 1 : 0;
  U.nShade.value.set("#ffffff").lerp(col(p.shade), n01(p.shadeA, 70) / 100); U.nSpecC.value.copy(col(p.specC)); U.nRimC.value.copy(col(p.rimC)).multiplyScalar(0.6);
  if (+p.steps <= 1) { U.nPos.value = -1; }
  const now = new Set(meshes); for (const m of S.ms) if (!now.has(m)) { dropLine(m); geoOff([m]); } S.ms = now;
  for (const m of meshes) { for (const mt of [].concat(m.material)) if (okMat(mt)) patch(mt, U, p); if (m.userData.nprRS == null) m.userData.nprRS = m.receiveShadow ? 1 : 0; m.receiveShadow = !!p.shadow; setLine(m, p); if (p.blur > 0 || p.ball > 0) soften(m, p, () => SHOWN.get(o) === S && S.n === tok); else { geoOff([m]); const l = LINE.get(m); if (l) l.ln.geometry = m.geometry; } }
  H.need();
}
export function nprOff(o, meshes) {
  const S = SHOWN.get(o); if (!S) return; SHOWN.delete(o); for (const m of new Set([...S.ms, ...(meshes || [])])) { dropLine(m); geoOff([m]); for (const mt of [].concat(m.material)) if (mt) unpatch(mt); if (m.userData.nprRS != null) { m.receiveShadow = !!m.userData.nprRS; delete m.userData.nprRS; } } H?.need();
}
export const nprBusy = (o) => { const S = SHOWN.get(o); return !!S && [...S.ms].some((m) => SOFT.get(baseGeo(m))?.wait); };
