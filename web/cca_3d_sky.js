// CCA Generator Studio - シーンの背景(空と地面)と、時間帯に合わせた照明
// SPDX-License-Identifier: GPL-3.0-or-later
// 3D 編集とゲームの両方で使う。空は大きな球の内側に色のグラデーション・太陽や月・星を描き、地面は大きな円に模様を描く
export const SKIES = [["", "なし(今の背景)"], ["day", "昼の空"], ["eve", "夕方の空"], ["night", "夜の空"], ["cloudy", "くもり空"]];
export const GROUNDS = [["", "なし"], ["grass", "草地"], ["soil", "土"], ["sand", "砂"], ["stone", "石だたみ"], ["snow", "雪"], ["asphalt", "アスファルト"]];
// 空の色: 真上・地平線・地平線の下、太陽(月)の色と大きさ、星の量、雲の量
const SKY = {
  day: { top: "#3d7fd6", hor: "#cfe4f5", bot: "#9fb3c4", sun: "#fff6dc", size: 0.9995, glow: 0.35, stars: 0, cloud: 0.35 },
  eve: { top: "#2f3f7a", hor: "#ff9a5c", bot: "#6b4a52", sun: "#ffcf8a", size: 0.9993, glow: 0.8, stars: 0.15, cloud: 0.3 },
  night: { top: "#050a1c", hor: "#1b2a4a", bot: "#0a0f1c", sun: "#e8eeff", size: 0.9996, glow: 0.18, stars: 1, cloud: 0.12 },
  cloudy: { top: "#7d8894", hor: "#c3c8cd", bot: "#8d9399", sun: "#ffffff", size: 0.9995, glow: 0.05, stars: 0, cloud: 0.9 },
};
// 照明のおすすめ: 光の向き・高さ・強さ・色、周りの明るさ・色、カメラ側から人物を照らす光
export const LIGHTS = [
  ["day", "☀ 昼", { az: 35, el: 55, sun: 2.4, sunC: "#ffffff", amb: 1, ambC: "#ffffff", fill: 0 }],
  ["eve", "🌇 夕方", { az: 70, el: 12, sun: 2.0, sunC: "#ffb070", amb: 0.7, ambC: "#ffc9a8", fill: 0.3 }],
  ["night", "🌙 夜(月明かり)", { az: -40, el: 40, sun: 0.7, sunC: "#a8bcff", amb: 0.45, ambC: "#5a6c9c", fill: 0.6 }],
  ["cloudy", "☁ くもり", { az: 35, el: 60, sun: 0.8, sunC: "#e8ecf0", amb: 1.5, ambC: "#e6ebf0", fill: 0.1 }],
  ["room", "💡 夜の部屋", { az: 20, el: 70, sun: 1.3, sunC: "#ffd9a6", amb: 0.65, ambC: "#ffe0bd", fill: 0.45 }],
  ["dark", "🌑 暗い部屋", { az: 60, el: 35, sun: 0.35, sunC: "#9fb0e0", amb: 0.25, ambC: "#46506e", fill: 0.4 }],
];
export const SKY_LIGHT = { day: "day", eve: "eve", night: "night", cloudy: "cloudy" };

const SKY_VS = `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }`;
const SKY_FS = `uniform vec3 top, hor, bot, sunC, sunD; uniform float size, glow, stars, cloud;
varying vec3 vDir;
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
void main() {
  vec3 d = normalize(vDir); float y = d.y;
  vec3 c = y > 0.0 ? mix(hor, top, pow(clamp(y, 0.0, 1.0), 0.55)) : mix(hor, bot, clamp(-y * 6.0, 0.0, 1.0));
  float sd = dot(d, normalize(sunD));
  c += sunC * glow * pow(max(sd, 0.0), 24.0) * 0.6;
  if (y > -0.02) {
    if (stars > 0.0) { vec3 p = d * 260.0, g = floor(p); float s = h3(g), b = h3(g + 7.0), q = length(cross(g + 0.5, d)); c += vec3(step(0.9965, s) * stars * (0.5 + 0.5 * b) * smoothstep(0.22 + 0.2 * b, 0.0, q) * smoothstep(0.0, 0.25, y)); }
    if (cloud > 0.0 && y > 0.0) { vec2 uv = d.xz / (y + 0.12) * 1.6; float k = n3(vec3(uv, 0.0)) * 0.6 + n3(vec3(uv * 2.3, 3.0)) * 0.3 + n3(vec3(uv * 5.1, 7.0)) * 0.1;
      float a = smoothstep(1.0 - cloud * 0.75, 1.15 - cloud * 0.6, k) * smoothstep(0.0, 0.2, y); c = mix(c, mix(hor, vec3(1.0), 0.55 + 0.45 * (1.0 - stars)) * (stars > 0.5 ? 0.35 : 1.0), a * 0.85); }
    c = mix(c, sunC, smoothstep(size, size + 0.0002, sd));
  }
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;
export function makeSky(THREE, kind) {
  const s = SKY[kind];
  if (!s) return null;
  const col = (h) => new THREE.Color(h);
  const m = new THREE.ShaderMaterial({ vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: col(s.top) }, hor: { value: col(s.hor) }, bot: { value: col(s.bot) }, sunC: { value: col(s.sun) }, sunD: { value: new THREE.Vector3(0, 1, 0) }, size: { value: s.size }, glow: { value: s.glow }, stars: { value: s.stars }, cloud: { value: s.cloud } } });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), m);
  mesh.scale.setScalar(300); mesh.renderOrder = -10; mesh.frustumCulled = false;
  mesh.userData.sky = kind; mesh.userData.horizon = s.hor;
  return mesh;
}
// 太陽(夜は月)を、光の向き・高さに合わせて空に描く
export function aimSky(mesh, az, el) {
  if (!mesh) return;
  const a = (az * Math.PI) / 180, e = (Math.max(3, el) * Math.PI) / 180;
  mesh.material.uniforms.sunD.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
}
// 地面の模様(キャンバスに描いて繰り返す)
const GROUND = {
  grass: ["#5f8f45", "#4f7d3a", "#76a556"], soil: ["#7a5c40", "#6a4e36", "#8c6c4d"], sand: ["#d9c49a", "#cdb68a", "#e6d4ad"],
  stone: ["#8d8a85", "#7a7772", "#a29f99"], snow: ["#eef2f6", "#dde4ec", "#ffffff"], asphalt: ["#4a4c50", "#404246", "#55575c"],
};
function groundTex(THREE, kind) {
  const [base, dark, light] = GROUND[kind], S = 256, cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const c = cv.getContext("2d");
  c.fillStyle = base; c.fillRect(0, 0, S, S);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  if (kind === "stone") {
    c.strokeStyle = dark; c.lineWidth = 3;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { c.fillStyle = rnd() > 0.5 ? light : base; const ox = (y % 2) * 32; c.fillRect(x * 64 + ox + 2, y * 64 + 2, 60, 60); c.strokeRect(x * 64 + ox, y * 64, 64, 64); c.fillRect(x * 64 + ox - S + 2, y * 64 + 2, 60, 60); }
  } else {
    const n = kind === "grass" ? 2600 : 1600;
    for (let i = 0; i < n; i++) {
      c.fillStyle = rnd() > 0.5 ? dark : light; c.globalAlpha = 0.25 + rnd() * 0.45;
      const x = rnd() * S, y = rnd() * S;
      if (kind === "grass") c.fillRect(x, y, 1.5, 3 + rnd() * 4); else c.fillRect(x, y, 1 + rnd() * 2.5, 1 + rnd() * 2.5);
    }
    c.globalAlpha = 1;
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(160, 160); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
export function makeGround(THREE, kind) {
  if (!GROUND[kind]) return null;
  const m = new THREE.Mesh(new THREE.CircleGeometry(220, 64), new THREE.MeshStandardMaterial({ map: groundTex(THREE, kind), roughness: 1, metalness: 0 }));
  m.rotation.x = -Math.PI / 2; m.position.y = -0.004; m.receiveShadow = true;
  m.userData.groundKind = kind;
  return m;
}
// 遠くを空の地平線の色にかすませる(地面の端を見せない)
export function skyFog(THREE, scene, skyMesh, groundMesh) {
  scene.fog = skyMesh && groundMesh ? new THREE.Fog(new THREE.Color(skyMesh.userData.horizon), 18, 150) : groundMesh ? new THREE.Fog(new THREE.Color("#c9ccd0"), 25, 170) : null;
}
export function disposeMesh(m) {
  if (!m) return;
  m.parent?.remove(m); m.geometry?.dispose(); m.material?.map?.dispose(); m.material?.dispose();
}
