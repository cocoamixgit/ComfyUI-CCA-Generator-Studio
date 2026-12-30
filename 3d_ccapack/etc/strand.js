export default (H) => {
  const { litHair, sheetOn, sheetCenter, strandShape, emOff, strandTex, clamp, strandTexColor, sprApply } = H;
  return ["strand", "drawn", "毛束", "head", "#3b2a24", (k, d, m, a) => { const T = k.THREE, P = (sheetOn(a) ? sheetCenter(T, a.lines) : a.pts || []).map((q) => new T.Vector3(...q)); if (P.length < 2) return null;
    const { g, cv, n } = strandShape(T, a), pa = g.attributes.position, tv = g.userData.tv;
    // 揺れ: VRM の揺れ物の骨(スプリングボーン)を毛束に通し、人物の揺れ物と一緒に動かす
    const nb = tv ? 6 : Math.max(2, Math.min(8, Math.ceil(P.length / 3))), bones = [], gr = new T.Group();
    for (let j = 0; j < nb; j++) { const b = new T.Bone(), q = cv.getPointAt(j / (nb - 1)); if (j) { const pq = cv.getPointAt((j - 1) / (nb - 1)); b.position.copy(q).sub(pq); bones[j - 1].add(b); } else { b.position.copy(q); gr.add(b); } bones.push(b); }
    const si = new Uint16Array(pa.count * 4), sw = new Float32Array(pa.count * 4);
    for (let i = 0; i < pa.count; i++) { const t = tv ? tv[i] : g.userData.tt ? g.userData.tt[i] : Math.min(1, Math.floor(i / (g.userData.rv || 7)) / n), f = t * (nb - 1), j0 = Math.min(nb - 2, Math.floor(f)), w = f - j0; si[i * 4] = j0; si[i * 4 + 1] = j0 + 1; sw[i * 4] = 1 - w; sw[i * 4 + 1] = w; }
    g.setAttribute("skinIndex", new T.Uint16BufferAttribute(si, 4)); g.setAttribute("skinWeight", new T.Float32BufferAttribute(sw, 4));
    bones.forEach((b, j) => { b.name = `strand_${Math.random().toString(36).slice(2, 8)}_${j}`; b.userData.sb = j; }); gr.userData.strand = true; if (a.pg) { gr.userData.pg = a.pg; gr.userData.sk = a.sk; }
    const me = new T.SkinnedMesh(g, m); gr.add(me); gr.updateMatrixWorld(true); me.bind(new T.Skeleton(bones)); me.frustumCulled = false;
    let done = false;
    me.onBeforeRender = () => {
      if (done) return; done = true; let r = gr; while (r.parent && !r.userData.dj) r = r.parent; const M = r.userData.vm;
      // 髪の模様: 表示中の髪の材質(色・アニメ塗り)を借り、透明でない髪の絵の点をサンプルして指定色が確実に発色するようにする
      let hm = null, hmFallback = null;
      r.traverse((x) => {
        if (!x.isMesh || x === me || x.userData.part !== "hair") return;
        if (!hmFallback) hmFallback = x;
        if (!hm && x.visible) hm = x;
      });
      if (!hm && M?.hairX?.C2?.meshes) hm = M.hairX.C2.meshes.find((x) => x.isMesh && x.visible) || M.hairX.C2.meshes[0] || null;
      hm ||= hmFallback;
      const mt = hm && [].concat(hm.material).find((x) => x && !x.isOutline), uv = hm?.geometry.attributes.uv;
      if (mt && uv) {
        let su = 0.5, sv = 0.5, avgL = 0.78;
        const tx = mt.uniforms?.map?.value || mt.map;
        if (tx?.image) {
          try {
            const im = tx.image, iw = im.width || im.naturalWidth || 0, ih = im.height || im.naturalHeight || 0;
            if (iw > 0 && ih > 0) {
              const cv = document.createElement("canvas"); cv.width = Math.min(128, iw); cv.height = Math.min(128, ih);
              const cx = cv.getContext("2d"); cx.drawImage(im, 0, 0, cv.width, cv.height);
              const id = cx.getImageData(0, 0, cv.width, cv.height).data;
              let best = null;
              for (let i = 0; i < uv.count; i += Math.max(1, Math.floor(uv.count / 120))) {
                const u = ((uv.getX(i) % 1) + 1) % 1, v = ((uv.getY(i) % 1) + 1) % 1;
                const px = Math.min(cv.width - 1, Math.floor(u * cv.width)), py = Math.min(cv.height - 1, Math.floor((tx.flipY ? 1 - v : v) * cv.height));
                const k = (py * cv.width + px) * 4;
                if (id[k + 3] > 220) {
                  const lum = (0.2126 * id[k] + 0.7152 * id[k + 1] + 0.0722 * id[k + 2]) / 255;
                  if (lum > 0.15) { best = { u, v, lum }; break; }
                  if (!best) best = { u, v, lum: Math.max(0.35, lum) };
                }
              }
              if (best) { su = best.u; sv = best.v; avgL = best.lum; }
            }
          } catch {}
        }
        // 自前の絵の位置(ひし形・三角形の毛束)で色を指定しているときは、毛の筋の模様を貼るので、絵の位置を書き換えない
        const own = !!(a.c && g.userData.own);
        if (!own) { const gu = g.attributes.uv; for (let i = 0; i < gu.count; i++) gu.setXY(i, su, sv); gu.needsUpdate = true; }
        const c = mt.clone();
        // 借りた材質が後ろ髪(半透明・深度を書かない)でも、毛束は不透明で深度を書く(書かないと顔の後ろに消える)
        c.alphaTest = 0; c.transparent = false; c.depthWrite = true; c.depthTest = true; if (own) c.side = T.FrontSide;
        if (c.uniforms?.ccaGrad) c.uniforms.ccaGrad.value = 0;
        if (c.uniforms?.ccaZOn) c.uniforms.ccaZOn.value.set(0, 0, 0, 0);
        if (c.uniforms?.ccaPaintOn) c.uniforms.ccaPaintOn.value = 0;
        if (a.c) {
          if (c.uniforms?.ccaTint) {
            c.uniforms.ccaOn.value = 1;
            c.uniforms.ccaTint.value.set(a.c);
            c.uniforms.ccaAvg.value = avgL;
            // 毛束は指定の色をそのまま出す(借りた髪の材質の「白っぽい所は色を変えない」設定を切る。切らないと、明るい面が白いまま残る)
            if (c.uniforms.ccaSat) c.uniforms.ccaSat.value = 0;
            emOff(c, true);
            if (c.color) c.color.set(1, 1, 1);
          } else if (c.color) {
            c.color.set(a.c);
          }
        }
        c.uniformsNeedUpdate = true; c.needsUpdate = true;
        me.material = c;
        // 色: 借りた模様に後から色を乗せるのではなく、材質そのものの明るい面の色と影の色を、指定の髪の色にする(どの画面・設定でも指定どおりに出る)
        if (a.c) {
          const tx = own ? strandTex(T) : null;
          for (const sl of ["map", "shadeMultiplyTexture"]) { if (sl in c) c[sl] = tx; if (c.uniforms?.[sl]) c.uniforms[sl].value = tx; }
          if (c.uniforms?.ccaOn) c.uniforms.ccaOn.value = 0;
          // 模様を貼るときは、模様の平均の暗さの分だけ色を明るくして、指定の色(元の髪の平均の色)と同じ明るさに見せる。
          //  影の色は、借りた髪の材質の「明るい色と影の色の比」を使う
          const base = new T.Color(a.c), lum = (x) => 0.2126 * x.r + 0.7152 * x.g + 0.0722 * x.b;
          // 影の比は 0.4〜0.8 に収める(1 に近いと影が出ず、色がのっぺり飛ぶ)。影の色は少し青みに寄せる(白や明るい髪でも影の色が灰色に濁らない)
          const sr = mt.color && mt.shadeColorFactor ? clamp(lum(mt.shadeColorFactor) / Math.max(1e-3, lum(mt.color)), 0.4, 0.8) : 0.6;
          // 明るくする分は、どの色の成分も 1 を超えない所まで(白い髪が真っ白に飛ばないように)
          if (tx) { const mx = Math.max(base.r, base.g, base.b, 1e-3), k = Math.min(1 / Math.max(0.3, tx.userData.mean || 1), 0.96 / mx); base.setRGB(base.r * k, base.g * k, base.b * k); }
          if (c.color) c.color.copy(base);
          if (c.shadeColorFactor) c.shadeColorFactor.setRGB(base.r * sr * 0.92, base.g * sr * 0.96, Math.min(1, base.b * sr * 1.08));
          // ハイライト: 明るい所の模様に色とハイライトを焼き込み、材質の色は白にする(影の所は白黒の模様 × 影の色のまま)
          // ハイライト・毛先の色: 明るい所の模様に色を焼き込み、材質の色は白にする(影の所は白黒の模様 × 影の色のまま)
          const lk = a.lk || null;
          if (tx) { const hx = strandTexColor(T, base, a.hl?.c ? a.hl : null, lk); if ("map" in c) c.map = hx; if (c.uniforms?.map) c.uniforms.map.value = hx; if (c.color) c.color.setRGB(1, 1, 1); litHair(T, c, M?.C?.fx, a.hl?.c ? strandTexColor(T, base, null, lk) : null); }
          // つや: 毛束のふちに、つやと同じ色の光(リムライト)を足す
          if (tx && lk && c.parametricRimColorFactor) { const gl = clamp(+(lk.gl ?? 0.5), 0, 1); { const rc = new T.Color(a.hl?.c || a.c); c.parametricRimColorFactor.copy(rc).multiplyScalar(gl * 0.3); } if ("parametricRimFresnelPowerFactor" in c) c.parametricRimFresnelPowerFactor = 4; if ("parametricRimLiftFactor" in c) c.parametricRimLiftFactor = 0; if ("rimLightingMixFactor" in c) c.rimLightingMixFactor = 1; }
          // 目にかかる束(a.vl): 毛先の側を透かす
          if (a.vl && c.map?.image) { const im = c.map.image, cv = document.createElement("canvas"); cv.width = im.width; cv.height = im.height; const x = cv.getContext("2d"), up = c.map.flipY; x.drawImage(im, 0, 0); x.globalCompositeOperation = "destination-out"; const gr = x.createLinearGradient(0, up ? cv.height : 0, 0, up ? 0 : cv.height); gr.addColorStop(0.5, "rgba(0,0,0,0)"); gr.addColorStop(0.68, "rgba(0,0,0,0.42)"); gr.addColorStop(1, "rgba(0,0,0,0.55)"); x.fillStyle = gr; x.fillRect(0, 0, cv.width, cv.height); const t2 = c.map.clone(); t2.source = new T.Source(cv); t2.needsUpdate = true; c.map = t2; if (c.uniforms?.map) c.uniforms.map.value = t2; c.transparent = true; c.depthWrite = false; me.renderOrder = 60; }
          // 前髪(a.nr): 借りた材質のつやの模様で、ふちに白い線が出ないようにする
          if (tx) c.matcapFactor?.setRGB(0, 0, 0); if (a.nr) for (const n of ["matcapFactor", "parametricRimColorFactor"]) c[n]?.setRGB(0, 0, 0);
          // 色が元の髪の色(髪を新しく作ったときの色)のままなら、元の髪の材質の影の色をそのまま使う(元の髪と同じ影の色にする)
          const hp0 = M?.T?.parts?.find((p) => p.cat === "hair");
          if (tx && hp0?.avg && String(hp0.avg).toLowerCase() === String(a.c).toLowerCase() && c.shadeColorFactor && mt.shadeColorFactor) c.shadeColorFactor.copy(mt.shadeColorFactor);
          // 書き出し用の値: 影の色(影の模様は白黒の模様を別に書き出すので、画面と同じ影の色のまま)・つや
          if (tx && c.shadeColorFactor) { const sc = c.shadeColorFactor; c.userData.ccaExp = { shade: [sc.r, sc.g, sc.b].map((x) => +Math.min(1, x).toFixed(4)), gl: lk ? clamp(+(lk.gl ?? 0.5), 0, 1) : null }; }
          c.needsUpdate = true;
        }
      }
      const J = H.LD.VRMSpringBoneJoint;
      if (M && J) { const mgr = M.spMgr || { deleteJoint() {}, addJoint() {} };
        // 付け直しで外れた前の毛束の骨は、揺れの計算から外す
        for (const j of [...(M.strandJ ||= [])]) { let q = j.bone; while (q && q !== r) q = q.parent; if (!q) { mgr.deleteJoint?.(j); M.strandJ.splice(M.strandJ.indexOf(j), 1); } }
        r.updateMatrixWorld(true);
        for (let j = 0; j < nb; j++) { const jt = new J(bones[j], bones[j + 1] || null, { hitRadius: +a.w || 0.008, stiffness: 1, gravityPower: 0, gravityDir: new T.Vector3(0, -1, 0), dragForce: 0.4 }, []); jt.setInitState?.(); mgr.addJoint(jt); M.strandJ.push(jt); } if (M.spec?.spr?.strand) sprApply(M, M.spec);
        M.springStamp = null;
      }
    };
    return gr; }];
};
