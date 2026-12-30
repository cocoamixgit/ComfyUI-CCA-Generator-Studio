// 花の髪飾り: 花びら 5 枚の花(形は cca_3d_flower.js)。a.c2 しべの色
export default ({ onHead, flowerObj }) => ["flower_hair", "head", "花の髪飾り", "head", "#ff8fb1", (k, d, m, a) => onHead(k, d, flowerObj(k, d.hb * 0.19, m, { c2: a?.c2 }), a?.az ?? 70, a?.el ?? 30, a?.rr || (a?.az != null ? 1.17 : 1.05))];
