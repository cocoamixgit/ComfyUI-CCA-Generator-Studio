// Visualizers drawn by WebGL shaders: the sound (spectrum and waveform) is a texture, each kind is one fragment shader.
// The last frame is kept, so a kind can leave trails. Image mix kinds show the pictures of a favorites list in one color.
import { T, jget, thumbUrl, setting, clamp, toast } from "./vw_util.js";

// ---------------------------------------------------------------- the settings of the visualizers
const DEF = { c1: "#00e5ff", c2: "#ff2bd6", bg: "#05070a", own: false, cycle: false, glow: 1, gain: 1.2, tint: "#4aa8ff", fav: "", imgSec: 12,
  speed: 1, motion: 1, bgOn: false, bgOp: 0.35, bgTint: true };
export const vizCfg = () => ({ ...DEF, ...setting("viz", {}) });

// ---------------------------------------------------------------- the shader parts shared by all kinds
const HEAD = `precision highp float;
uniform vec2 u_res, u_imgRes; uniform float u_t, u_beat, u_glow, u_hasImg, u_imgA; uniform vec4 u_lv;
uniform vec3 u_c1, u_c2, u_bg, u_tint; uniform sampler2D u_audio, u_prev, u_img;
varying vec2 v_uv;
#define PI 3.14159265
#define TAU 6.2831853
float sat(float x){ return clamp(x, 0., 1.); }
float spec(float x){ return texture2D(u_audio, vec2(clamp(x, 0., 1.) * 0.992 + 0.004, 0.25)).r; }
float wave(float x){ return texture2D(u_audio, vec2(fract(x) * 0.992 + 0.004, 0.75)).r * 2. - 1.; }
float hash1(float n){ return fract(sin(n) * 43758.5453); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash22(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 5; i++){ v += a * noise(p); p *= 2.03; a *= .5; } return v; }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float seg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = sat(dot(pa, ba) / dot(ba, ba)); return length(pa - ba * h); }
float gl(float d, float w){ return w * u_glow / (abs(d) + w * 0.6); }
float core(float d, float w){ return smoothstep(w, 0., abs(d)); }
vec3 tm(vec3 c){ return 1. - exp(-c * 1.4); }
vec3 hue(float h){ return 0.5 + 0.5 * cos(TAU * (h + vec3(0., 0.33, 0.67))); }
vec3 col(float t){ return mix(u_c1, u_c2, sat(t)); }
float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 prevc(vec2 uv){ return texture2D(u_prev, uv).rgb; }
vec2 imgUv(vec2 uv){ float ra = u_res.x / u_res.y, ri = u_imgRes.x / max(u_imgRes.y, 1.); vec2 s = vec2(1.);
  if (ra > ri) s.y = ri / ra; else s.x = ra / ri; return (uv - .5) * s + .5; }
float img(vec2 uv){ return u_hasImg > .5 ? luma(texture2D(u_img, imgUv(uv)).rgb) * u_imgA : 0.; }
vec3 tint(float l){ l = sat(l); return mix(u_bg, u_tint, smoothstep(0., .75, l)) + vec3(1.) * pow(sat((l - .7) * 3.3), 2.) * .55; }
vec3 sparks(vec2 p, float spd, float sz, float lv){ vec3 c = vec3(0.);
  for (int i = 0; i < 36; i++){ float f = float(i); float t = fract(u_t * spd * (.25 + hash1(f * 1.7)) + hash1(f * 3.1));
    vec2 q = vec2(cos(f * 2.39), sin(f * 2.39)) * t * 1.8; float d = length(p - q);
    c += col(hash1(f)) * sz / (d * d * 900. + 1.) * (1. - t) * (.4 + lv); }
  return c; }
float bass(){ return u_lv.x; } float mid(){ return u_lv.y; } float high(){ return u_lv.z; } float lvl(){ return u_lv.w; }
`;
const MAIN = `void main(){ vec2 uv = v_uv; vec2 p = (gl_FragCoord.xy * 2. - u_res) / u_res.y; gl_FragColor = vec4(clamp(scene(p, uv), 0., 1.), 1.); }`;

// [id, name, colors [c1, c2], uses the last frame, code]
const SIMPLE = [
  ["s_mirror", "中央から伸びるバー", null, false, `vec3 scene(vec2 p, vec2 uv){
    float n = 64.; float x = abs(uv.x - .5) * 2.; float id = floor(x * n); float v = spec(id / n * .8);
    float bar = step(fract(x * n), .78) * step(abs(uv.y - .5) * 2., .05 + v * .9);
    return mix(u_bg, col(abs(uv.y - .5) * 2.), bar); }`],
  ["s_dots", "ドットのスペクトル", null, false, `vec3 scene(vec2 p, vec2 uv){
    vec2 g = vec2(48., 24.); vec2 id = floor(uv * g); vec2 f = fract(uv * g) - .5;
    float v = spec(id.x / g.x * .8); float on = step(id.y / g.y, v);
    float d = smoothstep(.42, .3, length(f)); return mix(u_bg, mix(u_bg, col(id.y / g.y), on), d); }`],
  ["s_area", "塗りつぶしの波", null, false, `vec3 scene(vec2 p, vec2 uv){
    float v = spec(pow(uv.x, 1.3) * .85); float top = .08 + v * .85;
    float a = step(uv.y, top); float line = core(uv.y - top, .006);
    return mix(u_bg, col(uv.y / max(top, .01)) * (.55 + .45 * uv.y / max(top, .01)), a) + u_c1 * line; }`],
];

const IMAGE = [
  ["i01", "脈打つ写真とバー", ["#ffffff", "#9fd8ff"], false, `vec3 scene(vec2 p, vec2 uv){
    vec2 q = (uv - .5) / (1. + bass() * .08 + u_beat * .04) + .5; vec3 c = tint(img(q) * (.7 + lvl() * .6));
    float n = 80.; float id = floor(uv.x * n); float v = spec(id / n * .8);
    float bar = step(fract(uv.x * n), .7) * step(uv.y, v * .35); return mix(c, col(uv.y * 3.), bar * .9); }`],
  ["i02", "波紋の写真と円のスペクトル", ["#ffffff", "#ffd27a"], false, `vec3 scene(vec2 p, vec2 uv){
    float r = length(p); vec2 q = uv + normalize(p + 1e-4) * sin(r * 30. - u_t * 6.) * .006 * (bass() * 2. + .2);
    vec3 c = tint(img(q)); float a = atan(p.y, p.x) / TAU + .5; float v = spec(abs(a * 2. - 1.) * .8);
    float rr = .35 + v * .3; return c + col(v) * (core(r - rr, .006) + gl(r - rr, .01) * .4); }`],
  ["i03", "ズームする写真と波形", ["#ffffff", "#ff9ad5"], false, `vec3 scene(vec2 p, vec2 uv){
    float z = 1. + .08 * sin(u_t * .3) + bass() * .1; vec3 c = tint(img((uv - .5) / z + .5) * (.8 + mid() * .5));
    float w = wave(uv.x) * .25 * (.5 + lvl()); float d = abs(p.y - w); return c + col(uv.x) * (core(d, .008) + gl(d, .01) * .5); }`],
  ["i04", "万華鏡の写真", ["#ffffff", "#b49bff"], false, `vec3 scene(vec2 p, vec2 uv){
    float a = atan(p.y, p.x), r = length(p); float k = TAU / 8.; a = abs(mod(a + u_t * .05, k) - k * .5);
    vec2 q = vec2(cos(a), sin(a)) * r * (.6 + bass() * .2); vec3 c = tint(img(q * .5 + .5) * (.7 + lvl() * .7));
    return c * (1. + core(r - .3 - bass() * .3, .01)); }`],
  ["i05", "モザイクの写真", ["#ffffff", "#7dffb2"], false, `vec3 scene(vec2 p, vec2 uv){
    float b = 20. + (1. - lvl()) * 120.; vec2 g = vec2(b * u_res.x / u_res.y, b); vec2 id = (floor(uv * g) + .5) / g;
    float l = img(id); vec2 f = fract(uv * g) - .5; float sq = step(max(abs(f.x), abs(f.y)), .42);
    return tint(l * (.6 + spec(id.x * .8) * .8)) * sq; }`],
  ["i06", "網点の写真", ["#ffffff", "#ffb36b"], false, `vec3 scene(vec2 p, vec2 uv){
    float n = 70.; vec2 g = vec2(n * u_res.x / u_res.y, n); vec2 id = (floor(uv * g) + .5) / g; vec2 f = fract(uv * g) - .5;
    float l = img(id) * (.7 + lvl() * .6); float r = sqrt(l) * .55 * (.8 + bass() * .4);
    return mix(u_bg, tint(l + .3), smoothstep(r, r - .08, length(f))); }`],
  ["i07", "輪郭が光る写真", ["#ffffff", "#00e5ff"], false, `vec3 scene(vec2 p, vec2 uv){
    vec2 e = 1.5 / u_res; float gx = img(uv + vec2(e.x, 0.)) - img(uv - vec2(e.x, 0.)); float gy = img(uv + vec2(0., e.y)) - img(uv - vec2(0., e.y));
    float edge = sat(length(vec2(gx, gy)) * 6.); vec3 c = tint(img(uv) * .35);
    return c + u_tint * edge * (1. + lvl() * 2.) * u_glow + u_c1 * edge * u_beat * .5; }`],
  ["i08", "揺れる写真と粒子", ["#ffffff", "#ff6fae"], false, `vec3 scene(vec2 p, vec2 uv){
    vec2 q = uv + vec2(sin(uv.y * 12. + u_t * 2.), cos(uv.x * 10. + u_t * 1.7)) * .01 * (.3 + mid() * 2.);
    return tint(img(q)) + sparks(p, .12, .8, lvl()); }`],
  ["i09", "放射ブラーの写真", ["#ffffff", "#ffe08a"], false, `vec3 scene(vec2 p, vec2 uv){
    float s = 0.; float k = .03 + bass() * .12; for (int i = 0; i < 12; i++){ float f = float(i) / 12.; s += img((uv - .5) * (1. - k * f) + .5); }
    s /= 12.; return tint(s * (.8 + lvl() * .6)) + u_tint * u_beat * .15 / (length(p) + .3); }`],
  ["i10", "走査線の写真", ["#ffffff", "#6bffea"], false, `vec3 scene(vec2 p, vec2 uv){
    float sh = (hash(vec2(floor(uv.y * 40.), floor(u_t * 12.))) - .5) * .06 * u_beat; vec3 c = tint(img(uv + vec2(sh, 0.)) * (.8 + lvl() * .5));
    float sl = .75 + .25 * sin(uv.y * u_res.y * 1.5); return c * sl + u_c2 * step(.985, fract(uv.y * 3. - u_t * .5)) * .15; }`],
  ["i11", "鏡写しの写真とバー", ["#ffffff", "#c39bff"], false, `vec3 scene(vec2 p, vec2 uv){
    vec2 q = vec2(abs(uv.x - .5) + .5, uv.y); vec3 c = tint(img(q) * (.7 + lvl() * .6));
    float n = 48.; float x = abs(uv.x - .5) * 2.; float id = floor(x * n); float v = spec(id / n * .8);
    float bar = step(fract(x * n), .75) * step(abs(uv.y - .5) * 2., v * .7); return mix(c, col(abs(uv.y - .5) * 2. / max(v, .1)), bar * .75); }`],
  ["i12", "光の輪と写真", ["#ffffff", "#7fb2ff"], false, `vec3 scene(vec2 p, vec2 uv){
    float r = length(p); vec3 c = tint(img(uv) * (1.1 - r * .45) * (.7 + lvl() * .6));
    float rr = .2 + fract(u_t * .25) * 1.2; float ring = core(r - rr, .01 + bass() * .02) * (1. - fract(u_t * .25));
    return c + col(r) * (ring + gl(r - (.45 + bass() * .2), .008) * .6); }`],
];

const GAMING = [
  ["g01", "ネオンの円形スペクトル", ["#00e5ff", "#2b6bff"], false, `vec3 scene(vec2 p, vec2 uv){
    float r = length(p), a = atan(p.y, p.x) / TAU + .5; float n = 90.; float id = floor(a * n), f = fract(a * n);
    float v = spec(abs(id / n * 2. - 1.) * .75); float r0 = .38 + u_beat * .03, r1 = r0 + .03 + v * .5;
    float dx = (abs(f - .5) - .3) / n * TAU * r; float dy = max(r0 - r, r - r1); float d = length(max(vec2(dx, dy), 0.));
    vec3 c = col(v) * (core(d, .004) * 1.5 + gl(d, .012)); c += col(.5) * gl(r - r0 + .01, .004) * .6;
    return tm(c + sparks(p, .08, .6, lvl())); }`],
  ["g02", "スターバースト", ["#7ffcff", "#00a2ff"], false, `vec3 scene(vec2 p, vec2 uv){
    float r = length(p), a = atan(p.y, p.x); vec3 c = vec3(0.);
    for (int i = 0; i < 48; i++){ float f = float(i); float aa = hash1(f * 7.3) * TAU + u_t * .05 * (hash1(f) - .5);
      float len = .3 + spec(hash1(f * 2.1) * .8) * 1.4; vec2 dir = vec2(cos(aa), sin(aa)); float d = seg(p, vec2(0.), dir * len);
      c += col(hash1(f)) * gl(d, .0016) * (1. - sat(r / len)); }
    c += col(.2) * (gl(r, .04) * (.5 + bass() * 1.5)); return tm(c + sparks(p, .2, 1., lvl())); }`],
  ["g03", "シンセウェーブの道", ["#ff2bd6", "#8a2bff"], false, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.); float hz = -.05;
    if (p.y < hz){ float z = .35 / (hz - p.y + .001); float x = p.x * z; float y = z + u_t * 1.5;
      float gx = abs(fract(x * .5) - .5) / (z * .5 + .01), gy = abs(fract(y * .5) - .5) / (z * .5 + .01);
      float v = spec(sat(abs(x) * .05) * .8); c += col(.2) * (core(min(gx, gy) * .02, .004) + gl(min(gx, gy) * .02, .003)) * (.4 + v) * (.7 + bass() * .9) * exp(-z * .05);
    } else { float m = .12 + .25 * fbm(vec2(p.x * 2.5, 3.)) * (1. + spec(abs(p.x) * .4) * .8); float d = p.y - hz - m;
      c += col(.8) * (gl(d, .004) + step(d, 0.) * .05); float sr = length(p - vec2(0., .35)); c += mix(u_c1, vec3(1., .8, .3), .5) * step(sr, .25 + bass() * .03) * step(d, -.0) * .0 + mix(u_c2, u_c1, p.y) * gl(sr - .25, .01) * .6; }
    return tm(c); }`],
  ["g04", "光のトンネル", ["#00f0ff", "#ff2bd6"], false, `vec3 scene(vec2 p, vec2 uv){
    float r = length(p), a = atan(p.y, p.x); float z = .3 / (r + .001) + u_t * 1.2;
    float ring = abs(fract(z) - .5); float v = spec(fract(z * .1) * .8); float d = ring / (z * .2 + 1.);
    vec3 c = col(fract(z * .05)) * gl(d * r * 2., .01) * (.3 + v * 1.4) * sat(r * 3.);
    c += col(.5) * gl(abs(fract(a / TAU * 16. + z * .1) - .5) * r * .3, .002) * .4 * sat(r * 2.); return tm(c * (.7 + bass() * 1.2)); }`],
  ["g05", "ネオンの波形", ["#39ff88", "#00c2ff"], true, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = prevc((uv - .5) * .985 + .5) * .9; float w = wave(uv.x) * .55 * (.4 + lvl() * 1.2); float d = abs(p.y - w);
    c += col(uv.x) * (core(d, .004) + gl(d, .008) * .8); return c; }`],
  ["g06", "光の輪の波紋", ["#7a9cff", "#ff4fd8"], false, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.); float r = length(p), a = atan(p.y, p.x);
    for (int i = 0; i < 7; i++){ float f = float(i); float rr = .12 + f * .12; float v = spec(f / 7. * .7); float sg = mod(f, 2.) * 2. - 1.;
      float d = r - rr - sin(a * (3. + f) + u_t * (.5 + f * .2) * sg) * .02 * (1. + v * 3.);
      float dash = step(.35, fract(a / TAU * (12. + f * 6.) + u_t * .1 * (f + 1.) * sg));
      c += col(f / 7.) * (gl(d, .002) * (.4 + v) + core(d, .003) * dash * (.6 + v)); }
    c += col(0.) * gl(r - .05 - bass() * .1, .01);
    return tm(c + sparks(p * .8, .06, .5, lvl())); }`],
  ["g07", "花火", ["#ffcf4a", "#ff3d7f"], true, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = prevc(uv + vec2(0., -.0015)) * .93; float k = floor(u_t * .8); vec2 o = vec2(hash1(k) - .5, hash1(k + 9.) * .4) * 1.4;
    float t = fract(u_t * .8);
    for (int i = 0; i < 40; i++){ float f = float(i); float a = f / 40. * TAU; vec2 q = o + vec2(cos(a), sin(a)) * t * (.4 + bass() * .4) + vec2(0., -t * t * .2);
      c += col(hash1(f + k)) * .00006 / (dot(p - q, p - q) + .00004) * (1. - t) * (.4 + lvl()); }
    return c; }`],
  ["g08", "ネオンの花", ["#ff3df2", "#3d6bff"], false, `vec3 scene(vec2 p, vec2 uv){
    p *= rot(u_t * .1); float a = atan(p.y, p.x), r = length(p); float k = TAU / 8.; float am = mod(a, k) - k * .5;
    vec2 q = vec2(cos(am), sin(am)) * r; vec3 c = vec3(0.);
    for (int i = 0; i < 14; i++){ float f = float(i); float t = f / 14.; vec2 dp = vec2(.08 + t * .8 * (.6 + spec(t * .8) * .8), sin(t * 9. + u_t) * .06 * t);
      c += col(t) * .0006 / (dot(q - dp, q - dp) + .0004) * (.5 + spec(t * .8)); }
    c += col(.1) * gl(r, .02) * (.3 + bass()); return tm(c); }`],
  ["g09", "ワープ", ["#ffffff", "#ff3df2"], false, `vec3 scene(vec2 p, vec2 uv){
    float a = atan(p.y, p.x), r = length(p); float n = 120.; float id = floor((a / TAU + .5) * n); float f = fract((a / TAU + .5) * n);
    float h = hash1(id); float sp = 1.6; float z = fract(h + u_t * sp * (.2 + h * .3)); float len = .05 + z * .5 * (.5 + lvl());
    float d = max(abs(f - .5) * r * TAU / n, max(z - r, r - z - len)); vec3 c = col(h) * gl(max(d, 0.), .0015) * z;
    return tm(c + col(.0) * gl(r, .03) * u_beat); }`],
  ["g10", "ネオンのイコライザー", ["#00f5ff", "#ff2b6b"], false, `vec3 scene(vec2 p, vec2 uv){
    float n = 48.; float y = uv.y < .3 ? .3 - (uv.y - .0) * .0 - (.3 - uv.y) : uv.y; float ry = uv.y < .3 ? .3 + (.3 - uv.y) * 1.2 : uv.y;
    float id = floor(uv.x * n), f = fract(uv.x * n); float v = spec(pow(id / n, 1.3) * .85); float top = .3 + v * .62;
    float d = max(abs(f - .5) - .32, 0.) / n * 3.; float dy = max(ry - top, .3 - ry); float dd = length(vec2(d, max(dy, 0.)));
    vec3 c = col((ry - .3) / .62) * (core(dd, .003) * 1.3 + gl(dd, .01)); if (uv.y < .3) c *= .35 * (uv.y / .3);
    return tm(c + col(.5) * gl(uv.y - .3, .002) * .3); }`],
  ["g11", "LED のスペクトル", ["#33ff77", "#ff3355"], false, `vec3 scene(vec2 p, vec2 uv){
    vec2 g = vec2(40., 28.); vec2 id = floor(uv * g); vec2 f = fract(uv * g) - .5; float v = spec(pow(id.x / g.x, 1.2) * .85);
    float on = step(id.y / g.y, v); float d = length(f); vec3 c = col(id.y / g.y) * (core(d - .2, .08) * on + gl(d - .2, .05) * on * .5) + vec3(.02) * core(d - .2, .08);
    return tm(c); }`],
  ["g12", "渦の銀河", ["#9b7bff", "#ff7be0"], true, `vec3 scene(vec2 p, vec2 uv){
    vec2 q = (uv - .5) * rot(.01 + bass() * .02) * .992 + .5; vec3 c = prevc(q) * .92;
    for (int i = 0; i < 30; i++){ float f = float(i); float t = fract(f / 30. + u_t * .05); float a = f * 2.4 + t * 9. + u_t * .3; vec2 s = vec2(cos(a), sin(a)) * t * 1.1;
      c += col(t) * .00025 / (dot(p - s, p - s) + .00015) * (.3 + spec(t * .7)); }
    return c; }`],
  ["g13", "六角形の床", ["#00ffd5", "#0077ff"], false, `vec3 scene(vec2 p, vec2 uv){
    vec2 q = p * 4.; vec2 r = vec2(1., 1.732); vec2 h = r * .5; vec2 a = mod(q, r) - h, b = mod(q - h, r) - h; vec2 g = dot(a, a) < dot(b, b) ? a : b;
    vec2 id = q - g; float e = .5 - max(abs(g.x) * .866 + abs(g.y) * .5, abs(g.y)); float v = spec(fract(length(id) * .07) * .8);
    vec3 c = col(v) * (gl(e, .01) * (.3 + v * 1.5) + core(e, .02) * .6) + col(.0) * v * .25 * step(.0, e) * bass();
    return tm(c); }`],
  ["g14", "レーザー", ["#33ff66", "#ff33cc"], false, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.); vec2 o = vec2(0., -1.1);
    for (int i = 0; i < 16; i++){ float f = float(i); float a = PI * .5 + sin(u_t * (.4 + hash1(f) * .6) + f) * (.5 + mid() * .6);
      float d = seg(p, o, o + vec2(cos(a), sin(a)) * 3.); c += col(f / 16.) * gl(d, .002) * (.3 + spec(f / 16. * .8) * 1.4); }
    return tm(c + col(.5) * gl(length(p - o), .1) * bass()); }`],
  ["g15", "光のリボン", ["#00e1ff", "#ff58e6"], false, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.);
    for (int i = 0; i < 7; i++){ float f = float(i); float y = sin(p.x * (1.5 + f * .3) + u_t * (.6 + f * .1) + f) * (.15 + spec(f / 7. * .7) * .45) + (f - 3.) * .06;
      c += col(f / 7.) * gl(p.y - y, .003) * .6; }
    return tm(c); }`],
  ["g16", "粒子の球", ["#ffb36b", "#ff4fae"], false, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.); float R = .5 + bass() * .12;
    for (int i = 0; i < 90; i++){ float f = float(i); float y = 1. - f / 45.; float rr = sqrt(max(0., 1. - y * y)); float a = f * 2.39996 + u_t * .4;
      vec3 s = vec3(cos(a) * rr, y, sin(a) * rr) * R * (1. + spec(f / 90. * .7) * .35); float z = s.z + 1.5; vec2 q = s.xy / z * 1.5;
      c += col(f / 90.) * .00008 / (dot(p - q, p - q) + .00004) * (1.4 - z * .4); }
    c += col(.0) * gl(length(p), .06) * (.3 + bass()); return tm(c + sparks(p, .06, .4, lvl())); }`],
  ["g17", "星の海", ["#ffffff", "#7fb8ff"], false, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.);
    for (int i = 0; i < 4; i++){ float f = float(i); float z = fract(u_t * .12 + f * .25); vec2 q = p / (1.2 - z) * 4. + f * 13.;
      vec2 id = floor(q), g = fract(q) - .5; float h = hash(id); float d = length(g - (vec2(hash(id + 3.), hash(id + 7.)) - .5) * .6);
      c += col(h) * step(.7, h) * .04 / (d + .015) * z * (.6 + high() * 1.5) * (.7 + bass()); }
    return tm(c); }`],
  ["g18", "三角のトンネル", ["#ff3df2", "#3df2ff"], false, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.);
    for (int i = 0; i < 14; i++){ float f = float(i); float z = fract(f / 14. + u_t * .14); float s = .04 + z * z * 2.2; float sg = mod(f, 2.) * 2. - 1.;
      vec2 q = p * rot(f * .45 + u_t * .15 * sg) / s; float d = max(abs(q.x) * .866 + q.y * .5, -q.y) - .5; float v = spec(f / 14. * .7);
      c += col(fract(f * .37)) * (gl(d * s, .003) * (.3 + v) + step(d, 0.) * step(-.08, d) * .25 * z) * z;
      vec2 q2 = p * rot(-f * .3 - u_t * .2) / (s * .8); float d2 = max(abs(q2.x) * .866 - q2.y * .5, q2.y) - .5; c += col(fract(f * .61)) * gl(d2 * s * .8, .0015) * z * .6; }
    return tm(c * (.7 + bass() * 1.1) + sparks(p, .1, .4, lvl())); }`],
  ["g19", "円形の波形", ["#00ffcc", "#ff00aa"], true, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = prevc((uv - .5) * 1.01 + .5) * .88; float a = atan(p.y, p.x) / TAU + .5; float r = length(p);
    float rr = .4 + wave(a) * .2 * (.4 + lvl()); c += col(a) * (core(r - rr, .004) + gl(r - rr, .006) * .6); return c; }`],
  ["g20", "鼓動の衝撃波", ["#ff2b4a", "#ffd02b"], true, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = prevc((uv - .5) * .99 + .5) * .85; float r = length(p); float rr = (1. - u_beat) * 1.2;
    c += col(rr) * gl(r - rr, .006) * u_beat * 1.5; c += col(0.) * gl(r, .01 + bass() * .03) * .25; return c * .97; }`],
  ["g21", "プラズマ", ["#ff00cc", "#00ccff"], false, `vec3 scene(vec2 p, vec2 uv){
    float n = fbm(p * 1.5 + vec2(u_t * .1, -u_t * .07) + fbm(p * 2. - u_t * .05) * (1. + bass())); float b = abs(fract(n * 6. + u_t * .1) - .5);
    return tm(col(n) * gl(b * .05, .002) * (.3 + lvl())); }`],
  ["g22", "オーロラ", ["#36ff9c", "#a03cff"], false, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.);
    for (int i = 0; i < 5; i++){ float f = float(i); float y = .1 + f * .12 + fbm(vec2(p.x * 1.5 + u_t * .1 + f, f)) * .4 * (.6 + spec(f / 5. * .6));
      float d = p.y - y; c += col(f / 5.) * exp(-max(d, 0.) * 6.) * step(0., d) * .25 + col(f / 5.) * gl(d, .003) * .3; }
    return tm(c * (.6 + lvl())); }`],
  ["g23", "稲妻", ["#a8d8ff", "#7b5cff"], true, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = prevc(uv) * .72; float k = floor(u_t * 6.); float on = step(.35, u_beat);
    float x = (hash1(k) - .5) * 1.4 + (fbm(vec2(p.y * 3., k)) - .5) * .5; float d = abs(p.x - x);
    c += col(hash1(k + 1.)) * gl(d, .002) * on * 1.5; c += col(.5) * .015 * on * u_beat; return c; }`],
  ["g24", "電子回路", ["#00ff9c", "#00b3ff"], false, `vec3 scene(vec2 p, vec2 uv){
    vec2 q = p * 6.; vec2 id = floor(q), g = fract(q) - .5; float h = hash(id); vec3 c = vec3(0.);
    float d = h < .5 ? min(abs(g.x), abs(g.y) + step(.25, abs(g.x))) : abs(abs(g.x) - abs(g.y)); float flow = step(.8, fract(h * 9. - u_t * .8));
    c += col(h) * gl(d * .1, .001) * (.2 + flow * spec(h * .8) * 2.); c += col(h) * core(length(g) - .1, .03) * step(.85, h) * (.4 + bass()); return tm(c); }`],
  ["g25", "万華鏡", ["#ff6bf2", "#6bf2ff"], false, `vec3 scene(vec2 p, vec2 uv){
    float r = length(p), a = atan(p.y, p.x); float k = TAU / 10.; float am = abs(mod(a + u_t * .05, k) - k * .5); vec2 q = vec2(cos(am), sin(am)) * r;
    q *= rot(sin(u_t * .2) * .2); float n = fbm(q * 3. + vec2(u_t * .2, 0.) + bass()); float lines = abs(fract(n * 6. + r * 2. - u_t * .3) - .5);
    vec3 c = col(n) * gl(lines * .1, .002) * .8 + mix(u_c2, u_c1, n) * pow(n, 3.) * .6;
    c += col(r) * gl(abs(fract(r * 6. - u_t * .5) - .5) * .1, .001) * spec(fract(r * .8) * .8) * .8;
    return tm(c * smoothstep(1.4, .1, r) + vec3(1.) * (.03 / (r + .03)) * (.3 + bass())); }`],
  ["g26", "鏡のスペクトル", ["#00f0ff", "#ff2bd6"], false, `vec3 scene(vec2 p, vec2 uv){
    float n = 64.; float x = abs(uv.x - .5) * 2.; float id = floor(x * n), f = fract(x * n); float v = spec(id / n * .8); float hh = .02 + v * .45;
    float dx = max(abs(f - .5) - .3, 0.) / n * 2.; float dy = max(abs(uv.y - .5) - hh, 0.); float d = length(vec2(dx, dy));
    return tm(col(abs(uv.y - .5) / max(hh, .05)) * (core(d, .003) * 1.3 + gl(d, .008))); }`],
  ["g27", "光の柱", ["#00c8ff", "#ff6b3d"], false, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.);
    for (int i = 0; i < 12; i++){ float f = float(i); float x = (f / 11. - .5) * 1.6 * u_res.x / u_res.y * .6; float v = spec(f / 12. * .8);
      float d = abs(p.x - x); c += col(f / 12.) * gl(d, .006 + v * .01) * sat(1. - (p.y + 1.) / (.3 + v * 2.)) * (.3 + v * 1.5); }
    return tm(c); }`],
  ["g28", "スペクトルの滝", ["#00ffaa", "#ff3ddc"], true, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = prevc(uv - vec2(0., .006)) * .985; float v = spec(pow(uv.x, 1.2) * .85);
    if (uv.y < .012) c = col(v) * v * 1.2; return c; }`],
  ["g29", "四角いトンネル", ["#ffffff", "#9ab8ff"], false, `vec3 scene(vec2 p, vec2 uv){
    float r = max(abs(p.x), abs(p.y)); float z = .25 / (r + .001) + u_t * 1.4; float ln = abs(fract(z) - .5);
    float v = spec(fract(z * .07) * .8); vec3 c = col(v) * gl(ln * r, .003) * (.3 + v * 1.5) * sat(r * 3.);
    float a = atan(p.y, p.x); c += col(.5) * gl(abs(fract(a / TAU * 24.) - .5) * r * .2, .0015) * .5 * sat(r * 2.); return tm(c * (.6 + bass() * 1.4)); }`],
  ["g30", "流星", ["#ffffff", "#6bd5ff"], false, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.);
    for (int i = 0; i < 18; i++){ float f = float(i); float t = fract(u_t * (.2 + hash1(f) * .3) + hash1(f * 3.)); vec2 o = vec2(hash1(f * 5.) * 3. - 1., 1.2) + vec2(-1., -1.) * t * 2.5;
      float d = seg(p, o, o + vec2(.25, .25) * (.4 + lvl())); c += col(hash1(f)) * gl(d, .003) * (1. - t) * (1. + bass() * 1.5); }
    return tm(c); }`],
  ["g31", "光の玉", ["#ff9ad5", "#7ad3ff"], false, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.);
    for (int l = 0; l < 3; l++){ float fl = float(l); for (int i = 0; i < 14; i++){ float f = float(i) + fl * 20.;
      vec2 o = vec2(sin(u_t * .08 * (1. + hash1(f)) + f * 3.) * 1.6, cos(u_t * .1 * (1. + hash1(f * 2.)) + f * 5.) * .95);
      float v = spec(hash1(f * 4.) * .8); float rr = (.03 + .1 * hash1(f * 6.)) * (1. + fl * .6) * (1. + v * .4); float d = length(p - o);
      c += col(hash1(f)) * (smoothstep(rr, rr * (.7 - fl * .15), d) * (.12 + .1 * v) + smoothstep(rr * .08, 0., abs(d - rr * .92)) * .15) * (1. - fl * .25); } }
    return tm(c + col(.5) * gl(length(p), .05) * bass() * .4); }`],
  ["g32", "バラの曲線", ["#ff4fa0", "#ffd24f"], true, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = prevc(uv) * .9; float k = 5. + floor(bass() * 3.); float a = atan(p.y, p.x) + u_t * .2; float r = length(p);
    float rr = abs(cos(k * a * .5)) * (.5 + lvl() * .4); c += col(rr) * gl(r - rr, .004); return c; }`],
  ["g33", "水面の波紋", ["#4fd5ff", "#ffffff"], false, `vec3 scene(vec2 p, vec2 uv){
    float s = 0.; for (int i = 0; i < 4; i++){ float f = float(i); vec2 o = vec2(sin(f * 2.1 + u_t * .2), cos(f * 1.7 + u_t * .15)) * .6;
      s += sin(length(p - o) * 30. - u_t * 4.) * (.6 + spec(f / 4. * .6)) / (1. + length(p - o) * 4.); }
    return tm(col(s * .5 + .5) * gl(abs(s) - .5, .05) * (.3 + lvl())); }`],
  ["g34", "星雲の渦", ["#ff7b3d", "#7b3dff"], true, `vec3 scene(vec2 p, vec2 uv){
    vec2 q = (uv - .5) * rot(.006 + mid() * .01) * (.985 - bass() * .01) + .5; vec3 c = prevc(q) * .96;
    float a = atan(p.y, p.x), r = length(p); float v = spec(fract(a / TAU + .5) * .7);
    c += col(fract(a / TAU + u_t * .05)) * gl(r - .15 - v * .3, .004) * .4; return c; }`],
  ["g35", "ネオンの炎", ["#ff5a1f", "#ffd41f"], true, `vec3 scene(vec2 p, vec2 uv){
    vec2 q = uv + vec2((noise(vec2(uv.y * 8., u_t * 3.)) - .5) * .006, -.01); vec3 c = prevc(q) * .9;
    float v = spec(abs(uv.x - .5) * 1.6); if (uv.y < .02) c += col(v) * v * v * .7; return c; }`],
  ["g36", "デジタルの雨", ["#3dff8a", "#d4ffe8"], false, `vec3 scene(vec2 p, vec2 uv){
    vec2 g = vec2(60. * u_res.x / u_res.y, 34.); vec2 id = floor(uv * g); float h = hash1(id.x); float sp = .3 + h * .7;
    float y = fract(uv.y + u_t * sp * .4 + h); float tail = pow(y, 8.); float ch = step(.5, hash(vec2(id.x, floor(uv.y * g.y - u_t * sp * 13.6))));
    vec2 f = fract(uv * g) - .5; float glyph = step(max(abs(f.x), abs(f.y)), .38) * ch; float v = spec(id.x / g.x * .8);
    return tm(col(tail) * glyph * tail * (.5 + v * 2.)); }`],
];

const HQ = [
  ["h01", "HUD の円環", ["#36d6ff", "#ff3b6b"], false, `vec3 hud(vec2 p, float R, float sp, float k){
    float r = length(p), a = atan(p.y, p.x) / TAU + .5; vec3 c = vec3(0.);
    float v = spec(abs(fract(a + u_t * .02 * sp) * 2. - 1.) * .8); float n = 120.; float f = fract(a * n);
    float d = max(abs(f - .5) / n * TAU * r - .0015, max(R - r, r - (R + .01 + v * .12 * k)));
    c += col(.2) * (core(max(d, 0.), .002) + gl(max(d, 0.), .003) * .5);
    c += vec3(.9) * step(.6, fract(a * 180. + u_t * sp)) * core(r - (R - .05), .004) * (.5 + v);
    c += col(.8) * (core(r - (R - .12), .0015) + core(r - (R + .18), .0012)) * .8;
    c += col(.5) * step(.92, fract(a * 36. - u_t * .1 * sp)) * step(abs(r - (R - .09)), .02);
    vec2 q = p * rot(u_t * .3 * sp); c += col(.6) * gl((length(q * vec2(1., 2.6)) - (R - .18) * 1.2) * .4, .002) * .7;
    return c; }
  vec3 scene(vec2 p, vec2 uv){
    vec2 g = fract(p * 3.) - .5; vec2 gi = floor(p * 3.); float cell = step(.42, max(abs(g.x), abs(g.y)));
    vec3 c = col(0.) * .05 * (1. - cell) * hash(gi) * (.5 + lvl());
    vec2 sq = floor(p * 12.); float red = step(.93, hash(sq)) * step(.6, fract(hash(sq) * 7. + u_t * .3)); c += u_c2 * red * .18 * (1. + bass());
    c += hud(p, .42 + u_beat * .02, 1., 1.) + hud((p - vec2(-1.15, .45)) * 1.8, .42, -1.5, .7) * .6 + hud((p - vec2(1.15, -.45)) * 1.8, .42, 1.3, .7) * .6;
    float r = length(p), a = atan(p.y, p.x) / TAU + .5; float v = spec(abs(a * 2. - 1.) * .8);
    c += vec3(.95) * step(.55, fract(a * 90.)) * step(abs(r - .8 - v * .07), .002 + v * .08) * (.4 + v) * step(.15, abs(fract(a + .125) - .5));
    return tm(c); }`],
  ["h02", "光のリボンの爆発", ["#e8d8ff", "#46d9ff"], false, `vec3 scene(vec2 p, vec2 uv){
    float r = length(p), a = atan(p.y, p.x); vec3 c = vec3(0.);
    for (int i = 0; i < 44; i++){ float f = float(i); float h = hash1(f * 3.7); float L = .35 + spec(h * .8) * 1.3 * (.6 + bass() * .6);
      float ang = h * TAU + (h - .5) * 2.5 * r * r + sin(u_t * .7 + f) * .25 * r + u_t * .05;
      float dA = mod(a - ang + PI, TAU) - PI; float d = abs(dA) * r;
      float w = (.004 + .05 * r * pow(sin(min(r / L, 1.) * PI), 1.5)) * (.5 + h);
      float fade = smoothstep(L, L * .6, r) * smoothstep(0., .1, r);
      c += mix(vec3(1.), col(h), .5 + .5 * sin(f)) * smoothstep(w, w * .2, d) * .28 * fade;
      float ta = h * TAU + (h - .5) * 2.5 * L * L + sin(u_t * .7 + f) * .25 * L + u_t * .05; vec2 tp = vec2(cos(ta), sin(ta)) * L;
      c += col(1. - h) * .0005 / (dot(p - tp, p - tp) + .0003) * (.4 + high()); }
    c += vec3(1., .95, .9) * (.03 / (r + .03)) * (.3 + bass());
    return tm(c); }`],
  ["h03", "粒子の星爆発", ["#b8c8ff", "#ffffff"], false, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.); float r = length(p);
    for (int i = 0; i < 16; i++){ float f = float(i); float aa = hash1(f * 9.1) * TAU + u_t * .02; vec2 dir = vec2(cos(aa), sin(aa)); float L = .4 + spec(hash1(f) * .7) * 1.2;
      c += col(.3) * gl(seg(p, vec2(0.), dir * L), .0012) * (1. - sat(r / L)) * 1.2; }
    vec2 q = p * rot(-.35);
    for (int i = 0; i < 3; i++){ float f = float(i); float sc = 6. + f * 5.; vec2 g = q * sc + vec2(u_t * (.2 + f * .1), 0.); vec2 id = floor(g), fr = fract(g) - .5; float h = hash(id + f * 7.);
      vec2 o = (hash22(id + f) - .5) * .7; float band = exp(-pow(id.y / sc * 3., 2.)); float sz = .02 + .08 * h * (1. - f * .3);
      c += col(h) * smoothstep(sz, sz * .3, length(fr - o)) * band * step(.4, h) * (.4 + lvl()) * (1. - f * .25); }
    for (int i = 0; i < 12; i++){ float f = float(i); vec2 o = vec2(hash1(f * 2.) * 3.4 - 1.7, hash1(f * 5.) * 2. - 1.) + vec2(sin(u_t * .1 + f), cos(u_t * .13 + f)) * .1; float rr = .04 + .06 * hash1(f * 7.);
      float d = length(p - o); c += col(hash1(f)) * (smoothstep(rr, rr * .85, d) * .25 + smoothstep(rr * 1.05, rr, d) * .2) * (.5 + spec(hash1(f) * .6)); }
    c += vec3(1.) * (.04 / (r + .02)) * (.4 + bass() * 1.2);
    return tm(c); }`],
  ["h04", "ガラスの破片トンネル", ["#5fd0ff", "#8a4dff"], false, `vec3 scene(vec2 p, vec2 uv){
    float r = length(p), a = atan(p.y, p.x); vec3 c = vec3(0.);
    float z = .25 / (r + .02) + u_t * 1.8; float n = fbm(vec2(a * 3., z * .5));
    c += mix(u_c2, u_c1, n) * pow(n, 2.) * .6 * sat(r * 1.5);
    c += col(.6) * pow(noise(vec2(a * 40., z * .3)), 6.) * sat(r * 2.) * 1.2;
    for (int i = 0; i < 26; i++){ float f = float(i); float t = fract(hash1(f * 3.3) + u_t * (.15 + hash1(f) * .2));
      float ang = hash1(f * 7.7) * TAU; vec2 ctr = vec2(cos(ang), sin(ang)) * t * t * 2.2; float s = (.03 + .12 * hash1(f * 1.9)) * t * 2. + .001;
      vec2 q = (p - ctr) * rot(f + u_t * (hash1(f) - .5) * 2.) / s; float tri = max(abs(q.x) * .866 + q.y * .5, -q.y) - .5;
      c += col(hash1(f * 2.)) * (step(tri, 0.) * .15 + gl(abs(tri) * s, .002) * .9) * t; }
    c *= .7 + bass() * 1.1; c += vec3(1.) * (.05 / (r + .03)) * (.5 + lvl());
    return tm(c); }`],
  ["h05", "光の流体", ["#e7c46a", "#7a3b6e"], true, `vec3 scene(vec2 p, vec2 uv){
    vec2 q = p * 1.2; float t = u_t * .15;
    vec2 w = vec2(fbm(q + vec2(t, 0.)), fbm(q + vec2(0., t) + 3.));
    float n = fbm(q + w * 2. + bass() * .5);
    float fil = pow(1. - abs(fract(n * 8. - u_t * .2) - .5) * 2., 12.) * (.3 + mid() * 1.5);
    vec3 c = col(n) * smoothstep(.3, .9, n) * .5 + col(w.x) * fil;
    c += col(0.) * gl(length(p * vec2(.6, 1.)) - .1 - bass() * .2, .02) * .5;
    return max(tm(c), prevc((uv - .5) * .995 + .5) * .6); }`],
  ["h06", "輝く球と光線", ["#ffb080", "#ff5fa8"], false, `vec3 scene(vec2 p, vec2 uv){
    float r = length(p); vec3 c = mix(u_c2, u_c1, fbm(p * 2. + u_t * .03)) * fbm(p * 3. - u_t * .02) * .25;
    float R = .22 + bass() * .06;
    if (r < R){ vec3 n = vec3(p, sqrt(R * R - r * r)) / R; float g1 = pow(hash(floor((n.xy * rot(u_t * .2)) * 30.)), 20.); c += col(.3) * (.4 + .6 * n.z) + vec3(1.) * g1 * 2.; }
    c += col(.2) * gl(r - R, .01) * 1.5 + vec3(1., .9, .8) * (.06 / (r + .02)) * (.5 + lvl());
    for (int i = 0; i < 60; i++){ float f = float(i); float aa = hash1(f * 1.3) * TAU; vec2 dir = vec2(cos(aa), sin(aa)); float L = R + .2 + spec(hash1(f * 2.) * .8) * .9;
      c += col(hash1(f)) * gl(seg(p, dir * R, dir * L), .0008) * .6; vec2 tp = dir * L; c += col(hash1(f * 5.)) * .00012 / (dot(p - tp, p - tp) + .00008); }
    return tm(c + sparks(p, .05, .6, lvl())); }`],
  ["h07", "重なる花びら", ["#ff6ad5", "#6a8bff"], false, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.); float r = length(p);
    for (int l = 0; l < 5; l++){ float fl = float(l); vec2 q = p * rot(u_t * (.1 + fl * .07) * (mod(fl, 2.) * 2. - 1.)); float a = atan(q.y, q.x); float k = 5. + fl;
      float pet = abs(cos(a * k * .5)) * (.25 + fl * .12) * (.7 + spec(fl / 5. * .7) * .8); float d = r - pet;
      float fill = smoothstep(.01, -.03, d) * smoothstep(0., pet * .9, r); c += col(fl / 5.) * (fill * .18 + gl(d, .003) * .5); }
    c += vec3(1.) * (.03 / (r + .02)) * (.3 + bass());
    return tm(c + sparks(p, .05, .5, lvl())); }`],
  ["h08", "オーロラと星空", ["#3dffa8", "#b04dff"], false, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.); vec2 sg = uv * vec2(u_res.x / u_res.y, 1.) * 80.; float h0 = hash(floor(sg));
    c += vec3(.9) * step(.995, h0) * (.5 + .5 * sin(u_t * 3. + h0 * 20.)) * (.5 + high());
    for (int i = 0; i < 4; i++){ float f = float(i); float y = .15 + f * .08 + (fbm(vec2(p.x * 1.2 + u_t * .08 + f * 3., f)) - .5) * .5 * (.6 + spec(f / 4. * .6));
      float d = p.y - y; float cur = exp(-max(d, 0.) * (3. + f)) * step(0., d) * (.5 + .5 * sin(p.x * 30. + fbm(vec2(p.x * 4., u_t * .3)) * 10.));
      c += col(f / 4.) * (cur * .35 + gl(d, .002) * .4); }
    float m = -.35 + .18 * fbm(vec2(p.x * 2., 1.)); if (p.y < m) c *= .15; c += col(.5) * gl(p.y - m, .002) * .25;
    return tm(c * (.7 + lvl() * .6)); }`],
  ["h09", "ハイパースペース", ["#9fe6ff", "#ff4fd8"], false, `float streaks(vec2 p, float t){ float r = length(p), a = atan(p.y, p.x); float n = 200.; float id = floor((a / TAU + .5) * n); float h = hash1(id);
    float z = fract(h * 7. + t * (.3 + h * .7)); float L = (.03 + z * z * .8) * (.6 + lvl() * .9); float rr = z * 1.8;
    float d = max(abs(fract((a / TAU + .5) * n) - .5) * r * TAU / n, max(rr - L - r, r - rr)); return smoothstep(.004, 0., max(d, 0.)) * z * step(.5, h); }
  vec3 scene(vec2 p, vec2 uv){
    float t = u_t * 1.3;
    vec3 c = vec3(streaks(p, t), streaks(p * 1.01, t), streaks(p * 1.02, t)) * col(.5) * 2. + col(.2) * streaks(p * rot(.5), t * 1.3) * .6;
    float r = length(p); c += mix(u_c1, vec3(1.), .5) * (.05 / (r + .02) + exp(-r * 8.) * .5) * (.5 + lvl()) + u_c2 * max(0., 1. - abs(p.y) * 30.) * exp(-abs(p.x) * 1.5) * .4 * (.4 + bass());
    return tm(c); }`],
  ["h10", "光の糸の球", ["#4dfff0", "#4d7bff"], false, `vec3 wire(vec2 p, float R, float side){ float r = length(p); if (r > R) return vec3(0.); vec3 n = vec3(p, side * sqrt(R * R - r * r)) / R;
    n.xz *= rot(u_t * .4); n.yz *= rot(.4 + sin(u_t * .2) * .3);
    float lat = asin(clamp(n.y, -1., 1.)), lon = atan(n.z, n.x); float v = spec(fract(lon / TAU + .5) * .8);
    float d = min(abs(fract(lat / PI * 12.) - .5), abs(fract(lon / TAU * 24.) - .5));
    return col(fract(lat) * .5 + .5 * v) * (core(d, .06) + .2 * gl(d, .02)) * (side > 0. ? 1. : .35) * (.5 + v); }
  vec3 scene(vec2 p, vec2 uv){ float R = .55 + bass() * .08; vec3 c = wire(p, R, 1.) + wire(p, R, -1.); float r = length(p);
    c += col(.3) * gl(r - R, .006) * .5 + col(0.) * (.04 / (r + .05)) * lvl(); return tm(c + sparks(p, .05, .4, lvl())); }`],
  ["h11", "ネオンの街", ["#ff3ddc", "#3dc8ff"], false, `vec3 scene(vec2 p, vec2 uv){
    float hz = .32; float x = uv.x; float n = 40.; float id = floor(x * n); float h = .06 + spec(fract(id / n * .97 + .01) * .8) * .45 + hash1(id) * .12;
    float y = uv.y; float ry = y < hz ? hz + (hz - y) : y; float b = step(ry, hz + h) * step(hz, ry);
    float win = step(.35, fract(x * n * 3.)) * step(.4, fract((ry - hz) * 60.)) * step(.6, hash(vec2(floor(x * n * 3.), floor((ry - hz) * 60.))));
    vec3 bc = mix(u_bg * .3, col(hash1(id)), .15) * b + col(hash1(id * 2.)) * win * b * (.6 + spec(id / n * .8));
    bc += col(id / n) * (core(ry - (hz + h), .002) * 1.5 + gl(ry - (hz + h), .002) * .4) * step(hz, ry);
    vec3 c = y < hz ? bc * .35 * (1. + sin(y * 400. + u_t * 4.) * .2) : bc;
    c += col(.8) * exp(-abs(y - hz) * 30.) * .25;
    vec2 a = vec2(u_res.x / u_res.y, 1.); c += vec3(1., .95, .85) * smoothstep(.07, .065, length((uv - vec2(.75, .8)) * a)) * .8 * step(hz, y);
    return tm(c); }`],
  ["h12", "銀河の腕", ["#ffd28a", "#7a6bff"], false, `vec3 scene(vec2 p, vec2 uv){
    vec2 q = p * rot(u_t * .05); q.y *= 1.6; float r = length(q), a = atan(q.y, q.x);
    float arm = sin(a * 2. - log(r + .001) * 4. + u_t * .2); float dens = smoothstep(.2, 1., arm) * exp(-r * 1.8);
    float dust = fbm(vec2(a * 2., r * 6.) - u_t * .05);
    vec3 c = mix(u_c2, u_c1, dust) * dens * (.6 + dust) * 1.2;
    vec2 g = q * 25.; vec2 id = floor(g); c += vec3(1., .95, .9) * smoothstep(.12, 0., length(fract(g) - .5 - (hash22(id) - .5) * .6)) * step(.7, hash(id)) * dens * 4. * (.5 + high());
    c += vec3(1., .9, .7) * (.05 / (r + .03)) * (.6 + bass());
    return tm(c + sparks(p * .8, .04, .3, lvl())); }`],
  ["h13", "鼓動のスキャン", ["#40ff9a", "#ff4060"], false, `vec3 scene(vec2 p, vec2 uv){
    vec2 g = abs(fract(p * 5.) - .5); vec3 c = col(0.) * core(min(g.x, g.y), .01) * .08;
    float sc = fract(u_t * .25); float w = wave(uv.x) * .35 * (.5 + lvl()); float d = abs(p.y - w);
    c += col(uv.x) * (core(d, .004) + gl(d, .006)) * exp(-max(sc - uv.x, 0.) * 6.) * step(uv.x, sc) + col(1.) * gl(uv.x - sc, .002) * .6;
    float r = length(p); float t2 = fract(u_t * .5); c += col(.3) * gl(r - t2 * 1.5, .002) * .3 * (1. - t2);
    return tm(c); }`],
  ["h14", "炎のリング", ["#ffb020", "#ff3010"], false, `vec3 scene(vec2 p, vec2 uv){
    float r = length(p), a = atan(p.y, p.x); float R = .45 + bass() * .06;
    float n = fbm(vec2(a * 4. + u_t * .5, r * 5. - u_t * 2.)); float v = spec(abs(a / PI) * .7);
    float fire = exp(-max(r - R, 0.) * (6. - v * 3. - n * 3.)) * smoothstep(R - .05, R, r);
    vec3 c = mix(u_c1, u_c2, sat((r - R) * 3. + n * .3)) * fire * (1.2 + v) + vec3(1.) * gl(r - R, .003);
    return tm(c + sparks(p, .15, .8, lvl())); }`],
  ["h15", "液体金属", ["#7fe8ff", "#ff7ad9"], false, `vec3 scene(vec2 p, vec2 uv){
    float t = u_t * .2; vec2 e = vec2(.01, 0.); vec2 b = p * 2. + t;
    float h = fbm(b); float hx = fbm(b + e.xy) - h, hy = fbm(b + e.yx) - h;
    vec3 n = normalize(vec3(-hx * 6., -hy * 6., .08)); vec3 rf = reflect(vec3(0., 0., -1.), n);
    float env = pow(sat(rf.y * .5 + .5), 3.);
    float fr = pow(1. - sat(n.z), 2.);
    vec3 c = mix(vec3(.01, .012, .02), mix(u_c2, u_c1, env), pow(env, 2.2)) * 1.3 + col(env) * fr * .6 + vec3(1.) * pow(sat(dot(n, normalize(vec3(.5, .6, .6)))), 60.) * (1. + high() * 2.);
    return tm(c * (.35 + sat(h * 1.4) * (.5 + lvl()))); }`],
  ["h16", "光の雨", ["#7fd8ff", "#c07fff"], false, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.);
    for (int l = 0; l < 3; l++){ float fl = float(l); vec2 g = vec2(uv.x * (40. + fl * 30.), uv.y * 2. + u_t * (1.5 + fl * .7)); vec2 id = floor(g); float h = hash(vec2(id.x, fl));
      float y = fract(g.y + h * 7.); c += col(h) * smoothstep(.08, 0., abs(fract(g.x) - .5)) * pow(y, 4.) * step(.5, h) * (1. + spec(h * .8) * 2.) * (.7 + bass()) * (1. - fl * .25); }
    for (int i = 0; i < 8; i++){ float f = float(i); float t = fract(u_t * .5 + hash1(f)); vec2 o = vec2(hash1(f * 3.) * 3. - 1.5, -.7); c += col(hash1(f)) * gl(length((p - o) * vec2(1., 4.)) - t * .4, .003) * (1. - t) * .6; }
    return tm(c + col(.5) * exp(-abs(p.y + .72) * 40.) * .2); }`],
  ["h17", "クリスタル", ["#9fe8ff", "#ff9fe0"], false, `vec2 vor(vec2 x){ vec2 n = floor(x), f = fract(x); float m = 8., m2 = 8.;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){ vec2 g = vec2(float(i), float(j)); vec2 o = hash22(n + g); o = .5 + .4 * sin(u_t * .4 + TAU * o); float d = length(g + o - f); if (d < m){ m2 = m; m = d; } else if (d < m2) m2 = d; }
    return vec2(m, m2); }
  vec3 scene(vec2 p, vec2 uv){
    float a = atan(p.y, p.x), r = length(p); float k = TAU / 6.; a = abs(mod(a + u_t * .05, k) - k * .5); vec2 q = vec2(cos(a), sin(a)) * r;
    vec2 v = vor(q * 4.); float edge = v.y - v.x; float fac = fract(v.x * 3. + r * 2. - u_t * .1);
    vec3 c = col(fac) * (.25 + .6 * pow(1. - v.x, 3.)) * (.5 + spec(fract(r) * .8)) + vec3(1.) * gl(edge, .01) * .35 + col(1. - fac) * gl(edge, .003) * .6;
    return tm(c * smoothstep(1.3, .2, r) + vec3(1.) * (.03 / (r + .03)) * bass()); }`],
  ["h18", "プリズムの光", ["#ffffff", "#ffffff"], false, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.); vec2 o = vec2(-.1, 0.); c += vec3(1.) * gl(seg(p, vec2(-2., .3), o), .002) * .8;
    for (int i = 0; i < 24; i++){ float f = float(i) / 24.; float a = -.25 + f * .5 + sin(u_t * .3) * .05; vec2 d = vec2(cos(a), sin(a)); float v = spec(f * .8);
      c += hue(f * .8) * gl(seg(p, o, o + d * 3.), .0015 + v * .004) * (.3 + v * 1.5); }
    vec2 q = (p - o) * rot(u_t * .1); float tri = max(abs(q.x) * .866 + q.y * .5, -q.y) - .15; c += vec3(.9) * gl(tri, .002) * .6 + vec3(.15) * step(tri, 0.);
    return tm(c + sparks(p, .05, .3, lvl())); }`],
  ["h19", "電脳空間", ["#3dffe0", "#ff3dc8"], false, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.); float hz = .1;
    if (p.y < hz){ float z = .4 / (hz - p.y + .001); vec2 g = vec2(p.x * z, z + u_t * 1.2); vec2 f = abs(fract(g) - .5); float d = min(f.x, f.y) / z;
      c += col(.1) * (core(d, .003) + gl(d, .002)) * exp(-z * .08) * (.5 + spec(fract(g.x * .05) * .8)) * (.7 + bass()); }
    for (int i = 0; i < 10; i++){ float f = float(i); vec2 ctr = vec2(hash1(f) * 3. - 1.5, .3 + hash1(f * 2.) * .5 + sin(u_t * .5 + f) * .05); float s = .05 + .08 * hash1(f * 3.) * (1. + spec(hash1(f) * .7));
      vec2 q = (p - ctr) * rot(u_t * .3 + f); vec2 q2 = q * rot(.785) * 1.2;
      c += col(hash1(f * 5.)) * (gl(abs(max(abs(q.x), abs(q.y)) - s), .0015) + gl(abs(max(abs(q2.x), abs(q2.y)) - s * .7), .001) * .6); }
    for (int i = 0; i < 6; i++){ float f = float(i); c += col(f / 6.) * gl(p.x - (hash1(f * 9.) - .5) * 3., .003) * smoothstep(.9, -.3, p.y) * spec(f / 6. * .7) * .8; }
    return tm(c); }`],
  ["h20", "ブラックホール", ["#ffcf7a", "#ff5a3d"], false, `vec3 scene(vec2 p, vec2 uv){
    float r = length(p), a = atan(p.y, p.x); vec3 c = vec3(0.);
    for (int l = 0; l < 3; l++){ float fl = float(l); float rr = r * (1. + .06 / (r * r + .01)); float aa = a + u_t * (.05 + .25 / (rr * 3. + .4)) * (1. + fl * .3);
      vec2 g = vec2(aa / TAU * (60. + fl * 40.), rr * (14. + fl * 10.)); vec2 id = floor(g); float h = hash(id + fl * 13.);
      c += mix(vec3(.85), col(h), .3) * step(.9, h) * smoothstep(.35, 0., length(fract(g) - .5 - (hash22(id) - .5) * .5)) * (.5 + high()) * (1. - fl * .25); }
    vec2 q = p * rot(.3); float ell = length(q * vec2(1., 3.2)); float disk = smoothstep(.95, .3, ell) * smoothstep(.22, .3, ell);
    float da = atan(q.y * 3.2, q.x); float sw = fbm(vec2(da * 3. - u_t * 1.2, ell * 9.)); float sw2 = fbm(vec2(da * 6. - u_t * 2., ell * 20.));
    c += mix(u_c2, u_c1, sw) * disk * (sw * 1.6 + sw2 * .8) * (.6 + .5 * cos(da)) * (.6 + bass() * .8);
    for (int i = 0; i < 40; i++){ float f = float(i); float o = .3 + hash1(f * 3.1) * .6; float ang = hash1(f * 7.) * TAU + u_t * .35 / pow(o, 1.5);
      vec2 dp = vec2(cos(ang), sin(ang) / 3.2) * o; dp = dp * rot(-.3); c += col(hash1(f)) * .00006 / (dot(p - dp, p - dp) + .00004) * (.5 + lvl()); }
    c += col(.8) * gl(abs(r - .2 - bass() * .015), .003) * 1.3 + col(.9) * gl(abs(length(p * vec2(1., 1.)) - .24), .002) * .4;
    c *= smoothstep(.17, .2, r);
    return tm(c); }`],
  ["h21", "光の羽", ["#ffffff", "#9fb0ff"], false, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.);
    for (int i = 0; i < 30; i++){ float f = float(i); float h = hash1(f * 4.1); vec2 q = p * rot(h * TAU + u_t * .1 * (h - .5));
      float y = sin(q.x * (2. + h * 3.) + u_t * (.5 + h) + f) * (.1 + .3 * h) * (.5 + spec(h * .8)); float d = abs(q.y - y) * (1. + abs(q.x) * .5);
      c += mix(vec3(1.), col(h), .6) * gl(d, .0008 + h * .001) * smoothstep(1.4, 0., abs(q.x)) * .35; }
    return tm(c + vec3(1.) * (.02 / (length(p) + .02)) * bass()); }`],
  ["h22", "二重らせん", ["#3dffb0", "#3d8bff"], false, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.); vec2 q = p * rot(.6);
    for (int i = 0; i < 40; i++){ float f = float(i); float x = -1.6 + f * .08; float ph = x * 3. + u_t * 1.2; float amp = .25 + spec(f / 40. * .8) * .2;
      vec2 a = vec2(x, sin(ph) * amp), b = vec2(x, -sin(ph) * amp); float za = cos(ph);
      c += col(f / 40.) * .00015 / (dot(q - a, q - a) + .0001) * (.6 + .4 * za) + col(1. - f / 40.) * .00015 / (dot(q - b, q - b) + .0001) * (.6 - .4 * za);
      c += col(.5) * gl(seg(q, a, b), .0008) * .25; }
    return tm(c + sparks(p, .04, .3, lvl())); }`],
  ["h23", "光の波の面", ["#3dd6ff", "#c03dff"], false, `vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.);
    for (int i = 0; i < 36; i++){ float f = float(i); float z = 1. + f * .25; float x = p.x * z;
      float yy = -.5 + f * .03 + (sin(x * 1.5 + u_t * .8 + f * .4) * .15 + spec(sat(abs(x) * .1) * .8) * .5) / z;
      c += col(f / 36.) * gl(abs(p.y - yy), .0012) * (1. - f / 40.) * .7; }
    return tm(c); }`],
  ["h24", "星座のつながり", ["#9fd0ff", "#ff9fd8"], false, `vec2 pt(float f){ return vec2(sin(u_t * .13 * (1. + hash1(f)) + f * 3.1) * 1.5, cos(u_t * .11 * (1. + hash1(f * 2.)) + f * 1.7) * .85); }
  vec3 scene(vec2 p, vec2 uv){
    vec3 c = vec3(0.);
    for (int i = 0; i < 22; i++){ float fi = float(i); vec2 a = pt(fi); float v = spec(hash1(fi) * .8);
      c += col(hash1(fi)) * .0003 / (dot(p - a, p - a) + .0002) * (.5 + v * 2.);
      for (int j = 0; j < 22; j++){ if (j <= i) continue; vec2 b = pt(float(j)); float L = length(a - b); if (L > .55) continue;
        c += col(.5) * gl(seg(p, a, b), .0007) * (1. - L / .55) * .5 * (.4 + lvl()); } }
    return tm(c); }`],
];

export const VIZ_GROUPS = [
  ["simple", "シンプル", [["bars", "バー"], ["wave", "波形"], ["circle", "円"], ["bars3d", "立体のバー"], ["sphere", "粒子の球"], ["tunnel", "光のトンネル"], ...SIMPLE.map((x) => [x[0], x[1]])]],
  ["image", "画像ミックス", IMAGE.map((x) => [x[0], x[1]])],
  ["gaming", "ゲーミング", GAMING.map((x) => [x[0], x[1]])],
  ["hq", "ハイクオリティ(重め)", HQ.map((x) => [x[0], x[1]])],
];
const ALL = new Map([...SIMPLE, ...IMAGE, ...GAMING, ...HQ].map((x) => [x[0], { id: x[0], name: x[1], colors: x[2], fb: x[3], code: x[4], image: x[0].startsWith("i") }]));
export const isShaderViz = (id) => ALL.has(id);
export const vizOptions = (cur, Tf = T, esc = (s) => s) => VIZ_GROUPS.map(([, g, items], gi) => `<optgroup label="${esc(Tf(g))}" data-grp="${gi + 1}">${items.map(([k, n]) => `<option value="${k}" ${cur === k ? "selected" : ""}>${esc(Tf(n))}</option>`).join("")}</optgroup>`).join("");

// ---------------------------------------------------------------- pictures of a favorites list for the image mix
const favPics = { id: "", list: [], i: 0, img: null, at: 0, loading: false };
async function nextPic() {
  const c = vizCfg();
  if (!c.fav) return null;
  if (favPics.id !== c.fav) {
    favPics.id = c.fav; favPics.list = []; favPics.i = 0;
    try { const f = (await jget("/viewer/favs")).lists.find((x) => x.id === c.fav); favPics.list = (f?.items || []).filter((p) => /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(p)); } catch { favPics.list = []; }
  }
  if (!favPics.list.length) return null;
  const path = favPics.list[favPics.i++ % favPics.list.length];
  const im = new Image();
  im.src = thumbUrl(path, 1024);
  try { await im.decode(); return im; } catch { return null; }
}

// ---------------------------------------------------------------- the engine
const VERT = "attribute vec2 a_p; varying vec2 v_uv; void main(){ v_uv = a_p * .5 + .5; gl_Position = vec4(a_p, 0., 1.); }";
const COPY = `precision highp float; uniform sampler2D u_tex, u_img; uniform float u_bgOn, u_bgOp, u_bgTint, u_imgA; uniform vec2 u_res, u_imgRes; uniform vec3 u_tint, u_bg; varying vec2 v_uv;
void main(){ vec3 c = texture2D(u_tex, v_uv).rgb;
  if (u_bgOn > .5){ float ra = u_res.x / u_res.y, ri = u_imgRes.x / max(u_imgRes.y, 1.); vec2 s = vec2(1.); if (ra > ri) s.y = ri / ra; else s.x = ra / ri;
    vec3 b = texture2D(u_img, (v_uv - .5) * s + .5).rgb; float l = dot(b, vec3(.299, .587, .114)); if (u_bgTint > .5) b = mix(u_bg, u_tint, l);
    b *= u_bgOp * u_imgA; c = 1. - (1. - c) * (1. - b); }
  gl_FragColor = vec4(c, 1.); }`;
const hex3 = (h) => { const n = parseInt(String(h || "#000000").replace("#", "").slice(0, 6), 16) || 0; return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
function shiftHue([r, g, b], d) {
  const k = Math.cos(d), s = Math.sin(d), w = 1 / 3, sq = Math.sqrt(w);
  const m = [k + (1 - k) * w, w * (1 - k) - sq * s, w * (1 - k) + sq * s];
  return [r * m[0] + g * m[1] + b * m[2], r * m[2] + g * m[0] + b * m[1], r * m[1] + g * m[2] + b * m[0]].map((v) => clamp(v, 0, 1));
}

// draws the kind `id` on `canvas`; getAnalyser() gives the AnalyserNode of the sound used now
export function startShader(canvas, id, getAnalyser) {
  const def = ALL.get(id);
  const gl = canvas.getContext("webgl", { premultipliedAlpha: false, antialias: false, preserveDrawingBuffer: false });
  if (!gl || !def) { toast("このパソコンでは WebGL が使えないため、この種類を表示できません", "error"); return () => { }; }
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = (fs) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
  let P, C;
  try { P = prog(HEAD + def.code + "\n" + MAIN); C = prog(COPY); } catch (e) { console.error(`[viewer] visualizer ${id}`, e); toast(`${T("ビジュアライザーを表示できませんでした")}: ${id}`, "error"); return () => { }; }
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const tex = (w, h) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); return t; };
  const audioTex = tex(), imgTex = tex();
  gl.bindTexture(gl.TEXTURE_2D, imgTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  const N = 256, audio = new Uint8Array(N * 2), fbs = [];
  let W = 0, H = 0, raf = 0, stop = false, beat = 0, avgBass = 0, imgRes = [1, 1], hasImg = 0, imgA = 0, nextAt = 0, tt = 0, lastMs = 0;
  const lv = [0, 0, 0, 0];
  const U = (n) => gl.getUniformLocation(P, n);
  const resize = () => {
    const dpr = Math.min(2, devicePixelRatio || 1), w = Math.max(2, Math.floor(canvas.clientWidth * dpr)), h = Math.max(2, Math.floor(canvas.clientHeight * dpr));
    if (w === W && h === H) return;
    W = canvas.width = w; H = canvas.height = h;
    for (const f of fbs) { gl.deleteTexture(f.t); gl.deleteFramebuffer(f.f); }
    fbs.length = 0;
    for (let i = 0; i < 2; i++) { const t = tex(W, H), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); fbs.push({ t, f }); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };
  const loadPic = async () => {
    const im = await nextPic();
    if (stop || !im) return;
    gl.bindTexture(gl.TEXTURE_2D, imgTex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    imgRes = [im.naturalWidth, im.naturalHeight]; hasImg = 1; imgA = 0;
  };
  let cur = 0;
  const frame = (ms) => {
    if (stop) return;
    raf = requestAnimationFrame(frame);
    resize();
    const c = vizCfg(), an = getAnalyser();
    // the sound: 256 bands on a log scale and 256 points of the waveform
    if (an) {
      const fr = new Uint8Array(an.frequencyBinCount), wv = new Uint8Array(an.fftSize);
      an.getByteFrequencyData(fr); an.getByteTimeDomainData(wv);
      const use = Math.floor(fr.length * 0.75);
      for (let i = 0; i < N; i++) { const a = Math.floor(Math.pow(i / N, 2) * use), b = Math.max(a + 1, Math.floor(Math.pow((i + 1) / N, 2) * use)); let m = 0; for (let k = a; k < b; k++) m = Math.max(m, fr[k]); audio[i] = clamp(m * c.gain, 0, 255); }
      for (let i = 0; i < N; i++) audio[N + i] = clamp(128 + (wv[Math.floor((i / N) * wv.length)] - 128) * c.gain, 0, 255);
    } else audio.fill(0, 0, N), audio.fill(128, N);
    const band = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += audio[i]; return s / ((b - a) * 255); };
    const now = [band(0, 24), band(24, 120), band(120, 256)]; now.push((now[0] + now[1] + now[2]) / 3);
    for (let i = 0; i < 4; i++) lv[i] += (now[i] - lv[i]) * (now[i] > lv[i] ? 0.5 : 0.12);
    avgBass += (now[0] - avgBass) * 0.02;
    if (now[0] > avgBass * 1.35 && now[0] > 0.25 && beat < 0.3) beat = 1;
    beat = Math.max(0, beat - 0.035);
    if ((def.image || c.bgOn) && ms >= nextAt) { nextAt = ms + Math.max(3, +c.imgSec || 12) * 1000; loadPic(); }
    // the time runs at the chosen speed; the movement follows the sound as strongly as chosen
    const dt = lastMs ? Math.min(0.1, (ms - lastMs) / 1000) : 0; lastMs = ms; tt += dt * clamp(+c.speed || 1, 0.05, 3);
    const mo = clamp(+c.motion, 0, 2);
    imgA = Math.min(1, imgA + 0.03);
    gl.bindTexture(gl.TEXTURE_2D, audioTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, N, 2, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, audio);
    // colors: the colors of the kind, or the user's own; they can turn slowly
    let c1 = hex3(c.own || !def.colors ? c.c1 : def.colors[0]), c2 = hex3(c.own || !def.colors ? c.c2 : def.colors[1]);
    if (c.cycle) { const d = ms * 0.0002; c1 = shiftHue(c1, d); c2 = shiftHue(c2, d); }
    const nxt = 1 - cur;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbs[nxt].f); gl.viewport(0, 0, W, H);
    gl.useProgram(P);
    const loc = gl.getAttribLocation(P, "a_p"); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, audioTex); gl.uniform1i(U("u_audio"), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fbs[cur].t); gl.uniform1i(U("u_prev"), 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, imgTex); gl.uniform1i(U("u_img"), 2);
    gl.uniform2f(U("u_res"), W, H); gl.uniform2f(U("u_imgRes"), imgRes[0], imgRes[1]);
    gl.uniform1f(U("u_t"), tt); gl.uniform1f(U("u_beat"), Math.min(1, beat * mo)); gl.uniform1f(U("u_glow"), clamp(+c.glow || 1, 0.2, 3));
    gl.uniform1f(U("u_hasImg"), hasImg); gl.uniform1f(U("u_imgA"), imgA); gl.uniform4f(U("u_lv"), Math.min(1.5, lv[0] * mo), Math.min(1.5, lv[1] * mo), Math.min(1.5, lv[2] * mo), Math.min(1.5, lv[3] * mo));
    gl.uniform3fv(U("u_c1"), c1); gl.uniform3fv(U("u_c2"), c2); gl.uniform3fv(U("u_bg"), hex3(c.bg)); gl.uniform3fv(U("u_tint"), hex3(c.tint));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    gl.useProgram(C);
    const lc = gl.getAttribLocation(C, "a_p"); gl.enableVertexAttribArray(lc); gl.vertexAttribPointer(lc, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fbs[nxt].t); gl.uniform1i(gl.getUniformLocation(C, "u_tex"), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, imgTex); gl.uniform1i(gl.getUniformLocation(C, "u_img"), 1);
    const CU = (n) => gl.getUniformLocation(C, n);
    gl.uniform1f(CU("u_bgOn"), c.bgOn && !def.image && hasImg ? 1 : 0); gl.uniform1f(CU("u_bgOp"), clamp(+c.bgOp, 0, 1)); gl.uniform1f(CU("u_bgTint"), c.bgTint ? 1 : 0);
    gl.uniform1f(CU("u_imgA"), imgA); gl.uniform2f(CU("u_res"), W, H); gl.uniform2f(CU("u_imgRes"), imgRes[0], imgRes[1]);
    gl.uniform3fv(CU("u_tint"), hex3(c.tint)); gl.uniform3fv(CU("u_bg"), hex3(c.bg));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    cur = nxt;
  };
  raf = requestAnimationFrame(frame);
  return () => { stop = true; cancelAnimationFrame(raf); gl.getExtension("WEBGL_lose_context")?.loseContext(); };
}
export const SHADER_IDS = [...ALL.keys()];
