"""声の高さ(ピッチ)と声のトーン(フォルマント)を、別々に変える。長さは変えない。

ピッチ: 山(倍音)ごとに、まわりの成分をまとめて動かし、位相をつなぐ方法
  J. Laroche, M. Dolson, "New phase-vocoder techniques for pitch-shifting, harmonizing and other exotic effects" (WASPAA 1999)
フォルマント: 倍音の山をつないだ「声の形」を測り、形だけを動かす。形の測り方(山から一定の割合で下げてつなぐ)は
  Signalsmith Stretch (Copyright (c) 2022 Geraint Luff / Signalsmith Audio Ltd., MIT License) を参考にした
web/cca_voice.js と同じ計算(プレビューと書き出しで同じ音になる)。片方を直したら、もう片方も直す。

Signalsmith Stretch (MIT License)
Copyright (c) 2022 Geraint Luff / Signalsmith Audio Ltd.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
"""
import numpy as np

SIZE, HOP, FFT = 3072, 768, 8192
BINS = FFT // 2 + 1


def _window():
    return 0.5 - 0.5 * np.cos(2 * np.pi * (np.arange(SIZE) + 0.5) / SIZE)


def _envelope(p, rate, state):
    """p: パワー(BINS) → 声の形(パワー)"""
    # おおよその声の高さ(70〜500Hz)
    ac = np.fft.irfft(p)[:FFT // 2]
    lo, hi = int(rate / 500), int(rate / 70)
    i = lo + int(np.argmax(ac[lo:hi]))
    if ac[0] > 0 and ac[i] > 0.3 * ac[0]:
        state["f0"] += (rate / i - state["f0"]) * 0.3
    slope = np.log1p(2.0 / (state["f0"] * FFT / rate))  # 1 本ぶん離れるごとに下げる割合(対数)
    e, ramp = np.log(p + 1e-12), np.arange(BINS) * slope
    e = np.maximum(np.maximum.accumulate(e + ramp) - ramp, np.maximum.accumulate((e - ramp)[::-1])[::-1] + ramp)
    e = np.minimum(np.minimum.accumulate(e - ramp) + ramp, np.minimum.accumulate((e + ramp)[::-1])[::-1] - ramp)
    return e


def shift_voice(arr, rate, pitch=0.0, formant=0.0, keep=True):
    """arr: (ch, n) float。pitch / formant: 半音。keep: 高さを変えても、声の形は元のまま"""
    n = arr.shape[1]
    r, f = 2.0 ** (pitch / 12.0), 2.0 ** (formant / 12.0)
    if n == 0 or (abs(pitch) < 0.01 and abs(formant) < 0.01):
        return arr
    if not keep:
        f *= r
    ch, win, half = arr.shape[0], _window(), SIZE // 2
    frames = (n + HOP - 1) // HOP + 5
    x = np.zeros((ch, half + frames * HOP + SIZE), np.float64)
    x[:, half:half + n] = arr
    out = np.zeros_like(x)
    bins = np.arange(BINS, dtype=np.float64)
    rot, prev, state, before = np.zeros(BINS), None, {"f0": 200.0}, 0.0
    adv = 2 * np.pi * HOP / FFT
    buf = np.zeros((ch, FFT))
    for t in range(frames):
        at = t * HOP
        seg = x[:, at:at + SIZE] * win
        buf[:] = 0
        buf[:, :half] = seg[:, half:]
        buf[:, -half:] = seg[:, :half]
        X = np.fft.rfft(buf, axis=1)
        P = np.abs(X) ** 2
        p = P.sum(axis=0)
        total = p.sum()
        if total < 1e-9:
            prev, before = None, 0.0
            rot[:] = 0
            continue
        Y = X
        src, dst = bins, None
        if r != 1.0:
            m = p.copy()
            for d in range(1, 5):
                m[d:] = np.maximum(m[d:], p[:-d])
                m[:-d] = np.maximum(m[:-d], p[d:])
            pk = np.flatnonzero((p >= m) & (p > total * 1e-12))
            pk = pk[(pk > 0) & (pk < BINS - 1)]
            if len(pk) == 0:
                pk = np.array([1])
            if prev is None:
                w = pk.astype(np.float64)
            else:
                c = np.argmax(P[:, pk], axis=0)
                d = np.angle(X[c, pk] * np.conj(prev[c, pk])) - pk * adv
                w = pk + (d - 2 * np.pi * np.round(d / (2 * np.pi))) / adv
            if prev is None or total > before * 6:  # 音の立ち上がり: 位相をそろえ直す
                turn = np.zeros(len(pk))
            else:
                turn = rot[pk] + (r - 1) * w * adv
            region = np.searchsorted((pk[1:] + pk[:-1] + 1) // 2, np.arange(BINS), side="right")
            rot = np.mod(turn, 2 * np.pi)[region]
            dst = bins + ((r - 1) * w)[region]
            Y = X * np.exp(1j * rot)
        if keep or f != r:
            e = _envelope(p, rate, state)
            to = bins if dst is None else dst
            g = 0.5 * (np.interp(np.clip(to / f, 0, BINS - 1), bins, e) - e)
            Y = Y * np.exp(np.clip(g, -4.6, 2.8))
        if dst is not None:
            k = np.floor(dst).astype(np.int64)
            fr = dst - k
            ok = (k >= 0) & (k < BINS - 1)
            k, fr = k[ok], fr[ok]
            Z = np.zeros((ch, BINS), np.complex128)
            for c in range(ch):
                v = Y[c][ok]
                for kk, vv in ((k, v * (1 - fr)), (k + 1, v * fr)):
                    Z[c] += np.bincount(kk, vv.real, BINS) + 1j * np.bincount(kk, vv.imag, BINS)
            Y = Z
        q = float((np.abs(Y) ** 2).sum())
        if q > 0:
            Y = Y * min(2.0, max(0.25, (total / q) ** 0.5))
        y = np.fft.irfft(Y, FFT, axis=1)
        out[:, at:at + half] += y[:, -half:] * win[:half]
        out[:, at + half:at + SIZE] += y[:, :half] * win[half:]
        prev, before = X, total
    return (out[:, half:half + n] / 1.5).astype(np.float32)
