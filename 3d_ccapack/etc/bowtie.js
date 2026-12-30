export default ({ bowShape }) => ["bowtie", "neck", "蝶ネクタイ", "chest", "#1d1d1d", (k, d, m) => { const b = bowShape(k, m, d.neR * 0.7); b.position.set(0, d.chest * 0.98, d.chD * 0.85); return b; }];
