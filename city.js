/* Ville Infinie — moteur de rendu isométrique (canvas 2D, vanilla, script classique).
   API : window.CityView = { mount, unmount, update, pulse, icon, workerIcon, siteAt, phaseIcon } */
(function () {
'use strict';

/* ================= constantes & état global de dessin ================= */
var HW = 32, HH = 16, TAU = Math.PI * 2, R45 = 45.25;
var X = null;            // contexte courant
var LW = 1;              // épaisseur des contours (unités monde)
var DEV = 1;             // pixels device par unité monde
var NIGHT = false, ICON = false, NOFX = 0, NOHALO = 0; // NOFX : dessin hors calque (sprites), sans effets animés
var RNG = Math.random;
var OX = 0, OY = 0;      // origine monde de la tuile en cours
var EMIT = [], BEAC = [], GLOW = [];
var AMB = { m: [1, 1, 1], a: [0, 0, 0], id: 'day' };
var AMBS = {
  day:   { m: [1, 1, 1], a: [0, 0, 0], id: 'day' },
  dawn:  { m: [1.0, 0.9, 0.9], a: [16, 6, 14], id: 'dawn' },
  dusk:  { m: [1.02, 0.8, 0.7], a: [14, 0, 10], id: 'dusk' },
  night: { m: [0.38, 0.46, 0.74], a: [4, 8, 24], id: 'night' }
};
var OUT = 'rgba(34,22,44,0.62)';

/* ================= utilitaires ================= */
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function hash(a, b, c) {
  var h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16; return h >>> 0;
}
function mulberry(a) {
  return function () {
    a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function pick(a) { return a[Math.floor(RNG() * a.length) % a.length]; }

var _hx = {}, _cc = {};
function hx(h) {
  var c = _hx[h]; if (c) return c;
  var n = parseInt(h.slice(1), 16); c = [n >> 16 & 255, n >> 8 & 255, n & 255]; _hx[h] = c; return c;
}
function shd(c, k) {
  return k >= 0 ? [c[0] + (255 - c[0]) * k, c[1] + (255 - c[1]) * k, c[2] + (255 - c[2]) * k]
                : [c[0] * (1 + k), c[1] * (1 + k), c[2] * (1 + k)];
}
function cl(v) { return v < 0 ? 0 : v > 255 ? 255 : Math.round(v); }
/* couleur soumise à l'éclairage ambiant */
function C(h, k, al) {
  k = k || 0; var key = h + '|' + k + '|' + (al == null ? 1 : al) + AMB.id, s = _cc[key];
  if (s) return s;
  var c = shd(hx(h), k), m = AMB.m, a = AMB.a;
  s = 'rgba(' + cl(c[0] * m[0] + a[0]) + ',' + cl(c[1] * m[1] + a[1]) + ',' + cl(c[2] * m[2] + a[2]) + ',' + (al == null ? 1 : al) + ')';
  _cc[key] = s; return s;
}
/* couleur émissive (ignore l'ambiance) */
function E(h, k, al) {
  k = k || 0; var key = 'E' + h + '|' + k + '|' + (al == null ? 1 : al), s = _cc[key];
  if (s) return s; var c = shd(hx(h), k);
  s = 'rgba(' + cl(c[0]) + ',' + cl(c[1]) + ',' + cl(c[2]) + ',' + (al == null ? 1 : al) + ')';
  _cc[key] = s; return s;
}
function hsl(h, s, l) {
  h = ((h % 360) + 360) % 360; s /= 100; l /= 100;
  var a = s * Math.min(l, 1 - l);
  function f(n) { var k = (n + h / 30) % 12; var c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return ('0' + Math.round(c * 255).toString(16)).slice(-2); }
  return '#' + f(0) + f(8) + f(4);
}

/* ================= primitives isométriques ================= */
function P(x, y, z) { return [(x - y) * HW, (x + y) * HH - (z || 0)]; }
function path(p) { X.beginPath(); X.moveTo(p[0][0], p[0][1]); for (var i = 1; i < p.length; i++) X.lineTo(p[i][0], p[i][1]); X.closePath(); }
function fillP(p, f, s) {
  path(p); if (f) { X.fillStyle = f; X.fill(); }
  if (s !== false) { X.strokeStyle = s || OUT; X.lineWidth = LW; X.lineJoin = 'round'; X.stroke(); }
}
function line(a, b, col, w) { X.beginPath(); X.moveTo(a[0], a[1]); X.lineTo(b[0], b[1]); X.strokeStyle = col; X.lineWidth = w || LW; X.lineCap = 'round'; X.stroke(); }
function vg(y0, y1, c0, c1) { var g = X.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, c0); g.addColorStop(1, c1); return g; }
function ell(x, y, rx, ry, f, s) {
  X.beginPath(); X.ellipse(x, y, Math.max(rx, 0.01), Math.max(ry, 0.01), 0, 0, TAU); if (f) { X.fillStyle = f; X.fill(); }
  if (s) { X.strokeStyle = s; X.lineWidth = LW; X.stroke(); }
}
/* boîte : faces gauche (y=y1, éclairée), droite (x=x1, ombre), dessus */
function box(x0, y0, x1, y1, z0, z1, h, o) {
  o = o || {};
  var L = [P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)];
  var R = [P(x1, y1, z0), P(x1, y0, z0), P(x1, y0, z1), P(x1, y1, z1)];
  var yb = L[1][1], yt = L[2][1];
  var em = o.em ? E : C;
  fillP(L, vg(yb, yt, em(h, -0.14), em(h, 0.05)), o.s);
  fillP(R, vg(yb, yt, em(h, -0.42), em(h, -0.27)), o.s);
  if (!o.noTop) fillP([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], em(o.top || h, o.tk == null ? 0.22 : o.tk), o.s);
}
/* faces pour fenêtres/détails : gauche (y=y) de x0 à x1 ; droite (x=x) de y1 (coin avant) à y0 */
function FL(x0, x1, y) { return { a: [x0, y], b: [x1, y], s: 0 }; }
function FR(y1, y0, x) { return { a: [x, y1], b: [x, y0], s: 1 }; }
function fq(f, u0, u1, z0, z1) {
  var ax = f.a[0] + (f.b[0] - f.a[0]) * u0, ay = f.a[1] + (f.b[1] - f.a[1]) * u0;
  var bx = f.a[0] + (f.b[0] - f.a[0]) * u1, by = f.a[1] + (f.b[1] - f.a[1]) * u1;
  return [P(ax, ay, z0), P(bx, by, z0), P(bx, by, z1), P(ax, ay, z1)];
}
function fquad(f, u0, u1, z0, z1, col, k, s) { fillP(fq(f, u0, u1, z0, z1), C(col, (k || 0) + (f.s ? -0.3 : 0)), s); }
function win(q, side, o) {
  var g = o.glass || '#bfe6ff';
  if (NIGHT) {
    var lit = RNG() < (o.lit == null ? 0.68 : o.lit);
    fillP(q, lit ? vg(q[3][1], q[0][1], E('#ffe7a0', side ? -0.08 : 0), E('#ffb03a', side ? -0.15 : 0)) : C('#2c3658', side ? -0.25 : 0), o.frame || OUT);
  } else {
    fillP(q, vg(q[3][1], q[0][1], C(g, side ? -0.12 : 0.25), C(g, side ? -0.45 : -0.18)), o.frame || OUT);
    if (!o.noHi) { X.beginPath(); X.moveTo(q[3][0], q[3][1]); X.lineTo(q[3][0] + (q[2][0] - q[3][0]) * 0.45, q[3][1] + (q[2][1] - q[3][1]) * 0.45); X.lineTo(q[0][0] + (q[1][0] - q[0][0]) * 0.1, q[3][1] + (q[0][1] - q[3][1]) * 0.6 + (q[1][1] - q[0][1]) * 0.1); X.closePath(); X.fillStyle = 'rgba(255,255,255,' + (side ? 0.18 : 0.38) + ')'; X.fill(); }
  }
}
function wins(f, cols, rows, z0, z1, o) {
  o = o || {}; var mu = o.mu == null ? 0.1 : o.mu, cw = (1 - 2 * mu) / cols, rh = (z1 - z0) / rows;
  var gx = o.gx == null ? 0.2 : o.gx, gz = o.gz == null ? 0.22 : o.gz;
  for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
    win(fq(f, mu + c * cw + cw * gx, mu + (c + 1) * cw - cw * gx, z0 + r * rh + rh * gz, z0 + (r + 1) * rh - rh * gz * 0.8), f.s, o);
  }
}
/* toit à deux pans ; axis 'x' : faîtage le long de x (pignon à droite), 'y' : pignon à gauche */
function gable(x0, y0, x1, y1, z, h, col, axis, wall, o) {
  o = o || {}; var xm = (x0 + x1) / 2, ym = (y0 + y1) / 2, k, t, a, b;
  if (axis === 'x') {
    fillP([P(x0, y0, z), P(x1, y0, z), P(x1, ym, z + h), P(x0, ym, z + h)], C(col, -0.08));
    if (wall) fillP([P(x1, y0, z), P(x1, y1, z), P(x1, ym, z + h)], C(wall, -0.34));
    var F = [P(x0, ym, z + h), P(x1, ym, z + h), P(x1, y1, z), P(x0, y1, z)];
    fillP(F, vg(F[0][1], F[3][1], C(col, 0.18), C(col, -0.06)));
    for (k = 1; k < 4; k++) { t = k / 4; a = P(x0, ym + (y1 - ym) * t, z + h * (1 - t)); b = P(x1, ym + (y1 - ym) * t, z + h * (1 - t)); line(a, b, C(col, -0.25, 0.7)); }
    if (o.thatch) for (k = 0; k < 18; k++) { t = RNG(); a = P(x0 + (x1 - x0) * RNG(), ym + (y1 - ym) * t, z + h * (1 - t)); line(a, [a[0] + 0.6, a[1] + 3], C(col, -0.3, 0.8)); }
    line(P(x0, ym, z + h), P(x1, ym, z + h), C(col, -0.35), LW * 1.6);
  } else {
    fillP([P(x0, y0, z), P(x0, y1, z), P(xm, y1, z + h), P(xm, y0, z + h)], C(col, 0.2));
    var G = [P(x1, y0, z), P(x1, y1, z), P(xm, y1, z + h), P(xm, y0, z + h)];
    fillP(G, vg(G[2][1], G[1][1], C(col, -0.2), C(col, -0.36)));
    if (wall) fillP([P(x0, y1, z), P(x1, y1, z), P(xm, y1, z + h)], C(wall, -0.04));
    for (k = 1; k < 4; k++) { t = k / 4; line(P(xm + (x1 - xm) * t, y0, z + h * (1 - t)), P(xm + (x1 - xm) * t, y1, z + h * (1 - t)), C(col, -0.5, 0.6)); }
    line(P(xm, y0, z + h), P(xm, y1, z + h), C(col, -0.45), LW * 1.6);
  }
}
/* toit en croupe (faîtage le long de x) */
function hip(x0, y0, x1, y1, z, h, col) {
  var ym = (y0 + y1) / 2, ins = (y1 - y0) / 2, a = P(x0 + ins, ym, z + h), b = P(x1 - ins, ym, z + h);
  fillP([P(x0, y0, z), P(x1, y0, z), b, a], C(col, -0.05));
  fillP([P(x0, y0, z), P(x0, y1, z), a], C(col, 0.2));
  var F = [P(x0, y1, z), P(x1, y1, z), b, a];
  fillP(F, vg(a[1], F[0][1], C(col, 0.15), C(col, -0.08)));
  fillP([P(x1, y1, z), P(x1, y0, z), b], C(col, -0.32));
  line(a, b, C(col, -0.4), LW * 1.5);
}
function pyr(x0, y0, x1, y1, z, h, col, em) {
  var f = em ? E : C, ap = P((x0 + x1) / 2, (y0 + y1) / 2, z + h);
  fillP([P(x0, y0, z), P(x0, y1, z), ap], f(col, 0.2));
  fillP([P(x0, y0, z), P(x1, y0, z), ap], f(col, -0.08));
  fillP([P(x0, y1, z), P(x1, y1, z), ap], f(col, 0.04));
  fillP([P(x1, y1, z), P(x1, y0, z), ap], f(col, -0.32));
}
/* cylindre vertical */
function cyl(x, y, z, r, h, col, o) {
  o = o || {}; var c = P(x, y, z), rx = r * R45, ry = rx / 2, cx = c[0], cy = c[1], f = o.em ? E : C;
  X.beginPath(); X.moveTo(cx - rx, cy); X.lineTo(cx - rx, cy - h); X.lineTo(cx + rx, cy - h); X.lineTo(cx + rx, cy); X.ellipse(cx, cy, rx, ry, 0, 0, Math.PI); X.closePath();
  var g = X.createLinearGradient(cx - rx, 0, cx + rx, 0);
  g.addColorStop(0, f(col, 0.02)); g.addColorStop(0.3, f(col, 0.16)); g.addColorStop(0.75, f(col, -0.3)); g.addColorStop(1, f(col, -0.45));
  X.fillStyle = g; X.fill(); X.strokeStyle = OUT; X.lineWidth = LW; X.stroke();
  if (!o.noTop) ell(cx, cy - h, rx, ry, f(o.top || col, o.tk == null ? 0.25 : o.tk), OUT);
  return [cx, cy - h];
}
function dome(x, y, z, r, h, col, o) {
  o = o || {}; var c = P(x, y, z), rx = r * R45, ry = rx / 2, cx = c[0], cy = c[1], f = o.em ? E : C;
  X.beginPath(); X.ellipse(cx, cy, rx, ry, 0, 0, Math.PI); X.ellipse(cx, cy, rx, h, 0, Math.PI, TAU); X.closePath();
  var g = X.createRadialGradient(cx - rx * 0.35, cy - h * 0.65, rx * 0.05, cx, cy - h * 0.3, rx * 1.25);
  g.addColorStop(0, f(col, 0.55)); g.addColorStop(0.35, f(col, 0.05)); g.addColorStop(1, f(col, -0.5));
  X.globalAlpha = o.alpha || 1; X.fillStyle = g; X.fill(); X.globalAlpha = 1; X.strokeStyle = OUT; X.lineWidth = LW; X.stroke();
  if (o.ribs) for (var k = 1; k < 4; k++) { X.beginPath(); X.ellipse(cx, cy, rx * k / 4, h, 0, Math.PI, TAU); X.strokeStyle = C(col, -0.3, 0.5); X.stroke(); }
  if (o.glass) { X.beginPath(); X.ellipse(cx - rx * 0.3, cy - h * 0.62, rx * 0.22, h * 0.14, -0.6, 0, TAU); X.fillStyle = 'rgba(255,255,255,0.55)'; X.fill(); }
  return [cx, cy - h];
}
function ball(x, y, z, rad, col) {
  var c = P(x, y, z), g = X.createRadialGradient(c[0] - rad * 0.4, c[1] - rad * 0.45, rad * 0.1, c[0], c[1], rad * 1.1);
  g.addColorStop(0, C(col, 0.32)); g.addColorStop(0.55, C(col, 0)); g.addColorStop(1, C(col, -0.38));
  ell(c[0], c[1], rad, rad * 0.92, g, OUT);
}
/* dessin sur le plan d'une face (repère : u horizontal en px, v vers le haut) */
function onFace(side, x, y, z, fn) {
  var p = P(x, y, z); X.save(); X.translate(p[0], p[1]);
  if (side === 0) X.transform(1, 0.5, 0, 1, 0, 0); else if (side === 1) X.transform(1, -0.5, 0, 1, 0, 0); else X.transform(1, 0.5, -1, 0.5, 0, 0);
  fn(); X.restore();
}
function clock(side, x, y, z, r) {
  onFace(side, x, y, z, function () {
    ell(0, 0, r, r, C('#fffbe8', side ? -0.25 : 0), OUT);
    X.strokeStyle = C('#2a2a35'); X.lineWidth = LW * 1.2; X.beginPath(); X.moveTo(0, 0); X.lineTo(0, -r * 0.7); X.moveTo(0, 0); X.lineTo(r * 0.5, 0.1); X.stroke();
  });
}
function beacon(x, y, z, col) {
  var p = P(x, y, z); if (!ICON && !NOFX) BEAC.push({ x: OX + p[0], y: OY + p[1], c: col || '#ff3b3b', ph: RNG() * 6 });
  ell(p[0], p[1], 1.6, 1.6, E(col || '#ff3b3b', -0.2), OUT);
}
function smoke(x, y, z, k) {
  var p = P(x, y, z);
  if (!ICON && !NOFX) EMIT.push({ x: OX + p[0], y: OY + p[1], k: k, ph: RNG() });
  else for (var i = 0; i < 3; i++) ell(p[0] + i * 3 * (k ? 1.6 : 1), p[1] - 6 - i * (k ? 9 : 6), (k ? 7 : 3.5) + i * 2, (k ? 6 : 3) + i * 1.6, 'rgba(240,242,248,' + (0.85 - i * 0.2) + ')');
}
function halo(x, y, z, rad, col, a) {
  if (NOHALO) return;
  var p = P(x, y, z); if (!ICON && !NOFX) GLOW.push({ x: OX + p[0], y: OY + p[1], r: rad, c: col, a: a || 0.5 });
  var g = X.createRadialGradient(p[0], p[1], 0, p[0], p[1], rad);
  g.addColorStop(0, E(col, 0.2, (a || 0.5) * 0.9)); g.addColorStop(1, E(col, 0, 0));
  X.save(); X.globalCompositeOperation = 'lighter'; X.fillStyle = g; X.fillRect(p[0] - rad, p[1] - rad, rad * 2, rad * 2); X.restore();
}
function pad(s, col, h) { box(-s, -s, s, s, 0, h || 2, col, { tk: 0.1 }); }
function flagAt(x, y, z, h, cols) {
  var b = P(x, y, z), t = P(x, y, z + h); line(b, t, C('#4a4a55'), LW * 1.4);
  for (var i = 0; i < cols.length; i++) {
    var a0 = t[0] + i * 4, a1 = a0 + 4;
    fillP([[a0, t[1] + 1 + i * 0.6], [a1, t[1] + 1 + (i + 1) * 0.6 - 1.2], [a1, t[1] + 7 + (i + 1) * 0.6 - 1.2], [a0, t[1] + 7 + i * 0.6]], C(cols[i]), false);
  }
}

/* ================= bâtiments ================= */
var TOPH = [30, 34, 44, 50, 40, 36, 60, 84, 60, 70, 50, 46, 54, 62, 72, 170, 66, 84, 66, 112, 44, 46, 100, 124, 150];
function topH(i) { return i < 25 ? TOPH[i] : 84 + ((i * 37) % 50) + 16; }

var B = [];
B[0] = function () { // tente
  var p = P(0.28, 0.26, 0);
  for (var k = 0; k < 6; k++) { var a = k / 6 * TAU; ell(p[0] + Math.cos(a) * 5, p[1] + Math.sin(a) * 2.5, 1.8, 1.3, C('#8d8a94'), OUT); }
  fillP([[p[0] - 3, p[1]], [p[0], p[1] - 9], [p[0] + 3, p[1]]], E('#ffb52e'), false);
  fillP([[p[0] - 1.5, p[1]], [p[0], p[1] - 5], [p[0] + 1.5, p[1]]], E('#fff0a0'), false);
  if (!ICON || NIGHT) halo(0.28, 0.26, 4, NIGHT ? 26 : 10, '#ff9a2e', NIGHT ? 0.55 : 0.25);
  box(-0.3, 0.12, -0.12, 0.22, 0, 4, '#8a5a32');
  gable(-0.2, -0.24, 0.2, 0.18, 0, 26, '#f28a1e', 'y', '#f6a040');
  var d = [P(-0.07, 0.18, 0), P(0.07, 0.18, 0), P(0, 0.18, 15)]; fillP(d, C('#6b2d0c'));
  line(P(0, -0.24, 26), P(0, -0.24, 32), C('#5a3a20'), LW * 1.4);
  fillP([P(0, -0.24, 32), P(0.09, -0.24, 30), P(0, -0.24, 28)], C('#ffe04a'));
};
B[1] = function () { // cabane
  box(-0.24, -0.22, 0.24, 0.22, 0, 17, '#a86a3c');
  for (var z = 4; z < 17; z += 4) { line(P(-0.24, 0.22, z), P(0.24, 0.22, z), C('#6e3f1d', 0, 0.6)); line(P(0.24, 0.22, z), P(0.24, -0.22, z), C('#5a3015', 0, 0.6)); }
  fquad(FL(-0.24, 0.24, 0.22), 0.55, 0.82, 0, 12, '#5b3418', -0.05);
  wins(FR(0.22, -0.22, 0.24), 1, 1, 6, 14, { mu: 0.3, glass: '#ffd890' });
  wins(FL(-0.24, 0.24, 0.22), 1, 1, 6, 14, { mu: 0.08, gx: 0.6, glass: '#ffd890' });
  gable(-0.3, -0.29, 0.3, 0.29, 17, 15, '#e3b85a', 'x', '#a86a3c', { thatch: 1 });
  for (var k = 0; k < 3; k++) cyl(0.33, -0.2 + k * 0.08, 0, 0.035, 3 + (k % 2) * 3, '#9b6a3a', { top: '#e8c890' });
};
B[2] = function () { // maison
  var w = pick(['#f6e7c8', '#fff1dc', '#f3dcc0']);
  box(-0.13, -0.2, -0.04, -0.11, 20, 44, '#b65a3e');
  box(-0.15, -0.22, -0.02, -0.09, 44, 47, '#7d3a28');
  box(-0.27, -0.24, 0.27, 0.24, 0, 21, w);
  fquad(FL(-0.27, 0.27, 0.24), 0.62, 0.84, 0, 13, '#8a4a28');
  ell.apply(null, [].concat(P(-0.27 + 0.54 * 0.8, 0.24, 6.5), [0.7, 0.7, C('#ffd24a')]));
  wins(FL(-0.27, 0.27, 0.24), 2, 1, 4, 18, { mu: 0.04, gx: 0.28 });
  wins(FR(0.24, -0.24, 0.27), 2, 1, 4, 18, { mu: 0.08 });
  fquad(FL(-0.27, 0.27, 0.24), 0.08, 0.26, 4, 6, '#d84a7a', 0.1);
  gable(-0.32, -0.3, 0.32, 0.3, 21, 16, pick(['#e0483e', '#d8573a', '#c94236']), 'x', w);
  for (var k = 0; k < 3; k++) { var p = P(0.36 + k * 0.03, 0.12 - k * 0.11, 0); ell(p[0], p[1], 2.2, 1.1, C('#cfc5b4'), OUT); }
};
B[3] = function () { // pavillon
  var fx = function (a, b) { for (var t = 0; t <= 1.001; t += 0.125) { var x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; line(P(x, y, 0), P(x, y, 6), C('#fff8ea', -0.1), LW * 1.8); } line(P(a[0], a[1], 5), P(b[0], b[1], 5), C('#fff8ea', -0.15), LW * 1.4); line(P(a[0], a[1], 2.5), P(b[0], b[1], 2.5), C('#fff8ea', -0.15), LW * 1.4); };
  fx([-0.46, -0.46], [0.46, -0.46]); fx([-0.46, -0.46], [-0.46, 0.46]);
  box(0.06, -0.42, 0.42, -0.2, 0, 13, '#e8dccb'); fquad(FR(-0.2, -0.42, 0.42), 0.1, 0.9, 0, 10, '#c9c2b6', 0.1);
  gable(0.04, -0.44, 0.44, -0.18, 13, 7, '#3a7fd8', 'x', '#e8dccb');
  box(-0.36, -0.36, 0.14, 0.18, 0, 30, '#fff3df');
  line(P(-0.36, 0.18, 15), P(0.14, 0.18, 15), C('#d7c3a3'), LW * 1.5); line(P(0.14, 0.18, 15), P(0.14, -0.36, 15), C('#b8a283'), LW * 1.5);
  fquad(FL(-0.36, 0.14, 0.18), 0.4, 0.6, 0, 11, '#2f5f9e');
  wins(FL(-0.36, 0.14, 0.18), 3, 2, 2, 29, { mu: 0.04, gx: 0.26 });
  wins(FR(0.18, -0.36, 0.14), 3, 2, 2, 29, { mu: 0.06, gx: 0.26 });
  hip(-0.41, -0.41, 0.19, 0.23, 30, 15, '#3a7fd8');
  ball(0.3, 0.06, 3, 4, '#3f9e3a'); ball(0.34, 0.2, 3, 3.6, '#4caf3c');
  ball(-0.34, 0.33, 3, 3.5, '#e46aa0'); ball(-0.2, 0.34, 3, 3.5, '#f2c94c'); ball(-0.06, 0.34, 3, 3.5, '#e46aa0');
  fx([0.46, -0.46], [0.46, 0.46]); fx([-0.46, 0.46], [0.46, 0.46]);
};
B[4] = function () { // boulangerie
  box(-0.28, -0.26, 0.28, 0.26, 0, 27, '#f7d6aa');
  var L = FL(-0.28, 0.28, 0.26), R = FR(0.26, -0.26, 0.28);
  fquad(L, 0.06, 0.56, 2, 13, '#ffe3a0', 0.1); wins(L, 1, 1, 2, 13, { mu: 0.06, gx: 0.04, gz: 0.04, glass: '#ffe0a0', lit: 1 });
  for (var k = 0; k < 3; k++) { var p = P(-0.28 + 0.56 * (0.15 + k * 0.13), 0.26, 4); ell(p[0] + 3, p[1] + 1.5, 3, 1.4, C('#c27a2e'), OUT); }
  fquad(L, 0.66, 0.86, 0, 13, '#7a3d1e');
  wins(L, 2, 1, 17, 26, { mu: 0.08, gx: 0.28 }); wins(R, 2, 2, 3, 26, { mu: 0.1, gx: 0.28 });
  for (k = 0; k < 8; k++) { var u0 = k / 8, u1 = (k + 1) / 8, xa = -0.3 + 0.6 * u0, xb = -0.3 + 0.6 * u1;
    fillP([P(xa, 0.26, 17), P(xb, 0.26, 17), P(xb, 0.38, 12), P(xa, 0.38, 12)], C(k % 2 ? '#fff6ee' : '#e33d3d', 0.05)); }
  for (k = 0; k < 8; k++) { var c = P(-0.3 + 0.6 * (k + 0.5) / 8, 0.38, 12); X.beginPath(); X.arc(c[0], c[1], 2.5, 0, Math.PI); X.fillStyle = C(k % 2 ? '#fff6ee' : '#e33d3d', -0.05); X.fill(); }
  box(-0.3, -0.28, 0.3, 0.28, 27, 30, '#8a4b2a');
  fillP([P(-0.26, -0.24, 30), P(0.26, -0.24, 30), P(0.26, 0.24, 30), P(-0.26, 0.24, 30)], C('#c9a27a', -0.2), false);
  onFace(0, -0.28 + 0.56 * 0.85, 0.26, 23, function () { ell(0, 0, 6, 4.2, C('#6b3a1c'), OUT); ell(0, 0, 4, 2.3, C('#f2b45a'), OUT); });
  box(0.12, -0.12, 0.2, -0.04, 30, 40, '#a7a7b0'); smoke(0.16, -0.08, 40, 0);
};
B[5] = function () { // supérette
  box(-0.36, -0.3, 0.36, 0.3, 0, 23, '#f4f4ee');
  var L = FL(-0.36, 0.36, 0.3), R = FR(0.3, -0.3, 0.36);
  wins(L, 3, 1, 1, 14, { mu: 0.04, gx: 0.04, gz: 0.04, glass: '#a9e6ff', lit: 1 });
  fquad(L, 0.36, 0.64, 0, 12, '#5fc3e8', 0.15);
  line(fq(L, 0.5, 0.5, 0, 12)[0], fq(L, 0.5, 0.5, 0, 12)[3], OUT);
  fquad(L, 0, 1, 15, 22, '#22a85a'); fquad(R, 0, 1, 15, 22, '#22a85a');
  fquad(L, 0, 1, 17.6, 19.4, '#ffffff', 0, false); fquad(R, 0, 1, 17.6, 19.4, '#ffffff', 0, false);
  wins(R, 2, 1, 2, 13, { mu: 0.12, gx: 0.15 });
  box(-0.38, -0.32, 0.38, 0.32, 23, 25, '#d8d8d0');
  box(-0.2, -0.2, -0.06, -0.06, 25, 30, '#b8bcc6'); box(0.02, -0.22, 0.16, -0.1, 25, 29, '#b8bcc6');
  var cols = ['#e8463a', '#f6c33a', '#7ac943', '#ff8f2e'];
  for (var k = 0; k < 4; k++) { var x = -0.32 + k * 0.1; box(x, 0.34, x + 0.08, 0.44, 0, 4, '#b07a45'); var c = P(x + 0.04, 0.39, 4); for (var j = 0; j < 3; j++) ell(c[0] - 2 + j * 2, c[1] - 1, 1.3, 1.1, C(cols[k]), false); }
  line(P(0.42, 0.42, 0), P(0.42, 0.42, 34), C('#55555f'), LW * 1.6);
  var s = P(0.42, 0.42, 38); ell(s[0], s[1], 6, 6, C('#22a85a'), OUT); ell(s[0], s[1], 3.4, 3.4, C('#ffffff'), false);
};
B[6] = function () { // école
  box(-0.4, -0.22, 0.4, 0.2, 0, 26, '#c9573f');
  var L = FL(-0.4, 0.4, 0.2), R = FR(0.2, -0.22, 0.4);
  for (var z = 3; z < 25; z += 3) { line(P(-0.4, 0.2, z), P(0.4, 0.2, z), C('#9a3c2a', 0, 0.45)); line(P(0.4, 0.2, z), P(0.4, -0.22, z), C('#6a2a1c', 0, 0.45)); }
  wins(L, 6, 2, 3, 25, { mu: 0.03, gx: 0.22, frame: C('#fff3e6') }); wins(R, 2, 2, 3, 25, { gx: 0.25, frame: C('#fff3e6') });
  fquad(L, 0, 1, 24, 26, '#fff3e6', 0, false);
  gable(-0.43, -0.25, 0.43, 0.23, 26, 11, '#5d6f8a', 'x', '#c9573f');
  flagAt(0.33, -0.1, 33, 22, ['#2f5bd8', '#ffffff', '#e83a3a']);
  box(-0.1, 0.02, 0.1, 0.32, 0, 46, '#d9684c');
  for (z = 3; z < 46; z += 3) line(P(-0.1, 0.32, z), P(0.1, 0.32, z), C('#9a3c2a', 0, 0.4));
  fquad(FL(-0.1, 0.1, 0.32), 0.25, 0.75, 0, 12, '#3b5c8f');
  fillP(fq(FL(-0.1, 0.1, 0.32), 0.25, 0.75, 12, 15), C('#fff3e6'));
  clock(0, 0, 0.32, 34, 5.2);
  box(-0.12, 0, 0.12, 0.34, 46, 48, '#fff3e6');
  pyr(-0.12, 0, 0.12, 0.34, 48, 16, '#3b5c8f');
};
var BUILD7 = ['#f0b46a', '#8fc6e8', '#f08f7a', '#b9d98a', '#e9d9bd', '#c7a8e8'];
B[7] = function () { // immeuble
  var c = pick(BUILD7), aw = pick(['#e33d3d', '#2f8fd8', '#2fae6a']);
  box(-0.3, -0.3, 0.3, 0.3, 0, 76, c);
  var L = FL(-0.3, 0.3, 0.3), R = FR(0.3, -0.3, 0.3);
  fquad(L, 0, 1, 0, 12, '#5a5f6e', 0.25); fquad(R, 0, 1, 0, 12, '#5a5f6e', 0.25);
  wins(L, 2, 1, 0, 11, { mu: 0.06, gx: 0.06, gz: 0.08, glass: '#ffe7b0', lit: 1 }); wins(R, 3, 1, 0, 11, { mu: 0.06, gx: 0.12, gz: 0.08 });
  for (var k = 0; k < 6; k++) fillP([P(-0.3 + k * 0.1, 0.3, 12), P(-0.2 + k * 0.1, 0.3, 12), P(-0.2 + k * 0.1, 0.38, 9), P(-0.3 + k * 0.1, 0.38, 9)], C(k % 2 ? '#ffffff' : aw));
  wins(L, 3, 5, 14, 74, {}); wins(R, 3, 5, 14, 74, {});
  for (k = 1; k < 5; k++) { var z = 14 + k * 12; line(P(-0.3, 0.3, z), P(0.3, 0.3, z), C(c, -0.25, 0.7)); line(P(0.3, 0.3, z), P(0.3, -0.3, z), C(c, -0.5, 0.7)); }
  box(-0.32, -0.32, 0.32, 0.32, 76, 79, c, { tk: -0.15 });
  fillP([P(-0.27, -0.27, 79), P(0.27, -0.27, 79), P(0.27, 0.27, 79), P(-0.27, 0.27, 79)], C('#9a9aa6', -0.1), false);
  var t = cyl(-0.1, -0.12, 79, 0.08, 9, '#9b6a44', { top: '#7a5030' }); pyr(-0.17, -0.19, -0.03, -0.05, 88, 5, '#7a5030');
  box(0.08, 0.06, 0.18, 0.16, 79, 83, '#c8ccd6');
  line(P(0.16, -0.16, 79), P(0.16, -0.16, 96), C('#55555f'), LW * 1.3); beacon(0.16, -0.16, 97);
};
B[8] = function () { // hôpital
  box(-0.34, -0.3, 0.34, 0.2, 0, 50, '#f3f6fb');
  var L = FL(-0.34, 0.34, 0.2), R = FR(0.2, -0.3, 0.34);
  wins(L, 5, 4, 4, 48, { mu: 0.04, glass: '#7cc8ee' }); wins(R, 4, 4, 4, 48, { mu: 0.05, glass: '#7cc8ee' });
  fquad(L, 0, 1, 0, 3, '#2f7fd8', 0.1, false);
  onFace(0, 0, 0.2, 40, function () { X.fillStyle = C('#e8333a'); X.strokeStyle = OUT; X.lineWidth = LW; X.beginPath(); X.rect(-2.4, -8, 4.8, 16); X.rect(-8, -2.4, 16, 4.8); X.fill(); });
  box(-0.36, -0.32, 0.36, 0.22, 50, 52, '#dfe5ee', { tk: 0.05 });
  onFace(2, 0, -0.05, 52, function () {
    ell(0, 0, 7.5, 7.5, C('#4a5262'), false); ell(0, 0, 6.5, 6.5, false, C('#ffd23f'));
    X.strokeStyle = C('#ffffff'); X.lineWidth = 1.6; X.beginPath(); X.moveTo(-2.5, -3.5); X.lineTo(-2.5, 3.5); X.moveTo(2.5, -3.5); X.lineTo(2.5, 3.5); X.moveTo(-2.5, 0); X.lineTo(2.5, 0); X.stroke();
  });
  box(-0.16, 0.2, 0.22, 0.42, 0, 12, '#e8edf5');
  fquad(FL(-0.16, 0.22, 0.42), 0.3, 0.7, 0, 9, '#8fd8f8', 0.1);
  fquad(FL(-0.16, 0.22, 0.42), 0, 1, 9.5, 12, '#e8333a', 0, false);
  box(0.3, 0.3, 0.46, 0.4, 0, 7, '#ffffff'); fquad(FL(0.3, 0.46, 0.4), 0, 1, 2.5, 4, '#e8333a', 0, false); beacon(0.38, 0.35, 8, '#3b8bff');
};
B[9] = function () { // usine
  var stripes = function (x, y, h) { var z = 0, i = 0; while (z < h) { var s = Math.min(9, h - z); cyl(x, y, z, 0.075, s + 0.01, i % 2 ? '#e84a3a' : '#f2f2f2', { noTop: z + s < h }); z += s; i++; } smoke(x, y, h, 0); };
  stripes(-0.28, -0.3, 66); stripes(-0.06, -0.36, 56);
  box(-0.38, -0.2, 0.3, 0.3, 0, 22, '#94a2b4');
  var L = FL(-0.38, 0.3, 0.3), R = FR(0.3, -0.2, 0.3);
  wins(L, 4, 1, 12, 20, { mu: 0.04, gx: 0.1 });
  fquad(L, 0.62, 0.92, 0, 11, '#3f4652'); fquad(L, 0.62, 0.92, 9, 11, '#f2c21f', 0, false);
  for (var k = 0; k < 4; k++) fquad(L, 0.62 + k * 0.075, 0.66 + k * 0.075, 9, 11, '#2b2b33', 0, false);
  wins(R, 2, 1, 4, 18, { gx: 0.2 });
  for (k = 0; k < 3; k++) { var xa = -0.38 + k * 0.227; gable(xa, -0.2, xa + 0.227, 0.3, 22, 10, '#6d7a8c', 'y', '#94a2b4'); }
  cyl(0.38, 0.22, 0, 0.07, 14, '#c9ced8'); cyl(0.38, 0.04, 0, 0.07, 14, '#c9ced8');
};
B[10] = function () { // gare
  box(-0.4, -0.28, 0.4, 0.28, 0, 16, '#efe0c4');
  var L = FL(-0.4, 0.4, 0.28); wins(L, 6, 1, 2, 14, { mu: 0.03, gx: 0.18 }); wins(FR(0.28, -0.28, 0.4), 3, 1, 2, 14, { gx: 0.2 });
  var x0 = -0.38, x1 = 0.38, yc = 0, ry = 0.26, z = 16, h = 22, n = 14, k, t0, t1;
  var A = function (x, t) { return P(x, yc + ry * Math.cos(t), z + h * Math.sin(t)); };
  for (k = n - 1; k >= 0; k--) {
    t0 = k / n * Math.PI; t1 = (k + 1) / n * Math.PI;
    var sh = 0.35 - 0.5 * Math.abs(Math.cos((t0 + t1) / 2 - 0.4));
    fillP([A(x0, t0), A(x0, t1), A(x1, t1), A(x1, t0)], C('#8fd3f0', sh - 0.05), C('#8fd3f0', -0.4, 0.5));
  }
  for (var j = 0; j <= 6; j++) { var xx = x0 + (x1 - x0) * j / 6; X.beginPath(); for (k = 0; k <= 10; k++) { var p = A(xx, k / 10 * Math.PI * 0.8); k ? X.lineTo(p[0], p[1]) : X.moveTo(p[0], p[1]); } X.strokeStyle = C('#4a5a6a'); X.lineWidth = LW * 1.2; X.stroke(); }
  X.beginPath(); for (k = 0; k <= n; k++) { p = A(x1, k / n * Math.PI); k ? X.lineTo(p[0], p[1]) : X.moveTo(p[0], p[1]); } X.closePath();
  X.fillStyle = C('#6fb8dc', -0.2); X.fill(); X.strokeStyle = OUT; X.lineWidth = LW; X.stroke();
  for (k = 1; k < 4; k++) line(P(x1, yc, z), A(x1, k / 4 * Math.PI), C('#3a4a5a', 0, 0.8));
  box(-0.44, 0.06, -0.24, 0.34, 0, 42, '#dcb98a');
  wins(FL(-0.44, -0.24, 0.34), 1, 2, 4, 28, { mu: 0.25, gx: 0.1 });
  clock(0, -0.34, 0.34, 35, 5); clock(1, -0.24, 0.2, 35, 4.6);
  box(-0.46, 0.04, -0.22, 0.36, 42, 44, '#b48d5e');
  pyr(-0.46, 0.04, -0.22, 0.36, 44, 12, '#3f8f6a');
};
B[11] = function () { // centre commercial
  box(-0.44, -0.38, 0.44, 0.38, 0, 30, '#eef1f5');
  var L = FL(-0.44, 0.44, 0.38), R = FR(0.38, -0.38, 0.44);
  wins(L, 8, 2, 3, 28, { mu: 0.02, gx: 0.06, gz: 0.1, glass: '#6fd6ea' }); wins(R, 7, 2, 3, 28, { mu: 0.02, gx: 0.06, gz: 0.1, glass: '#6fd6ea' });
  fquad(L, 0.06, 0.4, 24, 29, '#ff4f9a'); fquad(L, 0.08, 0.38, 25.6, 27.4, '#ffffff', 0, false);
  fquad(R, 0.55, 0.92, 24, 29, '#ffb52e');
  box(-0.12, 0.38, 0.18, 0.48, 9, 11, '#ff4f9a');
  box(-0.46, -0.4, 0.46, 0.4, 30, 32, '#d0d6de', { tk: 0.05 });
  for (var k = 0; k < 5; k++) line(P(-0.4 + k * 0.08, 0.08, 32), P(-0.4 + k * 0.08, 0.34, 32), C('#ffffff', 0, 0.8));
  dome(0.1, -0.1, 32, 0.2, 12, '#9fe8ff', { glass: 1, ribs: 1 });
  box(-0.36, -0.34, -0.22, -0.2, 32, 37, '#b8bcc6');
  if (NIGHT) halo(0, 0.42, 14, 30, '#ff7ac0', 0.35);
};
B[12] = function () { // stade
  var pole = function (x, y) { line(P(x, y, 0), P(x, y, 42), C('#6a6f7a'), LW * 1.8); var p = P(x, y, 44); fillP([[p[0] - 4, p[1] - 2], [p[0] + 4, p[1] - 2], [p[0] + 4, p[1] + 2], [p[0] - 4, p[1] + 2]], NIGHT ? E('#fffbe0') : C('#d8dde6'), OUT); if (NIGHT) halo(x, y, 44, 22, '#fff4c0', 0.6); };
  pole(-0.45, -0.45);
  var c = P(0, 0, 0), rx = 0.47 * R45, h = 16;
  cyl(0, 0, 0, 0.47, h, '#e6e9f0', { noTop: 1 });
  var cols = ['#d9dde6', '#e8453c', '#ffffff', '#2f6fd8', '#e8453c', '#2f6fd8'];
  for (var k = 0; k < 6; k++) { var r = rx * (1 - k * 0.075); ell(c[0], c[1] - h + k * 1.4, r, r / 2, C(cols[k], k ? -0.05 : 0.1), k ? false : OUT); }
  var fr = rx * 0.56, fy = c[1] - h + 9;
  X.save(); X.beginPath(); X.ellipse(c[0], fy, fr, fr / 2, 0, 0, TAU); X.clip();
  for (k = -6; k < 6; k++) fillP([[c[0] + k * 7, fy - 20], [c[0] + k * 7 + 3.5, fy - 20], [c[0] + k * 7 + 3.5 + 20, fy + 20], [c[0] + k * 7 + 20, fy + 20]], C(k % 2 ? '#4fbf3a' : '#5ccc46'), false);
  X.restore(); ell(c[0], fy, fr, fr / 2, false, C('#2a5a20', 0, 0.6));
  X.strokeStyle = C('#ffffff', 0, 0.85); X.lineWidth = LW * 1.1; X.beginPath(); X.ellipse(c[0], fy, fr * 0.25, fr * 0.125, 0, 0, TAU); X.moveTo(c[0] - fr * 0.45, fy - fr * 0.22); X.lineTo(c[0] + fr * 0.45, fy + fr * 0.22); X.stroke();
  pole(-0.47, 0.47); pole(0.47, -0.47);
};
B[13] = function () { // port
  fillP([P(0.04, -0.5, -3), P(0.5, -0.5, -3), P(0.5, 0.5, -3), P(0.04, 0.5, -3)], vg(P(0.3, -0.5, -3)[1], P(0.5, 0.5, -3)[1], C('#58c2f0'), C('#2b8fd0')), false);
  for (var k = 0; k < 5; k++) { var a = P(0.14 + RNG() * 0.3, -0.4 + RNG() * 0.8, -3); line(a, [a[0] + 5, a[1] + 2.5], 'rgba(255,255,255,0.7)'); }
  box(-0.5, -0.5, 0.04, 0.5, -3, 4, '#b9b1a3', { tk: 0.12 });
  for (k = 0; k < 6; k++) { var p = P(0.04, -0.4 + k * 0.17, 4); ell(p[0], p[1] - 0.5, 1.3, 0.8, C('#4a4a52'), false); }
  var CC = ['#e8453c', '#2f6fd8', '#2fae6a', '#ff9a2e', '#f2c21f', '#8a4be8'];
  var cont = function (x, y, z) { var c = pick(CC); box(x, y, x + 0.12, y + 0.24, z, z + 8, c); for (var j = 1; j < 5; j++) line(P(x + 0.12 * j / 5, y + 0.24, z + 1), P(x + 0.12 * j / 5, y + 0.24, z + 7), C(c, -0.3, 0.7)); };
  cont(-0.44, -0.44, 4); cont(-0.3, -0.44, 4); cont(-0.44, -0.44, 12); cont(-0.44, -0.16, 4); cont(-0.3, -0.16, 4); cont(-0.3, -0.16, 12);
  var Y = '#f2b81f';
  box(-0.12, -0.32, -0.08, -0.28, 4, 56, Y); box(-0.12, 0.22, -0.08, 0.26, 4, 56, Y);
  box(-0.13, -0.33, -0.07, 0.27, 52, 57, Y);
  box(0.12, -0.06, 0.4, 0.12, -3, 3, '#2b4f8a', { top: '#c9d1dc' }); box(0.15, -0.03, 0.24, 0.09, 3, 9, '#ffffff');
  cont(0.27, -0.04, 3);
  box(-0.26, -0.06, 0.48, 0, 56, 60, Y); box(-0.18, -0.1, -0.06, 0.04, 60, 66, '#e8453c');
  line(P(0.36, -0.03, 56), P(0.36, -0.03, 20), C('#333'), LW); box(0.3, -0.1, 0.42, 0.04, 14, 20, '#e8453c');
  box(-0.12, 0.22, -0.08, 0.26, 4, 52, Y); box(0.0, 0.22, 0.04, 0.26, 4, 54, Y);
  beacon(0.48, -0.03, 61);
};
B[14] = function () { // aéroport
  fillP([P(-0.5, -0.5, 1), P(0.5, -0.5, 1), P(0.5, 0.5, 1), P(-0.5, 0.5, 1)], C('#7a828f'), false);
  fillP([P(-0.5, 0.0, 1.2), P(0.5, 0.0, 1.2), P(0.5, 0.3, 1.2), P(-0.5, 0.3, 1.2)], C('#4a505c'), false);
  for (var k = 0; k < 5; k++) fillP([P(-0.45 + k * 0.2, 0.14, 1.3), P(-0.36 + k * 0.2, 0.14, 1.3), P(-0.36 + k * 0.2, 0.16, 1.3), P(-0.45 + k * 0.2, 0.16, 1.3)], C('#ffffff'), false);
  for (k = 0; k < 6; k++) { var p = P(-0.48 + k * 0.19, 0.31, 1.5); ell(p[0], p[1], 0.9, 0.5, NIGHT ? E('#7fd0ff') : C('#d0e8ff'), false); }
  box(-0.46, -0.46, -0.04, -0.2, 1, 14, '#dfe7ef');
  wins(FL(-0.46, -0.04, -0.2), 5, 1, 3, 12, { mu: 0.03, gx: 0.08, gz: 0.08, glass: '#6fb8e8' });
  wins(FR(-0.2, -0.46, -0.04), 2, 1, 3, 12, { gx: 0.08, glass: '#6fb8e8' });
  cyl(0.24, -0.3, 1, 0.055, 54, '#f2f4f8');
  cyl(0.24, -0.3, 55, 0.11, 2, '#c8ced8', { noTop: 0 });
  var cab = cyl(0.24, -0.3, 57, 0.1, 9, NIGHT ? '#3a5f8a' : '#3fa0c8', { top: '#e2e6ee' });
  if (NIGHT) { X.save(); X.globalAlpha = 0.6; cyl(0.24, -0.3, 58, 0.1, 6, '#ffd56a', { em: 1, noTop: 1 }); X.restore(); }
  dome(0.24, -0.3, 66, 0.06, 4, '#e2e6ee'); line([cab[0], cab[1] - 6], [cab[0], cab[1] - 16], C('#555'), LW * 1.2); beacon(0.24, -0.3, 82);
  var c = P(0.02, 0.16, 6), s = P(0.02, 0.16, 1.4);
  ell(s[0] + 3, s[1], 16, 4, 'rgba(0,0,0,0.25)', false);
  X.save(); X.translate(c[0], c[1]); X.scale(1, 0.6); X.rotate(0.46);
  X.fillStyle = C('#f4f7fb'); X.strokeStyle = OUT; X.lineWidth = LW * 1.4;
  X.beginPath(); X.moveTo(-3, -16); X.lineTo(3, -16); X.lineTo(22, -2); X.lineTo(22, 2); X.lineTo(3, 16); X.lineTo(-3, 16); X.lineTo(-1, 2); X.lineTo(-1, -2); X.closePath(); X.fill(); X.stroke();
  X.beginPath(); X.moveTo(-20, -2.4); X.quadraticCurveTo(-24, 0, -20, 2.4); X.lineTo(20, 2.4); X.quadraticCurveTo(26, 0, 20, -2.4); X.closePath(); X.fill(); X.stroke();
  X.beginPath(); X.moveTo(-18, 0); X.lineTo(-23, -8); X.lineTo(-20, -8); X.lineTo(-14, 0); X.closePath(); X.fillStyle = C('#e8453c'); X.fill(); X.stroke();
  X.restore();
};
B[15] = function () { // gratte-ciel
  var g = '#3f9be8';
  var tier = function (s, z0, z1, rows) {
    box(-s, -s, s, s, z0, z1, g, { top: '#cfe8ff' });
    var L = FL(-s, s, s), R = FR(s, -s, s);
    wins(L, 4, rows, z0 + 2, z1 - 2, { mu: 0.05, gx: 0.12, gz: 0.12, glass: '#9fdcff', noHi: 1, lit: 0.55, frame: false });
    wins(R, 4, rows, z0 + 2, z1 - 2, { mu: 0.05, gx: 0.12, gz: 0.12, glass: '#9fdcff', noHi: 1, lit: 0.55, frame: false });
    if (!NIGHT) { fillP([P(-s, s, z0 + (z1 - z0) * 0.25), P(-s + s * 0.6, s, z0), P(-s + s * 1.1, s, z0), P(-s, s, z0 + (z1 - z0) * 0.55)], 'rgba(255,255,255,0.28)', false);
      fillP([P(s, s - s * 0.5, z1), P(s, s - s * 1.0, z1), P(s, -s * 0.6, z0 + (z1 - z0) * 0.4), P(s, s * 0.1, z0 + (z1 - z0) * 0.4)], 'rgba(255,255,255,0.12)', false); }
    box(-s - 0.01, -s - 0.01, s + 0.01, s + 0.01, z1 - 1.5, z1 + 1.5, '#d8e6f4', { tk: 0.2 });
  };
  tier(0.3, 0, 82, 12); tier(0.24, 83, 122, 6); tier(0.16, 123.5, 146, 3);
  box(-0.06, -0.06, 0.06, 0.06, 147.5, 153, '#a8b4c4');
  line(P(0, 0, 153), P(0, 0, 172), C('#c0c8d4'), LW * 1.6); beacon(0, 0, 173);
};
B[16] = function () { // centrale
  var tower = function (x, y, r, h) {
    var c = P(x, y, 0), rb = r * R45, rt = rb * 0.7, rw = rb * 0.62, cx = c[0], cy = c[1];
    X.beginPath(); X.moveTo(cx - rb, cy); X.quadraticCurveTo(cx - rw, cy - h * 0.55, cx - rt, cy - h); X.lineTo(cx + rt, cy - h); X.quadraticCurveTo(cx + rw, cy - h * 0.55, cx + rb, cy); X.ellipse(cx, cy, rb, rb / 2, 0, 0, Math.PI); X.closePath();
    var gr = X.createLinearGradient(cx - rb, 0, cx + rb, 0); gr.addColorStop(0, C('#e4e6ec', 0)); gr.addColorStop(0.3, C('#e4e6ec', 0.2)); gr.addColorStop(1, C('#e4e6ec', -0.45));
    X.fillStyle = gr; X.fill(); X.strokeStyle = OUT; X.lineWidth = LW; X.stroke();
    X.beginPath(); X.moveTo(cx - rb * 0.98, cy - 4); X.lineTo(cx + rb * 0.98, cy - 4); X.strokeStyle = C('#e8453c', 0, 0.8); X.lineWidth = 2.2; X.stroke();
    ell(cx, cy - h, rt, rt / 2, C('#4a4e58'), OUT); ell(cx, cy - h + 1, rt * 0.82, rt * 0.38, C('#2a2d35'), false);
    smoke(x, y, h, 1);
  };
  tower(-0.2, -0.16, 0.2, 54); tower(0.16, -0.26, 0.17, 46);
  box(-0.06, 0.12, 0.3, 0.42, 0, 14, '#cfd5de');
  wins(FL(-0.06, 0.3, 0.42), 3, 1, 3, 12, { gx: 0.2 });
  fquad(FL(-0.06, 0.3, 0.42), 0, 1, 12, 14, '#f2c21f', 0, false);
  cyl(-0.3, 0.26, 0, 0.13, 16, '#dfe3ea', { noTop: 1 }); dome(-0.3, 0.26, 16, 0.13, 12, '#dfe3ea', { ribs: 1 });
  line(P(0.38, 0.0, 0), P(0.38, 0.0, 34), C('#6a6f7a'), LW * 1.5); line(P(0.32, 0.0, 30), P(0.44, 0.0, 30), C('#6a6f7a'), LW * 1.2); beacon(0.38, 0, 35);
};
B[17] = function () { // pont géant
  fillP([P(-0.5, -0.5, -3), P(0.5, -0.5, -3), P(0.5, 0.5, -3), P(-0.5, 0.5, -3)], vg(P(0, -0.5, -3)[1], P(0, 0.5, -3)[1], C('#5cc6f2'), C('#2f8fd0')), false);
  for (var k = 0; k < 6; k++) { var a = P(-0.4 + RNG() * 0.8, -0.4 + RNG() * 0.8, -3); line(a, [a[0] + 5, a[1] + 2.5], 'rgba(255,255,255,0.6)'); }
  var R = '#d8452f', zd = 20, ht = 82, px = [-0.26, 0.26], k2;
  var cable = function (y) {
    X.beginPath(); var a = P(-0.5, y, zd + 2); X.moveTo(a[0], a[1]);
    var t0 = P(px[0], y, ht), t1 = P(px[1], y, ht), mid = P(0, y, zd + 6), e = P(0.5, y, zd + 2);
    X.quadraticCurveTo((a[0] + t0[0]) / 2 + 2, (a[1] + t0[1]) / 2 + 8, t0[0], t0[1]);
    X.quadraticCurveTo(mid[0], mid[1] + 6, t1[0], t1[1]);
    X.quadraticCurveTo((e[0] + t1[0]) / 2 - 2, (e[1] + t1[1]) / 2 + 8, e[0], e[1]);
    X.strokeStyle = C(R, -0.1); X.lineWidth = LW * 1.6; X.stroke();
    for (var j = 1; j < 10; j++) { var xx = -0.45 + j * 0.09; if (Math.abs(Math.abs(xx) - 0.26) < 0.04) continue; var d = Math.abs(Math.abs(xx) - 0.26); var zt = Math.abs(xx) < 0.26 ? zd + 6 + (ht - zd - 6) * Math.pow(d / 0.26, 2) * 0.95 : ht - (ht - zd) * Math.min(1, d / 0.24); line(P(xx, y, zd + 2), P(xx, y, zt), C(R, 0.1, 0.55)); }
  };
  for (k2 = 0; k2 < 2; k2++) { box(px[k2] - 0.04, -0.15, px[k2] + 0.04, 0.15, -3, 4, '#a9a39a'); box(px[k2] - 0.03, -0.14, px[k2] + 0.03, -0.08, 4, ht, R); }
  cable(-0.11);
  box(-0.5, -0.1, 0.5, 0.1, zd - 4, zd, R, { top: '#5a5f6a', tk: 0 });
  for (k = 0; k < 5; k++) line(P(-0.48 + k * 0.24, 0, zd + 0.1), P(-0.4 + k * 0.24, 0, zd + 0.1), C('#ffffff', 0, 0.9));
  var car = function (x, y, c) { box(x, y, x + 0.07, y + 0.04, zd, zd + 3, c); };
  car(-0.36, -0.07, '#ffd23f'); car(0.1, 0.03, '#3fa0e8'); car(0.3, -0.07, '#ffffff');
  for (k = 0; k < 2; k++) { box(px[k] - 0.03, 0.08, px[k] + 0.03, 0.14, 4, ht, R); box(px[k] - 0.035, -0.15, px[k] + 0.035, 0.15, ht - 22, ht - 17, R); box(px[k] - 0.035, -0.15, px[k] + 0.035, 0.15, ht - 3, ht + 1, R); beacon(px[k], 0.11, ht + 2); }
  cable(0.11);
};
B[18] = function () { // base orbitale
  cyl(0, 0, 0, 0.46, 3, '#c7ccd6', { tk: 0.15 });
  var c = P(0, 0, 3); ell(c[0], c[1], 0.38 * R45, 0.19 * R45, false, E('#46d8ff', 0, 0.7));
  box(0.12, -0.42, 0.34, -0.26, 3, 11, '#dfe4ec'); wins(FL(0.12, 0.34, -0.26), 2, 1, 4, 10, { glass: '#7fd8ff' });
  dome(-0.1, -0.08, 3, 0.28, 30, '#eef2f8', { ribs: 1 });
  var d = P(-0.1, -0.08, 3); X.save(); X.beginPath(); X.ellipse(d[0], d[1], 0.28 * R45, 30, 0, Math.PI, TAU); X.clip();
  X.fillStyle = NIGHT ? E('#7ae4ff', 0, 0.75) : C('#4fb8e8', 0, 0.9); X.fillRect(d[0] - 20, d[1] - 18, 40, 4); X.restore();
  line(P(0.26, 0.24, 3), P(0.26, 0.24, 22), C('#8a909c'), LW * 2.4);
  var p = P(0.26, 0.24, 26); X.save(); X.translate(p[0], p[1]); X.rotate(-0.55);
  var g = X.createRadialGradient(-3, -2, 1, 0, 0, 14); g.addColorStop(0, C('#ffffff')); g.addColorStop(1, C('#b8c0cc'));
  ell(0, 0, 13, 6, g, OUT); ell(0.8, 0.6, 9, 3.6, C('#9aa4b2', 0, 0.6), false);
  line([0, 0], [-1, -11], C('#6a707c'), LW * 1.2); line([-9, 2], [-1, -11], C('#6a707c', 0, 0.8)); line([9, 2], [-1, -11], C('#6a707c', 0, 0.8));
  X.restore(); beacon(0.255, 0.23, 38, '#ff3b3b');
  line(P(-0.38, 0.3, 3), P(-0.38, 0.3, 30), C('#8a909c'), LW * 1.3); beacon(-0.38, 0.3, 31, '#46d8ff');
};
B[19] = function () { // spatioport
  cyl(0, 0, 0, 0.47, 4, '#b8bcc6', { tk: 0.1 });
  var c = P(0.06, 0.06, 4); ell(c[0], c[1], 0.2 * R45, 0.1 * R45, false, C('#f2c21f')); ell(c[0], c[1], 0.12 * R45, 0.06 * R45, C('#3a3d46'), false);
  var tx = -0.24, ty = -0.2, H = 96;
  box(tx - 0.05, ty - 0.05, tx + 0.05, ty + 0.05, 4, H, '#d8452f', { tk: 0.1 });
  for (var z = 8; z < H; z += 8) { line(P(tx - 0.05, ty + 0.05, z), P(tx + 0.05, ty + 0.05, z + 8), C('#7a1f12', 0, 0.8)); line(P(tx + 0.05, ty + 0.05, z), P(tx + 0.05, ty - 0.05, z + 8), C('#5a150c', 0, 0.8)); line(P(tx - 0.05, ty + 0.05, z), P(tx + 0.05, ty + 0.05, z), C('#7a1f12', 0, 0.6)); }
  box(tx + 0.05, ty - 0.02, 0.04, ty + 0.02, 70, 73, '#d8452f');
  beacon(tx, ty, H + 2);
  var x = 0.06, y = 0.06, r = 0.075, b = P(x, y, 8), rx = r * R45;
  var fin = function (dx, col) { fillP([[b[0] + dx * rx * 0.6, b[1] - 18], [b[0] + dx * rx * 2.3, b[1] + 2], [b[0] + dx * rx * 0.8, b[1] - 2]], C(col, dx > 0 ? -0.3 : 0)); };
  fin(-1, '#e8453c');
  cyl(x, y, 6, r, 70, '#f4f6fa', { noTop: 1 });
  for (var k = 0; k < 2; k++) { var q = P(x, y, 22 + k * 30); X.beginPath(); X.ellipse(q[0], q[1], rx, rx / 2, 0, 0, Math.PI); X.lineTo(q[0] - rx, q[1] - 4); X.ellipse(q[0], q[1] - 4, rx, rx / 2, 0, Math.PI, 0, true); X.closePath(); X.fillStyle = C('#2a2d35'); X.fill(); }
  var tp = P(x, y, 76); X.beginPath(); X.moveTo(tp[0] - rx, tp[1]); X.quadraticCurveTo(tp[0] - rx, tp[1] - 14, tp[0], tp[1] - 22); X.quadraticCurveTo(tp[0] + rx, tp[1] - 14, tp[0] + rx, tp[1]); X.ellipse(tp[0], tp[1], rx, rx / 2, 0, 0, Math.PI); X.closePath();
  var gg = X.createLinearGradient(tp[0] - rx, 0, tp[0] + rx, 0); gg.addColorStop(0, C('#e8453c', 0.1)); gg.addColorStop(0.35, C('#e8453c', 0.25)); gg.addColorStop(1, C('#e8453c', -0.4));
  X.fillStyle = gg; X.fill(); X.strokeStyle = OUT; X.lineWidth = LW; X.stroke();
  fin(1, '#e8453c');
  var w = P(x - 0.02, y + 0.07, 60); ell(w[0], w[1], 1.8, 2.2, NIGHT ? E('#ffd56a') : C('#4fb8e8'), OUT);
  if (NIGHT) halo(x, y, 8, 20, '#ff9a4a', 0.4);
};
B[20] = function () { // colonie lunaire
  cyl(0, 0, 0, 0.47, 3, '#b9bcc6', { tk: 0.1 });
  var crater = function (x, y, r) { var p = P(x, y, 3); ell(p[0], p[1], r, r / 2, C('#8f939e'), false); ell(p[0] + 0.5, p[1] + 0.3, r * 0.75, r * 0.35, C('#a3a7b2'), false); };
  crater(0.22, -0.28, 5); crater(-0.3, 0.22, 4); crater(0.3, 0.3, 3);
  fillP([P(0.1, -0.44, 4), P(0.3, -0.44, 4), P(0.3, -0.34, 8), P(0.1, -0.34, 8)], C('#2a3f8a', 0.1)); fillP([P(0.32, -0.44, 4), P(0.46, -0.44, 4), P(0.46, -0.34, 8), P(0.32, -0.34, 8)], C('#2a3f8a', 0.1));
  var tube = function (a, b) { line(a, b, C('#cfd3dc'), 3.2); line(a, b, C('#ffffff', 0, 0.5), 1); };
  tube(P(-0.16, -0.12, 6), P(0.18, 0.02, 5)); tube(P(-0.16, -0.12, 6), P(-0.12, 0.26, 5));
  dome(-0.16, -0.12, 3, 0.22, 22, '#dfe2ea', { ribs: 1 });
  wins(FL(-0.4, 0.06, 0.1), 3, 1, 4, 8, { mu: 0.2, gx: 0.3, glass: '#7fd8ff', lit: 0.9 });
  dome(0.2, 0.04, 3, 0.15, 15, '#d4d8e2', { ribs: 1 });
  dome(-0.12, 0.26, 3, 0.12, 12, '#cfd3dc', { glass: 1 });
  line(P(0.3, 0.2, 3), P(0.3, 0.2, 24), C('#8a909c'), LW * 1.2); beacon(0.3, 0.2, 25, '#46d8ff');
  flagAt(0.0, 0.36, 3, 16, ['#2f5bd8', '#ffffff', '#e83a3a']);
};
B[21] = function () { // ville martienne
  cyl(0, 0, 0, 0.47, 3, '#c8583a', { tk: 0.05 });
  for (var k = 0; k < 7; k++) { var p = P(-0.4 + RNG() * 0.8, -0.4 + RNG() * 0.8, 3); if (Math.abs(p[0]) < 28 && Math.abs(p[1]) < 14) ell(p[0], p[1], 2, 1.2, C('#8a3420'), false); }
  var city = function (x, y, r, h) {
    var c = P(x, y, 3); ell(c[0], c[1], r * R45, r * R45 / 2, C('#8a3a2a'), OUT);
    box(x - r * 0.4, y - r * 0.3, x - r * 0.05, y + 0.05, 3, h * 0.75, '#e8e2dc'); box(x + 0.02, y - r * 0.5, x + r * 0.35, y - r * 0.15, 3, h * 0.55, '#f2c8a8');
    wins(FL(x - r * 0.4, x - r * 0.05, y + 0.05), 1, 3, 5, h * 0.72, { mu: 0.25, gx: 0.15, lit: 0.9, noHi: 1 });
    dome(x, y, 3, r, h, '#ff8a5a', { alpha: 0.5, glass: 1, ribs: 1 });
    if (NIGHT) halo(x, y, h * 0.4, r * 70, '#ff8a4a', 0.35);
  };
  city(-0.16, -0.14, 0.27, 34); city(0.24, 0.08, 0.17, 22);
  line(P(-0.06, 0.06, 5), P(0.12, 0.12, 5), C('#d9c4b4'), 3);
  city(-0.16, 0.3, 0.13, 16);
  line(P(0.34, -0.3, 3), P(0.34, -0.3, 22), C('#6a4a3a'), LW * 1.4); beacon(0.34, -0.3, 23, '#ffb52e');
};
B[22] = function () { // sphère de Dyson
  halo(0, 0, 62, ICON ? 46 : 50, '#ffc23a', ICON ? 0.55 : 0.3);
  cyl(0, 0, 0, 0.36, 8, '#2e2a3f', { top: '#3d3854' }); cyl(0, 0, 8, 0.22, 6, '#3d3854', { top: '#e8b83a', tk: 0 });
  var b = P(0, 0, 14), c = P(0, 0, 62), r = 24;
  var g = X.createLinearGradient(0, c[1], 0, b[1]); g.addColorStop(0, E('#fff2b0', 0, 0)); g.addColorStop(1, E('#ffd34d', 0, 0.75));
  fillP([[b[0] - 5, b[1]], [c[0] - 2, c[1]], [c[0] + 2, c[1]], [b[0] + 5, b[1]]], g, false);
  var ring = function (rx, ry, rot, half) { X.save(); X.translate(c[0], c[1]); X.rotate(rot); X.beginPath(); X.ellipse(0, 0, rx, ry, 0, half ? 0 : Math.PI, half ? Math.PI : TAU); X.strokeStyle = E('#ffcf3a', -0.25); X.lineWidth = 3.2; X.stroke(); X.strokeStyle = E('#fff3b0'); X.lineWidth = 1.2; X.stroke(); X.restore(); };
  ring(40, 11, -0.3, 0); ring(36, 9, 0.5, 0);
  var sg = X.createRadialGradient(c[0] - 8, c[1] - 9, 2, c[0], c[1], r * 1.05);
  sg.addColorStop(0, E('#fffbe0')); sg.addColorStop(0.35, E('#ffd84a')); sg.addColorStop(0.8, E('#e8961a')); sg.addColorStop(1, E('#a85a10'));
  ell(c[0], c[1], r, r, sg, E('#6a3a08'));
  X.save(); X.beginPath(); X.arc(c[0], c[1], r, 0, TAU); X.clip(); X.strokeStyle = E('#8a4a0a', 0, 0.55); X.lineWidth = 1;
  for (var k = 1; k < 5; k++) { X.beginPath(); X.ellipse(c[0], c[1], r * k / 5, r, 0, 0, TAU); X.stroke(); X.beginPath(); X.ellipse(c[0], c[1] - r + 2 * r * k / 5, r, r * 0.18, 0, 0, TAU); X.stroke(); }
  X.restore();
  ring(40, 11, -0.3, 1); ring(36, 9, 0.5, 1);
  for (k = 0; k < 4; k++) beacon(Math.cos(k * 1.57) * 0.33, Math.sin(k * 1.57) * 0.33, 8, '#ffcf3a');
};
B[23] = function () { // mégapole galactique
  halo(0, 0, 60, ICON ? 48 : 50, '#a24bff', ICON ? 0.45 : 0.28);
  box(-0.46, -0.46, 0.46, 0.46, 0, 6, '#2a2140', { tk: 0.1 });
  line(P(-0.46, 0.46, 6), P(0.46, 0.46, 6), E('#46f0ff'), 1.6); line(P(0.46, 0.46, 6), P(0.46, -0.46, 6), E('#ff4fd8'), 1.6);
  var tw = function (x0, y0, x1, y1, h, col, nc) {
    box(x0, y0, x1, y1, 6, h, col, { top: '#2a1850' });
    for (var z = 14; z < h - 4; z += 6) { line(P(x0, y1, z), P(x1, y1, z), E(nc, 0, 0.85), 1.1); line(P(x1, y1, z), P(x1, y0, z), E(nc, -0.3, 0.7), 1.1); }
    line(P(x1, y1, 6), P(x1, y1, h), E('#ffffff', 0, 0.9), 1.3); line(P(x0, y1, 6), P(x0, y1, h), E(nc), 1.2); line(P(x1, y0, 6), P(x1, y0, h), E(nc), 1.2);
    fillP([P(x0, y0, h), P(x1, y0, h), P(x1, y1, h), P(x0, y1, h)], false, E(nc));
    pyr(x0 + 0.02, y0 + 0.02, x1 - 0.02, y1 - 0.02, h, 14, '#7a4ae8');
    var mx = (x0 + x1) / 2, my = (y0 + y1) / 2; line(P(mx, my, h + 14), P(mx, my, h + 24), E(nc), 1.2); beacon(mx, my, h + 25, nc);
  };
  tw(-0.38, -0.38, -0.08, -0.08, 108, '#5a32b8', '#46f0ff');
  tw(0.06, -0.36, 0.34, -0.1, 74, '#6a3fd1', '#ff4fd8');
  tw(-0.36, 0.06, -0.1, 0.34, 64, '#6a3fd1', '#ff4fd8');
  tw(0.04, 0.02, 0.36, 0.36, 90, '#4f2aa8', '#46f0ff');
};
B[24] = function () { // ville infinie
  halo(0, 0, 70, ICON ? 54 : 56, '#ff7ad8', ICON ? 0.4 : 0.26);
  cyl(0, 0, 0, 0.4, 7, '#2a2a3a', { top: '#3a3a52' });
  var c = P(0, 0, 7); ell(c[0], c[1], 0.34 * R45, 0.17 * R45, false, E('#ffffff', 0, 0.6));
  var n = 13, H = 128, k, hel = [];
  for (k = 0; k <= 120; k++) { var t = k / 120, a = t * 5 * TAU, rr = (0.3 - t * 0.22) * R45 + 4, p = P(0, 0, 7 + t * H); hel.push([p[0] + Math.cos(a) * rr, p[1] + Math.sin(a) * rr * 0.5, Math.sin(a), t]); }
  var helix = function (front) { for (var j = 0; j < hel.length - 1; j++) { var q = hel[j]; if ((q[2] > 0) !== front) continue; line(q, hel[j + 1], E(hsl(q[3] * 330, 95, 62), front ? 0 : -0.35), 3); } };
  helix(false);
  for (k = 0; k < n; k++) {
    var t0 = k / n, r = 0.27 - t0 * 0.2;
    cyl(0, 0, 7 + t0 * H, r, H / n + 0.5, hsl(k * 27, 85, 58), { em: 1, top: hsl(k * 27 + 14, 95, 75) });
  }
  helix(true);
  var tp = P(0, 0, 7 + H + 6);
  X.beginPath(); for (k = 0; k < 10; k++) { var ang = -Math.PI / 2 + k * Math.PI / 5, rad = k % 2 ? 3.5 : 8.5; X.lineTo(tp[0] + Math.cos(ang) * rad, tp[1] + Math.sin(ang) * rad); } X.closePath();
  X.fillStyle = E('#fff6c0'); X.fill(); X.strokeStyle = E('#ffb52e'); X.lineWidth = LW; X.stroke();
  halo(0, 0, 7 + H + 6, 26, '#ffffff', 0.7);
};
/* au-delà : Dimension N — cristaux procéduraux */
function crystal(x, y, s, h, hue) {
  var c1 = hsl(hue, 85, 62), c2 = hsl(hue + 25, 90, 78);
  box(x - s, y - s, x + s, y + s, 4, h, c1, { em: 1, noTop: 1 });
  pyr(x - s, y - s, x + s, y + s, h, s * 140, c2, 1);
  line(P(x + s, y + s, 4), P(x + s, y + s, h), E('#ffffff', 0, 0.8), 1);
  fillP([P(x - s, y + s, 4 + (h - 4) * 0.2), P(x - s * 0.3, y + s, 4), P(x + s * 0.2, y + s, 4), P(x - s, y + s, 4 + (h - 4) * 0.55)], 'rgba(255,255,255,0.3)', false);
}
function dimension(i) {
  var hue = (i * 47) % 360, v = i % 4, H = 70 + ((i * 37) % 50);
  halo(0, 0, H * 0.6, 40 + H * 0.2, hsl(hue, 90, 60), ICON ? 0.5 : 0.22);
  cyl(0, 0, 0, 0.4, 4, '#2a2838', { top: '#38354a' });
  var c = P(0, 0, 4); X.save(); X.globalCompositeOperation = 'lighter'; ell(c[0], c[1], 0.34 * R45, 0.17 * R45, false, E(hsl(hue, 95, 65))); ell(c[0], c[1], 0.24 * R45, 0.12 * R45, false, E(hsl(hue + 60, 95, 65), 0, 0.7)); X.restore();
  if (v === 0) { crystal(-0.18, -0.16, 0.06, H * 0.55, hue + 30); crystal(0, 0, 0.1, H, hue); }
  else if (v === 1) { crystal(-0.16, -0.12, 0.07, H * 0.7, hue - 30); crystal(0.14, -0.14, 0.06, H * 0.55, hue + 30); crystal(0, 0.12, 0.09, H, hue); }
  else if (v === 2) { crystal(-0.1, -0.06, 0.08, H, hue); crystal(0.12, 0.1, 0.07, H * 0.75, hue + 40); }
  else { crystal(-0.2, -0.2, 0.05, H * 0.5, hue + 20); crystal(0.18, -0.16, 0.05, H * 0.6, hue - 20); crystal(-0.14, 0.18, 0.05, H * 0.55, hue + 50); crystal(0.04, 0.02, 0.09, H, hue); }
  for (var k = 0; k < 3 + (i % 3); k++) { var a = (k / (3 + (i % 3))) * TAU + i, p = P(Math.cos(a) * 0.36, Math.sin(a) * 0.36, H * (0.45 + 0.35 * ((k * 7 + i) % 5) / 5));
    fillP([[p[0], p[1] - 5], [p[0] + 2.6, p[1]], [p[0], p[1] + 5], [p[0] - 2.6, p[1]]], E(hsl(hue + k * 20, 90, 75)), E(hsl(hue, 80, 35))); }
  beacon(v === 3 ? 0.04 : v === 2 ? -0.1 : 0, v === 3 ? 0.02 : v === 2 ? -0.06 : 0, H + 0.1 * 140 + 2, hsl(hue + 180, 95, 65));
}
function drawBuilding(i) {
  if (i < 25) B[i](); else dimension(i);
}

/* ================= décor ================= */
var GREENS = ['#4caf3c', '#5cbf45', '#3f9e3a', '#6fc24a', '#58b843'];
function tree(x, y, s, kind, col) {
  if (kind === 1) { // sapin
    box(x - 0.025, y - 0.025, x + 0.025, y + 0.025, 0, 6 * s, '#7a4a26', { s: false });
    for (var k = 0; k < 3; k++) { var b = P(x, y, (5 + k * 7) * s), w = (11 - k * 2.6) * s, h = 13 * s;
      fillP([[b[0] - w, b[1]], [b[0], b[1] - h], [b[0] + w, b[1]], [b[0], b[1] + w * 0.35]], vg(b[1] - h, b[1], C('#3a9a52', 0.15), C('#2a7a40', -0.1)));
      fillP([[b[0], b[1] - h], [b[0] + w, b[1]], [b[0], b[1] + w * 0.35]], C('#1f5f34', 0, 0.45), false); }
  } else {
    box(x - 0.025, y - 0.025, x + 0.025, y + 0.025, 0, 9 * s, '#7a4a26');
    ball(x - 0.06, y + 0.02, 13 * s, 7 * s, col); ball(x + 0.06, y - 0.03, 14 * s, 6.5 * s, col); ball(x, y, 19 * s, 8.5 * s, col);
  }
}
function lamp(x, y) {
  box(x - 0.012, y - 0.012, x + 0.012, y + 0.012, 0, 20, '#3b3f4a', { s: false });
  var p = P(x, y, 22);
  if (NIGHT && !NOHALO) {
    var g0 = P(x, y, 0); X.save(); X.globalCompositeOperation = 'lighter';
    var gg = X.createRadialGradient(g0[0], g0[1], 0, g0[0], g0[1], 24); gg.addColorStop(0, 'rgba(255,200,100,0.42)'); gg.addColorStop(1, 'rgba(255,200,100,0)');
    X.fillStyle = gg; X.beginPath(); X.ellipse(g0[0], g0[1], 24, 12, 0, 0, TAU); X.fill(); X.restore();
    halo(x, y, 22, 12, '#ffd27a', 0.8);
  }
  fillP([[p[0] - 2.6, p[1] - 1], [p[0] + 2.6, p[1] - 1], [p[0] + 1.6, p[1] + 3], [p[0] - 1.6, p[1] + 3]], NIGHT ? E('#fff0b0') : C('#e8eef4'));
  fillP([[p[0] - 3.2, p[1] - 1], [p[0], p[1] - 3.6], [p[0] + 3.2, p[1] - 1]], C('#3b3f4a'));
}
function rock(x, y, s) {
  var p = P(x, y, 0);
  fillP([[p[0] - 5 * s, p[1] + 1], [p[0] - 3.5 * s, p[1] - 3.5 * s], [p[0] + 1 * s, p[1] - 5 * s], [p[0] + 5 * s, p[1] - 1.5 * s], [p[0] + 4 * s, p[1] + 1.5]], vg(p[1] - 5 * s, p[1], C('#b8b6c2'), C('#7d7a88')));
}
function fountain() {
  cyl(0, 0, 0, 0.3, 5, '#d8d0c2', { tk: 0.15 });
  var c = P(0, 0, 5); ell(c[0], c[1], 0.25 * R45, 0.125 * R45, vg(c[1] - 6, c[1] + 6, C('#7fd8ff'), C('#3fa0e0')), false);
  cyl(0, 0, 4, 0.06, 10, '#d8d0c2'); cyl(0, 0, 14, 0.12, 2, '#cfc6b6');
  var t = P(0, 0, 16); X.strokeStyle = 'rgba(220,245,255,0.9)'; X.lineWidth = 1.4;
  for (var k = -2; k <= 2; k++) { if (!k) continue; X.beginPath(); X.moveTo(t[0], t[1] - 6); X.quadraticCurveTo(t[0] + k * 6, t[1] - 12, t[0] + k * 8.5, t[1] + 3); X.stroke(); }
  line([t[0], t[1]], [t[0], t[1] - 8], 'rgba(235,250,255,0.95)', 2);
}
function chantier() {
  fillP([P(-0.36, -0.36, 0.5), P(0.36, -0.36, 0.5), P(0.36, 0.36, 0.5), P(-0.36, 0.36, 0.5)], C('#c99a5e'), false);
  for (var k = 0; k < 8; k++) { var p = P(-0.3 + RNG() * 0.6, -0.3 + RNG() * 0.6, 0.5); ell(p[0], p[1], 1.4, 0.8, C('#9a7040'), false); }
  box(-0.3, -0.3, -0.04, -0.14, 0, 5, '#c8553d'); box(-0.26, -0.28, -0.08, -0.16, 5, 9, '#c8553d');
  box(0.06, -0.3, 0.3, -0.24, 0, 2.5, '#d8b070'); box(0.08, -0.3, 0.3, -0.26, 2.5, 5, '#c89c5c');
  var post = function (x) { box(x - 0.015, 0.06, x + 0.015, 0.09, 0, 16, '#7a4a26'); };
  post(-0.14); post(0.14);
  box(-0.2, 0.05, 0.2, 0.08, 10, 24, '#f2c94c', { top: '#e8b83a' });
  onFace(0, 0, 0.08, 17, function () { fillP([[-7, 2], [-1, 2], [-1, 4.5], [5, 0], [-1, -4.5], [-1, -2], [-7, -2]], C('#3a3d46'), false); });
  var cone = function (x, y) { var b = P(x, y, 0); fillP([[b[0] - 3, b[1]], [b[0], b[1] - 8], [b[0] + 3, b[1]]], vg(b[1] - 8, b[1], C('#ff8a2e', 0.1), C('#e8601a'))); line([b[0] - 1.6, b[1] - 3.6], [b[0] + 1.6, b[1] - 3.6], C('#ffffff'), 1.2); };
  cone(-0.3, 0.3); cone(0.3, 0.26); cone(0.32, -0.08);
}
function drawDecor(o) {
  RNG = mulberry(o.seed);
  if (o.k === 'tree') { for (var j = 0; j < o.n; j++) { var x = o.n > 1 ? (j ? 0.18 : -0.2) : (RNG() - 0.5) * 0.2, y = o.n > 1 ? (j ? 0.16 : -0.18) : (RNG() - 0.5) * 0.2; tree(x, y, 0.85 + RNG() * 0.35, RNG() < 0.3 ? 1 : 0, pick(GREENS)); } }
  else if (o.k === 'bush') { ball(-0.1, 0.02, 3, 5, o.c); ball(0.08, -0.06, 3, 4.4, o.c); ball(0.02, 0.1, 2.5, 4, o.c); if (o.f) { var p = P(0.02, 0.0, 8); ell(p[0], p[1], 1.2, 1.2, C(o.f), false); p = P(-0.12, 0.04, 6); ell(p[0], p[1], 1.2, 1.2, C(o.f), false); } }
  else if (o.k === 'lamp') lamp(o.x, o.y);
  else if (o.k === 'rock') { rock(-0.05, 0, 1); rock(0.14, 0.12, 0.55); }
  else if (o.k === 'fountain') fountain();
  else if (o.k === 'chantier') chantier();
}

/* ================= sol & île ================= */
function groundTile(t, gx, gy, N) {
  var r = mulberry(hash(gx, gy, 7)); RNG = r;
  var d = [P(-0.5, -0.5), P(0.5, -0.5), P(0.5, 0.5), P(-0.5, 0.5)];
  fillP(d, C((gx + gy) % 2 ? '#7fd055' : '#76c84d'), false);
  if (t.road) {
    var mat = t.pav ? '#d6ccbb' : '#dcb274', ed = t.pav ? '#a99d8a' : '#b88a4e', w = 0.3;
    if (t.hx) fillP([P(-0.5, -w), P(0.5, -w), P(0.5, w), P(-0.5, w)], C(mat), false);
    if (t.hy) fillP([P(-w, -0.5), P(w, -0.5), P(w, 0.5), P(-w, 0.5)], C(mat), false);
    var n = t.pav ? 22 : 9;
    for (var k = 0; k < n; k++) {
      var u = (r() - 0.5) * 0.9, v = (r() - 0.5) * 0.56, x = t.hx ? u : v, y = t.hx ? v : u;
      if (t.hx && t.hy && Math.abs(x) > w && Math.abs(y) > w) continue;
      var p = P(x, y); if (t.pav) fillP([[p[0] - 2.2, p[1]], [p[0], p[1] - 1.1], [p[0] + 2.2, p[1]], [p[0], p[1] + 1.1]], C(mat, r() < 0.5 ? -0.08 : 0.08), false);
      else ell(p[0], p[1], 0.9 + r(), 0.5 + r() * 0.4, C(ed, 0, 0.7), false);
    }
    if (!(t.hx && t.hy)) { var e1 = t.hx ? [P(-0.5, -w), P(0.5, -w)] : [P(-w, -0.5), P(-w, 0.5)], e2 = t.hx ? [P(-0.5, w), P(0.5, w)] : [P(w, -0.5), P(w, 0.5)];
      line(e1[0], e1[1], C(ed), 1.2); line(e2[0], e2[1], C(ed, -0.1), 1.4); }
  } else {
    for (k = 0; k < 3; k++) { var q = P((r() - 0.5) * 0.8, (r() - 0.5) * 0.8); X.beginPath(); X.moveTo(q[0] - 2, q[1] - 2.5); X.lineTo(q[0], q[1]); X.lineTo(q[0] + 0.5, q[1] - 3.5); X.moveTo(q[0], q[1]); X.lineTo(q[0] + 2.4, q[1] - 2.2); X.strokeStyle = C('#4f9a30', 0, 0.8); X.lineWidth = 0.9; X.stroke(); }
    if (r() < 0.45 && !t.b) for (k = 0; k < 4; k++) { q = P((r() - 0.5) * 0.7, (r() - 0.5) * 0.7); var fc = pick(['#ffffff', '#ffd84a', '#ff7aa8', '#b88aff']); ell(q[0], q[1], 1.3, 1.1, C(fc), false); ell(q[0], q[1], 0.5, 0.5, C('#ffb52e'), false); }
    if (r() < 0.2) { q = P((r() - 0.5) * 0.7, (r() - 0.5) * 0.7); ell(q[0], q[1], 1.6, 1, C('#b0aebb'), C('#7d7a88', 0, 0.6)); }
  }
}
function islandBase(N, D, U, seed) {
  var r = mulberry(seed), L = [-N * HW, 0], Bt = [0, N * HH], Rr = [N * HW, 0], k;
  var jag = function (a, b, dy, n) { var pts = []; for (var i = 0; i <= n; i++) { var t = i / n; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + dy + (i && i < n ? (r() - 0.3) * 7 : 0)]); } return pts; };
  // dessous rocheux
  var nseg = N * 2, apex = [N * HW * 0.04, N * HH + D + U];
  var bl = jag(L, Bt, D, nseg), br = jag(Bt, Rr, D, nseg);
  var under = function (edge, col, side) {
    X.beginPath(); X.moveTo(edge[0][0], edge[0][1]);
    for (var i = 1; i < edge.length; i++) X.lineTo(edge[i][0], edge[i][1]);
    var e = edge[edge.length - 1], s0 = edge[0];
    if (side) { X.quadraticCurveTo(e[0] * 0.62, apex[1] * 0.78, apex[0], apex[1]); X.lineTo(s0[0], s0[1]); }
    else { X.lineTo(apex[0], apex[1]); X.quadraticCurveTo(s0[0] * 0.62, apex[1] * 0.78, s0[0], s0[1]); }
    X.closePath(); X.fillStyle = vg(N * HH * 0.3, apex[1], C(col, 0.05), C(col, -0.45)); X.fill(); X.strokeStyle = OUT; X.lineWidth = LW; X.stroke();
  };
  under(bl, '#8a7a72', 0); under(br, '#6a5c58', 1);
  X.save(); X.beginPath(); X.moveTo(L[0], L[1] + D); X.lineTo(Bt[0], Bt[1] + D); X.lineTo(Rr[0], Rr[1] + D); X.quadraticCurveTo(Rr[0] * 0.62, apex[1] * 0.78, apex[0], apex[1]); X.quadraticCurveTo(L[0] * 0.62, apex[1] * 0.78, L[0], L[1] + D); X.closePath(); X.clip();
  for (k = 0; k < N * 4; k++) { var u = r(), v = r(), px = (u * 2 - 1) * N * HW * (1 - v) * 0.95, py = N * HH * (1 - Math.abs(u * 2 - 1)) + D + v * U * 0.95;
    fillP([[px - 3, py - 1.5], [px + 3, py - 2.5], [px + 1, py + 2]], C(px < 0 ? '#9a8a80' : '#5a4c48', -0.05, 0.9), false); }
  for (k = 0; k < 5; k++) { px = (r() - 0.5) * N * HW * 0.8; py = N * HH * 0.6 + D + r() * U * 0.5; line([px, py], [px + r() * 6 - 3, py + 8 + r() * 14], C('#3f6a2a', 0, 0.6), 1.2); }
  X.restore();
  // falaises
  var face = function (a, b, col, side) {
    var e = side ? br : bl;
    var poly = [a, b]; for (var i = e.length - 1; i >= 0; i--) poly.push(e[i]);
    fillP(poly, vg(a[1], a[1] + D, C(col, side ? -0.18 : 0.05), C(col, side ? -0.42 : -0.2)));
    fillP([a, b, [b[0], b[1] + D * 0.42], [a[0], a[1] + D * 0.42]], C('#9a6a3f', side ? -0.25 : 0), false);
    fillP([a, b, [b[0], b[1] + 4], [a[0], a[1] + 4]], C('#5fae3a', side ? -0.25 : -0.05), false);
    for (i = 0; i < N * 3; i++) { var t = r(), x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t + 4 + r() * (D - 8);
      fillP([[x - 2.5, y], [x, y - 1.6], [x + 2.5, y], [x, y + 1.6]], C(col, side ? -0.05 : 0.2, 0.8), false); }
    for (i = 0; i < N; i++) { t = r(); x = a[0] + (b[0] - a[0]) * t; y = a[1] + (b[1] - a[1]) * t + 3;
      X.beginPath(); X.moveTo(x, y); X.quadraticCurveTo(x + 1.5, y + 4, x - 0.5, y + 4 + r() * 6); X.strokeStyle = C('#4f9a30', side ? -0.3 : 0, 0.9); X.lineWidth = 1.1; X.stroke(); }
  };
  face(L, Bt, '#8f8578', 0); face(Bt, Rr, '#8f8578', 1);
  line(L, Bt, OUT); line(Bt, Rr, OUT);
}

/* ================= mise en page ================= */
function norm(b) {
  var out = [], n;
  if (b && b.length) for (var i = 0; i < b.length; i++) { n = +b[i]; out.push(n > 0 && isFinite(n) ? Math.floor(n) : 0); }
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}
function layout(cnt, district, sites) {
  sites = sites || []; var S = sites.length;
  var list = [], i, j;
  for (i = cnt.length - 1; i >= 0 && list.length < 120; i--) { var n = cnt[i]; if (n > 0) { var k = Math.min(n, 1 + Math.floor(Math.log2(n))); for (j = 0; j < k && list.length < 120; j++) list.push(i); } }
  var T = list.length, N = clamp(Math.ceil(Math.sqrt((T + S) * 1.7)) + 2, 6, 16), c = Math.floor(N / 2);
  var isR = function (k) { return T + S > 0 && k >= 1 && k <= N - 2 && (((k - c) % 5) + 5) % 5 === 0; };
  var tiles = [], free = [];
  for (var gy = 0; gy < N; gy++) for (var gx = 0; gx < N; gx++) {
    var t = { gx: gx, gy: gy, hx: isR(gy), hy: isR(gx) }; t.road = t.hx || t.hy;
    t.pav = Math.max(Math.abs(gx - c), Math.abs(gy - c)) <= 2 + N / 5;
    tiles.push(t); if (!t.road) free.push(t);
  }
  free.sort(function (a, b) {
    var da = (a.gx - c) * (a.gx - c) + (a.gy - c) * (a.gy - c), db = (b.gx - c) * (b.gx - c) + (b.gy - c) * (b.gy - c);
    return da - db || Math.atan2(a.gy - c, a.gx - c) - Math.atan2(b.gy - c, b.gx - c);
  });
  var objs = [];
  for (i = 0; i < T && i < free.length; i++) { free[i].b = 1; objs.push({ gx: free[i].gx, gy: free[i].gy, k: 'b', t: list[i], seed: hash(free[i].gx, free[i].gy, list[i] * 131 + district) }); }
  // chantiers : tuiles libres suivantes, choix déterministe d'après l'id (les plus anciens d'abord)
  var f0 = Math.min(T, free.length), rest = free.slice(f0, f0 + Math.max(6 + Math.floor(T / 3), Math.min(24, sites.length * 2))), sl = [];
  rest.sort(function (a, b) { return (b.gx + b.gy) - (a.gx + a.gy) || a.gx - b.gx; }); // devant la ville : visibles
  var ord = sites.slice().sort(function (a, b) { var na = parseInt(a.id.replace(/\D+/g, ''), 10) || 0, nb = parseInt(b.id.replace(/\D+/g, ''), 10) || 0; return na - nb || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
  for (i = 0; i < ord.length && rest.length; i++) { var m = Math.min(3, rest.length), ft = rest.splice(idHash(ord[i].id) % m, 1)[0]; ft.b = 1; sl.push({ id: ord[i].id, gx: ft.gx, gy: ft.gy, spec: siteSpec(ord[i]) }); }
  var roads = []; for (i = 0; i < N; i++) if (isR(i)) roads.push(i);
  var clr = {}; for (i = 0; i < sl.length; i++) { clr[(sl[i].gx + 1) + ',' + sl[i].gy] = 1; clr[sl[i].gx + ',' + (sl[i].gy + 1)] = 1; clr[(sl[i].gx + 1) + ',' + (sl[i].gy + 1)] = 1; }
  var at = function (x, y) { return x >= 0 && y >= 0 && x < N && y < N ? tiles[y * N + x] : null; };
  for (i = 0; i < tiles.length; i++) {
    t = tiles[i]; var s = hash(t.gx, t.gy, 977 + district), r = mulberry(s);
    if (t.road) { if (t.hx && t.hy && t.gx === c && t.gy === c) objs.push({ gx: t.gx, gy: t.gy, k: 'fountain', seed: s }); continue; }
    if (t.b) continue;
    if (T === 0 && S === 0 && t.gx === c && t.gy === c) { objs.push({ gx: c, gy: c, k: 'chantier', seed: s }); t.b = 1; continue; }
    var nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(function (d) { var q = at(t.gx + d[0], t.gy + d[1]); return q && q.road; });
    var v = r();
    if (nb.length && v < 0.24) objs.push({ gx: t.gx, gy: t.gy, k: 'lamp', x: nb[0][0] * 0.34 + (nb[0][1] ? 0.3 : 0), y: nb[0][1] * 0.34 + (nb[0][0] ? -0.3 : 0), seed: s });
    else if (v < (T ? 0.62 : 0.72) && !clr[t.gx + ',' + t.gy]) objs.push({ gx: t.gx, gy: t.gy, k: 'tree', n: r() < 0.4 ? 2 : 1, seed: s });
    else if (v < 0.76) objs.push({ gx: t.gx, gy: t.gy, k: 'bush', c: GREENS[Math.floor(r() * 5)], f: r() < 0.5 ? pick(['#ff7aa8', '#ffd84a', '#ffffff']) : null, seed: s });
    else if (v < 0.83) objs.push({ gx: t.gx, gy: t.gy, k: 'rock', seed: s });
  }
  objs.sort(function (a, b) { return (a.gx + a.gy) - (b.gx + b.gy) || a.gx - b.gx; });
  // emprises écran (pour l'occultation des éléments animés)
  var obb = [];
  for (i = 0; i < objs.length; i++) {
    var oo = objs[i], to = tileO(oo.gx, oo.gy, N), mx = oo.k === 'b' ? HW + 12 : HW + 4;
    obb.push({ x0: to[0] - mx, y0: to[1] - objHeight(oo) - (oo.k === 'b' ? 34 : 12), x1: to[0] + mx, y1: to[1] + HH + 4, d: oo.gx + oo.gy + oo.gx * 0.001 });
  }
  return { N: N, c: c, T: T, tiles: tiles, objs: objs, sites: sl, roads: roads, ob: obb };
}
function objHeight(o) { return o.k === 'b' ? topH(o.t) : o.k === 'tree' ? 30 : o.k === 'lamp' ? 24 : o.k === 'chantier' ? 26 : o.k === 'fountain' ? 22 : 6; }
function objShadow(o) { // [demi-emprise, hauteur projetée]
  if (o.k === 'b') { var h = topH(o.t); return [o.t >= 11 ? 0.42 : o.t >= 7 ? 0.32 : 0.28, o.t === 13 || o.t === 17 || o.t === 14 ? 20 : Math.min(h, 90)]; }
  return o.k === 'tree' ? [0.12, 22] : o.k === 'bush' ? [0.14, 6] : o.k === 'lamp' ? [0.03, 14] : o.k === 'fountain' ? [0.26, 6] : o.k === 'chantier' ? [0.2, 10] : [0.1, 3];
}
function hull(pts) {
  pts.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
  var cr = function (o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }, lo = [], up = [], i;
  for (i = 0; i < pts.length; i++) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], pts[i]) <= 0) lo.pop(); lo.push(pts[i]); }
  for (i = pts.length - 1; i >= 0; i--) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], pts[i]) <= 0) up.pop(); up.push(pts[i]); }
  lo.pop(); up.pop(); return lo.concat(up);
}
function tileO(gx, gy, N) { return [(gx - gy) * HW, (gx + gy - (N - 1)) * HH]; }

/* ================= rendu du calque statique ================= */
function bandOf(h) { h = ((h | 0) % 24 + 24) % 24; return h >= 6 && h < 9 ? 'dawn' : h >= 9 && h < 18 ? 'day' : h >= 18 && h < 21 ? 'dusk' : 'night'; }
var SKY = {
  day: ['#3fa6f2', '#7cc8fa', '#c4ecff'], dawn: ['#5b6ed0', '#e89ab8', '#ffd9a6'],
  dusk: ['#2f3584', '#c45a8a', '#ffa35c'], night: ['#060a24', '#141c52', '#2d3878']
};
function renderSky(c, w, h, dpr, band) {
  var x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
  var s = SKY[band], g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, s[0]); g.addColorStop(0.55, s[1]); g.addColorStop(1, s[2]);
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  var r = mulberry(4242), k, rg;
  if (band === 'night') {
    for (k = 0; k < 90; k++) { x.fillStyle = 'rgba(255,255,255,' + (0.25 + r() * 0.6) + ')'; x.beginPath(); x.arc(r() * w, r() * h * 0.85, 0.4 + r() * 0.9, 0, TAU); x.fill(); }
    var mx = w * 0.82, my = h * 0.14; rg = x.createRadialGradient(mx, my, 6, mx, my, 70); rg.addColorStop(0, 'rgba(200,215,255,0.35)'); rg.addColorStop(1, 'rgba(200,215,255,0)'); x.fillStyle = rg; x.fillRect(0, 0, w, h);
    x.fillStyle = '#f4f1dc'; x.beginPath(); x.arc(mx, my, 13, 0, TAU); x.fill(); x.fillStyle = s[0]; x.globalAlpha = 0.9; x.beginPath(); x.arc(mx + 6, my - 4, 11, 0, TAU); x.fill(); x.globalAlpha = 1;
  } else {
    var sx = band === 'day' ? w * 0.84 : band === 'dawn' ? w * 0.18 : w * 0.8, sy = band === 'day' ? h * 0.1 : h * 0.78;
    rg = x.createRadialGradient(sx, sy, 4, sx, sy, band === 'day' ? 140 : 220);
    rg.addColorStop(0, band === 'day' ? 'rgba(255,252,220,0.95)' : 'rgba(255,230,170,0.95)'); rg.addColorStop(0.12, band === 'day' ? 'rgba(255,248,200,0.5)' : 'rgba(255,190,120,0.55)'); rg.addColorStop(1, 'rgba(255,240,200,0)');
    x.fillStyle = rg; x.fillRect(0, 0, w, h);
  }
  var bank = band === 'night' ? '#3a4888' : band === 'dusk' ? '#ffc1a0' : band === 'dawn' ? '#ffe4cc' : '#ffffff';
  x.fillStyle = bank; x.globalAlpha = band === 'night' ? 0.55 : 0.85;
  for (k = 0; k < 14; k++) { x.beginPath(); x.arc((k / 13) * w * 1.1 - 10 + r() * 10, h + 8 - r() * 16, 26 + r() * 26, 0, TAU); x.fill(); }
  x.globalAlpha = 1;
}
function makeCloud(band, seed) {
  var r = mulberry(seed), w = 120, h = 50, c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2;
  var x = c.getContext('2d'); x.scale(2, 2);
  var top = band === 'night' ? '#4a5690' : band === 'dusk' ? '#ffd2c0' : band === 'dawn' ? '#fff0f0' : '#ffffff';
  var bot = band === 'night' ? '#2e3870' : band === 'dusk' ? '#d88aa0' : band === 'dawn' ? '#e8b8c8' : '#d6e8f8';
  var blobs = []; for (var k = 0; k < 6; k++) blobs.push([20 + k * 15 + r() * 6, 32 - Math.sin(k / 5 * Math.PI) * 10 - r() * 5, 10 + Math.sin(k / 5 * Math.PI) * 9 + r() * 4]);
  x.fillStyle = bot; blobs.forEach(function (b) { x.beginPath(); x.arc(b[0], b[1] + 3, b[2], 0, TAU); x.fill(); });
  x.fillStyle = top; blobs.forEach(function (b) { x.beginPath(); x.arc(b[0] - 1, b[1], b[2] * 0.92, 0, TAU); x.fill(); });
  x.globalCompositeOperation = 'destination-out'; x.fillRect(0, 40, w, 20);
  return c;
}

function renderIsland(c, L, cam, dpr, band) {
  X = c.getContext('2d'); X.setTransform(1, 0, 0, 1, 0, 0); X.clearRect(0, 0, c.width, c.height);
  DEV = cam.s * dpr; X.setTransform(DEV, 0, 0, DEV, cam.ox * dpr, cam.oy * dpr);
  LW = Math.max(0.9, 0.62 * dpr) / DEV;
  AMB = AMBS[band]; NIGHT = band === 'night'; ICON = false; EMIT = []; BEAC = []; GLOW = [];
  var N = L.N, i, o, t;
  islandBase(N, cam.D, cam.U, 1234 + N);
  for (i = 0; i < L.tiles.length; i++) { t = L.tiles[i]; o = tileO(t.gx, t.gy, N); X.save(); X.translate(o[0], o[1]); groundTile(t, t.gx, t.gy, N); X.restore(); }
  X.beginPath(); X.moveTo(-N * HW, 0); X.lineTo(0, -N * HH); X.lineTo(N * HW, 0); X.strokeStyle = C('#b8f08a', 0, 0.55); X.lineWidth = LW * 1.6; X.stroke();
  // ombres portées (une seule passe, floutée, découpée sur l'île)
  X.save(); X.beginPath(); X.moveTo(-N * HW, 0); X.lineTo(0, -N * HH); X.lineTo(N * HW, 0); X.lineTo(0, N * HH); X.closePath(); X.clip();
  X.beginPath(); var off = 20000;
  for (i = 0; i < L.objs.length; i++) {
    o = L.objs[i]; var sh = objShadow(o), s = sh[0], d = Math.min(sh[1] * 0.0105, 1.05), tl = tileO(o.gx, o.gy, N), pts = [];
    [[-s, -s], [s, -s], [s, s], [-s, s]].forEach(function (q) { var a = P(q[0], q[1]), b = P(q[0] + d, q[1] + d * 0.25); pts.push(a, b); });
    var hp = hull(pts); X.moveTo(hp[0][0] + tl[0] - off, hp[0][1] + tl[1]); for (var j = 1; j < hp.length; j++) X.lineTo(hp[j][0] + tl[0] - off, hp[j][1] + tl[1]); X.closePath();
  }
  X.shadowColor = NIGHT ? 'rgba(0,0,20,0.32)' : 'rgba(20,50,10,0.3)'; X.shadowBlur = 3 * DEV; X.shadowOffsetX = off * DEV; X.fillStyle = '#000'; X.fill();
  X.restore();
  // objets, de l'arrière vers l'avant
  for (i = 0; i < L.objs.length; i++) {
    o = L.objs[i]; t = tileO(o.gx, o.gy, N); OX = t[0]; OY = t[1];
    X.save(); X.translate(OX, OY);
    if (o.k === 'b') { RNG = mulberry(o.seed); drawBuilding(o.t); } else drawDecor(o);
    X.restore();
  }
  AMB = AMBS.day; NIGHT = false;
}

/* ================= vignettes ================= */
var ICONS = {};
function icon(i, px) {
  i = Math.max(0, i | 0); px = Math.max(8, px | 0 || 64);
  var key = i + ':' + px; if (ICONS[key]) return ICONS[key];
  var S = px * 2, c = document.createElement('canvas'); c.width = c.height = S;
  var sv = [X, LW, DEV, NIGHT, ICON, RNG, AMB, OX, OY];
  try {
    X = c.getContext('2d'); AMB = AMBS.day; NIGHT = false; ICON = true; OX = OY = 0;
    var th = 8, top = -(topH(i) + 12), bot = HH + th + 3, hgt = bot - top, wid = 2 * HW + 6;
    var s = Math.min(S * 0.94 / wid, S * 0.94 / hgt); DEV = s; LW = 1.1 / s;
    X.setTransform(s, 0, 0, s, S / 2, S / 2 - (top + bot) / 2 * s);
    var d = [P(-0.5, -0.5), P(0.5, -0.5), P(0.5, 0.5), P(-0.5, 0.5)];
    fillP([d[3], d[2], [d[2][0], d[2][1] + th], [d[3][0], d[3][1] + th]], vg(d[3][1], d[3][1] + th, C('#9a6a3f'), C('#7a5030')));
    fillP([d[2], d[1], [d[1][0], d[1][1] + th], [d[2][0], d[2][1] + th]], vg(d[2][1], d[2][1] + th, C('#7a5030'), C('#5a3a22')));
    fillP([d[3], d[2], [d[2][0], d[2][1] + 2.5], [d[3][0], d[3][1] + 2.5]], C('#5fae3a'), false);
    fillP([d[2], d[1], [d[1][0], d[1][1] + 2.5], [d[2][0], d[2][1] + 2.5]], C('#4f9a30'), false);
    fillP(d, C('#7fd055'));
    var sh = objShadow({ k: 'b', t: i }); X.fillStyle = 'rgba(20,50,10,0.22)'; var dd = Math.min(sh[1] * 0.006, 0.4);
    path(hull([[-sh[0], -sh[0]], [sh[0], -sh[0]], [sh[0], sh[0]], [-sh[0], sh[0]], [-sh[0] + dd, -sh[0]], [sh[0] + dd, sh[0]], [-sh[0] + dd, sh[0]]].map(function (q) { return P(Math.min(q[0], 0.5), Math.min(q[1], 0.5)); }))); X.fill();
    RNG = mulberry(hash(i, 0, 99)); drawBuilding(i);
    ICONS[key] = c.toDataURL('image/png');
  } catch (e) { ICONS[key] = ''; }
  X = sv[0]; LW = sv[1]; DEV = sv[2]; NIGHT = sv[3]; ICON = sv[4]; RNG = sv[5]; AMB = sv[6]; OX = sv[7]; OY = sv[8];
  return ICONS[key];
}

/* ================= chantiers : données ================= */
var PHS = ['etu', 'ter', 'fon', 'gro', 'toi', 'sec', 'fin'];
var TRADES = ['man', 'terr', 'mac', 'cof', 'fer', 'gru', 'cha', 'cou', 'plo', 'ele', 'pla', 'men', 'car', 'pei'];
var STAFFK = ['ce', 'cc', 'ct', 'arc', 'ing', 'geo', 'dt'];
var SKIN = ['#f6cba3', '#e2a877', '#b9794a', '#7d4c2c'];
/* h casque, b haut, l bas, v gilet fluo, t outil, c objet porté, s teint (portrait), x détail */
var WK = {
  man:  { h: '#ffd23f', b: '#ff8a1e', l: '#3d4f75', v: 1, t: 'shovel', c: 'sack', s: 1 },
  terr: { h: '#ffd23f', b: '#c6e33a', l: '#3d4f75', v: 1, t: 'radio', c: '', s: 2 },
  mac:  { h: '#ffd23f', b: '#3a78d0', l: '#6a645c', t: 'trowel', c: 'block', s: 0 },
  cof:  { h: '#ff9a2e', b: '#5f8a3a', l: '#3d4f75', t: 'hammer', c: 'planks', s: 3 },
  fer:  { h: '#e8453c', b: '#4a4f5a', l: '#2a2d35', t: 'pliers', c: 'bars', s: 1, x: 'mous' },
  gru:  { h: '#2fae6a', b: '#ff8a1e', l: '#3d4f75', v: 1, t: 'radio', c: '', s: 0 },
  cha:  { h: '#f2ead8', b: '#c0392b', l: '#5a4030', t: 'hammer', c: 'beam', s: 0, x: 'plaid' },
  cou:  { h: '#c8572f', b: '#3f8fa8', l: '#3d4f75', t: 'hammer', c: 'tiles', s: 2, x: 'harness' },
  plo:  { h: '#ffd23f', b: '#2f62c8', l: '#2f62c8', t: 'wrench', c: 'pipe', s: 1, x: 'overall' },
  ele:  { h: '#ffd23f', b: '#1f3f8a', l: '#1f3f8a', t: 'cable', c: 'reel', s: 3, x: 'overall' },
  pla:  { h: '#ffd23f', b: '#e6e6e0', l: '#8a8a92', t: 'drill', c: 'plaque', s: 0 },
  men:  { h: '#ffd23f', b: '#9a6a3a', l: '#3d4f75', t: 'saw', c: 'frame', s: 2, x: 'beard' },
  car:  { h: '#ffd23f', b: '#6a6a74', l: '#3a3a42', t: 'ntrowel', c: 'tilebox', s: 1 },
  pei:  { h: '#ffffff', b: '#f4f4f0', l: '#f4f4f0', t: 'roller', c: 'bucket', s: 0, x: 'paint', cap: 1 },
  ce:   { h: '#2f6fd8', b: '#ff8a1e', l: '#3d4f75', v: 1, t: 'radio', s: 2, x: 'band' },
  cc:   { h: '#ffffff', b: '#e3f03a', l: '#3d4f75', v: 1, t: 'plan', s: 0 },
  ct:   { h: '#ffffff', b: '#2a3a5a', l: '#3a3f4a', t: 'tablet', s: 3, x: 'jacket' },
  arc:  { h: '#ffffff', b: '#34343c', l: '#2a2a30', t: 'roll', s: 1, x: 'glr' },
  ing:  { h: '#ffffff', b: '#8ab8e8', l: '#4a4f5a', t: 'calc', s: 2, x: 'gls' },
  geo:  { h: '#ff9a2e', b: '#e3f03a', l: '#3d4f75', v: 1, t: 'note', s: 1 },
  dt:   { h: '#ffffff', b: '#2a2d38', l: '#2a2d38', t: 'phone', s: 0, x: 'tie' }
};
var SHOULDER = { planks: 1, bars: 1, beam: 1, pipe: 1, sack: 1 };
var PAINT = '#ef6a9a';

/* répartit au plus max personnages entre les clés présentes (au moins 1 par clé, puis au prorata) */
function alloc(ent, max) {
  var tot = 0, i, out = [];
  for (i = 0; i < ent.length; i++) tot += ent[i][1];
  var slots = Math.min(max, tot), a = [];
  ent.sort(function (p, q) { return q[1] - p[1] || p[2] - q[2]; });
  for (i = 0; i < ent.length; i++) { a.push(slots > 0 ? 1 : 0); if (slots > 0) slots--; }
  while (slots > 0) {
    var best = -1, bv = -1;
    for (i = 0; i < ent.length; i++) { var v = ent[i][1] / (a[i] + 1); if (a[i] < ent[i][1] && v > bv) { bv = v; best = i; } }
    if (best < 0) break; a[best]++; slots--;
  }
  for (i = 0; i < ent.length; i++) for (var j = 0; j < a[i]; j++) out.push(ent[i][0]);
  return out;
}
function entries(obj, keys, base) {
  var e = []; if (!obj) return e;
  for (var i = 0; i < keys.length; i++) { var n = Math.floor(+obj[keys[i]] || 0); if (n > 0) e.push([keys[i], n, base + i]); }
  return e;
}
function idHash(id) { var h = 7; for (var k = 0; k < id.length; k++) h = hash(h, id.charCodeAt(k), k + 1); return h; }

/* ================= chantiers : géométrie ================= */
var WALLH = [13, 16, 21, 28, 26, 22, 26, 72, 48, 22, 16, 28];
var FACC = ['#f28a1e', '#c08050', '#f6e7c8', '#fff3df', '#f7d6aa', '#f4f4ee', '#c9573f', '', '#f3f6fb', '#94a2b4', '#efe0c4', '#eef1f5'];
var ROOFC = ['#f28a1e', '#e3b85a', '#e0483e', '#3a7fd8', '#8a4b2a', '#8e95a2', '#5d6f8a', '#7a808c', '#8a93a2', '#6d7a8c', '#3f8f6a', '#8e95a2'];
var BLOCK = '#c4beb3', RAW = '#a6a4a0', WOOD = '#c8945a', STEEL = '#a14a2a', YEL = '#f2b81f';
function siteSpec(d) {
  var i = d.i, big = i >= 12, hf = i <= 1 ? 0.17 : i <= 6 ? 0.2 : i <= 11 ? 0.22 : 0.25, c = -0.07, h = idHash(d.id);
  var hT = i < 12 ? WALLH[i] : clamp(Math.round(topH(i) * 0.45), 44, 84);
  var phi = Math.max(0, PHS.indexOf(d.ph)), gru = (Math.floor(+(d.crew && d.crew.gru) || 0)) > 0;
  var crane = (phi === 3 && (gru || i >= 7)) || (big && phi >= 2 && phi <= 5);
  var rh = Math.round(clamp(hf * 64, 10, 16)), Hc = hT + rh + 30;
  return {
    d: d, i: i, big: big, h: h, phi: phi, f: { x0: c - hf, y0: c - hf, x1: c + hf, y1: c + hf }, hT: hT, rh: rh,
    floors: Math.max(1, Math.round(hT / 13)), fac: i === 7 ? BUILD7[h % 6] : i < 12 ? FACC[i] : hsl((i * 47) % 360, 42, 80),
    rc: i < 12 ? ROOFC[i] : '#7a808c', crane: crane, gru: gru, Hc: Hc, jib: big ? 1.0 : 0.8,
    top: crane ? Hc + 22 : phi >= 3 ? Math.max(hT + rh + 18, big ? 44 : 34) : big ? 44 : 34
  };
}
/* boîte à aplats (dessin par image) */
function boxF(x0, y0, x1, y1, z0, z1, h, top) {
  fillP([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], C(h, -0.06));
  fillP([P(x1, y1, z0), P(x1, y0, z0), P(x1, y0, z1), P(x1, y1, z1)], C(h, -0.34));
  fillP([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], C(top || h, 0.2));
}
function fence(xa, ya, xb, yb, side, gap) {
  var len = Math.abs(xb - xa) + Math.abs(yb - ya), n = Math.max(2, Math.round(len / 0.105)), k;
  for (k = 0; k < n; k++) {
    if (gap && k >= gap[0] && k < gap[1]) continue;
    var t0 = k / n + 0.006, t1 = (k + 1) / n - 0.006, ax = xa + (xb - xa) * t0, ay = ya + (yb - ya) * t0, bx = xa + (xb - xa) * t1, by = ya + (yb - ya) * t1;
    var q = [P(ax, ay, 0.8), P(bx, by, 0.8), P(bx, by, 4.6), P(ax, ay, 4.6)];
    fillP(q, C(k % 2 ? '#f4f4f0' : '#e2403a', side ? -0.28 : 0));
    line(P(ax, ay, 2.7), P(bx, by, 2.7), C(k % 2 ? '#e2403a' : '#f4f4f0', side ? -0.28 : 0, 0.9), LW * 0.9);
    var f0 = P(ax, ay, 0); ell(f0[0], f0[1], 1.4, 0.6, C('#3a3d46'), false);
  }
}
function pitHole(f, d, wall, floor) {
  var e = 0.02, x0 = f.x0 - e, y0 = f.y0 - e, x1 = f.x1 + e, y1 = f.y1 + e;
  var op = [P(x0, y0, 0.5), P(x1, y0, 0.5), P(x1, y1, 0.5), P(x0, y1, 0.5)];
  fillP([P(x0 - 0.03, y0 - 0.03, 0.5), P(x1 + 0.03, y0 - 0.03, 0.5), P(x1 + 0.03, y1 + 0.03, 0.5), P(x0 - 0.03, y1 + 0.03, 0.5)], C('#9a7244'), false);
  X.save(); path(op); X.clip();
  fillP([P(x0, y0, -d), P(x1, y0, -d), P(x1, y1, -d), P(x0, y1, -d)], C(floor), false);
  fillP([P(x0, y0, 0.5), P(x1, y0, 0.5), P(x1, y0, -d), P(x0, y0, -d)], C(wall, -0.12), false);
  fillP([P(x0, y0, 0.5), P(x0, y1, 0.5), P(x0, y1, -d), P(x0, y0, -d)], C(wall, -0.34), false);
  X.restore();
  return op;
}
function mound(x, y, r, h, col) {
  var c = P(x, y, 0), rx = r * R45, cx = c[0], cy = c[1];
  X.beginPath(); X.moveTo(cx - rx, cy); X.quadraticCurveTo(cx - rx * 0.55, cy - h * 1.25, cx, cy - h); X.quadraticCurveTo(cx + rx * 0.55, cy - h * 1.25, cx + rx, cy); X.ellipse(cx, cy, rx, rx / 2, 0, 0, Math.PI); X.closePath();
  var g = X.createLinearGradient(cx - rx, 0, cx + rx, 0); g.addColorStop(0, C(col, 0.12)); g.addColorStop(0.45, C(col, 0)); g.addColorStop(1, C(col, -0.35));
  X.fillStyle = g; X.fill(); X.strokeStyle = OUT; X.lineWidth = LW; X.stroke();
  for (var k = 0; k < 6; k++) ell(cx + (RNG() - 0.5) * rx * 1.2, cy - RNG() * h * 0.7, 1.1, 0.7, C(col, -0.3), false);
}
function pallet(x, y, col, n, o) {
  o = o || {}; var w = o.w || 0.07, dd = o.d || 0.05;
  box(x - w, y - dd, x + w, y + dd, 0, 1.6, '#b08a5a', { tk: 0.05 });
  box(x - w + 0.005, y - dd + 0.005, x + w - 0.005, y + dd - 0.005, 1.6, 1.6 + n, col, { tk: o.tk == null ? 0.2 : o.tk });
  if (o.rows) { X.beginPath(); for (var z = 1.6 + o.rows; z < 1.6 + n - 0.3; z += o.rows) { var a = P(x - w, y + dd, z), b = P(x + w, y + dd, z), c2 = P(x + w, y - dd, z); X.moveTo(a[0], a[1]); X.lineTo(b[0], b[1]); X.lineTo(c2[0], c2[1]); } X.strokeStyle = C(col, -0.4, 0.6); X.lineWidth = LW * 0.8; X.stroke(); }
}
function mast(S) {
  var mx = -0.4, my = -0.4, a = 0.036, H = S.Hc, z;
  box(mx - 0.06, my - 0.06, mx + 0.06, my + 0.06, 0, 3, '#a8a49c');
  X.save(); X.globalAlpha = 0.45; box(mx - a, my - a, mx + a, my + a, 3, H, YEL, { noTop: 1, s: false }); X.restore();
  X.beginPath();
  for (z = 3; z < H - 1; z += 6) {
    var p0 = P(mx - a, my + a, z), p1 = P(mx + a, my + a, z + 6), p2 = P(mx + a, my - a, z), p3 = P(mx + a, my + a, z);
    X.moveTo(p0[0], p0[1]); X.lineTo(p1[0], p1[1]); X.moveTo(p2[0], p2[1]); X.lineTo(p1[0], p1[1]);
    var q0 = P(mx - a, my + a, z); X.moveTo(q0[0], q0[1]); X.lineTo(p3[0], p3[1]); var q1 = P(mx + a, my - a, z); X.lineTo(q1[0], q1[1]);
  }
  X.strokeStyle = C('#c99410'); X.lineWidth = LW * 0.9; X.stroke();
  line(P(mx - a, my + a, 3), P(mx - a, my + a, H), C('#d8a21a'), LW * 1.3); line(P(mx + a, my + a, 3), P(mx + a, my + a, H), C('#e8b42a'), LW * 1.5); line(P(mx + a, my - a, 3), P(mx + a, my - a, H), C('#b08410'), LW * 1.3);
}
function bungalow(S) {
  var x0 = 0.25, x1 = 0.45, y0 = -0.45, y1 = -0.31, L = FL(x0, x1, y1), R = FR(y1, y0, x1);
  box(x0, y0, x1, y1, 0, 11, '#eef0f3');
  fquad(L, 0, 1, 8.5, 10, '#2f6fd8', 0, false); fquad(R, 0, 1, 8.5, 10, '#2f6fd8', 0, false);
  fquad(L, 0.08, 0.3, 0, 7.6, '#7a8698');
  win(fq(L, 0.45, 0.88, 3, 7.4), 0, { lit: 1, glass: '#9fd0ee' }); win(fq(R, 0.25, 0.75, 3, 7.4), 1, { lit: 1, glass: '#9fd0ee' });
  box(x0 - 0.01, y0 - 0.01, x1 + 0.01, y1 + 0.01, 11, 12.2, '#c8ccd4', { tk: 0.1 });
  if (S.big) { box(x0, y0, x1, y1, 12.2, 22, '#3f7fd0'); win(fq(L, 0.3, 0.75, 14, 19), 0, { lit: 1 }); box(x0 - 0.01, y0 - 0.01, x1 + 0.01, y1 + 0.01, 22, 23, '#2f5fa0'); }
  var lz = S.big ? 23 : 12.2; line(P(x1 - 0.02, y0 + 0.02, lz), P(x1 - 0.02, y0 + 0.02, lz + 9), C('#4a4f5a'), LW * 1.2);
  var lp = P(x1 - 0.02, y0 + 0.02, lz + 9); fillP([[lp[0] - 2.4, lp[1] - 1.4], [lp[0] + 2.4, lp[1] - 1.4], [lp[0] + 1.6, lp[1] + 1.6], [lp[0] - 1.6, lp[1] + 1.6]], NIGHT ? E('#fff4c8') : C('#dfe4ea'));
  if (NIGHT) halo(x1 - 0.02, y0 + 0.02, lz + 8, 30, '#ffe6a0', 0.55);
  var d = S.d;
  var zb = S.big ? 23 : 12.2, xa = 0.27, xc = 0.43, y = -0.33, F = FL(xa, xc, y);
  line(P(xa + 0.025, y, zb), P(xa + 0.025, y, zb + 3), C('#6a6f7a'), LW * 1.4); line(P(xc - 0.025, y, zb), P(xc - 0.025, y, zb + 3), C('#6a6f7a'), LW * 1.4);
  fillP(fq(F, 0, 1, zb + 2.5, zb + 11), C('#f4f6f8')); fillP(fq(F, 0, 1, zb + 9, zb + 11), C('#2f6fd8'), false);
  onFace(0, (xa + xc) / 2, y, zb + 5.8, function () {
    X.fillStyle = C('#22304a'); X.textAlign = 'center'; X.textBaseline = 'middle';
    if (d.n > 1) { X.font = 'bold 5.6px sans-serif'; X.fillText('\u00d7' + d.n, 0, 0.2); }
    else { X.beginPath(); X.moveTo(-2.8, 2.2); X.lineTo(-2.8, -0.4); X.lineTo(0, -2.6); X.lineTo(2.8, -0.4); X.lineTo(2.8, 2.2); X.closePath(); X.fill(); }
  });
}
/* murs (parpaings ou enduit), ouvertures, peinture */
function walls(S, h, col, tex) {
  var f = S.f, x0 = f.x0, y0 = f.y0, x1 = f.x1, y1 = f.y1, z, k, r = 0;
  box(x0, y0, x1, y1, 1.5, 1.5 + h, col, { noTop: 1 });
  if (!tex || h < 2) return;
  X.beginPath();
  for (z = 1.5; z < 1.5 + h - 0.4; z += 3.2, r++) {
    var zt = Math.min(z + 3.2, 1.5 + h), a, b;
    if (z > 1.5) { a = P(x0, y1, z); b = P(x1, y1, z); X.moveTo(a[0], a[1]); X.lineTo(b[0], b[1]); b = P(x1, y0, z); X.lineTo(b[0], b[1]); }
    for (k = (r % 2 ? 0.04 : 0.08); k < x1 - x0 - 0.01; k += 0.08) { a = P(x0 + k, y1, z); b = P(x0 + k, y1, zt); X.moveTo(a[0], a[1]); X.lineTo(b[0], b[1]); }
    for (k = (r % 2 ? 0.08 : 0.04); k < y1 - y0 - 0.01; k += 0.08) { a = P(x1, y1 - k, z); b = P(x1, y1 - k, zt); X.moveTo(a[0], a[1]); X.lineTo(b[0], b[1]); }
  }
  X.strokeStyle = C(col, -0.38, 0.55); X.lineWidth = LW * 0.75; X.stroke();
}
function wallTop(S, h, col) {
  var f = S.f, zt = 1.5 + h, e = 0.028;
  fillP([P(f.x0, f.y0, zt), P(f.x1, f.y0, zt), P(f.x1, f.y1, zt), P(f.x0, f.y1, zt)], C(col, 0.22));
  fillP([P(f.x0 + e, f.y0 + e, zt), P(f.x1 - e, f.y0 + e, zt), P(f.x1 - e, f.y1 - e, zt), P(f.x0 + e, f.y1 - e, zt)], C('#5a544c'), false);
  var m = (f.x0 + f.x1) / 2; fillP([P(m - 0.008, f.y0 + e, zt), P(m + 0.008, f.y0 + e, zt), P(m + 0.008, f.y1 - e, zt), P(m - 0.008, f.y1 - e, zt)], C(col, 0.1), false);
}
/* ouvertures : st 'hole' trou brut, 'frame' cadre sans vitre, 'glass' vitré sous zp */
function openings(S, side, zmax, st, zp) {
  var f = S.f, F = side ? FR(f.y1, f.y0, f.x1) : FL(f.x0, f.x1, f.y1), len = side ? f.y1 - f.y0 : f.x1 - f.x0;
  var cols = Math.max(1, Math.round(len / 0.13)), rows = S.floors, fh = S.hT / rows, mu = 0.08, cw = (1 - 2 * mu) / cols, r, c;
  for (r = 0; r < rows; r++) for (c = 0; c < cols; c++) {
    var door = !side && r === 0 && c === cols - 1;
    var z0 = door ? 1.5 : 1.5 + r * fh + fh * 0.32, z1 = 1.5 + r * fh + fh * (door ? 0.78 : 0.8);
    if (z0 > zmax - 1.5) continue; z1 = Math.min(z1, zmax);
    var u0 = mu + c * cw + cw * (door ? 0.25 : 0.22), u1 = mu + (c + 1) * cw - cw * (door ? 0.25 : 0.22), q = fq(F, u0, u1, z0, z1);
    if (st === 'glass' && z1 <= zp + 0.5) { if (door) fillP(q, C('#8a5a32', side ? -0.3 : 0)); else win(q, side, {}); }
    else if (st === 'frame' || st === 'glass') { fillP(q, C('#34323a', side ? -0.2 : 0)); X.strokeStyle = C('#e8e4dc', side ? -0.3 : 0); X.lineWidth = LW * 1.1; path(q); X.stroke(); }
    else { fillP(q, C('#3e3832', side ? -0.2 : 0)); if (z1 < zmax - 1) { var l0 = fq(F, u0 - 0.03, u1 + 0.03, z1, z1 + 1.4); fillP(l0, C('#8e8a84', side ? -0.3 : 0), false); } }
  }
}
function paintUp(S, zp) {
  var f = S.f, L = FL(f.x0, f.x1, f.y1), R = FR(f.y1, f.y0, f.x1);
  if (zp <= 1.6) return;
  var q = fq(L, 0, 1, 1.5, zp); fillP(q, vg(q[2][1], q[0][1], C(S.fac, 0.05), C(S.fac, -0.12)), false);
  q = fq(R, 0, 1, 1.5, zp); fillP(q, vg(q[2][1], q[0][1], C(S.fac, -0.27), C(S.fac, -0.42)), false);
  line(P(f.x0, f.y1, zp), P(f.x1, f.y1, zp), C(S.fac, -0.3), LW * 1.2); line(P(f.x1, f.y1, zp), P(f.x1, f.y0, zp), C(S.fac, -0.5), LW * 1.2);
  line(P(f.x0, f.y1, 1.5), P(f.x0, f.y1, zp), OUT); line(P(f.x1, f.y1, 1.5), P(f.x1, f.y1, zp), OUT);
}
function scaffold(S, top, faces) {
  var f = S.f, e = 0.065, lv = [], z, k, H = top + 5, pole = C('#8e95a0'), wood = '#c8945a';
  for (z = 9; z <= top - 1; z += 10) lv.push(z);
  if (!lv.length) lv.push(Math.max(3, top - 2));
  var side = function (R) {
    var a0 = R ? [f.x1 + e, f.y0] : [f.x0, f.y1 + e], a1 = R ? [f.x1 + e, f.y1 + e] : [f.x1 + e, f.y1 + e];
    for (k = 0; k < lv.length; k++) {
      z = lv[k];
      var pl = R ? [P(f.x1 + 0.005, f.y0, z), P(f.x1 + 0.005, f.y1 + e, z), P(f.x1 + e, f.y1 + e, z), P(f.x1 + e, f.y0, z)]
                 : [P(f.x0, f.y1 + 0.005, z), P(f.x1 + e, f.y1 + 0.005, z), P(f.x1 + e, f.y1 + e, z), P(f.x0, f.y1 + e, z)];
      fillP(pl, C(wood, 0.15));
      var fr = R ? fq(FR(f.y1 + e, f.y0, f.x1 + e), 0, 1, z - 1.2, z) : fq(FL(f.x0, f.x1 + e, f.y1 + e), 0, 1, z - 1.2, z);
      fillP(fr, C(wood, R ? -0.35 : -0.1), false);
      line(P(a0[0], a0[1], z + 5), P(a1[0], a1[1], z + 5), C('#e9e4da', R ? -0.25 : 0), LW * 1.1);
    }
    var np = 3;
    for (k = 0; k < np; k++) {
      var t = k / (np - 1), x = a0[0] + (a1[0] - a0[0]) * t, y = a0[1] + (a1[1] - a0[1]) * t;
      line(P(x, y, 0), P(x, y, H), pole, LW * 1.3);
      if (k < np - 1) { var t2 = (k + 1) / (np - 1); line(P(x, y, 1), P(a0[0] + (a1[0] - a0[0]) * t2, a0[1] + (a1[1] - a0[1]) * t2, Math.min(H, lv[lv.length - 1])), C('#8e95a0', 0, 0.7), LW * 0.8); }
    }
  };
  if (faces & 2) side(1);
  if (faces & 1) side(0);
  if (faces & 1 && lv[0] < top) { // échelle
    var lx = f.x0 + 0.03, ly = f.y1 + e + 0.01, lt = lv[lv.length - 1] + 4;
    line(P(lx - 0.018, ly, 0), P(lx - 0.018, ly, lt), C('#d0d4da'), LW * 1.1); line(P(lx + 0.018, ly, 0), P(lx + 0.018, ly, lt), C('#d0d4da'), LW * 1.1);
    for (z = 2; z < lt; z += 2.6) line(P(lx - 0.018, ly, z), P(lx + 0.018, ly, z), C('#c0c4ca'), LW);
  }
  return lv;
}
function roofDone(S, wall) {
  var f = S.f, o = 0.035; gable(f.x0 - o, f.y0 - o, f.x1 + o, f.y1 + o, 1.5 + S.hT, S.rh, S.rc, 'x', wall);
}
function roofFrame(S, p, wall) {
  var f = S.f, o = 0.035, x0 = f.x0 - o, x1 = f.x1 + o, y0 = f.y0 - o, y1 = f.y1 + o, z = 1.5 + S.hT, h = S.rh, ym = (y0 + y1) / 2, k, n, t;
  fillP([P(x0, y0, z), P(x1, y0, z), P(x1, ym, z + h), P(x0, ym, z + h)], p > 0.55 ? C(S.rc, -0.08) : C('#b98a52', -0.12));
  fillP([P(f.x1, f.y0, z), P(f.x1, f.y1, z), P(f.x1, (f.y0 + f.y1) / 2, z + h * 0.94)], C(wall, -0.34));
  fillP([P(x0, ym, z + h), P(x1, ym, z + h), P(x1, y1, z), P(x0, y1, z)], C('#3a2e26', 0, 0.9), false);
  n = Math.max(4, Math.round((x1 - x0) / 0.055));
  for (k = 0; k <= n; k++) { var x = x0 + (x1 - x0) * k / n; line(P(x, ym, z + h), P(x, y1, z), C(WOOD, 0.05), LW * 1.8); }
  for (k = 1; k < 3; k++) { t = k / 3; line(P(x0, ym + (y1 - ym) * t, z + h * (1 - t)), P(x1, ym + (y1 - ym) * t, z + h * (1 - t)), C(WOOD, -0.18), LW * 1.5); }
  if (p > 0.02) {
    t = clamp(p, 0, 1);
    var T = [P(x0, y1 - (y1 - ym) * t, z + h * t), P(x1, y1 - (y1 - ym) * t, z + h * t), P(x1, y1, z), P(x0, y1, z)];
    fillP(T, vg(T[0][1], T[3][1], C(S.rc, 0.16), C(S.rc, -0.06)));
    for (k = 1; k < 8 && k / 8 < t; k++) { var tk = k / 8; line(P(x0, y1 - (y1 - ym) * tk, z + h * tk), P(x1, y1 - (y1 - ym) * tk, z + h * tk), C(S.rc, -0.28, 0.7)); }
  }
  line(P(x0, ym, z + h), P(x1, ym, z + h), C('#8a5a2a'), LW * 2.2);
  line(P(x0, y1, z), P(x1, y1, z), C('#8a5a2a'), LW * 1.6);
}
function mixerTruck(S) {
  var xa = S.f.x1 + 0.17, y0 = -0.43, y1 = 0.02;
  box(xa - 0.06, y0, xa + 0.06, y1, 2, 4.5, '#4a4f5a');
  for (var k = 0; k < 3; k++) { var w = P(xa - 0.06, y0 + 0.07 + k * 0.15, 2); ell(w[0], w[1], 2.6, 2.6, C('#26262c'), OUT); ell(w[0], w[1], 1, 1, C('#9aa0aa'), false); }
  var a = P(xa, y0 + 0.04, 9), b = P(xa, y1 - 0.15, 13.5);
  X.lineCap = 'round'; X.beginPath(); X.moveTo(a[0], a[1]); X.lineTo(b[0], b[1]); X.strokeStyle = OUT; X.lineWidth = 12 + LW * 2; X.stroke();
  X.strokeStyle = C('#f0f0ec', -0.05); X.lineWidth = 12; X.stroke();
  X.strokeStyle = C('#e8453c', 0, 0.9); X.lineWidth = 1.6;
  for (k = 0; k < 4; k++) { var t = 0.15 + k * 0.22, m = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; X.beginPath(); X.moveTo(m[0] - 3, m[1] + 5); X.lineTo(m[0] + 3, m[1] - 5.5); X.stroke(); }
  box(xa - 0.06, y1 - 0.1, xa + 0.06, y1, 4.5, 15, '#e8453c'); win(fq(FL(xa - 0.06, xa + 0.06, y1), 0.12, 0.88, 9, 14), 0, { lit: 0.9 });
  win(fq(FR(y1, y1 - 0.1, xa + 0.06), 0.1, 0.7, 9, 14), 1, { lit: 0.9 });
  line(P(xa - 0.05, y0 + 0.02, 7), P(S.f.x1 + 0.01, y0 + 0.14, 2), C('#9aa0aa'), LW * 2.4);
}
function rebarGrid(f, z, col) {
  X.beginPath();
  for (var k = 1; k < 7; k++) { var t = k / 7, a = P(f.x0 + (f.x1 - f.x0) * t, f.y0, z), b = P(f.x0 + (f.x1 - f.x0) * t, f.y1, z), c = P(f.x0, f.y0 + (f.y1 - f.y0) * t, z), d = P(f.x1, f.y0 + (f.y1 - f.y0) * t, z); X.moveTo(a[0], a[1]); X.lineTo(b[0], b[1]); X.moveTo(c[0], c[1]); X.lineTo(d[0], d[1]); }
  X.strokeStyle = col; X.lineWidth = LW * 1.1; X.stroke();
}
function cementMixer(x, y) {
  line(P(x - 0.03, y, 0), P(x, y, 6), C('#4a4f5a'), LW * 1.2); line(P(x + 0.03, y, 0), P(x, y, 6), C('#4a4f5a'), LW * 1.2);
  var c = P(x, y, 8); X.save(); X.translate(c[0], c[1]); X.rotate(-0.5);
  ell(0, 0, 3.4, 2.7, vg(-3, 3, C('#ff8a2e', 0.15), C('#d8601a')), OUT); ell(-2.6, 0, 1.1, 1.8, C('#5a3a20'), OUT); X.restore();
}

/* ---------- vue arrière du chantier (sol, clôture du fond, ouvrage, matériel) ---------- */
function siteBack(S) {
  var d = S.d, f = S.f, ph = S.phi, p = d.p, k, i;
  RNG = mulberry(S.h);
  var G = [P(-0.48, -0.48, 0.3), P(0.48, -0.48, 0.3), P(0.48, 0.48, 0.3), P(-0.48, 0.48, 0.3)];
  fillP(G, C(ph === 0 ? '#b9b064' : '#c49a62'), false);
  if (ph === 0) for (k = 0; k < 7; k++) { var q = P(-0.4 + RNG() * 0.8, -0.4 + RNG() * 0.8, 0.3); ell(q[0], q[1], 4 + RNG() * 5, 2 + RNG() * 2, C('#cfa56a', 0, 0.7), false); }
  for (k = 0; k < 14; k++) { q = P(-0.44 + RNG() * 0.88, -0.44 + RNG() * 0.88, 0.3); ell(q[0], q[1], 0.9 + RNG(), 0.5, C('#8a6a40', 0, 0.7), false); }
  X.save(); X.setLineDash([2, 2]); line(P(0.1, 0.46, 0.4), P(0.1, -0.1, 0.4), C('#9a7448', 0, 0.6), LW * 3); X.restore();
  fence(-0.47, -0.47, 0.47, -0.47, 0); fence(-0.47, -0.47, -0.47, 0.47, 1);
  if (S.crane) mast(S);
  var xm = (f.x0 + f.x1) / 2, ym = (f.y0 + f.y1) / 2;
  if (ph === 0) { // études : piquetage
    var cs = [[f.x0, f.y0], [f.x1, f.y0], [f.x1, f.y1], [f.x0, f.y1]];
    X.save(); X.setLineDash([2.5, 1.6]); path(cs.map(function (c) { return P(c[0], c[1], 0.5); })); X.strokeStyle = C('#ffffff', 0, 0.9); X.lineWidth = LW * 1.4; X.stroke(); X.restore();
    path(cs.map(function (c) { return P(c[0], c[1], 4); })); X.strokeStyle = C('#ffffff', 0, 0.8); X.lineWidth = LW * 0.7; X.stroke();
    var stake = function (x, y) { line(P(x, y, 0), P(x, y, 7), C('#c8945a'), LW * 1.8); line(P(x, y, 5), P(x, y, 8), C('#e8453c'), LW * 2); };
    for (k = 0; k < 4; k++) stake(cs[k][0], cs[k][1]);
    stake(xm, f.y1); stake(f.x1, ym);
    for (k = 0; k < 4; k++) { line(P(-0.42 + k * 0.025, 0.3, 0.5), P(-0.36 + k * 0.025, 0.42, 1), C('#c8945a'), LW * 1.6); }
    pallet(-0.3, 0.36, '#d8d0c0', 3, { w: 0.05, d: 0.04 });
  } else if (ph === 1) { // terrassement
    var dp = 3 + 9 * clamp(p, 0, 1);
    pitHole(f, dp, '#8a6238', '#7a5430');
    mound(-0.33, 0.33, 0.07 + 0.08 * p, 4 + 9 * p, '#9a6a3a');
  } else if (ph === 2) { // fondations
    pitHole(f, 8, '#c8945a', '#7a5430');
    var zc = -8 + 8.6 * clamp(p, 0, 1), e = 0.02, cf = { x0: f.x0 - e, y0: f.y0 - e, x1: f.x1 + e, y1: f.y1 + e };
    X.save(); path([P(cf.x0, cf.y0, 0.5), P(cf.x1, cf.y0, 0.5), P(cf.x1, cf.y1, 0.5), P(cf.x0, cf.y1, 0.5)]); X.clip();
    for (k = 1; k < 5; k++) line(P(cf.x0, cf.y0, -8 + k * 1.9), P(cf.x1, cf.y0, -8 + k * 1.9), C('#7a5228', 0, 0.6));
    if (zc < -3) { fillP([P(cf.x0, cf.y0, zc), P(cf.x1, cf.y0, zc), P(cf.x1, cf.y1, zc), P(cf.x0, cf.y1, zc)], C('#a8a6a0'), false); rebarGrid(f, -3, C(STEEL)); }
    else { rebarGrid(f, -3, C(STEEL)); fillP([P(cf.x0, cf.y0, zc), P(cf.x1, cf.y0, zc), P(cf.x1, cf.y1, zc), P(cf.x0, cf.y1, zc)], C('#b0aea8'), false); }
    X.restore();
    for (k = 0; k < 4; k++) { var bx = f.x0 + 0.04 + k * (f.x1 - f.x0 - 0.08) / 3; line(P(bx, f.y0 + 0.03, -3), P(bx, f.y0 + 0.03, 6), C(STEEL), LW * 1.3); line(P(f.x0 + 0.03, f.y0 + 0.04 + k * (f.y1 - f.y0 - 0.08) / 3, -3), P(f.x0 + 0.03, f.y0 + 0.04 + k * (f.y1 - f.y0 - 0.08) / 3, 6), C(STEEL), LW * 1.3); }
    box(f.x0 - 0.03, f.y1 + 0.01, f.x1 + 0.03, f.y1 + 0.03, 0, 2.6, WOOD); box(f.x1 + 0.01, f.y0 - 0.03, f.x1 + 0.03, f.y1 + 0.01, 0, 2.6, WOOD);
    mixerTruck(S);
    for (k = 0; k < 4; k++) line(P(-0.42, 0.24 + k * 0.012, 1 + k * 0.8), P(-0.24, 0.26 + k * 0.012, 1 + k * 0.8), C(STEEL), LW * 1.4);
    pallet(-0.33, 0.39, WOOD, 4, { w: 0.08, d: 0.04, rows: 1.3 });
  } else { // élévation et suite
    box(f.x0 - 0.025, f.y0 - 0.025, f.x1 + 0.025, f.y1 + 0.025, 0, 1.5, '#a8a49c', { tk: 0.12 });
    var hT = S.hT, h = ph === 3 ? Math.max(1.2, hT * clamp(p, 0, 1)) : hT;
    if (ph === 3) {
      walls(S, h, BLOCK, 1); openings(S, 0, 1.5 + h, 'hole'); openings(S, 1, 1.5 + h, 'hole'); wallTop(S, h, BLOCK);
      S.lv = h > 7 ? scaffold(S, h, 3) : [];
      pallet(-0.34, 0.33, '#b6b0a6', 5, { rows: 2.5, tk: 0.25 }); pallet(-0.2, 0.42, '#b6b0a6', 3.5, { rows: 2.5 });
      cementMixer(-0.36, 0.12);
      if (S.big) { pallet(0.36, 0.14, '#b6b0a6', 5, { rows: 2.5 }); pallet(0.36, 0.3, WOOD, 3, { rows: 1.2 }); }
    } else if (ph === 4) {
      walls(S, hT, BLOCK, 1); openings(S, 0, 1.5 + hT, 'hole'); openings(S, 1, 1.5 + hT, 'hole');
      S.lv = scaffold(S, hT, 3);
      roofFrame(S, clamp(p, 0, 1), BLOCK);
      for (k = 0; k < 4; k++) box(-0.44, 0.22 + k * 0.035, -0.22, 0.25 + k * 0.035, 0, 1.8, WOOD);
      pallet(-0.18, 0.42, S.rc, 4, { rows: 1.3 });
    } else if (ph === 5) {
      walls(S, hT, RAW, 0); openings(S, 0, 1.5 + hT, 'frame'); openings(S, 1, 1.5 + hT, 'frame');
      roofDone(S, RAW);
      X.strokeStyle = C('#22222a'); X.lineWidth = LW * 1.1;
      for (k = 0; k < 3; k++) { var a = P(f.x0 + 0.06 + k * 0.1, f.y1, 1.5 + hT * 0.75), b = P(f.x0 + 0.1 + k * 0.1, f.y1 + 0.05, 0.5); X.beginPath(); X.moveTo(a[0], a[1]); X.quadraticCurveTo(a[0] - 3, (a[1] + b[1]) / 2 + 6, b[0], b[1]); X.stroke(); }
      line(P(f.x1 + 0.005, f.y0 + 0.06, 1.5), P(f.x1 + 0.005, f.y0 + 0.06, 1.5 + hT), C('#dfe2e4', -0.2), LW * 2.4);
      S.lv = scaffold(S, hT, 2);
      for (k = 0; k < 5; k++) box(-0.44, 0.2 + k * 0.006, -0.22, 0.3 + k * 0.006, k * 1.2, k * 1.2 + 1.1, '#f2f2ee', { tk: 0.05 });
      var rl = P(-0.18, 0.42, 3); ell(rl[0], rl[1], 3.4, 3.4, C('#ff8a2e'), OUT); ell(rl[0], rl[1], 1.3, 1.3, C('#4a3020'), false);
    } else {
      var zp = 1.5 + hT * clamp(p, 0, 1);
      walls(S, hT, RAW, 0); paintUp(S, zp); openings(S, 0, 1.5 + hT, 'glass', zp); openings(S, 1, 1.5 + hT, 'glass', zp);
      roofDone(S, p > 0.95 ? S.fac : RAW);
      var bk = function (x, y, c) { cyl(x, y, 0, 0.025, 4.5, '#f4f4f0', { top: c }); };
      bk(-0.36, 0.3, PAINT); bk(-0.3, 0.36, S.fac); bk(-0.4, 0.38, '#ffffff');
      S.lv = [];
    }
  }
  bungalow(S);
}
/* ---------- avant du chantier (clôture avant, panneau, grève) ---------- */
function siteFront(S) {
  var d = S.d;
  fence(-0.47, 0.47, 0.47, 0.47, 0, [5, 7]); fence(0.47, -0.47, 0.47, 0.47, 1);
  if (d.paused) {
    var G = FL(-0.16, 0.16, 0.485);
    line(P(-0.13, 0.485, 0), P(-0.13, 0.485, 13), C('#6a6f7a'), LW * 1.4); line(P(0.13, 0.485, 0), P(0.13, 0.485, 13), C('#6a6f7a'), LW * 1.4);
    fillP(fq(G, 0, 1, 6.5, 14), E('#e3262e', NIGHT ? -0.2 : 0));
    onFace(0, 0, 0.485, 10.3, function () { X.fillStyle = '#ffffff'; X.font = 'bold 5px sans-serif'; X.textAlign = 'center'; X.textBaseline = 'middle'; X.fillText('GR\u00c8VE', 0, 0.3); });
  }
}
/* ---------- engins animés ---------- */
function excavator(S, t, on, drv) {
  var f = S.f, xb = f.x1 + 0.15, yb = (f.y0 + f.y1) / 2 - 0.06, k, ux = -0.89, uy = 0.45;
  var ph = on ? t * 1.5 : 0.6, a1 = 0.62 + 0.25 * Math.sin(ph), a2 = 1.7 + 0.45 * Math.sin(ph - 1.3);
  var r1 = 0.22 * Math.cos(a1), z1 = 8 + 12 * Math.sin(a1), r2 = r1 + 0.13 * Math.cos(a1 - a2), z2 = z1 + 18 * Math.sin(a1 - a2);
  var bx = xb - 0.05, by = yb + 0.03, A = P(bx, by, 8), J1 = P(bx + ux * r1, by + uy * r1, z1), J2 = P(bx + ux * r2, by + uy * r2, z2), j1 = [0, z1];
  X.lineCap = 'round';
  X.beginPath(); X.moveTo(A[0], A[1]); X.lineTo(J1[0], J1[1]); X.lineTo(J2[0], J2[1]); X.strokeStyle = OUT; X.lineWidth = 2.8 + LW * 2; X.stroke(); X.strokeStyle = C(YEL); X.lineWidth = 2.8; X.stroke();
  X.save(); X.translate(J2[0], J2[1]); X.rotate(-0.4 - 0.6 * Math.sin(ph - 1.3));
  fillP([[1, -1.5], [-4.5, -1], [-4, 3.5], [-0.5, 4.2]], C('#4a4f5a')); X.restore();
  line(P(bx, by, 10.5), P(bx + ux * r1 * 0.7, by + uy * r1 * 0.7, z1 - 1.5), C('#9aa0aa'), LW * 1.6);
  boxF(xb - 0.09, yb - 0.11, xb + 0.09, yb + 0.11, 0, 3.4, '#3a3a44', '#55555f');
  var tr = P(xb - 0.09, yb + 0.11, 1.7); for (k = 0; k < 4; k++) { var tp = P(xb - 0.07 + k * 0.05, yb + 0.11, 1.7); ell(tp[0], tp[1], 1.3, 1.3, C('#6a6a74'), false); }
  boxF(xb - 0.07, yb - 0.08, xb + 0.08, yb + 0.08, 3.4, 9.5, YEL, '#ffd75a');
  boxF(xb + 0.05, yb - 0.08, xb + 0.09, yb + 0.08, 4.5, 9, '#d89a12');
  boxF(xb - 0.02, yb - 0.08, xb + 0.06, yb + 0.005, 9.5, 18.5, YEL, '#ffd75a');
  fillP(fq(FL(xb - 0.02, xb + 0.06, yb + 0.005), 0.1, 0.9, 11, 17.5), NIGHT ? E('#ffe7a0', -0.2) : C('#9fd8f0', -0.05));
  fillP(fq(FR(yb + 0.005, yb - 0.08, xb + 0.06), 0.1, 0.9, 11, 17.5), C('#9fd8f0', -0.3));
  if (drv) { var hd = P(xb + 0.02, yb - 0.02, 14.5); ell(hd[0], hd[1], 2, 2, C(SKIN[1]), OUT); X.beginPath(); X.ellipse(hd[0], hd[1] - 0.6, 2.3, 2, 0, Math.PI, TAU); X.fillStyle = C('#ffd23f'); X.fill(); }
}
/* grue : flèche mise en cache par angle (quantifié), crochet et charge dessinés à chaque image */
function craneJib(S, th) {
  var mx = -0.4, my = -0.4, H = S.Hc, L = S.jib, cs = Math.cos(th), sn = Math.sin(th), end = [mx + L * cs, my + L * sn], ce = [mx - 0.28 * cs, my - 0.28 * sn], k;
  var top = P(mx, my, H + 15), base = P(mx, my, H);
  boxF(ce[0] - 0.045, ce[1] - 0.045, ce[0] + 0.045, ce[1] + 0.045, H - 4, H + 1, '#a8a49c');
  line(P(ce[0], ce[1], H + 2), P(mx, my, H + 2), C(YEL, -0.1), LW * 2.2);
  line(top, P(ce[0], ce[1], H + 2), C('#5a5a64'), LW * 0.8); line(top, P(mx + L * 0.7 * cs, my + L * 0.7 * sn, H + 4), C('#5a5a64'), LW * 0.8);
  line(base, top, C(YEL), LW * 2.2);
  var b0 = P(mx, my, H), b1 = P(end[0], end[1], H + 1), t0 = P(mx, my, H + 4.5), t1 = P(end[0], end[1], H + 3);
  X.beginPath(); X.moveTo(b0[0], b0[1]); X.lineTo(b1[0], b1[1]); X.moveTo(t0[0], t0[1]); X.lineTo(t1[0], t1[1]);
  for (k = 0; k <= 10; k++) { var u = k / 10, bb = [b0[0] + (b1[0] - b0[0]) * u, b0[1] + (b1[1] - b0[1]) * u], tt = [t0[0] + (t1[0] - t0[0]) * (u + 0.05), t0[1] + (t1[1] - t0[1]) * (u + 0.05)]; X.moveTo(bb[0], bb[1]); X.lineTo(tt[0], tt[1]); }
  X.strokeStyle = OUT; X.lineWidth = LW * 3.4; X.stroke(); X.strokeStyle = C(YEL); X.lineWidth = LW * 1.9; X.stroke();
  boxF(mx - 0.04, my - 0.04, mx + 0.045, my + 0.045, H - 8, H - 0.5, YEL, '#ffd75a');
  fillP(fq(FL(mx - 0.04, mx + 0.045, my + 0.045), 0.15, 0.9, H - 7, H - 2.5), NIGHT ? E('#ffe7a0', -0.2) : C('#9fd8f0'));
  var bc = P(mx, my, H + 16); ell(bc[0], bc[1], 1.2, 1.2, E('#ff3b3b'), false);
}
function craneTop(c, R, t, on, zl, load) {
  var S = R.S, mx = -0.4, my = -0.4, H = S.Hc, L = S.jib, th = on ? 0.75 + 1.05 * Math.sin(t * 0.16 + (S.h % 7)) : 0.75;
  var q = Math.round(th / 0.035); th = q * 0.035;
  var base = P(mx, my, H), ex = L * R45 + 14;
  blit(c, cspr(R, 'cr' + q, base[0] - ex, base[1] - ex * 0.5 - 30, ex * 2, ex + 44, function () { craneJib(S, th); }), 0, 0);
  var cs = Math.cos(th), sn = Math.sin(th);
  var r = on ? 0.42 + 0.22 * Math.sin(t * 0.33) : 0.55, tr = [mx + L * r * cs, my + L * r * sn], hp = P(tr[0], tr[1], H), lp = P(tr[0], tr[1], zl);
  line(hp, [lp[0], lp[1] - 3], C('#3a3a44'), LW * 0.8);
  c.fillStyle = C('#4a4f5a'); c.fillRect(hp[0] - 2, hp[1] - 1, 4, 2.4);
  if (load === 'beam') line(P(tr[0] - 0.08, tr[1], zl), P(tr[0] + 0.08, tr[1], zl), C(WOOD), 2.6);
  else boxF(tr[0] - 0.04, tr[1] - 0.03, tr[0] + 0.04, tr[1] + 0.03, zl - 4, zl, '#b6b0a6');
}
/* sprite mis en cache par chantier (vidé à chaque reconstruction) */
function cspr(R, key, x0, y0, w, h, fn) {
  var m = R.cache || (R.cache = {}), sp = m[key]; if (sp) return sp;
  var cv = document.createElement('canvas'); cv.width = Math.max(1, Math.ceil(w * SDEV)); cv.height = Math.max(1, Math.ceil(h * SDEV));
  offDraw(cv, SDEV, x0, y0, NOW_BAND, fn);
  return (m[key] = { c: cv, x: x0, y: y0, w: cv.width / SDEV, h: cv.height / SDEV });
}

/* ================= personnages ================= */
function lim(pts, col, w) {
  X.beginPath(); X.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) X.lineTo(pts[i][0], pts[i][1]);
  X.lineCap = 'round'; X.lineJoin = 'round'; X.strokeStyle = OUT; X.lineWidth = w + LW * 2; X.stroke(); X.strokeStyle = col; X.lineWidth = w; X.stroke();
}
function rect(x, y, w, h, col, s) { fillP([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], col, s); }
/* outil tenu en main (axe vers le haut depuis la main) */
function tool(ty, a) {
  X.save(); X.rotate(a || 0);
  if (ty === 'hammer') { lim([[0, 0.8], [0, -3.4]], C('#a8743a'), 0.7); rect(-1.2, -4.4, 2.8, 1.2, C('#8a909a')); }
  else if (ty === 'trowel' || ty === 'ntrowel') { lim([[0, 0.4], [0, -1.2]], C('#a8743a'), 0.6); if (ty === 'trowel') fillP([[-1.1, -1.2], [1.1, -1.2], [0, -4]], C('#d8dde4')); else rect(-1.3, -3.6, 2.6, 2.2, C('#d8dde4')); }
  else if (ty === 'roller') { lim([[0, 0.6], [0, -3.2], [1.4, -3.4]], C('#9aa0aa'), 0.5); rect(-0.4, -4.6, 3.6, 1.5, C(PAINT)); }
  else if (ty === 'shovel') { lim([[0, 2], [0, -4.2]], C('#a8743a'), 0.6); fillP([[-1.1, -4.2], [1.1, -4.2], [0.9, -6.4], [-0.9, -6.4]], C('#8a909a')); }
  else if (ty === 'wrench') { lim([[0, 0.6], [0, -3]], C('#e8453c'), 0.8); fillP([[-1, -3], [1, -3], [1, -4.2], [0.3, -4.2], [0.3, -3.6], [-1, -3.6]], C('#8a909a')); }
  else if (ty === 'pliers') { lim([[0, 0.6], [0.6, -1.8]], C('#e8453c'), 0.6); lim([[0, 0.6], [-0.6, -1.8]], C('#e8453c'), 0.6); lim([[0, -1.8], [0, -3]], C('#8a909a'), 0.5); }
  else if (ty === 'drill') { rect(-0.6, -1, 1.4, 2, C('#2a2a30')); rect(-0.8, -3, 3.6, 2, C('#ffc21a')); lim([[2.8, -2], [4.2, -2]], C('#9aa0aa'), 0.4); }
  else if (ty === 'saw') { lim([[0, 0.5], [0, -1]], C('#a8743a'), 0.9); fillP([[-0.6, -1], [0.8, -1], [0.4, -5], [-0.6, -5]], C('#d8dde4')); }
  else if (ty === 'cable') { X.beginPath(); X.moveTo(0, 0); X.bezierCurveTo(2, -2, -1, -3, 1.5, -4.5); X.strokeStyle = C('#ff8a2e'); X.lineWidth = 0.7; X.stroke(); rect(0.8, -5.3, 1.6, 1.2, C('#2a2a30')); }
  else if (ty === 'radio') { rect(-0.7, -2.6, 1.6, 2.8, C('#2a2a30')); lim([[0.6, -2.6], [0.6, -4]], C('#2a2a30'), 0.35); }
  else if (ty === 'plan') { fillP([[-1.4, -2.6], [2.6, -3], [2.8, 0.2], [-1.2, 0.6]], C('#ffffff')); lim([[-0.6, -1.8], [1.8, -2.1]], C('#3f7fd8'), 0.35); lim([[-0.4, -0.5], [2, -0.8]], C('#3f7fd8'), 0.35); }
  else if (ty === 'tablet') { rect(-1.2, -2.4, 3.2, 2.4, C('#2a2a30')); rect(-0.8, -2, 2.4, 1.6, E('#6fe0ff')); }
  else if (ty === 'roll') { X.rotate(1.1); rect(-2.8, -0.7, 5.6, 1.4, C('#3f7fd8')); ell(2.8, 0, 0.5, 0.7, C('#dbe9ff'), OUT); }
  else if (ty === 'calc' || ty === 'note') { rect(-0.9, -2.6, 2, 2.6, C(ty === 'calc' ? '#4a4f5a' : '#ffd84a')); rect(-0.5, -2.2, 1.2, 0.8, C(ty === 'calc' ? '#bfe8b0' : '#ffffff'), false); }
  else if (ty === 'phone') { rect(-0.5, -2, 1.1, 2, C('#1a1a20')); }
  X.restore();
}
function carried(ty, sx, sy, hy) {
  if (ty === 'planks') { for (var k = 0; k < 2; k++) lim([[sx - 5.5, sy - 0.2 - k * 0.8], [sx + 6.5, sy - 1.6 - k * 0.8]], C(WOOD, k * 0.1), 0.8); }
  else if (ty === 'bars') { for (k = 0; k < 3; k++) lim([[sx - 6, sy - k * 0.5], [sx + 7, sy - 1.6 - k * 0.5]], C(STEEL, k * 0.1), 0.35); }
  else if (ty === 'beam') lim([[sx - 6, sy], [sx + 7, sy - 1.8]], C(WOOD, -0.08), 1.6);
  else if (ty === 'pipe') lim([[sx - 5, sy], [sx + 6.5, sy - 1.5]], C('#d98a4a'), 0.9);
  else if (ty === 'sack') { ell(sx + 0.2, sy - 0.8, 2.8, 1.5, C('#e8dcc0'), OUT); lim([[sx - 0.8, sy - 0.8], [sx + 1.2, sy - 0.8]], C('#c0302a'), 0.4); }
  else if (ty === 'block') { rect(sx + 1.4, hy - 3.8, 3.6, 2.4, C('#b6b0a6')); rect(sx + 2, hy - 3.2, 0.9, 1.2, C('#5a544c'), false); rect(sx + 3.5, hy - 3.2, 0.9, 1.2, C('#5a544c'), false); }
  else if (ty === 'plaque') rect(sx + 1.2, sy - 2.5, 3.6, 8.5, C('#f8f8f4'));
  else if (ty === 'frame') { rect(sx + 1.2, sy - 1.5, 4.6, 5, C('#b07a42')); rect(sx + 2, sy - 0.7, 3, 3.4, C('#9fd8f0'), false); lim([[sx + 3.5, sy - 0.7], [sx + 3.5, sy + 2.7]], C('#b07a42'), 0.5); }
  else if (ty === 'tilebox') { rect(sx + 1.4, hy - 3.6, 3.8, 2.4, C('#c8945a')); rect(sx + 2.2, hy - 3.2, 2.2, 0.6, C('#3f7fd8'), false); }
  else if (ty === 'reel') { ell(sx + 3, hy - 2.6, 2.2, 2.2, C('#ff8a2e'), OUT); ell(sx + 3, hy - 2.6, 0.8, 0.8, C('#4a3020'), false); }
  else if (ty === 'tiles') { for (k = 0; k < 3; k++) rect(sx + 1.4, hy - 2.4 - k * 1.1, 3.8, 1, C('#c8572f', k * 0.08)); }
}
/* figurine debout ~14 unités, pieds en (0,0), tournée vers +x */
function fig(k, pose, f, sk) {
  var w = WK[k] || WK.man, push = pose === 'push' || pose === 'push0', walk = pose === 'walk' || pose === 'carry' || push;
  var sw = walk ? [1, 0.3, -1, -0.3][f & 3] : 0, bob = walk && (f & 1) ? -0.4 : 0;
  var kn = pose === 'kneel', sit = pose === 'sit', cl = pose === 'climb';
  var hy = sit ? -2.1 : kn ? -3.7 : -5.2 + bob, hx = sit ? -0.8 : 0;
  var lean = push ? 0.9 : pose === 'carry' ? 0.3 : kn ? 0.5 : 0;
  var sx = hx + lean, sy = hy - 4.6, hdx = sx + 0.4 + lean * 0.3, hdy = sy - 2.35;
  var pants = C(w.l), pantsB = C(w.l, -0.25), sl = C(w.b), slB = C(w.b, -0.25), skin = C(SKIN[sk & 3]), shoe = C('#2a2622');
  var sh = SHOULDER[w.c] && pose === 'carry', ch = pose === 'carry' && !sh && w.c && w.c !== 'bucket';
  ell(0, 0.2, 3.3, 1.1, 'rgba(20,20,30,0.25)', false);
  // bras arrière
  var ba;
  if (push) ba = [sx + 2.2, hy + 0.1]; else if (ch) ba = [sx + 2.2, hy - 1.6]; else if (sh) ba = [sx + 0.9, sy - 0.6];
  else if (cl) ba = [sx + 0.6, sy - 1.6 - (f & 1) * 1.2]; else if (sit) ba = [sx + 1.4, hy - 0.4]; else ba = [sx - 0.4 - sw * 1.6, hy + 0.3];
  lim([[sx - 0.3, sy + 0.8], [(sx - 0.3 + ba[0]) / 2 - 0.3, (sy + 0.8 + ba[1]) / 2 + 0.3], ba], slB, 1.4);
  // jambes
  var lb, lf;
  if (walk) { lb = [[-0.2, hy], [-0.2 - sw * 0.9, hy / 2], [-0.3 - sw * 1.8, -0.1]]; lf = [[0.3, hy], [0.5 + sw * 0.9, hy / 2], [0.4 + sw * 1.8, (f & 1) ? -0.6 : -0.1]]; }
  else if (kn) { lb = [[-0.2, hy], [-0.4, -0.4], [-2.7, -0.3]]; lf = [[0.4, hy], [2.1, -3], [2.1, -0.1]]; }
  else if (sit) { lb = [[hx - 0.2, hy], [1.4, -3], [2.4, -0.2]]; lf = [[hx + 0.4, hy], [2.2, -2.7], [3.2, -0.1]]; }
  else if (cl) { lb = [[-0.3, hy], [-0.4, hy + 2.6], [-0.5, -0.1]]; lf = [[0.4, hy], [1.5, hy + 1.2 - (f & 1)], [1.3, hy + 3.4 - (f & 1)]]; }
  else { lb = [[-0.6, hy], [-0.7, hy / 2], [-0.8, -0.1]]; lf = [[0.6, hy], [0.8, hy / 2], [0.9, -0.1]]; }
  lim(lb, pantsB, 1.8); ell(lb[2][0] + 0.5, lb[2][1], 1.1, 0.6, shoe, false);
  lim(lf, pants, 1.8); ell(lf[2][0] + 0.5, lf[2][1], 1.1, 0.6, shoe, false);
  if (k === 'car' && (kn || walk)) ell(lf[1][0] + 0.2, lf[1][1], 0.9, 0.9, C('#2a2a30'), false);
  // brouette (derrière le bras avant)
  if (push) {
    lim([[sx + 2.8, hy + 0.2], [sx + 5.2, hy + 1.2]], C('#6a4a2a'), 0.5);
    lim([[sx + 5.2, hy + 2.2], [sx + 5, -0.2]], C('#4a4f5a'), 0.45);
    fillP([[sx + 3.9, hy - 0.4], [sx + 9.2, hy - 0.8], [sx + 8.4, hy + 2.4], [sx + 4.8, hy + 2.4]], C('#2f8f5a'));
    if (pose === 'push') { X.beginPath(); X.ellipse(sx + 6.6, hy - 0.5, 2.6, 1.3, 0, Math.PI, TAU); X.fillStyle = C(w.c === 'sack' ? '#c9a26a' : '#b6b0a6'); X.fill(); }
    ell(sx + 7.6, -1.2, 1.2, 1.2, C('#26262c'), OUT); ell(sx + 7.6, -1.2, 0.4, 0.4, C('#9aa0aa'), false);
  }
  // corps
  fillP([[sx - 2.0, sy + 0.1], [sx + 2.2, sy + 0.1], [hx + 2.0, hy + 0.9], [hx - 1.9, hy + 0.9]], sl);
  if (w.x === 'overall') { rect(sx - 1.0, sy + 1.6, 2.6, hy + 0.9 - sy - 1.6, C(w.b, 0.08), false); }
  if (w.v) { lim([[sx - 1.8, sy + 2.6], [sx + 2.0, sy + 2.6]], NIGHT ? E('#e8f4ff') : C('#eef3f6'), 0.55); }
  if (w.x === 'plaid') { lim([[sx + 0.2, sy + 0.3], [hx + 0.2, hy + 0.7]], C('#5a1410', 0, 0.6), 0.35); lim([[sx - 1.8, sy + 2.2], [sx + 2, sy + 2.2]], C('#5a1410', 0, 0.6), 0.35); }
  if (w.x === 'harness') { lim([[sx - 1.6, sy + 0.3], [hx + 1.8, hy + 0.5]], C('#ffd23f'), 0.5); }
  if (w.x === 'tie') { fillP([[sx + 0.2, sy + 0.1], [sx + 1.6, sy + 0.1], [sx + 0.9, sy + 1.6]], C('#ffffff'), false); lim([[sx + 0.9, sy + 0.6], [sx + 0.9, sy + 3.2]], C('#d82a2a'), 0.55); }
  if (w.x === 'jacket') lim([[sx + 0.9, sy + 0.2], [sx + 0.9, hy + 0.6]], C('#ffd23f', 0, 0.8), 0.4);
  if (w.x === 'paint') { ell(sx + 1, sy + 2, 0.4, 0.4, C(PAINT), false); ell(sx - 0.8, hy, 0.35, 0.35, C('#5ab0f0'), false); ell(0.6, hy / 2, 0.35, 0.35, C(PAINT), false); }
  if (sh || (pose === 'carry' && w.c === 'sack')) carried(w.c, sx, sy, hy);
  // tête
  ell(hdx, hdy, 2.15, 2.15, skin, OUT);
  ell(hdx + 1.05, hdy - 0.05, 0.34, 0.38, C('#2a1f1a'), false);
  if (w.x === 'gls' || w.x === 'glr') { X.strokeStyle = C('#1a1a20'); X.lineWidth = 0.35; X.strokeRect(hdx + 0.5, hdy - 0.6, 1.3, 1.1); }
  if (w.x === 'mous' || w.x === 'beard') { X.beginPath(); X.ellipse(hdx + 0.9, hdy + (w.x === 'beard' ? 1.1 : 0.9), w.x === 'beard' ? 1.4 : 0.9, w.x === 'beard' ? 0.9 : 0.35, 0, 0, TAU); X.fillStyle = C('#4a3020'); X.fill(); }
  // casque
  var hc = C(w.h), hcD = C(w.h, -0.25);
  X.beginPath(); X.ellipse(hdx - 0.1, hdy - 0.5, w.cap ? 2.2 : 2.45, w.cap ? 1.8 : 2.2, 0, Math.PI, TAU); X.closePath(); X.fillStyle = hc; X.fill(); X.strokeStyle = OUT; X.lineWidth = LW; X.stroke();
  rect(hdx - 2.6, hdy - 0.85, w.cap ? 5.6 : 6.0, 0.75, hcD);
  X.beginPath(); X.ellipse(hdx - 0.7, hdy - 1.9, 0.8, 0.45, -0.3, 0, TAU); X.fillStyle = 'rgba(255,255,255,0.55)'; X.fill();
  // bras avant + outil / objet
  var fa, ta = null, ty = w.t;
  if (push) fa = [sx + 2.6, hy + 0.2];
  else if (ch) fa = [sx + 2.6, hy - 1.4];
  else if (sh) fa = [sx + 1.7, sy - 0.5];
  else if (pose === 'carry') fa = [sx + 1.4, hy + 0.6];
  else if (pose === 'hit') { fa = f & 1 ? [sx + 3.4, hy - 1.2] : [sx + 1.9, sy - 2.4]; ta = f & 1 ? 1.25 : -0.35; }
  else if (kn) { fa = [sx + 3.1, -0.9 - (f & 1) * 0.8]; ta = 2.3; }
  else if (pose === 'gest') { fa = f & 1 ? [sx + 3.8, sy + 0.1] : [sx + 2.4, sy + 2.6]; ta = f & 1 ? 0.5 : 0; }
  else if (cl) fa = [sx + 1.4, sy - 2.3 + (f & 1) * 1.2];
  else if (sit) fa = [sx + 2, hy - 0.8];
  else if (pose === 'stand') { fa = [sx + 1.2, hy + 0.4]; ta = 0.2; }
  else fa = [sx + 0.6 + sw * 1.6, hy + 0.3];
  if (ch) carried(w.c, sx, sy, hy);
  lim([[sx + 0.5, sy + 0.8], [(sx + 0.5 + fa[0]) / 2 + 0.2, (sy + 0.8 + fa[1]) / 2 + 0.4], fa], sl, 1.45);
  if (k === 'ce') lim([[sx + 0.7, sy + 1.4], [sx + 1.3, sy + 1.6]], C('#e8263a'), 1.6);
  if (pose === 'carry' && w.c === 'bucket') { fillP([[fa[0] - 1, fa[1] + 0.8], [fa[0] + 1.4, fa[1] + 0.8], [fa[0] + 1.1, fa[1] + 3.2], [fa[0] - 0.7, fa[1] + 3.2]], C('#f4f4f0')); rect(fa[0] - 1, fa[1] + 0.6, 2.4, 0.6, C(PAINT), false); }
  if (ta !== null && ty) { X.save(); X.translate(fa[0], fa[1]); tool(ty, ta); X.restore(); }
  ell(fa[0], fa[1], 0.72, 0.72, skin, OUT);
}

/* ---------- sprites mis en cache ---------- */
var FIG = {}, HWK = 12, SDEV = 1, OSPR = [], NOW_BAND = 'day';
function offDraw(cnv, dev, x0, y0, band, fn) {
  var sv = [X, LW, DEV, NIGHT, ICON, RNG, AMB, OX, OY, NOFX];
  X = cnv.getContext('2d'); X.setTransform(1, 0, 0, 1, 0, 0); X.clearRect(0, 0, cnv.width, cnv.height);
  X.setTransform(dev, 0, 0, dev, -x0 * dev, -y0 * dev);
  DEV = dev; LW = Math.max(0.9, 0.62 * DPR) / dev; AMB = AMBS[band] || AMBS.day; NIGHT = band === 'night'; ICON = false; NOFX = 1; OX = OY = 0;
  try { fn(); } catch (e) { }
  X = sv[0]; LW = sv[1]; DEV = sv[2]; NIGHT = sv[3]; ICON = sv[4]; RNG = sv[5]; AMB = sv[6]; OX = sv[7]; OY = sv[8]; NOFX = sv[9];
}
function figSpr(k, pose, f, sk, flip) {
  var key = k + '|' + pose + '|' + f + '|' + sk + (flip ? 'f' : ''), s = FIG[key];
  if (s) return s;
  var u = HWK / 14, x0 = -11 * u, y0 = -18 * u, w = 22 * u, h = 21 * u, c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w * SDEV)); c.height = Math.max(1, Math.ceil(h * SDEV));
  offDraw(c, SDEV, x0, y0, NOW_BAND, function () { X.scale(flip ? -u : u, u); LW = LW / u; fig(k, pose, f, sk); });
  s = FIG[key] = { c: c, x: x0, y: y0, w: w, h: h };
  return s;
}
function blit(c, s, x, y) { c.drawImage(s.c, x + s.x, y + s.y, s.w, s.h); }

/* ================= chantiers : équipes et animation ================= */
var SITES = {}, IDLE = [];
var STS = [[0.36, 0.06], [0.28, 0.3], [0.4, 0.22], [0.16, 0.39], [0.38, -0.12], [0.05, 0.4], [0.4, 0.38]];
var SITS = [[-0.18, 0.3], [-0.03, 0.38], [0.12, 0.33], [0.26, 0.38], [0.33, 0.2], [0.36, 0.04], [0.3, -0.14], [0.2, 0.24], [0.02, 0.27], [-0.3, 0.16]];
var SPOTU = [0.3, 0.72, 0.5, 0.12, 0.9];
function plan(S) {
  var d = S.d, f = S.f, ph = S.phi, ent = entries(d.crew, TRADES, 0).concat(entries(d.staff, STAFFK, 20));
  var keys = alloc(ent, 10), out = [], ns = 0, nw = 0, nn = 0, A = [-0.2, 0.36], digger = false, k, j, o;
  var gL = function (u) { return [f.x0 + (f.x1 - f.x0) * u, f.y1 + 0.11]; }, gR = function (u) { return [f.x1 + 0.11, f.y1 - (f.y1 - f.y0) * u]; };
  var spot = function (leftOnly) { var i = nw++, side = leftOnly ? 0 : i % 2, u = SPOTU[(leftOnly ? i : i >> 1) % 5]; return side ? { P: gR(u), fl: true } : { P: gL(u), fl: false }; };
  var loop = function (o, B, pose) { o.a = 'loop'; o.A = A; o.B = B; o.pose = pose; };
  var work = function (o, sp, pose) { o.a = 'work'; o.P = [sp.P[0], sp.P[1], 0]; o.fl = sp.fl; o.pose = pose || 'hit'; };
  var lv = lvOf(S), hiL = lv.length ? lv[lv.length - 1] : 0;
  S.dig = false; S.drv = false; S.nac = 0; S.tri = false; S.gruOn = false;
  for (j = 0; j < keys.length; j++) {
    k = keys[j];
    o = { k: k, j: j, sk: hash(S.h, j, 5) & 3, ph: (hash(S.h, j, 9) % 1000) / 1000, sp: 2.2 + (hash(S.h, j, 3) % 100) / 60 };
    var staff = STAFFK.indexOf(k) >= 0;
    if (d.paused) {
      if (staff) { o.a = 'stand'; o.P = STS[ns++ % STS.length].concat(0); o.fl = true; o.still = 1; }
      else { var sp0 = SITS[nn++ % SITS.length]; o.a = 'sit'; o.P = [sp0[0], sp0[1], 0]; o.fl = (j & 1) === 1; }
      out.push(o); continue;
    }
    if (staff) {
      if (k === 'geo' && ph <= 1 && !S.tri) { S.tri = true; o.a = 'stand'; o.P = [f.x1 + 0.2, f.y1 + 0.2, 0]; o.fl = true; o.tri = 1; }
      else if (k === 'ce') { o.a = 'stand'; var sc = spot(ph <= 2); o.P = [sc.P[0] + 0.05, sc.P[1] + 0.12, 0]; o.fl = !sc.fl; o.pt = 1; }
      else { o.a = 'stand'; o.P = STS[ns++ % STS.length].concat(0); o.fl = true; }
      out.push(o); continue;
    }
    if (k === 'gru' && S.crane) { S.gruOn = true; continue; }
    if (k === 'terr' && ph === 1 && !S.drv) { S.drv = true; continue; }
    var nar = ph <= 2;
    if (ph === 0) { if (k === 'man') loop(o, gL(0.5), 'push'); else work(o, spot(true)); }
    else if (ph === 1) { if (k === 'man') loop(o, gL(0.3 + (j % 3) * 0.25), 'push'); else work(o, spot(true), k === 'man' ? 'hit' : 'stand'); if (k !== 'man') { o.pose = 'hit'; o.ty = 'shovel'; } }
    else if (ph === 2) {
      if (k === 'cof' || k === 'mac') work(o, spot(true)); else if (k === 'fer') work(o, spot(true), 'kneel');
      else if (k === 'man') loop(o, gL(0.6), 'push'); else loop(o, gL(0.2 + (j % 4) * 0.2), WK[k].c ? 'carry' : 'walk');
    } else if (ph === 3) {
      if (k === 'mac') {
        if (hiL && S.hT * clamp(d.p, 0, 1) >= HWK * 1.25 && (o.j % 3) !== 2) { var u = SPOTU[(nw++) % 5], side = nw % 2; o.a = 'work'; o.pose = 'hit'; o.P = side ? [f.x1 + 0.035, f.y1 - (f.y1 - f.y0) * u, hiL] : [f.x0 + (f.x1 - f.x0) * u, f.y1 + 0.035, hiL]; o.fl = !!side; }
        else if (hiL > HWK && (o.j % 3) === 2) { o.a = 'climb'; o.P = [f.x0 + 0.03, f.y1 + 0.085, 0]; o.zt = hiL; }
        else work(o, spot());
      } else if (k === 'man') loop(o, gL(0.25 + (j % 3) * 0.3), 'push');
      else loop(o, (j & 1) ? gL(0.4 + (j % 3) * 0.2) : gR(0.3 + (j % 3) * 0.2), WK[k].c ? 'carry' : 'walk');
    } else if (ph === 4) {
      if (k === 'cha' || k === 'cou') { o.a = 'roof'; o.u = 0.15 + ((nw++ * 0.37) % 0.7); o.t = k === 'cou' ? clamp(d.p, 0.06, 0.9) : 0.45 + (j % 3) * 0.15; o.pose = k === 'cou' ? 'kneel' : 'hit'; }
      else if (k === 'man') loop(o, gL(0.5), 'push'); else loop(o, gL(0.2 + (j % 4) * 0.2), WK[k].c ? 'carry' : 'walk');
    } else if (ph === 5) {
      if (k === 'pla' || k === 'men') loop(o, gL(0.78), 'carry');
      else if (k === 'car') work(o, { P: gL(0.72), fl: false }, 'kneel');
      else if (k === 'plo' || k === 'ele' || k === 'mac') work(o, spot());
      else if (k === 'man') loop(o, gL(0.4), 'push'); else loop(o, gR(0.5), WK[k].c ? 'carry' : 'walk');
    } else {
      if (k === 'pei' && S.nac < 2) { o.a = 'nac'; o.side = S.nac++; }
      else if (k === 'pei') work(o, spot());
      else if (k === 'car') work(o, { P: gL(0.72), fl: false }, 'kneel');
      else if (k === 'men') work(o, { P: gL(0.74), fl: false });
      else if (k === 'man') loop(o, gL(0.3), 'push'); else loop(o, gR(0.4), WK[k].c ? 'carry' : 'walk');
    }
    if (nar && o.a === 'loop' && o.B[1] < f.y1) o.B = gL(0.5);
    out.push(o);
  }
  return out;
}
function poseAt(o, S, t, r) { // r = [x, y, z, pose, frame, flip]
  var fr8 = Math.floor(t * 7 + o.ph * 4) & 3;
  if (o.a === 'loop') {
    var A = o.A, B = o.B, dx = B[0] - A[0], dy = B[1] - A[1], dist = Math.sqrt(dx * dx + dy * dy), dur = dist / 0.17 + 0.05, cyc = dur * 2 + 1.6, u = (t + o.ph * cyc) % cyc;
    var right = (dx - dy) >= 0, pr = o.pose === 'push' ? 'push0' : 'walk';
    if (u < dur) { r[0] = A[0] + dx * u / dur; r[1] = A[1] + dy * u / dur; r[3] = o.pose; r[4] = fr8; r[5] = !right; }
    else if (u < dur + 0.8) { r[0] = B[0]; r[1] = B[1]; r[3] = o.pose === 'push' ? 'push0' : 'stand'; r[4] = 0; r[5] = !right; }
    else if (u < 2 * dur + 0.8) { var v = (u - dur - 0.8) / dur; r[0] = B[0] - dx * v; r[1] = B[1] - dy * v; r[3] = pr; r[4] = fr8; r[5] = right; }
    else { r[0] = A[0]; r[1] = A[1]; r[3] = o.pose === 'push' ? 'push0' : 'stand'; r[4] = 0; r[5] = right; }
    r[2] = 0; return r;
  }
  r[5] = !!o.fl;
  if (o.a === 'work') { r[0] = o.P[0]; r[1] = o.P[1]; r[2] = o.P[2]; r[3] = o.pose; r[4] = Math.floor(t * o.sp + o.ph * 4) & 1; return r; }
  if (o.a === 'stand') { r[0] = o.P[0]; r[1] = o.P[1]; r[2] = 0; r[3] = 'gest'; r[4] = o.still ? 0 : ((t * 0.45 + o.ph * 3) % 3 < 1 ? 1 : 0); return r; }
  if (o.a === 'sit') { r[0] = o.P[0]; r[1] = o.P[1]; r[2] = 0; r[3] = 'sit'; r[4] = 0; return r; }
  if (o.a === 'climb') { r[0] = o.P[0]; r[1] = o.P[1]; r[2] = o.zt * (0.5 - 0.5 * Math.cos(t * 0.55 + o.ph * 6)); r[3] = 'climb'; r[4] = Math.floor(t * 4) & 1; r[5] = false; return r; }
  if (o.a === 'roof') {
    var f = S.f, oo = 0.035, y1 = f.y1 + oo, ym = (f.y0 + f.y1) / 2, tt = o.t * 0.85;
    r[0] = f.x0 + (f.x1 - f.x0) * o.u; r[1] = y1 - (y1 - ym) * tt; r[2] = 1.5 + S.hT + S.rh * tt; r[3] = o.pose; r[4] = Math.floor(t * o.sp + o.ph * 4) & 1; r[5] = false; return r;
  }
  return r;
}
var TMP = [0, 0, 0, '', 0, false], PEOPLE = [];
function nacelle(c, R, side, t, o) {
  var S = R.S, f = S.f, zp = 1.5 + S.hT * clamp(S.d.p, 0, 1), zf = clamp(zp - HWK * 0.62, 0, S.hT - 2), x, y, k;
  if (side) { x = f.x1 + 0.13; y = f.y1 - (f.y1 - f.y0) * 0.55; } else { x = f.x0 + (f.x1 - f.x0) * 0.32; y = f.y1 + 0.13; }
  zf = Math.round(zf); var b0 = P(x, y, 0);
  blit(c, cspr(R, 'na' + side + '|' + zf, b0[0] - 8, b0[1] - zf - 6, 16, zf + 12, function () {
    boxF(x - 0.05, y - 0.04, x + 0.05, y + 0.04, 0, 3, '#ff8a1e');
    var n = Math.max(1, Math.round(zf / 5));
    X.beginPath(); for (k = 0; k < n; k++) { var z0 = 3 + (zf - 3) * k / n, z1 = 3 + (zf - 3) * (k + 1) / n, p0 = P(x - 0.04, y + 0.04, z0), p1 = P(x + 0.04, y + 0.04, z1), p2 = P(x + 0.04, y + 0.04, z0), p3 = P(x - 0.04, y + 0.04, z1); X.moveTo(p0[0], p0[1]); X.lineTo(p1[0], p1[1]); X.moveTo(p2[0], p2[1]); X.lineTo(p3[0], p3[1]); }
    X.strokeStyle = C('#4a4f5a'); X.lineWidth = LW * 1.2; X.stroke();
    boxF(x - 0.065, y - 0.05, x + 0.065, y + 0.05, zf, zf + 1.4, '#ffb52e');
  }), 0, 0);
  var fp = P(x, y, zf + 1.4); poseAt(o, S, t, TMP);
  blit(c, figSpr(o.k, 'hit', Math.floor(t * o.sp + o.ph * 4) & 1, o.sk, !!side), fp[0], fp[1]);
  line(P(x - 0.065, y + 0.05, zf + 6), P(x + 0.065, y + 0.05, zf + 6), C('#ffb52e', -0.1), LW * 1.3);
  line(P(x + 0.065, y + 0.05, zf + 6), P(x + 0.065, y - 0.05, zf + 6), C('#ffb52e', -0.3), LW * 1.3);
  line(P(x - 0.065, y + 0.05, zf + 1.4), P(x - 0.065, y + 0.05, zf + 6), C('#ffb52e', -0.1), LW); line(P(x + 0.065, y + 0.05, zf + 1.4), P(x + 0.065, y + 0.05, zf + 6), C('#ffb52e', -0.1), LW);
}
function tripod(x, y) {
  var top = P(x, y, 9);
  [[-0.035, 0.02], [0.03, 0.03], [0.005, -0.04]].forEach(function (q) { line(P(x + q[0], y + q[1], 0), top, C('#c8945a'), LW * 1.3); });
  rect(top[0] - 1.6, top[1] - 4, 3.2, 3.6, C('#ffd23f')); ell(top[0] - 1.8, top[1] - 2.6, 0.9, 0.9, C('#2a2a30'), false);
}
/* dessine un chantier (repère : origine de la tuile) */
function drawSite(c, R, t, rm) {
  var S = R.S, d = S.d, k, i, n = 0;
  blit(c, R.back, 0, 0);
  var pl = R.pl, live = !d.paused && !rm, tt = t;
  PEOPLE.length = 0;
  if (S.phi === 1) PEOPLE.push({ d: (S.f.x1 + 0.15) + (S.f.y0 + S.f.y1) / 2, ex: 1 });
  for (i = 0; i < pl.length; i++) {
    var o = pl[i];
    if (o.a === 'nac') { var nx = o.side ? S.f.x1 + 0.13 : S.f.x0 + (S.f.x1 - S.f.x0) * 0.32, ny = o.side ? S.f.y1 - (S.f.y1 - S.f.y0) * 0.55 : S.f.y1 + 0.13; PEOPLE.push({ d: nx + ny, o: o, nac: 1 }); continue; }
    poseAt(o, S, tt, TMP);
    PEOPLE.push({ d: TMP[0] + TMP[1] + (TMP[2] ? -0.02 : 0), o: o, x: TMP[0], y: TMP[1], z: TMP[2], p: TMP[3], f: TMP[4], fl: TMP[5] });
    if (o.tri) PEOPLE.push({ d: TMP[0] + TMP[1] - 0.06, tri: 1, x: TMP[0] - 0.07, y: TMP[1] - 0.04 });
  }
  PEOPLE.sort(function (a, b) { return a.d - b.d; });
  for (i = 0; i < PEOPLE.length; i++) {
    var q = PEOPLE[i];
    if (q.ex) {
      var on = live && S.drv, fq0 = on ? Math.floor(((tt * 1.5) % TAU) / TAU * 24) : -1, xb = S.f.x1 + 0.15, yb = (S.f.y0 + S.f.y1) / 2 - 0.06, ec = P(xb, yb, 0);
      blit(c, cspr(R, 'ex' + fq0 + (S.drv ? 'd' : ''), ec[0] - 34, ec[1] - 40, 56, 54, function () { excavator(S, fq0 < 0 ? 0.4 : (fq0 + 0.5) / 24 * TAU / 1.5, fq0 >= 0, S.drv); }), 0, 0);
    }
    else if (q.nac) nacelle(c, R, q.o.side, tt, q.o);
    else if (q.tri) tripod(q.x, q.y);
    else { var pp = P(q.x, q.y, q.z); blit(c, figSpr(q.o.k, q.p, q.f, q.o.sk, q.fl), pp[0], pp[1]); }
  }
  blit(c, R.front, 0, 0);
  if (S.crane) craneTop(c, R, tt, live && S.gruOn, Math.max(1.5 + (S.phi === 3 ? S.hT * clamp(d.p, 0, 1) : S.hT + S.rh) + 12, 18), S.phi === 4 ? 'beam' : 'block');
}
function pauseBadge(c, R, x, y, t, rm) {
  var S = R.S, bp = P(-0.07, -0.07, S.phi >= 3 ? S.hT + S.rh + 3 : 22), rr = 7 / CAM.s, bo = rm ? 0 : Math.sin(t * 3) * 1.5 / CAM.s, cx = x + bp[0], cy = y + bp[1] - rr * 1.2 + bo;
  ell(cx, cy, rr, rr, E('#e3262e'), E('#ffffff'));
  c.fillStyle = '#ffffff'; c.fillRect(cx - rr * 0.42, cy - rr * 0.5, rr * 0.28, rr); c.fillRect(cx + rr * 0.14, cy - rr * 0.5, rr * 0.28, rr);
}
function siteSprites(R, force) {
  var S = R.S, d = S.d, kb = S.phi + '|' + Math.round(clamp(d.p, 0, 1) * 48) + '|' + S.crane + '|' + d.n, kf = '' + d.paused;
  var x0 = -HW - 8, w = 2 * HW + 16;
  if (!R.back || (R.kb !== kb && force)) {
    var top = S.top + 6, cv0 = R.back ? R.back.c : document.createElement('canvas');
    cv0.width = Math.ceil(w * SDEV); cv0.height = Math.ceil((top + HH + 8) * SDEV);
    offDraw(cv0, SDEV, x0, -top, NOW_BAND, function () { siteBack(S); });
    R.back = { c: cv0, x: x0, y: -top, w: cv0.width / SDEV, h: cv0.height / SDEV }; R.kb = kb; return 1;
  }
  if (!R.front || R.kf !== kf) {
    var cv1 = R.front ? R.front.c : document.createElement('canvas'), tf = 34;
    cv1.width = Math.ceil(w * SDEV); cv1.height = Math.ceil((tf + HH + 8) * SDEV);
    offDraw(cv1, SDEV, x0, -tf, NOW_BAND, function () { siteFront(S); });
    R.front = { c: cv1, x: x0, y: -tf, w: cv1.width / SDEV, h: cv1.height / SDEV }; R.kf = kf;
  }
  return 0;
}

function lvOf(S) {
  var h = S.phi === 3 ? S.hT * clamp(S.d.p, 0, 1) : S.phi === 4 || S.phi === 5 ? S.hT : 0, lv = [];
  if (S.phi === 3 && h <= 7) return lv;
  for (var z = 9; z <= h - 1; z += 10) lv.push(z);
  if (!lv.length && h > 0) lv.push(Math.max(3, h - 2));
  return lv;
}

/* ================= portraits des métiers ================= */
function bust(k) {
  var w = WK[k] || WK.man, sk = SKIN[w.s || 0], b = w.b;
  LW = 1.6;
  // cou
  fillP([[42, 56], [58, 56], [58, 74], [42, 74]], C(sk, -0.16));
  // buste
  X.beginPath(); X.moveTo(8, 101); X.bezierCurveTo(8, 82, 20, 70, 38, 67.5); X.quadraticCurveTo(50, 74, 62, 67.5); X.bezierCurveTo(80, 70, 92, 82, 92, 101); X.closePath();
  X.fillStyle = vg(66, 100, C(b, 0.14), C(b, -0.2)); X.fill(); X.strokeStyle = OUT; X.lineWidth = LW; X.stroke();
  X.save(); X.clip();
  if (w.v) { // gilet haute visibilité
    rect(0, 83, 100, 5, C('#e8eef2')); rect(0, 83, 100, 5, false, C('#9aa4ae')); rect(0, 92, 100, 5, C('#e8eef2'));
    rect(24, 66, 6, 40, C('#e8eef2')); rect(70, 66, 6, 40, C('#e8eef2'));
    lim([[50, 74], [50, 101]], C(b, -0.3), 1);
  }
  if (w.x === 'overall') { rect(30, 80, 40, 30, C(b, 0.1)); lim([[34, 68], [36, 82]], C(b, -0.25), 3); lim([[66, 68], [64, 82]], C(b, -0.25), 3); ell(36, 82, 2, 2, C('#e8c84a'), OUT); ell(64, 82, 2, 2, C('#e8c84a'), OUT); rect(40, 86, 20, 9, C(b, -0.12), C(b, -0.35)); }
  if (w.x === 'plaid') { X.strokeStyle = C('#5a1410', 0, 0.5); X.lineWidth = 2.2; for (var g = 0; g < 100; g += 9) { X.beginPath(); X.moveTo(g, 60); X.lineTo(g, 101); X.moveTo(0, 66 + g * 0.4); X.lineTo(100, 66 + g * 0.4); X.stroke(); } }
  if (w.x === 'harness') { lim([[30, 68], [58, 101]], C('#ffd23f'), 4.5); lim([[70, 68], [42, 101]], C('#ffd23f'), 4.5); ell(50, 88, 4, 4, C('#9aa0aa'), OUT); }
  if (w.x === 'tie' || w.x === 'jacket') {
    fillP([[38, 68], [50, 92], [62, 68], [56, 66], [50, 72], [44, 66]], C(w.x === 'tie' ? '#ffffff' : '#ffd23f'));
    if (w.x === 'tie') fillP([[47.5, 72], [52.5, 72], [54, 92], [50, 96], [46, 92]], C('#d82a2a'));
    lim([[38, 68], [48, 96]], C(b, -0.35), 1.6); lim([[62, 68], [52, 96]], C(b, -0.35), 1.6);
  }
  if (w.x === 'paint') { [[30, 80, PAINT], [62, 90, '#5ab0f0'], [44, 96, '#ffc21a'], [74, 78, PAINT], [20, 92, '#5ab0f0']].forEach(function (q) { ell(q[0], q[1], 2.6, 2.2, C(q[2]), false); }); }
  if (k === 'mac' || k === 'car' || k === 'pla' || k === 'cof' || k === 'fer' || k === 'men') { fillP([[40, 67], [50, 78], [60, 67], [55, 66], [50, 71], [45, 66]], C(b, 0.25)); }
  if (k === 'men') { rect(32, 78, 36, 30, C('#7a5030')); ell(36, 80, 2, 2, C('#c8a060'), false); ell(64, 80, 2, 2, C('#c8a060'), false); lim([[44, 88], [56, 88]], C('#5a3a20'), 1.5); }
  if (k === 'ce') { rect(10, 76, 18, 9, C('#e8263a')); X.fillStyle = C('#ffffff'); X.font = 'bold 7px sans-serif'; X.textAlign = 'center'; X.fillText('CE', 19, 83.2); }
  if (k === 'ele') { fillP([[52, 76], [44, 88], [50, 88], [46, 98], [56, 84], [50, 84], [54, 76]], C('#ffd23f')); }
  if (k === 'ing') { rect(58, 76, 9, 11, C(b, -0.1), C(b, -0.35)); lim([[60, 74], [60, 80]], C('#2a2a30'), 1.4); lim([[63, 74], [63, 80]], C('#e8453c'), 1.4); }
  X.restore();
  // oreilles, tête
  ell(31.5, 48, 4.2, 5.2, C(sk, -0.08), OUT); ell(68.5, 48, 4.2, 5.2, C(sk, -0.08), OUT);
  var hg = X.createRadialGradient(44, 40, 3, 50, 46, 22); hg.addColorStop(0, C(sk, 0.18)); hg.addColorStop(1, C(sk, -0.14));
  ell(50, 46, 18.5, 19, hg, OUT);
  ell(40, 54, 3.6, 2.3, 'rgba(255,110,110,0.28)', false); ell(60, 54, 3.6, 2.3, 'rgba(255,110,110,0.28)', false);
  // yeux
  [43, 57].forEach(function (ex) { ell(ex, 48, 2.5, 3.1, C('#2a1f1a'), false); ell(ex + 0.8, 46.9, 0.9, 0.9, '#ffffff', false); });
  lim([[39.5, 42.5], [46, 42]], C('#4a3020'), 1.4); lim([[54, 42], [60.5, 42.5]], C('#4a3020'), 1.4);
  if (w.x === 'gls' || w.x === 'glr') {
    X.strokeStyle = C('#1a1a20'); X.lineWidth = 1.8;
    if (w.x === 'glr') { X.beginPath(); X.arc(43, 48, 5.2, 0, TAU); X.moveTo(62.2, 48); X.arc(57, 48, 5.2, 0, TAU); X.stroke(); }
    else { X.strokeRect(37, 44, 11.5, 8); X.strokeRect(51.5, 44, 11.5, 8); }
    lim([[48.2, 47.5], [51.8, 47.5]], C('#1a1a20'), 1.4);
  }
  // nez, bouche, pilosité
  X.beginPath(); X.moveTo(50, 50); X.quadraticCurveTo(52.5, 54, 49.5, 54.5); X.strokeStyle = C(sk, -0.35); X.lineWidth = 1.3; X.stroke();
  if (w.x === 'beard') { X.beginPath(); X.moveTo(32.5, 50); X.quadraticCurveTo(34, 68, 50, 66.5); X.quadraticCurveTo(66, 68, 67.5, 50); X.quadraticCurveTo(62, 60, 50, 59.5); X.quadraticCurveTo(38, 60, 32.5, 50); X.fillStyle = C('#6a4024'); X.fill(); }
  if (w.x === 'mous' || w.x === 'beard') { X.beginPath(); X.moveTo(42, 57.5); X.quadraticCurveTo(50, 53, 58, 57.5); X.quadraticCurveTo(50, 56.5, 42, 57.5); X.fillStyle = C('#4a2a18'); X.fill(); }
  X.beginPath(); X.arc(50, 55, 5.5, 0.18 * Math.PI, 0.82 * Math.PI); X.strokeStyle = C('#7a3a2a'); X.lineWidth = 1.6; X.lineCap = 'round'; X.stroke();
  // cheveux aux tempes
  fillP([[31.5, 38], [36, 36], [35, 45], [32, 44]], C('#4a3020'), false); fillP([[68.5, 38], [64, 36], [65, 45], [68, 44]], C('#4a3020'), false);
  // casque
  var h = w.h;
  if (w.cap) {
    X.beginPath(); X.ellipse(50, 36, 20, 13, 0, Math.PI, TAU); X.closePath(); X.fillStyle = vg(22, 36, C(h, 0.1), C(h, -0.12)); X.fill(); X.strokeStyle = OUT; X.lineWidth = LW; X.stroke();
    fillP([[30, 35], [70, 35], [82, 39], [66, 40.5], [32, 39]], C(h, -0.15));
    ell(42, 28, 2, 1.6, C(PAINT), false); ell(56, 25, 1.5, 1.3, C('#5ab0f0'), false);
  } else {
    X.beginPath(); X.ellipse(50, 37, 22, 19.5, 0, Math.PI, TAU); X.closePath();
    X.fillStyle = vg(17, 37, C(h, 0.25), C(h, -0.12)); X.fill(); X.strokeStyle = OUT; X.lineWidth = LW; X.stroke();
    X.beginPath(); X.moveTo(45, 18); X.quadraticCurveTo(50, 16.5, 55, 18); X.lineTo(55, 37); X.lineTo(45, 37); X.closePath(); X.fillStyle = C(h, 0.12); X.fill(); X.strokeStyle = C(h, -0.3); X.lineWidth = 1; X.stroke();
    ell(50, 38, 27, 4.8, C(h, -0.16), OUT);
    X.beginPath(); X.ellipse(38, 26, 5, 2.6, -0.6, 0, TAU); X.fillStyle = 'rgba(255,255,255,0.5)'; X.fill();
    if (k === 'ce' || k === 'cc' || k === 'ct' || k === 'dt') { rect(58, 26, 10, 4, C('#2f6fd8'), false); }
  }
  bustProp(k);
}
function bustProp(k) {
  var i;
  if (k === 'man') { // brouette
    lim([[52, 99], [70, 86]], C('#6a4a2a'), 3); fillP([[64, 80], [99, 76], [94, 95], [70, 95]], vg(76, 95, C('#3fae6a'), C('#24784a')));
    X.beginPath(); X.ellipse(82, 79, 15, 6, -0.1, Math.PI, TAU); X.fillStyle = C('#c9a26a'); X.fill(); X.strokeStyle = OUT; X.lineWidth = LW; X.stroke();
  } else if (k === 'terr') { // bras de pelleteuse
    lim([[104, 40], [86, 62], [80, 80]], C(YEL), 7); ell(86, 62, 2.5, 2.5, C('#4a4f5a'), false);
    fillP([[70, 76], [92, 78], [88, 96], [72, 94]], C('#4a4f5a')); for (i = 0; i < 4; i++) fillP([[73 + i * 4.5, 94], [76 + i * 4.5, 94], [74.5 + i * 4.5, 99]], C('#2a2a30'));
  } else if (k === 'mac') { // truelle + parpaing
    fillP([[4, 78], [30, 74], [32, 98], [6, 101]], C('#b6b0a6')); rect(10, 82, 6, 9, C('#5a544c'), false); rect(20, 81, 6, 9, C('#5a544c'), false);
    lim([[78, 94], [80, 84]], C('#a8743a'), 3.5); ell(78, 94, 4, 4, C(SKIN[0]), OUT); fillP([[70, 82], [92, 80], [86, 58]], vg(58, 82, C('#f0f4f8'), C('#a8b0ba')));
  } else if (k === 'cof') { // planches
    for (i = 0; i < 3; i++) { fillP([[0, 96 - i * 6], [100, 76 - i * 6], [100, 81 - i * 6], [0, 101 - i * 6]], C(WOOD, i * 0.08 - 0.05)); }
    lim([[10, 88], [30, 84]], C('#8a5a2a', 0, 0.6), 1); lim([[60, 76], [86, 71]], C('#8a5a2a', 0, 0.6), 1);
    lim([[22, 100], [14, 74]], C('#a8743a'), 3.5); fillP([[6, 70], [24, 66], [25, 72], [7, 76]], C('#8a909a'));
  } else if (k === 'fer') { // armatures
    for (i = 0; i < 4; i++) { lim([[58 + i * 7, 102], [92 + i * 4, 44]], C(STEEL, i * 0.06), 2.6); for (var j = 0; j < 8; j++) { var t = j / 8, x = 58 + i * 7 + (34 - i * 3) * t, y = 102 - 58 * t; lim([[x - 1.5, y], [x + 1.5, y]], C(STEEL, -0.3), 0.8); } }
    lim([[56, 72], [100, 66]], C('#9aa0aa'), 1.2);
  } else if (k === 'gru') { // crochet de grue
    lim([[86, 0], [86, 56]], C('#3a3a44'), 1.6); rect(78, 54, 16, 12, C(YEL)); ell(86, 60, 2.4, 2.4, C('#4a4f5a'), false);
    X.beginPath(); X.moveTo(86, 66); X.lineTo(86, 76); X.arc(80, 76, 6, 0, Math.PI * 0.85); X.strokeStyle = OUT; X.lineWidth = 5.6; X.stroke(); X.strokeStyle = C('#8a909a'); X.lineWidth = 3.4; X.stroke();
    rect(16, 78, 9, 15, C('#2a2a30')); lim([[22, 78], [22, 68]], C('#2a2a30'), 1.6); rect(18, 81, 5, 4, E('#7fe08a'), false);
  } else if (k === 'cha') { // marteau
    lim([[74, 100], [88, 56]], C('#a8743a'), 5); fillP([[78, 48], [100, 54], [97, 63], [75, 57]], vg(48, 63, C('#c8ced8'), C('#6a707a')));
    fillP([[62, 86], [100, 78], [100, 86], [62, 94]], C(WOOD, -0.05));
  } else if (k === 'cou') { // tuiles
    for (i = 0; i < 4; i++) { X.beginPath(); X.ellipse(80, 96 - i * 7, 16, 6, -0.1, Math.PI, TAU); X.lineTo(64, 99 - i * 7); X.closePath(); X.fillStyle = vg(90 - i * 7, 99 - i * 7, C('#d8683a', 0.1), C('#a8442a')); X.fill(); X.strokeStyle = OUT; X.lineWidth = LW; X.stroke(); }
  } else if (k === 'plo') { // tuyau cuivre + clé
    lim([[60, 102], [66, 70], [98, 64]], C('#d98a4a'), 7); lim([[60, 102], [66, 70], [98, 64]], C('#f0b080', 0, 0.6), 2);
    lim([[78, 98], [92, 74]], C('#e8453c'), 5); fillP([[88, 70], [98, 74], [96, 66], [92, 64]], C('#8a909a'));
  } else if (k === 'ele') { // touret de câble
    ell(80, 84, 17, 17, C('#ff8a2e'), OUT); ell(80, 84, 12, 12, C('#e86a1a'), false); ell(80, 84, 5, 5, C('#4a3020'), OUT);
    X.beginPath(); X.moveTo(92, 72); X.bezierCurveTo(100, 60, 84, 56, 90, 44); X.strokeStyle = C('#ff8a2e'); X.lineWidth = 2.6; X.stroke(); rect(85, 34, 10, 10, C('#2a2a30')); lim([[87, 34], [87, 30]], C('#c8ced8'), 1.4); lim([[93, 34], [93, 30]], C('#c8ced8'), 1.4);
  } else if (k === 'pla') { // plaque de plâtre + visseuse
    fillP([[66, 38], [98, 34], [100, 101], [68, 101]], vg(34, 100, C('#ffffff'), C('#d8d8d2'))); for (i = 0; i < 5; i++) { ell(72, 46 + i * 12, 0.9, 0.9, C('#8a8a92'), false); ell(94, 44 + i * 12, 0.9, 0.9, C('#8a8a92'), false); }
    rect(10, 80, 8, 14, C('#2a2a30')); rect(6, 72, 22, 10, C('#ffc21a')); lim([[28, 77], [36, 77]], C('#9aa0aa'), 1.6);
  } else if (k === 'men') { // fenêtre bois
    rect(64, 50, 34, 44, C('#b07a42')); rect(69, 55, 24, 34, vg(55, 89, C('#bfe6ff'), C('#6fb8e8'))); lim([[81, 55], [81, 89]], C('#b07a42'), 3); lim([[69, 72], [93, 72]], C('#b07a42'), 3);
    X.beginPath(); X.moveTo(71, 58); X.lineTo(78, 58); X.lineTo(71, 66); X.closePath(); X.fillStyle = 'rgba(255,255,255,0.5)'; X.fill();
  } else if (k === 'car') { // carreau + peigne
    X.save(); X.translate(80, 80); X.rotate(0.2); rect(-16, -16, 32, 32, C('#f4f4f0'));
    for (i = 0; i < 4; i++) for (var j2 = 0; j2 < 4; j2++) if ((i + j2) % 2) rect(-16 + i * 8, -16 + j2 * 8, 8, 8, C('#3f7fd8'), false);
    rect(-16, -16, 32, 32, false, OUT); X.restore();
    fillP([[8, 96], [30, 92], [30, 82], [8, 86]], C('#d8dde4')); for (i = 0; i < 5; i++) fillP([[9 + i * 4.4, 86.5 - i * 0.8], [11 + i * 4.4, 86 - i * 0.8], [10 + i * 4.4, 84 - i * 0.8]], C('#8a909a'), false);
  } else if (k === 'pei') { // rouleau
    lim([[78, 102], [80, 70], [70, 60], [74, 46]], C('#8a909a'), 2.6); X.save(); X.translate(80, 44); X.rotate(-0.25); rect(-14, -7, 28, 13, vg(-7, 6, C(PAINT, 0.2), C(PAINT, -0.2))); X.restore();
    ell(70, 58, 1.8, 3, C(PAINT), false); ell(92, 56, 1.5, 2.6, C(PAINT), false);
  } else if (k === 'ce') { // talkie
    rect(78, 72, 12, 22, C('#2a2a30')); lim([[86, 72], [86, 58]], C('#2a2a30'), 2.4); rect(80, 76, 8, 6, E('#7fe08a'), false); ell(84, 88, 2.6, 2.6, C('#4a4f5a'), false);
    ell(84, 96, 5, 5, C(SKIN[2]), OUT);
  } else if (k === 'cc') { // plan
    X.save(); X.translate(78, 84); X.rotate(-0.18); rect(-20, -15, 40, 30, C('#ffffff')); rect(-16, -11, 32, 22, false, C('#3f7fd8'));
    X.strokeStyle = C('#3f7fd8'); X.lineWidth = 1.3; X.beginPath(); X.moveTo(-10, 6); X.lineTo(-10, -4); X.lineTo(0, -9); X.lineTo(10, -4); X.lineTo(10, 6); X.closePath(); X.moveTo(-3, 6); X.lineTo(-3, 0); X.lineTo(3, 0); X.lineTo(3, 6); X.stroke(); X.restore();
  } else if (k === 'ct') { // tablette
    X.save(); X.translate(78, 84); X.rotate(-0.12); rect(-17, -13, 34, 26, C('#22222a')); rect(-14, -10, 28, 20, E('#1d3f6a'), false);
    for (i = 0; i < 4; i++) rect(-10 + i * 6, 6 - (i * 5 + 4), 4, i * 5 + 4, E(i === 3 ? '#7fe08a' : '#6fe0ff'), false); X.restore();
  } else if (k === 'arc') { // rouleau de plans
    X.save(); X.translate(74, 82); X.rotate(-0.55); rect(-26, -6, 52, 12, vg(-6, 6, C('#8fc0ff'), C('#2f62c8'))); ell(26, 0, 3, 6, C('#dbe9ff'), OUT); X.beginPath(); X.arc(26, 0, 2.2, 0, 4.5); X.strokeStyle = C('#2f62c8'); X.lineWidth = 0.8; X.stroke(); lim([[-6, -6], [-6, 6]], C('#ffffff', 0, 0.7), 1.2); X.restore();
  } else if (k === 'ing') { // calculatrice / profilé
    fillP([[60, 98], [100, 82], [100, 88], [60, 104]], C('#9aa4b0')); fillP([[60, 98], [100, 82], [100, 78], [60, 94]], C('#c8ced8'));
    X.save(); X.translate(16, 84); X.rotate(0.15); rect(-9, -13, 18, 26, C('#3a3f4a')); rect(-6, -10, 12, 6, E('#bfe8b0'), false);
    for (i = 0; i < 3; i++) for (var j3 = 0; j3 < 3; j3++) rect(-6 + i * 4.4, -1 + j3 * 4.2, 3, 3, C('#d8dde4'), false); X.restore();
  } else if (k === 'geo') { // théodolite
    lim([[86, 60], [74, 101]], C('#c8945a'), 2.6); lim([[86, 60], [98, 101]], C('#c8945a'), 2.6); lim([[86, 60], [86, 101]], C('#b0844a'), 2.6);
    rect(76, 56, 20, 5, C('#4a4f5a')); rect(78, 38, 16, 18, vg(38, 56, C('#ffd84a'), C('#e0a81a'))); ell(72, 46, 4, 4, C('#2a2a30'), OUT); ell(72, 46, 2, 2, E('#6fb8ff'), false);
    rect(83, 30, 6, 8, C('#4a4f5a'));
  } else if (k === 'dt') { // téléphone + attaché-case
    rect(64, 84, 34, 18, vg(84, 102, C('#8a5a32'), C('#5a3a20'))); lim([[74, 84], [74, 79], [88, 79], [88, 84]], C('#3a2a18'), 2.2); rect(79, 90, 4, 3, C('#e8c84a'), false);
  }
}
function phaseArt(ph) {
  var i;
  LW = 2.2;
  if (ph === 'etu') {
    X.save(); X.translate(50, 52); X.rotate(-0.12); rect(-38, -30, 76, 60, vg(-30, 30, C('#3f86e0'), C('#2a5fb8')));
    X.strokeStyle = 'rgba(255,255,255,0.25)'; X.lineWidth = 1; X.beginPath(); for (i = -30; i <= 38; i += 8) { X.moveTo(i, -30); X.lineTo(i, 30); } for (i = -22; i <= 30; i += 8) { X.moveTo(-38, i); X.lineTo(38, i); } X.stroke();
    X.strokeStyle = '#ffffff'; X.lineWidth = 2.6; X.lineJoin = 'round'; X.beginPath(); X.moveTo(-20, 18); X.lineTo(-20, -4); X.lineTo(0, -20); X.lineTo(20, -4); X.lineTo(20, 18); X.closePath(); X.moveTo(-5, 18); X.lineTo(-5, 6); X.lineTo(5, 6); X.lineTo(5, 18); X.stroke(); X.restore();
    X.save(); X.translate(78, 74); X.rotate(0.7); rect(-4, -26, 8, 34, C('#ffc21a')); fillP([[-4, 8], [4, 8], [0, 16]], C('#f2d8b0')); rect(-4, -30, 8, 5, C('#ff7aa8')); X.restore();
  } else if (ph === 'ter') {
    lim([[30, 40], [52, 22], [76, 40]], C('#f2b81f'), 7); fillP([[70, 36], [88, 38], [84, 56], [72, 54]], C('#4a4f5a'));
    for (i = 0; i < 3; i++) fillP([[73 + i * 4.5, 54], [76 + i * 4.5, 54], [74.5 + i * 4.5, 60]], C('#2a2a30'));
    rect(10, 46, 46, 22, vg(46, 68, C('#ffd84a'), C('#e0a81a'))); rect(14, 26, 24, 22, vg(26, 48, C('#ffd84a'), C('#e0a81a'))); rect(18, 30, 16, 12, vg(30, 42, C('#bfe6ff'), C('#6fb8e8')), false);
    X.beginPath(); X.moveTo(14, 70); X.lineTo(60, 70); X.arc(60, 78, 8, -Math.PI / 2, Math.PI / 2); X.lineTo(14, 86); X.arc(14, 78, 8, Math.PI / 2, Math.PI * 1.5); X.closePath(); X.fillStyle = C('#3a3a44'); X.fill(); X.strokeStyle = OUT; X.lineWidth = LW; X.stroke();
    for (i = 0; i < 4; i++) ell(16 + i * 14.5, 78, 4, 4, C('#8a909a'), false);
    X.beginPath(); X.ellipse(84, 90, 14, 8, 0, Math.PI, TAU); X.closePath(); X.fillStyle = C('#9a6a3a'); X.fill(); X.stroke();
  } else if (ph === 'fon') {
    rect(10, 56, 80, 30, vg(56, 86, C('#c8c6c0'), C('#9a9892')));
    for (i = 0; i < 5; i++) lim([[22 + i * 14, 62], [22 + i * 14, 24]], C(STEEL), 3);
    lim([[16, 34], [86, 34]], C(STEEL), 2.4); lim([[16, 46], [86, 46]], C(STEEL), 2.4);
    rect(4, 40, 10, 50, C(WOOD)); rect(86, 40, 10, 50, C(WOOD, -0.15)); rect(4, 84, 92, 10, C(WOOD, -0.05));
    for (i = 0; i < 3; i++) lim([[4, 52 + i * 12], [14, 52 + i * 12]], C('#8a5a2a'), 1);
  } else if (ph === 'gro') {
    for (var r = 0; r < 3; r++) for (i = 0; i < 3; i++) { var x = 8 + i * 30 - (r % 2) * 15; if (x < 2) x = 2; var wdt = Math.min(28, 92 - x); if (r % 2 && i === 0) wdt = 13;
      rect(x, 66 - r * 22, wdt, 20, vg(66 - r * 22, 86 - r * 22, C('#d4cec4'), C('#a8a298'))); if (wdt > 20) { rect(x + 5, 71 - r * 22, 6, 10, C('#6a645c'), false); rect(x + wdt - 11, 71 - r * 22, 6, 10, C('#6a645c'), false); } }
  } else if (ph === 'toi') {
    fillP([[6, 74], [50, 18], [94, 74]], false, C(WOOD, -0.2));
    lim([[8, 74], [50, 20], [92, 74]], C(WOOD), 6); lim([[8, 74], [92, 74]], C(WOOD, -0.1), 6); lim([[50, 20], [50, 74]], C(WOOD, -0.05), 5);
    lim([[30, 74], [50, 44]], C(WOOD, -0.1), 4); lim([[70, 74], [50, 44]], C(WOOD, -0.1), 4);
    for (i = 0; i < 4; i++) { X.beginPath(); X.ellipse(64 + i * 8, 34 + i * 11, 6, 3.5, 0.9, 0, TAU); X.fillStyle = C('#d8683a'); X.fill(); X.strokeStyle = OUT; X.lineWidth = 1.6; X.stroke(); }
    rect(14, 80, 72, 12, vg(80, 92, C('#d4cec4'), C('#a8a298')));
  } else if (ph === 'sec') {
    lim([[8, 30], [36, 30], [36, 92]], C('#2f6fd8'), 9); lim([[8, 30], [36, 30], [36, 92]], C('#8fc0ff', 0, 0.6), 2.4);
    X.beginPath(); X.moveTo(42, 24); X.arcTo(92, 24, 92, 80, 10); X.arcTo(92, 80, 42, 80, 10); X.arcTo(42, 80, 42, 24, 10); X.arcTo(42, 24, 92, 24, 10); X.closePath(); X.fillStyle = vg(24, 80, C('#ffffff'), C('#d8dce2')); X.fill(); X.strokeStyle = OUT; X.lineWidth = LW; X.stroke();
    ell(67, 52, 17, 17, C('#eef0f3'), C('#9aa0aa')); ell(60, 52, 3, 4.5, C('#2a2a30'), false); ell(74, 52, 3, 4.5, C('#2a2a30'), false);
  } else {
    lim([[52, 96], [54, 62], [40, 52], [44, 34]], C('#8a909a'), 4.5); lim([[52, 96], [52, 80]], C('#3a3a44'), 7);
    X.save(); X.translate(56, 28); X.rotate(-0.2); rect(-30, -13, 60, 24, vg(-13, 11, C(PAINT, 0.22), C(PAINT, -0.2))); X.restore();
    ell(36, 47, 2.2, 3.6, C(PAINT), false); ell(48, 50, 1.8, 3, C(PAINT), false); ell(78, 44, 2, 3.4, C(PAINT), false);
  }
}
function drawIconFn(cache, key, px, fn) {
  px = Math.max(8, px | 0 || 64); var ck = key + ':' + px; if (cache[ck]) return cache[ck];
  var S = px * 2, c = document.createElement('canvas'); c.width = c.height = S;
  var sv = [X, LW, DEV, NIGHT, ICON, RNG, AMB, OX, OY];
  try {
    X = c.getContext('2d'); AMB = AMBS.day; NIGHT = false; ICON = true; OX = OY = 0; DEV = S / 100;
    X.setTransform(S / 100, 0, 0, S / 100, 0, 0); X.lineCap = 'round'; X.lineJoin = 'round'; fn();
    cache[ck] = c.toDataURL('image/png');
  } catch (e) { cache[ck] = ''; }
  X = sv[0]; LW = sv[1]; DEV = sv[2]; NIGHT = sv[3]; ICON = sv[4]; RNG = sv[5]; AMB = sv[6]; OX = sv[7]; OY = sv[8];
  return cache[ck];
}
var WICONS = {}, PICONS = {};
function workerIcon(k, px) { k = WK[k] ? k : 'man'; return drawIconFn(WICONS, k, px, function () { bust(k); }); }
function phaseIcon(ph, px) { ph = PHS.indexOf(ph) >= 0 ? ph : 'etu'; return drawIconFn(PICONS, ph, px, function () { phaseArt(ph); }); }

/* ================= calque animé : chantiers, promeneurs, occultation ================= */
var DYN = [];
function normSites(a) {
  var out = [];
  if (a && a.length) for (var i = 0; i < a.length && out.length < 16; i++) {
    var s = a[i]; if (!s || s.id == null) continue;
    out.push({ id: String(s.id), i: Math.max(0, Math.floor(+s.i || 0)), n: Math.max(1, Math.floor(+s.n || 1)), ph: PHS.indexOf(s.ph) >= 0 ? s.ph : 'etu',
      p: clamp(+s.p || 0, 0, 1), pt: clamp(+s.pt || 0, 0, 1), crew: s.crew || {}, staff: s.staff || {}, paused: !!s.paused });
  }
  return out;
}
function syncSites() {
  var nx = {}, tot = 0, i;
  for (i = 0; i < st.sites.length; i++) {
    var d = st.sites[i], R = SITES[d.id] || {};
    R.d = d; R.S = siteSpec(d); R.pl = plan(R.S); tot += R.pl.length; nx[d.id] = R;
  }
  SITES = nx;
  var keys = alloc(entries(st.idle, TRADES, 0).concat(entries(st.idle, STAFFK, 20)), Math.max(0, Math.min(8, 120 - tot)));
  IDLE = keys.map(function (k, j) { return { k: k, sk: hash(j, 77, 3) & 3, ph: (hash(j, 5, 11) % 1000) / 1000, sp: 0.26 + (hash(j, 9, 2) % 10) / 80 }; });
}
/* coordonnée monde alignée sur un pixel du canvas principal (recopie sans rééchantillonnage) */
function snapW(w, o, up) { var v = (o + w * CAM.s) * DPR; v = up ? Math.ceil(v) : Math.floor(v); return (v / DPR - o) / CAM.s; }
function objSpr(i) {
  var L = LAYOUT, o = L.objs[i], b = L.ob[i], cv = document.createElement('canvas');
  var x0 = snapW(b.x0, CAM.ox), y0 = snapW(b.y0, CAM.oy);
  cv.width = Math.max(1, Math.ceil((b.x1 - x0) * SDEV) + 1); cv.height = Math.max(1, Math.ceil((b.y1 - y0) * SDEV) + 1);
  offDraw(cv, SDEV, x0, y0, NOW_BAND, function () {
    NOHALO = 1; var t = tileO(o.gx, o.gy, L.N); OX = t[0]; OY = t[1]; X.translate(OX, OY);
    if (o.k === 'b') { RNG = mulberry(o.seed); drawBuilding(o.t); } else drawDecor(o);
  });
  NOHALO = 0;
  return (OSPR[i] = { c: cv, x: x0, y: y0, w: cv.width / SDEV, h: cv.height / SDEV });
}
function dynLayer(c, t, rm) {
  var L = LAYOUT; if (!L || (!L.sites.length && !IDLE.length)) return;
  var sv = [X, LW, DEV, NIGHT, ICON, RNG, AMB, OX, OY, NOFX];
  X = c; DEV = SDEV; LW = Math.max(0.9, 0.62 * DPR) / DEV; AMB = AMBS[fx.band]; NIGHT = fx.band === 'night'; ICON = false; NOFX = 1;
  var tt = rm ? 0 : t, i, j, it, budget = 2, ob = 6, items = DYN, N = L.N; items.length = 0;
  try {
    for (i = 0; i < L.sites.length; i++) {
      var ls = L.sites[i], R = SITES[ls.id]; if (!R) continue;
      if (siteSprites(R, budget > 0)) budget--;
      var o = tileO(ls.gx, ls.gy, N), S = R.S, jx = S.crane ? S.jib * R45 + 8 : 0;
      items.push({ d: ls.gx + ls.gy + ls.gx * 0.001, k: 1, R: R, x: o[0], y: o[1], b0: o[0] - HW - 8 - jx, b1: o[1] - S.top - 8, b2: o[0] + HW + 8 + jx, b3: o[1] + HH + 6 });
    }
    var nr = L.roads.length;
    for (i = 0; i < IDLE.length; i++) {
      var w = IDLE[i], gu, gv, right;
      if (nr) {
        var road = L.roads[(i >> 1) % nr], side = (((i >> 1) / nr) | 0) % 2 ? 0.34 : -0.34, lo = 0.4, Ln = N - 1.8;
        if (road === L.c) { if (i & 2) { lo = L.c + 0.75; Ln = N - 1.4 - lo; } else Ln = L.c - 0.75 - lo; } // évite la fontaine
        var sp = (tt * w.sp + w.ph * 2 * Ln) % (2 * Ln), pos = lo + (sp < Ln ? sp : 2 * Ln - sp), dir = sp < Ln ? 1 : -1;
        if (i % 2) { gu = road + side; gv = pos; right = dir < 0; } else { gu = pos; gv = road + side; right = dir > 0; }
      } else {
        var a = tt * w.sp * 0.5 + i * TAU / IDLE.length, rr = 1.7 + (i % 2) * 0.5;
        gu = L.c + rr * Math.cos(a); gv = L.c + rr * Math.sin(a); right = (-Math.sin(a) - Math.cos(a)) > 0;
      }
      var wx = (gu - gv) * HW, wy = (gu + gv - (N - 1)) * HH;
      items.push({ d: gu + gv + gu * 0.001, k: 2, w: w, x: wx, y: wy, f: rm ? 0 : (Math.floor(tt * 7 + i * 1.3) & 3), fl: !right, b0: wx - HWK, b1: wy - HWK * 1.4, b2: wx + HWK, b3: wy + 4 });
    }
    var no = L.objs.length, nd = items.length;
    // un objet devant un élément animé est recopié, mais seulement sur la zone commune (pas de fermeture transitive nécessaire)
    for (i = 0; i < no; i++) {
      var bb = L.ob[i];
      for (j = 0; j < nd; j++) { it = items[j]; if (it.d < bb.d && it.b0 < bb.x1 && it.b2 > bb.x0 && it.b1 < bb.y1 && it.b3 > bb.y0)
        items.push({ d: bb.d, k: 0, i: i, r0: Math.max(bb.x0, it.b0), r1: Math.max(bb.y0, it.b1), r2: Math.min(bb.x1, it.b2), r3: Math.min(bb.y1, it.b3) }); }
    }
    items.sort(function (p, q) { return p.d - q.d || p.k - q.k; });
    for (i = 0; i < items.length; i++) {
      it = items[i];
      if (it.k === 1) { c.save(); c.translate(it.x, it.y); drawSite(c, it.R, tt, rm); c.restore(); }
      else if (it.k === 2) blit(c, figSpr(it.w.k, 'walk', it.f, it.w.sk, it.fl), it.x, it.y);
      else {
        var sp0 = OSPR[it.i] || (ob-- > 0 ? objSpr(it.i) : null); if (!sp0) continue;
        var sx = Math.max(0, Math.round((snapW(it.r0, CAM.ox) - sp0.x) * SDEV)), sy = Math.max(0, Math.round((snapW(it.r1, CAM.oy) - sp0.y) * SDEV));
        var ex = Math.min(sp0.c.width, Math.round((snapW(it.r2, CAM.ox, 1) - sp0.x) * SDEV)), ey = Math.min(sp0.c.height, Math.round((snapW(it.r3, CAM.oy, 1) - sp0.y) * SDEV));
        if (ex > sx && ey > sy) c.drawImage(sp0.c, sx, sy, ex - sx, ey - sy, sp0.x + sx / SDEV, sp0.y + sy / SDEV, (ex - sx) / SDEV, (ey - sy) / SDEV);
      }
    }
    for (i = 0; i < items.length; i++) { it = items[i]; if (it.k === 1 && it.R.d.paused) pauseBadge(c, it.R, it.x, it.y, tt, rm); }
  } catch (e) { }
  X = sv[0]; LW = sv[1]; DEV = sv[2]; NIGHT = sv[3]; ICON = sv[4]; RNG = sv[5]; AMB = sv[6]; OX = sv[7]; OY = sv[8]; NOFX = sv[9];
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
}

/* ================= vue montée : boucle, animations ================= */
var st = { b: [], district: 0, hour: new Date().getHours(), sites: [], idle: {} };
var host = null, cv = null, ctx = null, ro = null, raf = 0, W = 0, H = 0, DPR = 1;
var skyC = null, islC = null, clouds = [], cloudSpr = {}, stars = [], fx = null;
var LAYOUT = null, layoutSig = '', builtSig = '', CAM = null, pulses = [], bounceT = -9;
var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
function reduced() { return !!(mq && mq.matches); }
function now() { return (window.performance && performance.now ? performance.now() : Date.now()) / 1000; }

function camFor(L, w, h) {
  var N = L.N, D = 14 + N * 0.9, U = N * HH * 0.42 + 16, top = -N * HH, bot = N * HH + D + U;
  for (var i = 0; i < L.objs.length; i++) { var o = L.objs[i], t = tileO(o.gx, o.gy, N); top = Math.min(top, t[1] - objHeight(o) - 8); }
  for (i = 0; i < L.sites.length; i++) { var q = L.sites[i]; t = tileO(q.gx, q.gy, N); top = Math.min(top, t[1] - q.spec.top - 8); }
  var s = Math.min(w * 0.9 / (N * 2 * HW), h * 0.94 / (bot - top));
  return { s: s, ox: w / 2, oy: (h - (bot - top) * s) / 2 - top * s, D: D, U: U, N: N, top: top, bot: bot };
}
function sigOf() {
  var ss = ''; for (var i = 0; i < st.sites.length; i++) { var d = st.sites[i], sp = SITES[d.id] ? SITES[d.id].S : siteSpec(d); ss += d.id + ':' + d.i + ':' + (sp.crane ? 1 : 0) + (sp.phi >= 3 ? 1 : 0) + ','; }
  return norm(st.b).join(',') + '|' + (st.district | 0) + '|' + ss;
}
function rebuild() {
  var ls = sigOf(); if (ls !== layoutSig || !LAYOUT) { LAYOUT = layout(norm(st.b), st.district | 0, st.sites); layoutSig = ls; }
  var band = bandOf(st.hour);
  CAM = camFor(LAYOUT, W, H);
  SDEV = CAM.s * DPR; HWK = clamp(8 / CAM.s, 11.5, 20); NOW_BAND = band; FIG = {}; OSPR = [];
  for (var sid in SITES) { SITES[sid].back = SITES[sid].front = null; SITES[sid].cache = {}; }
  var pw = Math.max(1, Math.round(W * DPR)), ph = Math.max(1, Math.round(H * DPR));
  if (!skyC) { skyC = document.createElement('canvas'); islC = document.createElement('canvas'); }
  skyC.width = pw; skyC.height = ph; islC.width = pw; islC.height = ph;
  renderSky(skyC, W, H, DPR, band);
  renderIsland(islC, LAYOUT, CAM, DPR, band);
  fx = { emit: EMIT, beac: BEAC, glow: GLOW, band: band };
  if (!cloudSpr[band]) cloudSpr[band] = [makeCloud(band, 11), makeCloud(band, 29), makeCloud(band, 57)];
  var r = mulberry(77); clouds = []; for (var k = 0; k < 5; k++) clouds.push({ y: 0.06 + r() * 0.5, sp: 3 + r() * 5, sc: 0.45 + r() * 0.5, x0: r(), spr: k % 3 });
  stars = []; if (band === 'night') for (k = 0; k < 26; k++) stars.push({ x: r() * W, y: r() * H * 0.7, r: 0.8 + r() * 1.1, ph: r() * 6, sp: 1.5 + r() * 2.5 });
  builtSig = ls + '|' + band + '|' + W + 'x' + H + '@' + DPR;
}
function curSig() { return sigOf() + '|' + bandOf(st.hour) + '|' + W + 'x' + H + '@' + DPR; }

function draw(t) {
  var c = ctx, rm = reduced(), k;
  c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(skyC, 0, 0);
  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  for (k = 0; k < stars.length; k++) { var s = stars[k], a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.sp + s.ph)); c.globalAlpha = a; c.fillStyle = '#fffbe8'; c.beginPath(); c.moveTo(s.x, s.y - s.r * 2.2); c.lineTo(s.x + s.r * 0.6, s.y); c.lineTo(s.x, s.y + s.r * 2.2); c.lineTo(s.x - s.r * 0.6, s.y); c.closePath(); c.fill(); c.fillRect(s.x - s.r * 2, s.y - s.r * 0.3, s.r * 4, s.r * 0.6); }
  c.globalAlpha = fx.band === 'night' ? 0.55 : 0.9;
  var spr = cloudSpr[fx.band];
  for (k = 0; k < clouds.length; k++) { var cl0 = clouds[k], w = 120 * cl0.sc * 1.3, hh = 50 * cl0.sc * 1.3, span = W + w * 2;
    var x = ((cl0.x0 * span + (rm ? 0 : t * cl0.sp)) % span) - w; c.drawImage(spr[cl0.spr], x, cl0.y * H, w, hh); }
  c.globalAlpha = 1;
  // rebond
  var bt = t - bounceT, bs = 0;
  if (bt < 0.5 && !rm) bs = 0.016 * Math.exp(-bt * 9) * Math.sin(bt * 34);
  var ax = W / 2, ay = CAM.oy + (CAM.N * HH) * CAM.s;
  if (bs) { c.translate(ax, ay); c.scale(1 + bs * 0.6, 1 - bs); c.translate(-ax, -ay); }
  var m = c.getTransform ? null : null;
  c.drawImage(islC, 0, 0, W, H);
  // animations dans le repère monde
  c.translate(CAM.ox, CAM.oy); c.scale(CAM.s, CAM.s);
  dynLayer(c, t, rm);
  for (k = 0; k < fx.glow.length; k++) { var g = fx.glow[k], pa = rm ? 0 : 0.5 + 0.5 * Math.sin(t * 2 + k); if (!pa) continue; c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.min(0.12, 2.5 / fx.glow.length) * pa * g.a; c.drawImage(glowSprite(g.c), g.x - g.r, g.y - g.r, g.r * 2, g.r * 2); }
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  var night = fx.band === 'night';
  for (k = 0; k < fx.emit.length; k++) {
    var e = fx.emit[k], big = e.k === 1, n = big ? 5 : 4;
    for (var j = 0; j < n; j++) {
      var ph = rm ? (j + 0.5) / n : ((t * (big ? 0.12 : 0.22) + e.ph + j / n) % 1), rr = (big ? 6 : 2.6) + ph * (big ? 14 : 7);
      var px = e.x + ph * (big ? 22 : 12) + Math.sin(ph * 6 + e.ph * 6) * 2, py = e.y - 3 - ph * (big ? 52 : 30);
      c.globalAlpha = (big ? 0.85 : 0.7) * (1 - ph) * Math.min(1, ph * 6 + 0.3);
      c.fillStyle = night ? (big ? '#8f9cc8' : '#6a7090') : (big ? '#ffffff' : '#e4e6ee');
      c.beginPath(); c.arc(px, py, rr, 0, TAU); c.fill();
      if (!night) { c.fillStyle = 'rgba(160,170,190,0.35)'; c.beginPath(); c.arc(px + rr * 0.25, py + rr * 0.25, rr * 0.7, 0, TAU); c.fill(); }
    }
  }
  c.globalAlpha = 1;
  for (k = 0; k < fx.beac.length; k++) { var b = fx.beac[k], on = rm ? 0.8 : Math.max(0, Math.sin(t * 3 + b.ph)); if (on < 0.05) continue;
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = on * (night ? 0.9 : 0.6); c.drawImage(glowSprite(b.c), b.x - 9, b.y - 9, 18, 18);
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = on; c.fillStyle = b.c; c.beginPath(); c.arc(b.x, b.y, 1.9, 0, TAU); c.fill(); }
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  // pulses
  for (k = pulses.length - 1; k >= 0; k--) {
    var p = pulses[k], u = (t - p.t) / 0.6; if (u >= 1) { pulses.splice(k, 1); continue; }
    var eo = 1 - Math.pow(1 - u, 3), R = 6 + eo * 34;
    c.globalAlpha = (1 - u) * 0.9; c.strokeStyle = '#ffffff'; c.lineWidth = 2.5 * (1 - u) + 0.5;
    c.beginPath(); c.ellipse(p.x, p.y, R, R * 0.5, 0, 0, TAU); c.stroke();
    c.globalAlpha = (1 - u) * 0.3; c.fillStyle = '#fff6c0'; c.beginPath(); c.ellipse(p.x, p.y, R * 0.6, R * 0.3, 0, 0, TAU); c.fill();
    c.globalAlpha = 1 - u; c.fillStyle = '#ffe680';
    for (j = 0; j < 5; j++) { var an = p.a + j * TAU / 5, d = eo * 22; c.beginPath(); c.arc(p.x + Math.cos(an) * d, p.y + Math.sin(an) * d * 0.5 - eo * 16, 2 * (1 - u) + 0.5, 0, TAU); c.fill(); }
  }
  c.globalAlpha = 1;
}
var glowCache = {};
function glowSprite(col) {
  var g = glowCache[col]; if (g) return g;
  g = document.createElement('canvas'); g.width = g.height = 64; var x = g.getContext('2d'), rg = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  var c = hx(col.charAt(0) === '#' ? col : '#ffffff'); rg.addColorStop(0, 'rgba(' + c + ',0.9)'); rg.addColorStop(0.25, 'rgba(' + c + ',0.45)'); rg.addColorStop(1, 'rgba(' + c + ',0)');
  x.fillStyle = rg; x.fillRect(0, 0, 64, 64); glowCache[col] = g; return g;
}
function frame() {
  raf = 0; if (!cv || document.hidden) return;
  if (W > 0 && H > 0) { if (curSig() !== builtSig) rebuild(); draw(now()); }
  raf = requestAnimationFrame(frame);
}
function start() { if (!raf && cv && !document.hidden) raf = requestAnimationFrame(frame); }
function measure() {
  if (!host || !cv) return;
  var r = host.getBoundingClientRect(), w = Math.round(r.width), h = Math.round(r.height), d = Math.min(2, window.devicePixelRatio || 1);
  if (w === W && h === H && d === DPR) return;
  W = w; H = h; DPR = d; cv.width = Math.max(1, Math.round(w * d)); cv.height = Math.max(1, Math.round(h * d));
  start();
}
function onVis() { if (document.hidden) { if (raf) cancelAnimationFrame(raf); raf = 0; } else start(); }

window.CityView = {
  mount: function (container) {
    if (!container) return;
    if (host) this.unmount();
    host = container; cv = document.createElement('canvas');
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none';
    container.appendChild(cv); ctx = cv.getContext('2d'); W = H = 0; builtSig = '';
    measure();
    if (window.ResizeObserver) { ro = new ResizeObserver(measure); ro.observe(container); } else window.addEventListener('resize', measure);
    document.addEventListener('visibilitychange', onVis);
    start();
  },
  unmount: function () {
    if (raf) cancelAnimationFrame(raf); raf = 0;
    if (ro) { ro.disconnect(); ro = null; } else window.removeEventListener('resize', measure);
    document.removeEventListener('visibilitychange', onVis);
    if (cv && cv.parentNode) cv.parentNode.removeChild(cv);
    cv = ctx = host = null; pulses = []; W = H = 0; builtSig = '';
  },
  update: function (s) {
    if (!s) return;
    st = { b: s.b || [], district: s.district | 0, hour: s.hour == null ? new Date().getHours() : s.hour | 0, sites: normSites(s.sites), idle: s.idle && typeof s.idle === 'object' ? s.idle : {} };
    syncSites();
    start();
  },
  pulse: function (x, y) {
    if (!cv) return; var t = now();
    if (pulses.length > 10) pulses.shift();
    pulses.push({ x: +x || 0, y: +y || 0, t: t, a: Math.random() * TAU }); bounceT = t;
  },
  icon: icon,
  workerIcon: workerIcon,
  phaseIcon: phaseIcon,
  siteAt: function (x, y) {
    if (!LAYOUT || !CAM || !cv) return null;
    var wx = (x - CAM.ox) / CAM.s, wy = (y - CAM.oy) / CAM.s, best = null, bd = -1e9;
    for (var i = 0; i < LAYOUT.sites.length; i++) {
      var ls = LAYOUT.sites[i], R = SITES[ls.id]; if (!R) continue;
      var o = tileO(ls.gx, ls.gy, LAYOUT.N), lx = wx - o[0], ly = wy - o[1], S = R.S;
      var hh = S.phi >= 3 ? 1.5 + (S.phi === 3 ? S.hT * S.d.p : S.hT + S.rh) : 16;
      if ((Math.abs(lx) / HW + Math.abs(ly) / HH <= 1.02 || (Math.abs(lx) <= HW * 0.6 && ly <= 0 && ly >= -hh - 10)) && ls.gx + ls.gy > bd) { bd = ls.gx + ls.gy; best = ls.id; }
    }
    return best;
  }
};
})();
