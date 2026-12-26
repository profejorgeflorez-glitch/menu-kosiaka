// La mesera: un dibujo que repite puntos reales de cuerpo y manos grabados de personas que usan LSC.
// Cuadro compacto: [brazos(6×3), mano izq(21×3), mano der(21×3)] en anchos de hombro ×100; la y viene en escala 16:9.
const DEDOS = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
const PIEL = '#d99a6c', PIEL_S = '#c07f53', LINEA = '#6e3d22', PELO = '#2a1712', TELA = '#1b1b1b', SOL = '#ffc52e', CHILI = '#d7263d';
const FPS = 15, EY = 9 / 16;

const mezcla = (a, b, t) => a.map((g, i) => g.map((v, k) => v + (b[i][k] - v) * t));
const suave = t => t * t * (3 - 2 * t);

export class Mesera {
  constructor(lienzo, reposo) {
    this.c = lienzo; this.g = lienzo.getContext('2d'); this.reposo = reposo; this.pose = reposo;
    this.vel = 1; this.cola = []; this.alPaso = () => {}; this.alFin = () => {};
    this.parpadeo = 0; this.ceja = 0; this.activa = true;
    new ResizeObserver(() => this.medir()).observe(lienzo); this.medir();
    let antes = performance.now();
    const bucle = t => { const dt = Math.min(80, t - antes); antes = t; if (this.activa && lienzo.clientWidth) { this.avanzar(dt); this.dibujar(t); } requestAnimationFrame(bucle); };
    requestAnimationFrame(bucle);
  }
  medir() {
    const r = Math.min(2, devicePixelRatio || 1); this.w = this.c.clientWidth; this.h = this.c.clientHeight;
    this.c.width = this.w * r; this.c.height = this.h * r; this.g.setTransform(r, 0, 0, r, 0, 0);
  }
  /** pasos: [{texto, cuadros|null, ms?}] — sin cuadros = solo se muestra escrita. */
  decir(pasos) { this.cola = pasos.slice(); this.total = pasos.length; this.i = -1; this.siguiente(); }
  siguiente() {
    this.i++; const p = this.cola[this.i];
    this.desde = this.pose; this.t = 0;
    if (!p) { this.fase = this.cola.length ? 'volver' : null; if (this.fase) this.alFin(); this.cola = []; return; }
    this.fase = 'entrar'; this.alPaso(p, this.i);
  }
  avanzar(dt) {
    if (!this.fase) return;
    this.t += dt * this.vel; const p = this.cola[this.i];
    if (this.fase === 'entrar') {
      const meta = p.cuadros ? p.cuadros[0] : this.reposo, t = Math.min(1, this.t / 300);
      this.pose = mezcla(this.desde, meta, suave(t)); if (t === 1) { this.fase = 'hacer'; this.t = 0; }
    } else if (this.fase === 'hacer') {
      if (!p.cuadros) { if (this.t > (p.ms || 1100)) this.siguiente(); return; }
      const x = this.t / 1000 * FPS, n = p.cuadros.length - 1, i = Math.min(n, Math.floor(x));
      this.pose = mezcla(p.cuadros[i], p.cuadros[Math.min(n, i + 1)], Math.min(1, x - i));
      if (x >= n + (p.sostener || 2)) this.siguiente();
    } else { const t = Math.min(1, this.t / 450); this.pose = mezcla(this.desde, this.reposo, suave(t)); if (t === 1) this.fase = null; }
  }
  dibujar(t) {
    const { g, w, h } = this; g.clearRect(0, 0, w, h);
    const S = Math.min(w / 3.1, h / 3.15), cx = w / 2, cy = h * .5 - S * .02;
    const P = (a, i) => [cx + a[i * 3] / 100 * S, cy + a[i * 3 + 1] / 100 * EY * S, a[i * 3 + 2]];
    const [B, L, R] = this.pose, res = Math.sin(t / 1100) * S * .006;
    g.lineJoin = g.lineCap = 'round';
    this.cuerpo(cx, cy, S, h, res, t);
    // brazos: se dibuja primero el que está más atrás
    const brazos = [[0, 2, 4, L, 1], [1, 3, 5, R, -1]].map(([a, b, c, M, lado]) => ({ h: [cx + lado * S * .5, cy + res], c: P(B, b), m: P(M, 0), M, lado }));
    brazos.sort((a, b) => a.M.reduce((s, v, i) => i % 3 === 2 ? s - v : s, 0) - b.M.reduce((s, v, i) => i % 3 === 2 ? s - v : s, 0));
    for (const b of brazos) this.brazo(b, S);
    for (const b of brazos) this.mano(b.M, i => P(b.M, i), S, b.lado);
  }
  cuerpo(cx, cy, S, h, r, t) {
    const g = this.g, E = (x, y, a, b, c, rot = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(cx + x * S, cy + y * S, a * S, b * S, rot, 0, 7); g.fill(); };
    // pelo atrás y cola de caballo
    E(.0, -.78, .36, .4, PELO); E(.3, -.5, .13, .34, PELO, -.35);
    // cuello
    g.fillStyle = PIEL_S; g.beginPath(); g.roundRect(cx - .13 * S, cy - .5 * S, .26 * S, .5 * S, .08 * S); g.fill();
    // camiseta
    g.save(); g.translate(0, r); g.fillStyle = TELA; g.beginPath();
    g.moveTo(cx - .17 * S, cy - .2 * S); g.quadraticCurveTo(cx, cy + .02 * S, cx + .17 * S, cy - .2 * S);
    g.quadraticCurveTo(cx + .42 * S, cy - .16 * S, cx + .6 * S, cy - .02 * S); g.lineTo(cx + .5 * S, cy + .5 * S);
    g.quadraticCurveTo(cx + .44 * S, cy + 1 * S, cx + .5 * S, h + 9); g.lineTo(cx - .5 * S, h + 9);
    g.quadraticCurveTo(cx - .44 * S, cy + 1 * S, cx - .5 * S, cy + .5 * S); g.lineTo(cx - .6 * S, cy - .02 * S);
    g.quadraticCurveTo(cx - .42 * S, cy - .16 * S, cx - .17 * S, cy - .2 * S); g.fill();
    g.strokeStyle = SOL; g.lineWidth = S * .035; g.beginPath(); g.moveTo(cx - .17 * S, cy - .2 * S); g.quadraticCurveTo(cx, cy + .02 * S, cx + .17 * S, cy - .2 * S); g.stroke();
    g.fillStyle = SOL; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 ${S * .185}px Archivo, "Arial Black", sans-serif`;
    g.fillText('Kosiaka', cx, cy + .42 * S, S * .86); g.fillStyle = CHILI; g.beginPath(); g.roundRect(cx - .3 * S, cy + .55 * S, .6 * S, .035 * S, 9); g.fill();
    g.restore();
    // cabeza
    E(-.31, -.66, .05, .085, PIEL_S); E(.31, -.66, .05, .085, PIEL_S); E(0, -.68, .3, .385, PIEL);
    E(-.315, -.55, .025, .025, SOL); E(.315, -.55, .025, .025, SOL);
    // flequillo
    g.fillStyle = PELO; g.beginPath(); g.moveTo(cx - .325 * S, cy - .68 * S); g.quadraticCurveTo(cx - .36 * S, cy - 1.13 * S, cx, cy - 1.13 * S);
    g.quadraticCurveTo(cx + .36 * S, cy - 1.13 * S, cx + .325 * S, cy - .68 * S); g.quadraticCurveTo(cx + .27 * S, cy - .92 * S, cx + .06 * S, cy - .95 * S);
    g.quadraticCurveTo(cx - .22 * S, cy - .93 * S, cx - .325 * S, cy - .68 * S); g.fill();
    // cara
    const par = (t % 3900) < 130 ? .12 : 1;
    for (const l of [-1, 1]) {
      E(l * .125, -.7, .052, .042 * par, '#fff'); if (par === 1) { E(l * .125, -.698, .03, .034, '#2b1a12'); E(l * .125 + .01, -.71, .009, .009, '#fff'); }
      g.strokeStyle = PELO; g.lineWidth = S * .018; g.beginPath(); g.ellipse(cx + l * .125 * S, cy - .7 * S, .055 * S, .046 * S, 0, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
      g.lineWidth = S * .024; g.beginPath(); g.moveTo(cx + l * .065 * S, cy - .795 * S); g.quadraticCurveTo(cx + l * .13 * S, cy - .83 * S, cx + l * .195 * S, cy - .785 * S); g.stroke();
      E(l * .18, -.58, .05, .03, 'rgba(215,38,61,.18)');
    }
    g.strokeStyle = PIEL_S; g.lineWidth = S * .018; g.beginPath(); g.moveTo(cx - .012 * S, cy - .66 * S); g.quadraticCurveTo(cx + .035 * S, cy - .585 * S, cx - .015 * S, cy - .585 * S); g.stroke();
    g.fillStyle = '#fff'; g.strokeStyle = '#a8323a'; g.lineWidth = S * .02; g.beginPath(); g.moveTo(cx - .1 * S, cy - .49 * S); g.quadraticCurveTo(cx, cy - .475 * S, cx + .1 * S, cy - .49 * S); g.quadraticCurveTo(cx, cy - .385 * S, cx - .1 * S, cy - .49 * S); g.fill(); g.stroke();
  }
  brazo({ h, c, m }, S) {
    const g = this.g, linea = (pts, a, col) => { g.strokeStyle = col; g.lineWidth = a; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); };
    const corte = [h[0] + (c[0] - h[0]) * .52, h[1] + (c[1] - h[1]) * .52];
    linea([h, c, m], S * .2, LINEA); linea([h, c, m], S * .172, PIEL);
    g.lineCap = 'butt'; linea([h, corte], S * .29, '#333'); linea([h, corte], S * .262, TELA);
    const L = Math.hypot(corte[0] - h[0], corte[1] - h[1]) || 1, u = [(corte[0] - h[0]) / L, (corte[1] - h[1]) / L];
    linea([[corte[0] - u[0] * S * .03, corte[1] - u[1] * S * .03], corte], S * .262, SOL); g.lineCap = 'round';
    g.fillStyle = TELA; g.beginPath(); g.arc(h[0], h[1], S * .131, 0, 7); g.fill();
  }
  mano(M, P, S, lado) {
    const g = this.g, q = Array.from({ length: 21 }, (_, i) => P(i));
    const cruz = (q[5][0] - q[0][0]) * (q[17][1] - q[0][1]) - (q[5][1] - q[0][1]) * (q[17][0] - q[0][0]);
    const dorso = cruz * lado < 0, base = dorso ? '#cf8f61' : '#eab288', borde = Math.max(1.2, S * .014);
    const trazo = (p, a, c) => { g.strokeStyle = c; g.lineWidth = a; g.beginPath(); p.forEach((v, i) => i ? g.lineTo(v[0], v[1]) : g.moveTo(v[0], v[1])); g.stroke(); };
    const dedo = f => {
      const a = S * (f === DEDOS[0] ? .088 : f === DEDOS[4] ? .066 : .076), pts = f.map(i => q[i]);
      trazo(pts, a + borde * 2, LINEA); trazo(pts, a, base);
      if (dorso) { const [x, y] = pts[3], d = Math.atan2(y - pts[2][1], x - pts[2][0]); g.fillStyle = CHILI; g.beginPath(); g.ellipse(x, y, a * .34, a * .26, d, 0, 7); g.fill(); }
    };
    const z = f => f.reduce((s, i) => s + q[i][2], 0) / 4, zp = [0, 5, 9, 13, 17].reduce((s, i) => s + q[i][2], 0) / 5;
    const orden = DEDOS.map(f => ({ z: z(f), f })).sort((a, b) => b.z - a.z);
    orden.filter(o => o.z > zp).forEach(o => dedo(o.f));
    const palma = [0, 1, 5, 9, 13, 17].map(i => q[i]);
    const poli = () => { g.beginPath(); palma.forEach((v, i) => i ? g.lineTo(v[0], v[1]) : g.moveTo(v[0], v[1])); g.closePath(); };
    poli(); g.strokeStyle = LINEA; g.lineWidth = S * .1 + borde * 2; g.stroke(); poli(); g.strokeStyle = base; g.lineWidth = S * .1; g.stroke(); g.fillStyle = base; g.fill();
    orden.filter(o => o.z <= zp).forEach(o => dedo(o.f));
    // une los dedos de adelante con la palma
    for (const f of DEDOS) { g.fillStyle = base; g.beginPath(); g.arc(q[f[0]][0], q[f[0]][1], S * .034, 0, 7); g.fill(); }
  }
}

/** Convierte una toma normalizada (cámara) al formato compacto de la mesera a 15 cuadros/s. */
export function aCuadros(norm, tiempos, reposo) {
  const T = norm.length, plano = a => a.map(q => q.map(v => Math.round(v * 100))).flat(), out = [];
  const buscar = (i, k) => { for (let d = 0; d < T; d++) { if (norm[i - d]?.[k]) return norm[i - d]; if (norm[i + d]?.[k]) return norm[i + d]; } return null; };
  const cuadro = i => ['l', 'r'].reduce((o, k, m) => {
    const c = buscar(i, k); if (!c) return o;
    // La mano sigue la muñeca de ese instante aunque ese cuadro no la haya detectado bien
    const w = norm[i][k] ? [0, 0] : [norm[i].p[15 + m][0] - c.p[15 + m][0], norm[i].p[15 + m][1] - c.p[15 + m][1]];
    o[m + 1] = plano(c[k].map(q => [q[0] + w[0], q[1] + w[1], q[2]])); return o;
  }, [plano(norm[i].p.slice(11, 17)), reposo[1], reposo[2]]);
  const t0 = tiempos[0], fin = tiempos[T - 1]; let i = 0;
  for (let t = t0; t <= fin; t += 1000 / FPS) {
    while (i < T - 2 && tiempos[i + 1] < t) i++;
    const a = cuadro(i), b = cuadro(Math.min(T - 1, i + 1)), f = Math.max(0, Math.min(1, (t - tiempos[i]) / ((tiempos[i + 1] - tiempos[i]) || 1)));
    out.push(mezcla(a, b, f).map(g => g.map(Math.round)));
  }
  return out;
}
