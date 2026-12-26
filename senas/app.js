import { Palabras, Letras, normalizarCuadro, formaMano, huella, distancia, Segmentos } from './reconocer.js';
import { Mesera, aCuadros } from './mesera.js';

const $ = id => document.getElementById(id);
const json = u => fetch(u).then(r => { if (!r.ok) throw Error(u); return r.json(); });
const limpia = t => t.toLowerCase().normalize('NFD').replace(/\u0303/g, '~').replace(/[\u0300-\u036f]/g, '').replace(/n~/g, 'ñ').replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();
const guardar = (k, v, s = localStorage) => { try { s.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const cargar = (k, d, s = localStorage) => { try { return JSON.parse(s.getItem(k)) ?? d; } catch { return d; } };

const [{ reposo: REPOSO, senas }, dLetras, dModelo] = await Promise.all(['datos-senas.json', 'datos-letras.json', 'datos-modelo.json'].map(json));
const lector = new Palabras(dModelo), letras = new Letras(dLetras);
const propias = cargar('kosiaka-senas', {});          // {palabra: {h:[huellas], c:cuadros}}
const mesera = new Mesera($('mesera'), REPOSO);

// ---------- turnos ----------
function turno(t) {
  for (const s of ['cliente', 'local']) $(s).classList.toggle('activo', s === t);
  document.querySelectorAll('#turnos button').forEach(b => b.setAttribute('aria-selected', b.dataset.t === t));
}
document.querySelectorAll('#turnos button').forEach(b => b.onclick = () => turno(b.dataset.t));

// ---------- conversación ----------
const charla = cargar('charla', [], sessionStorage);
function burbuja({ quien, texto }) {
  const li = document.createElement('li'), b = document.createElement('b');
  li.className = quien; b.textContent = quien === 'k' ? 'Kosiaka' : 'Cliente'; li.append(b, texto); $('mensajes').prepend(li);
}
charla.forEach(burbuja);
function anotar(quien, texto) { const m = { quien, texto }; charla.push(m); guardar('charla', charla, sessionStorage); burbuja(m); }

// ---------- frase del cliente ----------
let frase = [], modo = 'palabras';
function pintarFrase() {
  let s = ''; for (const f of frase) s += (f.letra && s && /[A-ZÑ0-9]$/.test(s) && frase[frase.indexOf(f) - 1]?.letra ? '' : s ? ' ' : '') + f.t;
  $('frase').textContent = s; $('borrar').disabled = $('listo').disabled = !frase.length; return s;
}
function agregar(t, letra) { frase.push({ t, letra }); pintarFrase(); }
function dudar(ops) {
  $('dudas').hidden = !ops; if (!ops) return;
  $('opciones').replaceChildren(...ops.map(o => { const b = document.createElement('button'); b.textContent = o; b.onclick = () => { agregar(o); dudar(); }; return b; }));
  const n = document.createElement('button'); n.id = 'ninguna'; n.textContent = 'Ninguna, la repito'; n.onclick = () => dudar(); $('opciones').append(n);
}
$('borrar').onclick = () => { frase.pop(); pintarFrase(); };
function voz(t) { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'es-CO'; speechSynthesis.speak(u); } catch {} }
$('listo').onclick = () => { const t = pintarFrase(); anotar('c', t); voz(t); frase = []; pintarFrase(); dudar(); };
document.querySelectorAll('.modos button').forEach(b => b.onclick = () => {
  modo = b.dataset.m; document.querySelectorAll('.modos button').forEach(x => x.setAttribute('aria-pressed', x === b)); seg.limpiar(); dudar();
});
const tiras = (id, lista, f) => $(id).replaceChildren(...lista.map(t => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => f(t); return b; }));
tiras('frasesCliente', ['Quiero pedir', 'El menú, por favor', '¿Cuánto cuesta?', 'Para llevar', 'Para comer aquí', 'Sin cebolla', 'Sin salsas', 'La cuenta', 'Pago en efectivo', 'Pago por Nequi', '¿Dónde está el baño?', 'No entendí, repita'], t => { anotar('c', t); voz(t); });

const seg = new Segmentos();

function leerToma(toma) {
  const h = huella(toma.map(c => c.n)), r = lector.leer(toma);
  const d = Object.entries(propias).map(([k, s]) => [k, Math.min(...s.h.map(x => distancia(h, x)))]).sort((a, b) => a[1] - b[1]);
  if (d[0]?.[1] < .8 && !(d[1]?.[1] < d[0][1] * 1.25)) return { segura: d[0][0] };
  const op = d.filter(x => x[1] < 2.2).slice(0, 3).map(x => x[0]);
  if (!op.length && r[0].p >= .68) return { segura: r[0].seña };
  return { opciones: [...new Set([...op, ...r.slice(0, op.length ? 2 : 3).map(x => x.seña)])] };
}

// Letras y números: la mano quieta poco más de medio segundo
let sostenida = { e: null, t: 0, puesta: false };
function leerLetra(c) {
  const k = c.n.r && c.n.r[0][1] < 1.5 ? 'r' : c.n.l && c.n.l[0][1] < 1.5 ? 'l' : null;
  if (!k) { sostenida = { e: null, t: 0, puesta: false }; return; }
  const r = letras.leer(formaMano(c[k], c.a, k === 'l'), e => /\d/.test(e) === (modo === 'numeros'));
  const e = r.p >= .6 && r.dist < .45 ? r.letra : null;
  if (e !== sostenida.e) sostenida = { e, t: c.t, puesta: false };
  else if (e && !sostenida.puesta && c.t - sostenida.t > 650) { sostenida.puesta = true; agregar(e, true); }
  avisar(e ? (sostenida.puesta ? e + ' escrita' : e + '…') : 'Sostenga la mano quieta', !!e);
}

// ---------- cámara ----------
let marcador, flujo, frente = true, vivo = false, grabando = null, ultimoAviso = '';
const avisar = (t, rojo) => { if (t + rojo === ultimoAviso) return; ultimoAviso = t + rojo; const s = document.createElement('span'); s.textContent = t; $('aviso').replaceChildren(...(t ? [s] : [])); $('aviso').classList.toggle('haciendo', !!rojo); };

async function bajar(u, alAvance) {
  const r = await fetch(u); if (!r.ok) throw Error('modelo'); const L = r.body.getReader(), p = []; let n = 0;
  for (;;) { const { done, value } = await L.read(); if (done) break; p.push(value); n += value.length; alAvance(n); }
  const o = new Uint8Array(n); let i = 0; for (const x of p) { o.set(x, i); i += x.length; }
  // El modelo viene como texto base64 entre comillas
  return Uint8Array.from(atob(new TextDecoder().decode(o.subarray(1, n - 1))), c => c.charCodeAt(0));
}
async function preparar() {
  if (marcador) return;
  const { HolisticLandmarker } = await import('./mp/vision_bundle.mjs');
  const m = await bajar('mp/holistic.json', n => { $('estado').textContent = `Preparando el lector de señas: ${Math.min(99, Math.round(n / 182448))} %`; });
  $('estado').textContent = 'Ya casi…';
  const base = new URL('mp/', import.meta.url).href, archivos = { wasmLoaderPath: base + 'vision_wasm_internal.js', wasmBinaryPath: base + 'vision_wasm_internal.wasm' };
  const crear = delegate => HolisticLandmarker.createFromOptions(archivos, { baseOptions: { modelAssetBuffer: m.slice(), delegate }, runningMode: 'VIDEO' });
  try { marcador = await crear('GPU'); } catch { marcador = await crear('CPU'); }
}
async function prender() {
  $('prender').disabled = true;
  try {
    flujo?.getTracks().forEach(t => t.stop());
    flujo = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: frente ? 'user' : 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } });
    $('video').srcObject = flujo; await $('video').play();
    $('escena').classList.toggle('espejo', frente);
    await preparar();
    $('portada').hidden = true; $('girar').hidden = false; seg.limpiar(); seg.b = [];
    if (!vivo) { vivo = true; requestAnimationFrame(mirar); }
    return true;
  } catch (e) {
    console.error(e); flujo?.getTracks().forEach(t => t.stop()); $('portada').hidden = false;
    $('estado').textContent = !navigator.mediaDevices || e.name === 'NotAllowedError' ? 'No hay permiso para la cámara. Abra esta página en Chrome y toque Permitir cuando pregunte por la cámara.'
      : e.name === 'NotFoundError' ? 'Este equipo no tiene cámara.' : e.name === 'NotReadableError' ? 'Otra aplicación está usando la cámara. Ciérrela e intente de nuevo.' : 'No se pudo preparar el lector. Revise el internet e intente de nuevo.';
    return false;
  } finally { $('prender').disabled = false; $('prender').textContent = 'Intentar de nuevo'; }
}
$('prender').onclick = prender;
$('girar').onclick = () => { frente = !frente; prender(); };

const UNE = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
let ultT = -1;
function verCuadro(img, t, a) {
  const r = marcador.detectForVideo(img, t), q = m => m?.length ? m.map(p => [p.x, p.y, p.z]) : null;
  return { t, a, p: q(r.poseLandmarks[0]), l: q(r.leftHandLandmarks[0]), r: q(r.rightHandLandmarks[0]) };
}
function mirar() {
  if (!vivo) return; requestAnimationFrame(mirar);
  const v = $('video'); if (v.readyState < 2 || v.currentTime === ultT || !v.videoWidth || !marcador) return; ultT = v.currentTime;
  let c; try { c = verCuadro(v, performance.now(), v.videoWidth / v.videoHeight); } catch (e) { console.error(e); return; }
  const cv = $('puntos'), g = cv.getContext('2d'); if (cv.width !== v.videoWidth) { cv.width = v.videoWidth; cv.height = v.videoHeight; } g.clearRect(0, 0, cv.width, cv.height);
  g.strokeStyle = '#ffc52e'; g.lineWidth = cv.width / 220; g.lineCap = 'round';
  for (const m of [c.l, c.r]) if (m) { g.beginPath(); for (const [i, j] of UNE) { g.moveTo(m[i][0] * cv.width, m[i][1] * cv.height); g.lineTo(m[j][0] * cv.width, m[j][1] * cv.height); } g.stroke(); }
  if (!c.p) { avisar('Póngase frente a la cámara'); return; }
  procesar(c);
}
function procesar(c) {
  const toma = seg.poner(c);
  if (grabando) { if (toma) grabando(toma); else avisar(seg.ini ? 'Grabando la seña' : 'Haga la seña y baje las manos', !!seg.ini); return; }
  if (modo !== 'palabras') return leerLetra(c);
  avisar(seg.ini ? 'Leyendo la seña' : 'Listo para la siguiente seña', !!seg.ini);
  if (toma) { const r = leerToma(toma); if (r.segura) { dudar(); agregar(r.segura); } else dudar(r.opciones); }
}

// ---------- Kosiaka responde ----------
const IGUAL = {
  'como esta': '¿Cómo estás?', 'como esta usted': '¿Cómo estás?', 'como le va': '¿Cómo estás?', 'que tal': '¿Cómo estás?', 'buen dia': 'Buenos días', 'chao': 'Adiós', 'hasta luego': 'Adiós', 'usted': 'Tú',
  'muchas gracias': 'Gracias', 'disculpe': 'Perdón', 'disculpa': 'Perdón', 'lo siento': 'Perdón', 'con mucho gusto': 'Con gusto', 'bienvenida': 'Bienvenido', 'bienvenidos': 'Bienvenido', 'se llama': 'Nombre',
  'uno': '1', 'dos': '2', 'tres': '3', 'cuatro': '4', 'cinco': '5', 'seis': '6', 'siete': '7', 'ocho': '8', 'nueve': '9',
};
// Números: la forma de mano más típica de las grabaciones, puesta al lado del hombro
function cuadroNumero(e) {
  const i = letras.et.indexOf(e), n = letras.n, V = j => letras.v.subarray((i * n + j) * 63, (i * n + j + 1) * 63), media = new Float32Array(63);
  for (let j = 0; j < n; j++) V(j).forEach((v, k) => { media[k] += v / n; });
  let mejor = 0, d = 1e9; for (let j = 0; j < n; j++) { let s = 0; V(j).forEach((v, k) => { s += (v - media[k]) ** 2; }); if (s < d) { d = s; mejor = j; } }
  const f = V(mejor), T = .3 / 40 * 100, r = []; for (let k = 0; k < 21; k++) r.push(-72 + f[k * 3] * T, 38 + f[k * 3 + 1] * T * 16 / 9, f[k * 3 + 2] * T);
  const b = REPOSO[0].slice(); b[9] = -78; b[10] = 175; b[15] = r[0]; b[16] = r[1]; return [b, REPOSO[1], r];
}
const numeros = {}; for (let i = 1; i <= 9; i++) { const c = cuadroNumero(String(i)); numeros[i] = [c, c, c, c, c, c, c, c, c, c]; }
function buscarSena(clave, indice) { return indice.get(clave) || (IGUAL[clave] && indice.get(limpia(IGUAL[clave]))); }
export function aPasos(texto) {
  const indice = new Map(); for (const [k, c] of [...Object.entries(numeros), ...Object.entries(senas), ...Object.entries(propias).map(([k, s]) => [k, s.c])]) indice.set(limpia(k), { k, c });
  const orig = texto.replace(/(\d)[.,](\d{3})/g, '$1$2').split(/\s+/).filter(p => limpia(p)), pal = orig.map(limpia), out = [];
  for (let i = 0; i < pal.length;) {
    let ok = false;
    for (let n = Math.min(4, pal.length - i); n && !ok; n--) {
      const s = buscarSena(pal.slice(i, i + n).join(' '), indice);
      if (s) { out.push({ texto: orig.slice(i, i + n).join(' '), cuadros: s.c }); i += n; ok = true; }
    }
    if (!ok) { const u = out.at(-1); if (u && !u.cuadros) u.texto += ' ' + orig[i]; else out.push({ texto: orig[i], cuadros: null }); i++; }
  }
  for (const p of out) p.texto = p.texto.replace(/[,.;:]+$/, '');
  for (const p of out) if (!p.cuadros) p.ms = 700 + p.texto.length * 75;
  return out;
}
let ultimos = [];
mesera.alPaso = (p, i) => { const n = $('nombre'); n.hidden = false; n.textContent = p.texto; n.classList.toggle('escrita', !p.cuadros); };
mesera.alFin = () => { $('nombre').hidden = true; };
function responder(texto) {
  texto = texto.trim(); if (!texto) return; turno('local');
  $('dicho').textContent = texto; ultimos = aPasos(texto);
  $('piezas').replaceChildren(...ultimos.map(p => { const s = document.createElement('span'); s.textContent = p.texto; if (!p.cuadros) s.className = 'no'; return s; }));
  $('notaPiezas').hidden = ultimos.every(p => p.cuadros); $('controles').hidden = false;
  mesera.decir(ultimos); anotar('k', texto);
}
$('repetir').onclick = () => mesera.decir(ultimos);
$('lento').onclick = e => { const l = mesera.vel === 1; mesera.vel = l ? .55 : 1; e.target.setAttribute('aria-pressed', l); e.target.textContent = l ? 'Velocidad normal' : 'Más lento'; mesera.decir(ultimos); };
$('forma').onsubmit = e => { e.preventDefault(); responder($('texto').value); $('texto').value = ''; };
tiras('frasesLocal', ['Hola, bienvenido', 'Buenos días, ¿cómo está?', '¿Qué quiere pedir?', '¿Para comer aquí o para llevar?', '¿Su nombre, por favor?', '¿Paga en efectivo o Nequi?', 'Ya casi está listo', 'Con gusto', 'Gracias, hasta luego'], responder);

const Voz = window.SpeechRecognition || window.webkitSpeechRecognition;
if (!Voz) $('hablar').hidden = true; else {
  let rec = null; const b = $('hablar'), fin = () => { b.classList.remove('oyendo'); b.textContent = 'Hablar'; rec = null; };
  b.onclick = () => {
    if (rec) return rec.stop();
    rec = new Voz(); rec.lang = 'es-CO'; rec.interimResults = true; let t = '';
    rec.onresult = e => { t = [...e.results].map(r => r[0].transcript).join(' '); $('dicho').textContent = t; };
    rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { $('dicho').textContent = ''; $('dicho').dataset.vacio = 'No hay permiso para el micrófono. Escriba el mensaje, o abra esta página en Chrome.'; } };
    rec.onend = () => { fin(); responder(t); };
    b.classList.add('oyendo'); b.textContent = 'Escuchando… toque al terminar'; mesera.decir([]); $('piezas').replaceChildren(); rec.start();
  };
}

// ---------- enseñar ----------
function pintarSenas() {
  $('senasLista').replaceChildren(...Object.keys(propias).sort().map(k => {
    const li = document.createElement('li'), n = document.createElement('b'), v = document.createElement('button'), x = document.createElement('button');
    n.textContent = k; v.textContent = 'Ver'; x.textContent = 'Borrar';
    v.onclick = () => { $('ensenar').close(); responder(k); };
    x.onclick = () => { if (x.dataset.si) { delete propias[k]; guardar('kosiaka-senas', propias); pintarSenas(); } else { x.dataset.si = 1; x.textContent = '¿Seguro?'; } };
    li.append(n, v, x); return li;
  }));
  if (!Object.keys(propias).length) { const li = document.createElement('li'); li.className = 'nota'; li.textContent = 'Todavía ninguna. Empiece por pizza, hamburguesa, papas, gaseosa y cuánto cuesta.'; $('senasLista').append(li); }
  $('sabe').textContent = `El lector conoce ${lector.clases.length} palabras: ${lector.clases.join(', ')}. La mesera hace estas señas: ${Object.keys(senas).join(', ')} y los números del 1 al 9.`;
}
$('abrirEnsenar').onclick = () => { pintarSenas(); $('pasoSena').textContent = ''; $('ensenar').showModal(); };
$('cerrar').onclick = () => $('ensenar').close();
$('formaSena').onsubmit = async e => {
  e.preventDefault(); const k = $('palabra').value.trim().replace(/\s+/g, ' '); if (!limpia(k)) { $('pasoSena').textContent = 'Escriba primero la palabra.'; return; }
  $('ensenar').close(); turno('cliente');
  if ($('portada').hidden === false && !await prender()) return;
  const tomas = []; dudar(); $('frase').dataset.vacio = `Grabando «${k}»: haga la seña 3 veces, bajando las manos cada vez. Va 0 de 3.`; seg.limpiar();
  const fin = () => { grabando = null; $('frase').dataset.vacio = 'Aquí se va escribiendo lo que diga el cliente. Baje las manos entre una seña y otra.'; };
  grabando = toma => {
    tomas.push(toma); $('frase').dataset.vacio = `Grabando «${k}»: haga la seña 3 veces, bajando las manos cada vez. Va ${tomas.length} de 3.`;
    if (tomas.length < 3) return; fin();
    const h = tomas.map(m => huella(m.map(c => c.n))), suma = h.map(a => h.reduce((s, b) => s + distancia(a, b), 0)), m = tomas[suma.indexOf(Math.min(...suma))];
    // Para la mesera se usa la toma más parecida a las otras dos
    propias[k] = { h: [...h, ...(propias[k]?.h || [])].slice(0, 12), c: aCuadros(m.map(c => c.n), m.map(c => c.t), REPOSO) };
    const ok = guardar('kosiaka-senas', propias); $('palabra').value = ''; responder(k);
    if (!ok) { $('notaPiezas').hidden = false; $('notaPiezas').textContent = 'No quedó espacio para guardarla: se perderá al cerrar la página.'; }
  };
};
window.__k = { procesar, verCuadro, preparar, seg, responder, propias, leerToma, get frase() { return frase; } }; // para pruebas
document.documentElement.dataset.listo = '1';
