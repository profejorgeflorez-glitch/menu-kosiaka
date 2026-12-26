// Reconocimiento de señas: red TCN (50 palabras), letras/números por vecinos y señas enseñadas.
export const N = 30;

/** Una "toma" es una lista de cuadros {p:[[x,y,z]…33], l:[[x,y,z]…21]|null, r:…, a: ancho/alto}. l/r = mano izq./der. de la persona. */
export function normalizarCuadro(c) {
  // El corpus es 16:9; con otra forma de imagen se corrige la x para conservar las proporciones.
  const k = c.a / (16 / 9), L = c.p[11], R = c.p[12];
  const mx = (L[0] + R[0]) / 2, my = (L[1] + R[1]) / 2, mz = (L[2] + R[2]) / 2;
  const e = Math.max(Math.hypot((L[0] - R[0]) * k, L[1] - R[1]), 1e-6);
  const f = q => [(q[0] - mx) * k / e, (q[1] - my) / e, (q[2] - mz) * k / e];
  return { l: c.l && c.l.map(f), r: c.r && c.r.map(f), p: c.p.slice(0, 17).map(f) };
}

function pistaMano(cuadros, lado) {
  const T = cuadros.length, ok = [];
  for (let i = 0; i < T; i++) if (cuadros[i][lado]) ok.push(i);
  if (!ok.length) return null;
  const out = []; let j = 0;
  for (let i = 0; i < T; i++) {
    while (j < ok.length - 1 && ok[j + 1] <= i) j++;
    const a = ok[j], b = i <= a ? a : (ok[j + 1] ?? a);
    const A = cuadros[a][lado], B = cuadros[b][lado], t = b > a ? (i - a) / (b - a) : 0;
    out.push(A.map((q, n) => q.map((v, d) => v + (B[n][d] - v) * t)).flat());
  }
  return out;
}

/** 30 pasos × 126 valores (mano izquierda, mano derecha), con la mano no vista interpolada. */
export function pasos(toma) {
  const n = toma.map(normalizarCuadro), P = [pistaMano(n, 'l'), pistaMano(n, 'r')], T = n.length, X = new Float32Array(N * 126);
  for (let s = 0; s < N; s++) {
    const x = s * (T - 1) / (N - 1), i = Math.floor(x), t = x - i, i2 = Math.min(i + 1, T - 1);
    P.forEach((p, m) => { if (p) for (let d = 0; d < 63; d++) X[s * 126 + m * 63 + d] = p[i][d] * (1 - t) + p[i2][d] * t; });
  }
  return X;
}

export class Palabras {
  constructor(d) {
    const b = Uint8Array.from(atob(d.pesos), c => c.charCodeAt(0)), f = new Float32Array(b.buffer);
    this.w = {}; this.clases = d.clases; let o = 0;
    for (const [n, s] of d.capas) { const t = s.reduce((a, c) => a * c, 1); this.w[n] = { d: f.subarray(o, o + t), s }; o += t; }
  }
  conv(x, ci, i, dil) {
    const s = i ? '_' + i : '', { d: k, s: [K, , co] } = this.w['conv1d' + s + '/0'], b = this.w['conv1d' + s + '/1'].d;
    const y = new Float32Array(N * co), h = (K - 1) / 2;
    for (let t = 0; t < N; t++) {
      for (let q = 0; q < K; q++) {
        const u = t + (q - h) * dil; if (u < 0 || u >= N) continue;
        for (let c = 0; c < ci; c++) { const v = x[u * ci + c]; if (v) { const o = (q * ci + c) * co; for (let g = 0; g < co; g++) y[t * co + g] += v * k[o + g]; } }
      }
      for (let g = 0; g < co; g++) y[t * co + g] += b[g];
    }
    return y;
  }
  bnRelu(x, i) {
    const s = i ? '_' + i : '', [g, b, m, v] = [0, 1, 2, 3].map(j => this.w['batch_normalization' + s + '/' + j].d);
    return x.map((q, n) => { const c = n % 64; return Math.max(0, (q - m[c]) / Math.sqrt(v[c] + 1e-3) * g[c] + b[c]); });
  }
  /** Devuelve [{seña, p}] ordenado. */
  leer(toma) {
    const X = pasos(toma), E = new Float32Array(N * 252);
    for (let t = 0; t < N; t++) for (let c = 0; c < 126; c++) {
      E[t * 252 + c] = X[t * 126 + c]; if (t) E[t * 252 + 126 + c] = X[t * 126 + c] - X[(t - 1) * 126 + c];
    }
    let x = E, ci = 252;
    // capa conv de cada bloque: [primera, segunda, atajo]
    [[0, 1, 2], [3, 4], [5, 6], [7, 8]].forEach(([a, b, atajo], n) => {
      let y = this.bnRelu(this.conv(x, ci, a, 2 ** n), n * 2);
      y = this.bnRelu(this.conv(y, 64, b, 2 ** n), n * 2 + 1);
      const r = atajo ? this.conv(x, ci, atajo, 1) : x;
      x = y.map((q, i) => Math.max(0, q + r[i])); ci = 64;
    });
    const g = new Float32Array(64); x.forEach((q, i) => { g[i % 64] += q / N; });
    const k = this.w['dense/0'].d, z = Array.from(this.w['dense/1'].d, (b, c) => { let s = b; for (let i = 0; i < 64; i++) s += g[i] * k[i * 50 + c]; return s; });
    const M = Math.max(...z), e = z.map(v => Math.exp(v - M)), S = e.reduce((a, b) => a + b);
    return e.map((v, i) => ({ seña: this.clases[i], p: v / S })).sort((a, b) => b.p - a.p);
  }
}

/** Letras y números estáticos (LSC70): 5 vecinos más cercanos sobre la forma de la mano. */
export function formaMano(m, a, izquierda) {
  const w = m[0], r = m.map(q => [(q[0] - w[0]) * a * (izquierda ? -1 : 1), q[1] - w[1], (q[2] - w[2]) * a]);
  const e = Math.hypot(...r[9]) || 1; return r.flat().map(v => v / e);
}
export class Letras {
  constructor(d) { this.et = d.etiquetas; this.n = d.n; const b = Uint8Array.from(atob(d.v), c => c.charCodeAt(0)); this.v = new Int8Array(b.buffer); }
  leer(f, solo) {
    const q = f.map(v => Math.max(-127, Math.min(127, Math.round(v * 40)))), mejor = [];
    for (let i = 0; i < this.et.length; i++) {
      if (solo && !solo(this.et[i])) continue;
      for (let j = 0; j < this.n; j++) {
        let s = 0; const o = (i * this.n + j) * 63;
        for (let d = 3; d < 63 && s < 9e5; d++) { const x = q[d] - this.v[o + d]; s += d % 3 === 2 ? x * x * .25 : x * x; }
        if (mejor.length < 5 || s < mejor[4][0]) { mejor.push([s, i]); mejor.sort((a, b) => a[0] - b[0]); mejor.length = Math.min(5, mejor.length); }
      }
    }
    const v = {}; for (const [s, i] of mejor) v[i] = (v[i] || 0) + 1;
    const [i, c] = Object.entries(v).sort((a, b) => b[1] - a[1])[0];
    return { letra: this.et[i], p: c / 5, dist: Math.sqrt(mejor[0][0] / 20) / 40 };
  }
}

// ---------- señas enseñadas en el local: comparación por alineamiento temporal ----------
// Entre personas distintas acierta poco (medido con LSC50: 4 de 10 a la primera, 7 de 10 entre tres
// opciones), así que la app solo la escribe sola si es casi idéntica; si no, pregunta.
const M = 20, FALTA = 1.2;
/** cuadros normalizados → 20 pasos [mano izq|0, mano der|0]; cada mano: 40 valores de forma + lugar (x, y) */
export function huella(n) {
  const alta = (q, k, w) => (q[k] ? q[k][0][1] : q.p[w][1]) < 1.5, act = n.map(q => alta(q, 'l', 15) || alta(q, 'r', 16));
  let a = act.indexOf(true), b = act.lastIndexOf(true); if (a < 0) { a = 0; b = n.length - 1; }
  const t = n.slice(a, b + 1), T = t.length;
  return Array.from({ length: M }, (_, i) => {
    const x = Math.round(i * (T - 1) / (M - 1));
    return [['l', 15], ['r', 16]].map(([k, w]) => {
      let h = t[x][k]; for (let d = 1; d < T && !h; d++) h = t[x - d]?.[k] || t[x + d]?.[k];
      if (!h || !alta(t[x], k, w)) return 0;
      const f = []; for (let j = 1; j < 21; j++) f.push((h[j][0] - h[0][0]) / .28, (h[j][1] - h[0][1]) * .5625 / .28);
      return [...f, h[0][0], h[0][1] * .5625].map(v => Math.round(v * 100) / 100);
    });
  });
}
const espejo = F => F.map(([l, r]) => [r, l].map(m => m && m.map((v, i) => i % 2 ? v : -v)));
function entre(a, b) {
  if (!a && !b) return 0; if (!a || !b) return FALTA;
  let s = 0; for (let i = 0; i < 40; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s / 20) + Math.hypot(a[40] - b[40], a[41] - b[41]);
}
function alinear(A, B) {
  const D = Array.from({ length: M + 1 }, () => new Float64Array(M + 1).fill(1e9)); D[0][0] = 0;
  for (let i = 1; i <= M; i++) for (let j = Math.max(1, i - 6); j <= Math.min(M, i + 6); j++)
    D[i][j] = entre(A[i - 1][0], B[j - 1][0]) + entre(A[i - 1][1], B[j - 1][1]) + Math.min(D[i - 1][j - 1], D[i - 1][j], D[i][j - 1]);
  return D[M][M] / M;
}
/** Zurdos y diestros cuentan igual. */
export const distancia = (a, b) => Math.min(alinear(a, b), alinear(espejo(a), b));

// ---------- cortar cada seña ----------
// Empieza cuando una mano arriba se mueve; termina cuando ambas bajan o se quedan quietas.
export class Segmentos {
  constructor() { this.b = []; this.limpiar(); }
  limpiar() { this.ini = null; this.ult = 0; this.quieta = 0; this.pico = 0; }
  /** Recibe cada cuadro de cámara y devuelve la toma completa cuando termina una seña. */
  poner(c) {
    const n = c.n = normalizarCuadro(c), t = c.t, prev = this.b.at(-1); this.b.push(c);
    while (t - this.b[0].t > 6500) this.b.shift();
    const arriba = ['l', 'r'].some(k => n[k] && n[k][0][1] < 1.6), dt = prev ? Math.max(.02, (t - prev.t) / 1000) : 1;
    let v = 0;
    if (prev) for (const k of ['l', 'r']) if (n[k] && prev.n[k]) for (const i of [0, 8, 20])
      v = Math.max(v, Math.hypot(n[k][i][0] - prev.n[k][i][0], (n[k][i][1] - prev.n[k][i][1]) * .5625) / dt);
    this.v = (this.v || 0) * .5 + v * .5;
    if (this.v > QUIETO) this.quieta = 0; else this.quieta ||= t;
    if (arriba) this.ult = t;
    if (this.ini === null) { if (arriba && this.v > QUIETO * 1.4) { this.ini = t; this.pico = this.v; } return null; }
    this.pico = Math.max(this.pico, this.v);
    const bajo = t - this.ult > 350, parada = this.quieta && t - this.quieta > 650;
    if (!bajo && !parada && t - this.ini < 4500) return null;
    const dur = (parada && !bajo ? this.quieta : this.ult) - this.ini, toma = this.b.filter(q => q.t >= this.ini - 500), pico = this.pico;
    this.limpiar();
    return dur >= 350 && pico > 1.1 && toma.length >= 6 ? toma : null;
  }
}
const QUIETO = .38;
