// The 36 background effects of the slideshow and the clock: 18 that move or color the picture (WebGL shaders)
// and 18 drawn over it (a 2D canvas). Each has its own settings; "p" lists them as [key, label, min, max, step, default].

const R = (k, n, a, b, s, d) => ({ k, n, type: "range", min: a, max: b, step: s, def: d });
const C = (k, n, d) => ({ k, n, type: "color", def: d });

// ---------------------------------------------------------------- effects on the picture (fragment shaders)
// fx(uv) gets the picture with scene(uv); uv starts at the top left. u_p[0..5] are the range settings in order, u_c the color.
export const POST = [
  { id: "blur", name: "ゆっくりぼかし", p: [R("s", "ぼかしの強さ", 0, 30, 1, 10), R("per", "1 回の長さ(秒)", 2, 60, 1, 16)],
    glsl: `vec4 fx(vec2 uv){ float r=u_p[0]*(0.5-0.5*cos(6.2831*u_t/max(u_p[1],0.1))); vec2 px=r/u_res; vec4 s=vec4(0.); float w=0.;
      for(int i=0;i<32;i++){ float a=float(i)*2.39996; float d=sqrt(float(i)/32.); float k=1.-d*0.6; s+=scene(uv+vec2(cos(a),sin(a))*d*px)*k; w+=k; } return s/w; }` },
  { id: "water", name: "水面のゆらぎ(下半分に映る)", p: [R("h", "水面の高さ", 0.3, 0.85, 0.01, 0.6), R("a", "波の強さ", 0, 0.05, 0.001, 0.012), R("f", "波の細かさ", 5, 80, 1, 30), R("sp", "速さ", 0, 5, 0.1, 1.2), R("dk", "映り込みの暗さ", 0, 0.8, 0.01, 0.3)],
    glsl: `vec4 fx(vec2 uv){ float h=u_p[0]; if(uv.y<h) return scene(uv); float d=uv.y-h;
      float w=sin(d*u_p[2]*(1.+d*4.)-u_t*u_p[3]*3.)*u_p[1]*(0.3+d*3.)+sin(uv.x*u_p[2]*0.7+u_t*u_p[3]*2.)*u_p[1]*0.5;
      vec4 c=scene(vec2(uv.x+w*0.6, h-d+w)); c.rgb=mix(c.rgb,c.rgb*vec3(0.75,0.86,0.96),0.45); c.rgb*=1.-u_p[4]*(0.5+d);
      return mix(scene(uv),c,smoothstep(0.,0.008,d)); }` },
  { id: "ripple", name: "全体の波打ち", p: [R("a", "揺れの強さ", 0, 0.03, 0.001, 0.006), R("f", "波の細かさ", 2, 40, 1, 10), R("sp", "速さ", 0, 5, 0.1, 1)],
    glsl: `vec4 fx(vec2 uv){ vec2 o=vec2(sin(uv.y*u_p[1]+u_t*u_p[2]*2.),cos(uv.x*u_p[1]*0.8+u_t*u_p[2]*1.7))*u_p[0]; return scene(uv+o); }` },
  { id: "kenburns", name: "ゆっくりズーム", p: [R("z", "寄る大きさ", 1, 1.6, 0.01, 1.2), R("per", "1 回の長さ(秒)", 5, 120, 1, 30), R("pan", "左右・上下の動き", 0, 1, 0.05, 0.5)],
    glsl: `vec4 fx(vec2 uv){ float T=u_t/max(u_p[1],0.1); float k=0.5-0.5*cos(6.2831*T); float z=mix(1.,u_p[0],k);
      vec2 c=vec2(0.5)+vec2(cos(T*2.1),sin(T*1.3))*u_p[2]*(z-1.)/(2.*z); return scene((uv-0.5)/z+c); }` },
  { id: "kaleido", name: "万華鏡", p: [R("n", "分ける数", 3, 12, 1, 6), R("sp", "回る速さ", 0, 1, 0.01, 0.1), R("z", "大きさ", 0.5, 2, 0.05, 1)],
    glsl: `vec4 fx(vec2 uv){ float as=u_res.x/u_res.y; vec2 p=(uv-0.5)*vec2(as,1.); float r=length(p)*u_p[2]; float a=atan(p.y,p.x)+u_t*u_p[1];
      float seg=6.2831/max(u_p[0],1.); a=mod(a,seg); a=abs(a-seg*0.5); vec2 q=vec2(cos(a),sin(a))*r; q.x/=as; return scene(q+0.5); }` },
  { id: "hue", name: "色の移り変わり", p: [R("sp", "速さ(度/秒)", 1, 60, 1, 10), R("sat", "あざやかさ", 0.5, 2, 0.05, 1.1)],
    glsl: `vec3 hueRot(vec3 c,float a){ mat3 toY=mat3(0.299,0.596,0.211,0.587,-0.274,-0.523,0.114,-0.322,0.312); mat3 toR=mat3(1.,1.,1.,0.956,-0.272,-1.106,0.621,-0.647,1.703);
      vec3 y=toY*c; float h=atan(y.z,y.y)+a; float ch=length(y.yz); y.y=ch*cos(h); y.z=ch*sin(h); return toR*y; }
      vec4 fx(vec2 uv){ vec4 c=scene(uv); c.rgb=hueRot(c.rgb,radians(u_t*u_p[0])); float l=dot(c.rgb,vec3(.299,.587,.114)); c.rgb=mix(vec3(l),c.rgb,u_p[1]); return c; }` },
  { id: "vignette", name: "周りを暗く(ゆっくり変わる)", p: [R("s", "暗さ", 0, 1, 0.01, 0.6), R("r", "明るい所の広さ", 0.2, 1, 0.01, 0.6), R("sp", "変わる速さ", 0, 2, 0.05, 0.3)],
    glsl: `vec4 fx(vec2 uv){ vec4 c=scene(uv); vec2 p=(uv-0.5)*vec2(u_res.x/u_res.y,1.); float s=u_p[1]*(1.+0.12*sin(u_t*u_p[2]*3.));
      c.rgb*=mix(1.-u_p[0],1.,smoothstep(s,s*0.35,length(p))); return c; }` },
  { id: "pixel", name: "モザイクの粗さが変わる", p: [R("s", "いちばん粗いとき(ピクセル)", 2, 64, 1, 24), R("per", "1 回の長さ(秒)", 2, 60, 1, 12)],
    glsl: `vec4 fx(vec2 uv){ float k=0.5-0.5*cos(6.2831*u_t/max(u_p[1],0.1)); float s=max(1.,u_p[0]*k); vec2 b=s/u_res; return scene((floor(uv/b)+0.5)*b); }` },
  { id: "haze", name: "陽炎", p: [R("a", "揺れの強さ", 0, 0.02, 0.0005, 0.006), R("sp", "速さ", 0, 4, 0.1, 1.5), R("area", "揺れる範囲(下から)", 0, 1, 0.05, 0.5)],
    glsl: `vec4 fx(vec2 uv){ float m=smoothstep(1.-u_p[2]-0.1,1.,uv.y); vec2 o=vec2(fbm(vec2(uv.x*8.,uv.y*14.-u_t*u_p[1]*2.))-0.5,fbm(vec2(uv.x*9.+3.,uv.y*12.-u_t*u_p[1]*1.6))-0.5)*u_p[0]*2.*m; return scene(uv+o); }` },
  { id: "gray", name: "白黒とカラーの行き来", p: [R("per", "1 回の長さ(秒)", 4, 120, 1, 20), R("d", "白黒の濃さ", 0, 1, 0.05, 1)],
    glsl: `vec4 fx(vec2 uv){ vec4 c=scene(uv); float k=smoothstep(0.2,0.8,0.5-0.5*cos(6.2831*u_t/max(u_p[0],0.1)))*u_p[1]; float l=dot(c.rgb,vec3(.299,.587,.114)); c.rgb=mix(c.rgb,vec3(l),k); return c; }` },
  { id: "oldfilm", name: "古い映画", p: [R("sep", "セピアの濃さ", 0, 1, 0.05, 0.8), R("gr", "ざらつき", 0, 0.4, 0.01, 0.15), R("fl", "ちらつき", 0, 0.3, 0.01, 0.08), R("sc", "傷", 0, 1, 0.05, 0.5), R("vg", "周りの暗さ", 0, 1, 0.05, 0.5)],
    glsl: `vec4 fx(vec2 uv){ vec4 c=scene(uv); float l=dot(c.rgb,vec3(.299,.587,.114)); c.rgb=mix(c.rgb,vec3(l)*vec3(1.07,0.86,0.62),u_p[0]);
      float fr=floor(u_t*18.); c.rgb+=(hash(uv*u_res*0.5+fr)-0.5)*u_p[1]; c.rgb*=1.-u_p[2]*hash(vec2(fr,1.7));
      if(hash(vec2(fr,9.2))<u_p[3]*0.6){ float d=abs(uv.x-hash(vec2(fr,3.1))); c.rgb=mix(c.rgb,vec3(0.9),smoothstep(0.0015,0.,d)*0.6); }
      vec2 p=uv-0.5; c.rgb*=1.-u_p[4]*dot(p,p)*2.; return c; }` },
  { id: "crt", name: "ブラウン管", p: [R("ln", "走査線の濃さ", 0, 1, 0.05, 0.35), R("cv", "画面の丸み", 0, 0.3, 0.01, 0.08), R("rgb", "色のにじみ(ピクセル)", 0, 4, 0.1, 1), R("fl", "ちらつき", 0, 0.2, 0.01, 0.03)],
    glsl: `vec4 fx(vec2 uv){ vec2 q=uv-0.5; q*=1.+u_p[1]*dot(q,q)*4.; vec2 w=q+0.5; if(w.x<0.||w.x>1.||w.y<0.||w.y>1.) return vec4(0.,0.,0.,1.);
      float sh=u_p[2]/u_res.x; vec4 c=vec4(scene(w+vec2(sh,0.)).r,scene(w).g,scene(w-vec2(sh,0.)).b,1.);
      c.rgb*=1.-u_p[0]*0.5*(1.+sin(w.y*u_res.y*3.1416)); c.rgb*=1.-u_p[3]*hash(vec2(floor(u_t*30.),0.)); return c; }` },
  { id: "fisheye", name: "ふくらんだりしぼんだり", p: [R("s", "強さ", 0, 1, 0.01, 0.35), R("sp", "速さ", 0, 2, 0.05, 0.3)],
    glsl: `vec4 fx(vec2 uv){ float as=u_res.x/u_res.y; vec2 p=(uv-0.5)*vec2(as,1.); float r=length(p); float k=u_p[0]*(0.5+0.5*sin(u_t*u_p[1]*3.));
      vec2 q=p*(1.-k*0.5*smoothstep(0.8,0.,r)); q.x/=as; return scene(q+0.5); }` },
  { id: "swirl", name: "渦", p: [R("s", "ねじれの強さ", 0, 6, 0.1, 2), R("r", "渦の大きさ", 0.1, 1, 0.01, 0.5), R("sp", "速さ", 0, 2, 0.05, 0.3)],
    glsl: `vec4 fx(vec2 uv){ float as=u_res.x/u_res.y; vec2 p=(uv-0.5)*vec2(as,1.); float a=u_p[0]*sin(u_t*u_p[2]*2.)*smoothstep(u_p[1],0.,length(p));
      float s=sin(a),c=cos(a); p=vec2(c*p.x-s*p.y,s*p.x+c*p.y); p.x/=as; return scene(p+0.5); }` },
  { id: "drops", name: "水面に落ちるしずくの波紋", p: [R("rate", "しずくの数(1 秒あたり)", 0.1, 3, 0.1, 0.6), R("a", "波の強さ", 0, 0.04, 0.001, 0.015), R("sp", "広がる速さ", 0.1, 1, 0.01, 0.35), R("life", "消えるまで(秒)", 1, 6, 0.1, 3)],
    glsl: `vec4 fx(vec2 uv){ vec2 o=vec2(0.); vec2 as=vec2(u_res.x/u_res.y,1.);
      for(int i=0;i<8;i++){ vec3 d=u_drops[i]; float age=u_t-d.z; if(age<0.||age>u_p[3]) continue; vec2 v=(uv-d.xy)*as; float r=length(v); float fr=age*u_p[2];
        float w=sin((r-fr)*60.)*exp(-abs(r-fr)*18.)*(1.-age/u_p[3]); o+=normalize(v+1e-5)*w*u_p[1]; } return scene(uv+o/as); }` },
  { id: "chroma", name: "色のずれ", p: [R("a", "ずれの大きさ(ピクセル)", 0, 10, 0.1, 3), R("sp", "速さ", 0, 3, 0.05, 0.8)],
    glsl: `vec4 fx(vec2 uv){ vec2 d=vec2(cos(u_t*u_p[1]),sin(u_t*u_p[1]*1.3))*u_p[0]/u_res; return vec4(scene(uv+d).r,scene(uv).g,scene(uv-d).b,1.); }` },
  { id: "daycycle", name: "朝・昼・夕方・夜の色", p: [R("per", "1 日の長さ(秒)", 10, 600, 5, 60), R("s", "色の強さ", 0, 1, 0.05, 0.6)],
    glsl: `vec4 fx(vec2 uv){ vec4 c=scene(uv); float ph=fract(u_t/max(u_p[0],0.1))*4.; vec3 t0=vec3(1.05,0.92,0.9),t1=vec3(1.),t2=vec3(1.15,0.85,0.6),t3=vec3(0.45,0.55,0.85);
      vec3 t=ph<1.?mix(t0,t1,ph):ph<2.?mix(t1,t2,ph-1.):ph<3.?mix(t2,t3,ph-2.):mix(t3,t0,ph-3.); c.rgb=mix(c.rgb,c.rgb*t,u_p[1]); return c; }` },
  { id: "clouds", name: "雲の影が流れる", p: [R("s", "影の濃さ", 0, 0.8, 0.01, 0.4), R("sz", "雲の大きさ", 0.5, 6, 0.1, 2), R("sp", "流れる速さ", 0, 1, 0.01, 0.08), R("cov", "雲の量", 0, 1, 0.05, 0.5)],
    glsl: `vec4 fx(vec2 uv){ vec4 c=scene(uv); vec2 p=uv*vec2(u_res.x/u_res.y,1.)*u_p[1]+vec2(u_t*u_p[2],u_t*u_p[2]*0.3); float n=fbm(p);
      c.rgb*=1.-smoothstep(1.-u_p[3]-0.15,1.-u_p[3]+0.15,n)*u_p[0]; return c; }` },
];

// ---------------------------------------------------------------- effects drawn over the picture (2D canvas)
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
function hexA(hex, a) {
  const h = String(hex || "#ffffff").replace("#", "");
  const n = parseInt(h.length === 3 ? [...h].map((c) => c + c).join("") : h.slice(0, 6), 16) || 0xffffff;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function keepCount(arr, n, make) { while (arr.length < n) arr.push(make(true)); if (arr.length > n) arr.length = n; }
function darken(g, W, H, a) { if (a > 0) { g.fillStyle = `rgba(0,0,0,${a})`; g.fillRect(0, 0, W, H); } }
function falling(g, s, P, W, H, dt, t, shape, opt = {}) {
  keepCount(s.ps, Math.round(P.n), (init) => ({ x: rnd(-0.1, 1.1) * W, y: init ? rnd(-0.1, 1) * H : -rnd(0.02, 0.2) * H, r: rnd(0.4, 1) * P.size,
    ph: rnd(0, 6.28), rot: rnd(0, 6.28), vr: rnd(-2, 2), c: opt.colors ? pick(opt.colors) : null }));
  for (const p of s.ps) {
    p.y += P.sp * (0.5 + p.r / Math.max(1, P.size)) * dt;
    p.x += ((P.wind || 0) + Math.sin(t * 1.3 + p.ph) * (opt.sway ?? 12)) * dt;
    p.rot += p.vr * dt;
    if (p.y > H + 30) { p.y = -30; p.x = rnd(-0.1, 1.1) * W; }
    if (p.x > W + 40) p.x -= W + 80; else if (p.x < -40) p.x += W + 80;
    shape(g, p, t);
  }
}

export const OVER = [
  { id: "snow", name: "雪", p: [R("n", "量", 10, 800, 10, 220), R("size", "粒の大きさ", 1, 8, 0.5, 3), R("sp", "落ちる速さ", 10, 200, 5, 50), R("wind", "風", -100, 100, 5, 15), C("c", "色", "#ffffff")],
    draw(g, s, P, W, H, dt, t) { g.fillStyle = hexA(P.c, 0.9); falling(g, s, P, W, H, dt, t, (g2, p) => { g2.beginPath(); g2.arc(p.x, p.y, p.r, 0, 6.283); g2.fill(); }); } },
  { id: "snowglobe", name: "スノードーム", p: [R("r", "ドームの大きさ", 0.3, 0.95, 0.01, 0.75), R("n", "雪の量", 50, 800, 10, 300), R("sw", "舞い上がる強さ", 0, 3, 0.05, 1), R("dk", "外側の暗さ", 0, 1, 0.05, 0.7), C("c", "台の色", "#5a3a22")],
    draw(g, s, P, W, H, dt, t) {
      const R0 = Math.min(W, H) * P.r / 2, cx = W / 2, cy = H / 2 - R0 * 0.08;
      g.save(); g.fillStyle = `rgba(0,0,0,${P.dk})`; g.beginPath(); g.rect(0, 0, W, H); g.arc(cx, cy, R0, 0, 6.283, true); g.fill("evenodd"); g.restore();
      keepCount(s.ps, Math.round(P.n), () => { const a = rnd(0, 6.283), r = Math.sqrt(Math.random()) * R0; return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, vx: 0, vy: 0, r: rnd(1, 3.2) }; });
      const shake = Math.max(0, Math.sin(t * 0.25)) ** 3 * P.sw;
      g.save(); g.beginPath(); g.arc(cx, cy, R0, 0, 6.283); g.clip(); g.fillStyle = "rgba(255,255,255,.92)";
      for (const p of s.ps) {
        const dx = p.x - cx, dy = p.y - cy;
        p.vx += (-dy * shake * 2.2 / R0 * 60 + rnd(-1, 1) * 20 * shake) * dt;
        p.vy += (dx * shake * 2.2 / R0 * 60 - shake * 30 + 22) * dt;
        p.vx *= 1 - 1.6 * dt; p.vy *= 1 - 1.6 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        const d = Math.hypot(p.x - cx, p.y - cy);
        if (d > R0 - p.r) { const k = (R0 - p.r) / d; p.x = cx + (p.x - cx) * k; p.y = cy + (p.y - cy) * k; p.vx *= -0.2; p.vy *= -0.2; }
        g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.283); g.fill();
      }
      g.restore();
      const hl = g.createRadialGradient(cx - R0 * 0.35, cy - R0 * 0.45, R0 * 0.05, cx - R0 * 0.2, cy - R0 * 0.3, R0 * 1.05);
      hl.addColorStop(0, "rgba(255,255,255,.35)"); hl.addColorStop(0.35, "rgba(255,255,255,.06)"); hl.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = hl; g.beginPath(); g.arc(cx, cy, R0, 0, 6.283); g.fill();
      g.strokeStyle = "rgba(255,255,255,.45)"; g.lineWidth = Math.max(2, R0 * 0.012); g.stroke();
      const bw = R0 * 1.25, bh = R0 * 0.32, by = cy + R0 * 0.9;
      g.fillStyle = P.c; g.beginPath(); g.moveTo(cx - bw * 0.42, by); g.lineTo(cx + bw * 0.42, by); g.lineTo(cx + bw * 0.5, by + bh); g.lineTo(cx - bw * 0.5, by + bh); g.closePath(); g.fill();
      g.fillStyle = "rgba(255,255,255,.12)"; g.fillRect(cx - bw * 0.42, by, bw * 0.84, bh * 0.18);
    } },
  { id: "rain", name: "雨", p: [R("n", "量", 50, 1500, 10, 450), R("ang", "傾き(度)", -30, 30, 1, 10), R("sp", "速さ", 300, 2000, 20, 900), R("len", "長さ", 5, 60, 1, 22), R("dk", "空の暗さ", 0, 0.6, 0.01, 0.2), C("c", "色", "#b8c4d6")],
    draw(g, s, P, W, H, dt) {
      darken(g, W, H, P.dk);
      const a = (P.ang * Math.PI) / 180, dx = Math.sin(a), dy = Math.cos(a);
      keepCount(s.ps, Math.round(P.n), (init) => ({ x: rnd(-0.2, 1.1) * W, y: init ? rnd(0, 1) * H : rnd(-0.2, 0) * H, k: rnd(0.6, 1) }));
      g.strokeStyle = hexA(P.c, 0.55); g.lineWidth = 1.2; g.beginPath();
      for (const p of s.ps) {
        p.x += dx * P.sp * p.k * dt; p.y += dy * P.sp * p.k * dt;
        if (p.y > H) { p.y = rnd(-0.2, 0) * H; p.x = rnd(-0.2, 1.1) * W; }
        g.moveTo(p.x, p.y); g.lineTo(p.x - dx * P.len * p.k, p.y - dy * P.len * p.k);
      }
      g.stroke();
    } },
  { id: "bubbles", name: "泡", p: [R("n", "量", 5, 200, 1, 40), R("size", "大きさ", 4, 60, 1, 18), R("sp", "上がる速さ", 10, 150, 1, 40), R("wb", "揺れ", 0, 40, 1, 12), C("c", "色", "#cfeeff")],
    draw(g, s, P, W, H, dt, t) {
      keepCount(s.ps, Math.round(P.n), (init) => ({ x: rnd(0, 1) * W, y: init ? rnd(0, 1.1) * H : H + rnd(10, 80), r: rnd(0.35, 1) * P.size, ph: rnd(0, 6.28) }));
      for (const p of s.ps) {
        p.y -= P.sp * (0.6 + p.r / P.size * 0.6) * dt; p.x += Math.sin(t * 2 + p.ph) * P.wb * dt;
        if (p.y < -p.r * 2) { p.y = H + p.r * 2; p.x = rnd(0, 1) * W; }
        const gr = g.createRadialGradient(p.x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.1, p.x, p.y, p.r);
        gr.addColorStop(0, "rgba(255,255,255,.55)"); gr.addColorStop(0.7, hexA(P.c, 0.08)); gr.addColorStop(1, hexA(P.c, 0.35));
        g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.283); g.fill();
        g.strokeStyle = hexA(P.c, 0.5); g.lineWidth = 1; g.stroke();
      }
    } },
  { id: "stars", name: "星空(写真を暗くする)", p: [R("dk", "写真の暗さ", 0, 0.95, 0.01, 0.7), R("n", "星の数", 50, 1500, 10, 500), R("tw", "またたきの速さ", 0, 3, 0.05, 1), R("size", "星の大きさ", 0.5, 3, 0.1, 1.2), C("c", "星の色", "#ffffff")],
    draw(g, s, P, W, H, dt, t) {
      darken(g, W, H, P.dk);
      keepCount(s.ps, Math.round(P.n), () => ({ x: Math.random(), y: Math.random(), r: rnd(0.3, 1) * P.size, ph: rnd(0, 6.28), f: rnd(0.5, 2) }));
      for (const p of s.ps) {
        const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * P.tw * p.f + p.ph));
        g.fillStyle = hexA(P.c, a); g.beginPath(); g.arc(p.x * W, p.y * H, p.r, 0, 6.283); g.fill();
        if (p.r > P.size * 0.85) { g.fillStyle = hexA(P.c, a * 0.15); g.beginPath(); g.arc(p.x * W, p.y * H, p.r * 4, 0, 6.283); g.fill(); }
      }
    } },
  { id: "shooting", name: "流れ星", p: [R("fr", "1 分あたりの数", 1, 60, 1, 12), R("len", "尾の長さ", 50, 600, 10, 220), R("sp", "速さ", 300, 2000, 20, 900), R("dk", "写真の暗さ", 0, 0.9, 0.01, 0.5)],
    draw(g, s, P, W, H, dt) {
      darken(g, W, H, P.dk);
      s.st ||= Array.from({ length: 160 }, () => ({ x: Math.random(), y: Math.random() * 0.8, r: rnd(0.4, 1.3) }));
      g.fillStyle = "rgba(255,255,255,.7)";
      for (const p of s.st) { g.beginPath(); g.arc(p.x * W, p.y * H, p.r, 0, 6.283); g.fill(); }
      if (Math.random() < (P.fr / 60) * dt) s.ps.push({ x: rnd(0.2, 1.1) * W, y: rnd(-0.05, 0.4) * H, life: 0 });
      s.ps = s.ps.filter((p) => p.life < 1.4);
      for (const p of s.ps) {
        p.life += dt; p.x -= P.sp * 0.8 * dt; p.y += P.sp * 0.45 * dt;
        const a = Math.max(0, 1 - p.life / 1.4), tx = p.x + P.len * 0.87, ty = p.y - P.len * 0.5;
        const gr = g.createLinearGradient(p.x, p.y, tx, ty); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, "rgba(255,255,255,0)");
        g.strokeStyle = gr; g.lineWidth = 2; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(tx, ty); g.stroke();
      }
    } },
  { id: "fireflies", name: "ホタル", p: [R("n", "数", 5, 150, 1, 40), R("size", "大きさ", 1, 8, 0.5, 3), R("sp", "動く速さ", 5, 80, 1, 20), R("dk", "写真の暗さ", 0, 0.8, 0.01, 0.35), C("c", "光の色", "#e8ff7a")],
    draw(g, s, P, W, H, dt, t) {
      darken(g, W, H, P.dk);
      keepCount(s.ps, Math.round(P.n), () => ({ x: rnd(0, 1) * W, y: rnd(0.3, 1) * H, a: rnd(0, 6.28), ph: rnd(0, 6.28), f: rnd(0.4, 1.2) }));
      g.save(); g.globalCompositeOperation = "lighter";
      for (const p of s.ps) {
        p.a += rnd(-1.5, 1.5) * dt; p.x += Math.cos(p.a) * P.sp * dt; p.y += Math.sin(p.a) * P.sp * dt;
        if (p.x < 0 || p.x > W) p.a = Math.PI - p.a; if (p.y < 0 || p.y > H) p.a = -p.a;
        const b = Math.max(0, Math.sin(t * p.f * 2 + p.ph));
        const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, P.size * 5);
        gr.addColorStop(0, hexA(P.c, b)); gr.addColorStop(0.25, hexA(P.c, b * 0.4)); gr.addColorStop(1, hexA(P.c, 0));
        g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, P.size * 5, 0, 6.283); g.fill();
      }
      g.restore();
    } },
  { id: "petals", name: "桜の花びら", p: [R("n", "量", 10, 300, 5, 80), R("size", "大きさ", 4, 24, 1, 10), R("sp", "落ちる速さ", 20, 150, 5, 45), R("wind", "風", -100, 100, 5, 30), C("c", "色", "#ffc4d6")],
    draw(g, s, P, W, H, dt, t) {
      g.fillStyle = hexA(P.c, 0.9);
      falling(g, s, P, W, H, dt, t, (g2, p) => {
        g2.save(); g2.translate(p.x, p.y); g2.rotate(p.rot); g2.scale(Math.cos(t * 2 + p.ph), 1);
        g2.beginPath(); g2.moveTo(0, -p.r); g2.quadraticCurveTo(p.r * 0.9, -p.r * 0.2, 0, p.r); g2.quadraticCurveTo(-p.r * 0.9, -p.r * 0.2, 0, -p.r); g2.fill(); g2.restore();
      }, { sway: 25 });
    } },
  { id: "leaves", name: "落ち葉", p: [R("n", "量", 5, 150, 1, 40), R("size", "大きさ", 8, 40, 1, 18), R("sp", "落ちる速さ", 20, 150, 5, 50), R("wind", "風", -100, 100, 5, 40)],
    draw(g, s, P, W, H, dt, t) {
      falling(g, s, P, W, H, dt, t, (g2, p) => {
        g2.save(); g2.translate(p.x, p.y); g2.rotate(p.rot); g2.scale(1, Math.cos(t * 1.6 + p.ph));
        g2.fillStyle = p.c; g2.beginPath(); g2.moveTo(0, -p.r); g2.bezierCurveTo(p.r * 0.8, -p.r * 0.5, p.r * 0.6, p.r * 0.6, 0, p.r); g2.bezierCurveTo(-p.r * 0.6, p.r * 0.6, -p.r * 0.8, -p.r * 0.5, 0, -p.r); g2.fill();
        g2.strokeStyle = "rgba(60,30,10,.5)"; g2.lineWidth = 1; g2.beginPath(); g2.moveTo(0, -p.r); g2.lineTo(0, p.r * 1.2); g2.stroke(); g2.restore();
      }, { sway: 30, colors: ["#d9622b", "#e8a23a", "#b8401f", "#c98b2e", "#8a5a2b"] });
    } },
  { id: "confetti", name: "紙吹雪", p: [R("n", "量", 20, 500, 10, 150), R("size", "大きさ", 3, 14, 0.5, 7), R("sp", "落ちる速さ", 30, 250, 5, 90), R("wind", "風", -100, 100, 5, 0)],
    draw(g, s, P, W, H, dt, t) {
      falling(g, s, P, W, H, dt, t, (g2, p) => {
        g2.save(); g2.translate(p.x, p.y); g2.rotate(p.rot); g2.scale(Math.cos(t * 4 + p.ph), 1); g2.fillStyle = p.c; g2.fillRect(-p.r / 2, -p.r * 0.3, p.r, p.r * 0.6); g2.restore();
      }, { sway: 20, colors: ["#ff5a5f", "#ffd23f", "#3ec1d3", "#7bd389", "#a57fe8", "#ff8fd8"] });
    } },
  { id: "dust", name: "光の中のほこり", p: [R("n", "量", 20, 400, 5, 120), R("size", "粒の大きさ", 0.5, 4, 0.1, 1.5), R("sp", "動く速さ", 2, 40, 1, 8), R("beam", "光の帯の明るさ", 0, 0.6, 0.01, 0.25)],
    draw(g, s, P, W, H, dt, t) {
      if (P.beam > 0) {
        g.save(); g.globalCompositeOperation = "screen";
        const gr = g.createLinearGradient(W * 0.2, 0, W * 0.6, H); gr.addColorStop(0, `rgba(255,240,210,${P.beam})`); gr.addColorStop(1, "rgba(255,240,210,0)");
        g.fillStyle = gr; g.beginPath(); g.moveTo(W * 0.15, 0); g.lineTo(W * 0.45, 0); g.lineTo(W * 0.85, H); g.lineTo(W * 0.35, H); g.closePath(); g.fill(); g.restore();
      }
      keepCount(s.ps, Math.round(P.n), () => ({ x: rnd(0, 1) * W, y: rnd(0, 1) * H, vx: 0, vy: 0, r: rnd(0.4, 1) * P.size, ph: rnd(0, 6.28) }));
      for (const p of s.ps) {
        p.vx += rnd(-1, 1) * P.sp * dt * 4; p.vy += rnd(-1, 1) * P.sp * dt * 4; p.vx *= 0.97; p.vy *= 0.97;
        p.x = (p.x + p.vx * dt + W) % W; p.y = (p.y + p.vy * dt + H) % H;
        const a = 0.25 + 0.6 * (0.5 + 0.5 * Math.sin(t + p.ph));
        g.fillStyle = `rgba(255,248,230,${a})`; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.283); g.fill();
      }
    } },
  { id: "fog", name: "霧", p: [R("d", "濃さ", 0, 1, 0.01, 0.5), R("sp", "流れる速さ", 5, 80, 1, 20), R("h", "霧の高さ", 0.2, 1, 0.01, 0.6), C("c", "色", "#dde3ea")],
    draw(g, s, P, W, H, dt) {
      keepCount(s.ps, 18, () => ({ x: rnd(-0.3, 1.3) * W, y: rnd(1 - P.h, 1.05) * H, r: rnd(0.2, 0.45) * Math.max(W, H), k: rnd(0.5, 1.2) }));
      for (const p of s.ps) {
        p.x += P.sp * p.k * dt; if (p.x - p.r > W) { p.x = -p.r; p.y = rnd(1 - P.h, 1.05) * H; }
        const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        gr.addColorStop(0, hexA(P.c, P.d * 0.35)); gr.addColorStop(1, hexA(P.c, 0));
        g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.283); g.fill();
      }
      const gr = g.createLinearGradient(0, H * (1 - P.h), 0, H); gr.addColorStop(0, hexA(P.c, 0)); gr.addColorStop(1, hexA(P.c, P.d * 0.45));
      g.fillStyle = gr; g.fillRect(0, H * (1 - P.h), W, H * P.h);
    } },
  { id: "aurora", name: "オーロラ", p: [R("s", "明るさ", 0, 1, 0.01, 0.7), R("sp", "揺れる速さ", 0, 2, 0.05, 0.4), R("dk", "写真の暗さ", 0, 0.9, 0.01, 0.55), C("c1", "色 1", "#3dffb0"), C("c2", "色 2", "#7a5cff")],
    draw(g, s, P, W, H, dt, t) {
      darken(g, W, H, P.dk);
      g.save(); g.globalCompositeOperation = "lighter";
      for (let band = 0; band < 3; band++) {
        const col = band % 2 ? P.c2 : P.c1, base = H * (0.18 + band * 0.08), step = Math.max(3, W / 220);
        for (let x = 0; x < W; x += step) {
          const u = x / W, y = base + Math.sin(u * 5 + t * P.sp + band) * H * 0.05 + Math.sin(u * 13 - t * P.sp * 1.6 + band * 2) * H * 0.02;
          const h = H * (0.18 + 0.1 * Math.sin(u * 7 + t * P.sp * 0.7 + band)), a = P.s * 0.22 * (0.5 + 0.5 * Math.sin(u * 9 + t * P.sp * 1.3 + band * 3));
          const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, hexA(col, 0)); gr.addColorStop(0.3, hexA(col, a)); gr.addColorStop(1, hexA(col, 0));
          g.fillStyle = gr; g.fillRect(x, y, step + 1, h);
        }
      }
      g.restore();
    } },
  { id: "bokeh", name: "光の粒(ぼけ)", p: [R("n", "数", 5, 120, 1, 30), R("size", "大きさ", 10, 120, 1, 50), R("sp", "動く速さ", 2, 40, 1, 10), C("c", "色", "#ffd9a0")],
    draw(g, s, P, W, H, dt, t) {
      keepCount(s.ps, Math.round(P.n), () => ({ x: rnd(0, 1) * W, y: rnd(0, 1) * H, r: rnd(0.4, 1) * P.size, vx: rnd(-1, 1), vy: rnd(-1, 1), ph: rnd(0, 6.28) }));
      g.save(); g.globalCompositeOperation = "lighter";
      for (const p of s.ps) {
        p.x = (p.x + p.vx * P.sp * dt + W) % W; p.y = (p.y + p.vy * P.sp * dt + H) % H;
        const a = 0.08 + 0.12 * (0.5 + 0.5 * Math.sin(t * 0.7 + p.ph));
        const gr = g.createRadialGradient(p.x, p.y, p.r * 0.6, p.x, p.y, p.r);
        gr.addColorStop(0, hexA(P.c, a)); gr.addColorStop(0.9, hexA(P.c, a * 1.3)); gr.addColorStop(1, hexA(P.c, 0));
        g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.283); g.fill();
      }
      g.restore();
    } },
  { id: "lightning", name: "稲妻", p: [R("fr", "1 分あたりの数", 1, 30, 1, 6), R("b", "光の強さ", 0, 1, 0.05, 0.8), R("dk", "空の暗さ", 0, 0.9, 0.01, 0.45)],
    draw(g, s, P, W, H, dt) {
      darken(g, W, H, P.dk);
      if (!s.bolt && Math.random() < (P.fr / 60) * dt) {
        const pts = []; let x = rnd(0.15, 0.85) * W, y = 0;
        while (y < H * rnd(0.5, 0.9)) { pts.push([x, y]); x += rnd(-0.04, 0.04) * W; y += rnd(0.02, 0.06) * H; }
        s.bolt = { pts, life: 0 };
      }
      if (s.bolt) {
        const b = s.bolt; b.life += dt;
        const a = Math.max(0, 1 - b.life / 0.5) * (b.life < 0.08 || (b.life > 0.15 && b.life < 0.22) ? 1 : 0.4);
        g.fillStyle = `rgba(220,230,255,${a * P.b * 0.55})`; g.fillRect(0, 0, W, H);
        g.strokeStyle = `rgba(240,245,255,${a})`; g.lineWidth = 2.5; g.shadowColor = "rgba(180,200,255,1)"; g.shadowBlur = 18;
        g.beginPath(); b.pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.stroke(); g.shadowBlur = 0;
        if (b.life > 0.5) s.bolt = null;
      }
    } },
  { id: "fireworks", name: "花火", p: [R("fr", "1 秒あたりの数", 0.1, 3, 0.1, 0.7), R("size", "開く大きさ", 50, 400, 10, 160), R("dk", "写真の暗さ", 0, 0.9, 0.01, 0.5)],
    draw(g, s, P, W, H, dt) {
      darken(g, W, H, P.dk);
      s.rk ||= [];
      if (Math.random() < P.fr * dt) s.rk.push({ x: rnd(0.15, 0.85) * W, y: H, ty: rnd(0.15, 0.45) * H, c: pick(["#ff5a5f", "#ffd23f", "#3ec1d3", "#7bd389", "#ff8fd8", "#ffffff"]) });
      g.save(); g.globalCompositeOperation = "lighter";
      s.rk = s.rk.filter((r) => {
        r.y -= 520 * dt;
        g.fillStyle = "rgba(255,230,180,.9)"; g.fillRect(r.x - 1, r.y, 2, 8);
        if (r.y > r.ty) return true;
        for (let i = 0; i < 70; i++) { const a = rnd(0, 6.283), v = rnd(0.3, 1) * P.size; s.ps.push({ x: r.x, y: r.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, c: r.c }); }
        return false;
      });
      s.ps = s.ps.filter((p) => p.life < 1.8);
      for (const p of s.ps) {
        p.life += dt; p.vx *= 1 - 1.2 * dt; p.vy = p.vy * (1 - 1.2 * dt) + 60 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        g.fillStyle = hexA(p.c, Math.max(0, 1 - p.life / 1.8)); g.beginPath(); g.arc(p.x, p.y, 1.8, 0, 6.283); g.fill();
      }
      g.restore();
    } },
  { id: "steam", name: "湯気・けむり", p: [R("n", "量", 5, 80, 1, 25), R("sp", "上がる速さ", 5, 80, 1, 25), R("size", "大きさ", 20, 200, 5, 80), R("op", "濃さ", 0, 1, 0.01, 0.25), C("c", "色", "#ffffff")],
    draw(g, s, P, W, H, dt) {
      keepCount(s.ps, Math.round(P.n), (init) => ({ x: rnd(0.1, 0.9) * W, y: init ? rnd(0.3, 1) * H : H + P.size, r: rnd(0.4, 0.8) * P.size, life: init ? rnd(0, 1) : 0, vx: rnd(-8, 8) }));
      for (const p of s.ps) {
        p.y -= P.sp * dt; p.x += p.vx * dt; p.r += P.size * 0.15 * dt; p.life += dt * P.sp / Math.max(1, H) * 1.6;
        if (p.life > 1 || p.y < -p.r) { p.y = H + P.size * 0.5; p.x = rnd(0.1, 0.9) * W; p.r = rnd(0.4, 0.8) * P.size; p.life = 0; }
        const a = P.op * Math.sin(Math.min(1, p.life) * Math.PI);
        const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r); gr.addColorStop(0, hexA(P.c, a)); gr.addColorStop(1, hexA(P.c, 0));
        g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.283); g.fill();
      }
    } },
  { id: "lightleak", name: "光もれ", p: [R("s", "強さ", 0, 1, 0.01, 0.5), R("sp", "動く速さ", 0, 1, 0.01, 0.15), C("c", "色", "#ff9a4a")],
    draw(g, s, P, W, H, dt, t) {
      g.save(); g.globalCompositeOperation = "screen";
      for (let i = 0; i < 3; i++) {
        const u = t * P.sp * (0.6 + i * 0.3) + i * 2.1;
        const x = W * (0.5 + 0.6 * Math.cos(u)), y = H * (0.5 + 0.6 * Math.sin(u * 0.8 + i)), r = Math.max(W, H) * (0.35 + 0.1 * i);
        const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, hexA(P.c, P.s * 0.55)); gr.addColorStop(1, hexA(P.c, 0));
        g.fillStyle = gr; g.fillRect(0, 0, W, H);
      }
      g.restore();
    } },
];

export function defaults(def) { return Object.fromEntries(def.p.map((x) => [x.k, x.def])); }

// ---------------------------------------------------------------- the switching effects between two pictures (in the shader below)
export const TRANS = [
  ["fade", "フェード"], ["pushL", "左へ押し出す"], ["pushR", "右へ押し出す"], ["pushU", "上へ押し出す"], ["pushD", "下へ押し出す"],
  ["zoomIn", "ズームイン"], ["zoomOut", "ズームアウト"], ["wipeX", "横にぬぐう"], ["wipeY", "縦にぬぐう"], ["circle", "円で広がる"],
  ["blur", "ぼかして切り替え"], ["pixel", "モザイクで切り替え"], ["dissolve", "ランダムに溶ける"], ["rotate", "回して切り替え"], ["diamond", "ひし形に広がる"], ["curtain", "中央から開く"],
];

export const GLSL_COMMON = `precision highp float;
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y); }
float fbm(vec2 p){ float v=0.,a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.03; a*=.5; } return v; }
`;

export const TRANS_FRAG = `${GLSL_COMMON}
uniform sampler2D u_a, u_b; uniform vec2 u_sa, u_sb, u_res; uniform float u_prog, u_ha, u_hb; uniform int u_type, u_fit; uniform vec3 u_bg;
varying vec2 v_uv;
vec4 pic(sampler2D t, vec2 sz, vec2 uv, float has){
  if(has<0.5) return vec4(u_bg,1.);
  float ra=u_res.x/u_res.y, ri=sz.x/max(sz.y,1.); vec2 s=vec2(1.);
  if(u_fit==0){ if(ra>ri) s.x=ra/ri; else s.y=ri/ra; } else { if(ra>ri) s.y=ri/ra; else s.x=ra/ri; }
  vec2 q=(uv-0.5)*s+0.5;
  if(q.x<0.||q.x>1.||q.y<0.||q.y>1.) return vec4(u_bg,1.);
  return texture2D(t,q);
}
vec4 A(vec2 uv){ return pic(u_a,u_sa,uv,u_ha); }
vec4 B(vec2 uv){ return pic(u_b,u_sb,uv,u_hb); }
vec4 blurA(vec2 uv, float r){ vec4 s=vec4(0.); for(int i=0;i<12;i++){ float a=float(i)*2.39996; float d=sqrt(float(i)/12.); s+=A(uv+vec2(cos(a),sin(a))*d*r/u_res); } return s/12.; }
vec4 blurB(vec2 uv, float r){ vec4 s=vec4(0.); for(int i=0;i<12;i++){ float a=float(i)*2.39996; float d=sqrt(float(i)/12.); s+=B(uv+vec2(cos(a),sin(a))*d*r/u_res); } return s/12.; }
void main(){
  vec2 uv=v_uv; float p=clamp(u_prog,0.,1.); float as=u_res.x/u_res.y; vec4 c;
  if(u_type==1) c = uv.x<1.-p ? A(uv+vec2(p,0.)) : B(uv-vec2(1.-p,0.));
  else if(u_type==2) c = uv.x>p ? A(uv-vec2(p,0.)) : B(uv+vec2(1.-p,0.));
  else if(u_type==3) c = uv.y<1.-p ? A(uv+vec2(0.,p)) : B(uv-vec2(0.,1.-p));
  else if(u_type==4) c = uv.y>p ? A(uv-vec2(0.,p)) : B(uv+vec2(0.,1.-p));
  else if(u_type==5) c = mix(A((uv-0.5)/(1.+p*0.6)+0.5), B(uv), smoothstep(0.,1.,p));
  else if(u_type==6) c = mix(A(uv), B((uv-0.5)/(1.6-0.6*p)+0.5), smoothstep(0.,1.,p));
  else if(u_type==7) c = mix(A(uv), B(uv), smoothstep(0.,1.,(p*1.1-uv.x)/0.1));
  else if(u_type==8) c = mix(A(uv), B(uv), smoothstep(0.,1.,(p*1.1-uv.y)/0.1));
  else if(u_type==9){ float d=length((uv-0.5)*vec2(as,1.)); float m=length(vec2(as,1.)*0.5); c = mix(A(uv), B(uv), smoothstep(0.,1.,(p*(m+0.06)-d)/0.06)); }
  else if(u_type==10){ float r=sin(p*3.1416)*18.; c = mix(blurA(uv,r), blurB(uv,r), smoothstep(0.2,0.8,p)); }
  else if(u_type==11){ float bs=max(1.,sin(p*3.1416)*48.); vec2 b=bs/u_res; vec2 q=(floor(uv/b)+0.5)*b; c = mix(A(q), B(q), smoothstep(0.35,0.65,p)); }
  else if(u_type==12){ float n=hash(floor(uv*u_res/4.)); c = mix(A(uv), B(uv), smoothstep(n-0.08,n+0.08,p*1.16-0.08)); }
  else if(u_type==13){ float a=p*1.5708; vec2 q=(uv-0.5)*vec2(as,1.); q=mat2(cos(a),-sin(a),sin(a),cos(a))*q*(1.+p); q.x/=as; c = mix(A(q+0.5), B(uv), smoothstep(0.,1.,p)); }
  else if(u_type==14){ float d=abs(uv.x-0.5)*as+abs(uv.y-0.5); float m=as*0.5+0.5; c = mix(A(uv), B(uv), smoothstep(0.,1.,(p*(m+0.05)-d)/0.05)); }
  else if(u_type==15){ float d=abs(uv.x-0.5)*2.; c = mix(A(uv), B(uv), smoothstep(0.,1.,(p*1.08-d)/0.08)); }
  else c = mix(A(uv), B(uv), p);
  gl_FragColor = vec4(c.rgb,1.);
}`;

export function postFrag(glsl) {
  return `${GLSL_COMMON}
uniform sampler2D u_scene; uniform vec2 u_res; uniform float u_t; uniform float u_p[6]; uniform vec3 u_c; uniform vec3 u_drops[8];
varying vec2 v_uv;
vec4 scene(vec2 uv){ return texture2D(u_scene, vec2(clamp(uv.x,0.,1.), 1.-clamp(uv.y,0.,1.))); }
${glsl || "vec4 fx(vec2 uv){ return scene(uv); }"}
void main(){ gl_FragColor = vec4(fx(v_uv).rgb, 1.); }`;
}
