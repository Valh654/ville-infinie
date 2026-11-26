/* Ville Infinie — moteur de rendu isométrique (canvas 2D, vanilla, script classique).
   API : window.CityView = { mount, unmount, update, pulse, icon } */
(function () {
'use strict';

/* ================= constantes & état global de dessin ================= */
var HW = 32, HH = 16, TAU = Math.PI * 2, R45 = 45.25;
var X = null;            // contexte courant
var LW = 1;              // épaisseur des contours (unités monde)
var DEV = 1;             // pixels device par unité monde
var NIGHT = false, ICON = false;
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
  path(p); X.fillStyle = f; X.fill();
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
  var p = P(x, y, z); if (!ICON) BEAC.push({ x: OX + p[0], y: OY + p[1], c: col || '#ff3b3b', ph: RNG() * 6 });
  ell(p[0], p[1], 1.6, 1.6, E(col || '#ff3b3b', -0.2), OUT);
}
function smoke(x, y, z, k) {
  var p = P(x, y, z);
  if (!ICON) EMIT.push({ x: OX + p[0], y: OY + p[1], k: k, ph: RNG() });
  else for (var i = 0; i < 3; i++) ell(p[0] + i * 3 * (k ? 1.6 : 1), p[1] - 6 - i * (k ? 9 : 6), (k ? 7 : 3.5) + i * 2, (k ? 6 : 3) + i * 1.6, 'rgba(240,242,248,' + (0.85 - i * 0.2) + ')');
}
function halo(x, y, z, rad, col, a) {
  var p = P(x, y, z); if (!ICON) GLOW.push({ x: OX + p[0], y: OY + p[1], r: rad, c: col, a: a || 0.5 });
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
  if (NIGHT) {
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
function layout(cnt, district) {
  var list = [], i, j;
  for (i = cnt.length - 1; i >= 0 && list.length < 120; i--) { var n = cnt[i]; if (n > 0) { var k = Math.min(n, 1 + Math.floor(Math.log2(n))); for (j = 0; j < k && list.length < 120; j++) list.push(i); } }
  var T = list.length, N = clamp(Math.ceil(Math.sqrt(T * 1.7)) + 2, 6, 16), c = Math.floor(N / 2);
  var isR = function (k) { return T > 0 && k >= 1 && k <= N - 2 && (((k - c) % 5) + 5) % 5 === 0; };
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
  var at = function (x, y) { return x >= 0 && y >= 0 && x < N && y < N ? tiles[y * N + x] : null; };
  for (i = 0; i < tiles.length; i++) {
    t = tiles[i]; var s = hash(t.gx, t.gy, 977 + district), r = mulberry(s);
    if (t.road) { if (t.hx && t.hy && t.gx === c && t.gy === c) objs.push({ gx: t.gx, gy: t.gy, k: 'fountain', seed: s }); continue; }
    if (t.b) continue;
    if (T === 0 && t.gx === c && t.gy === c) { objs.push({ gx: c, gy: c, k: 'chantier', seed: s }); t.b = 1; continue; }
    var nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(function (d) { var q = at(t.gx + d[0], t.gy + d[1]); return q && q.road; });
    var v = r();
    if (nb.length && v < 0.24) objs.push({ gx: t.gx, gy: t.gy, k: 'lamp', x: nb[0][0] * 0.34 + (nb[0][1] ? 0.3 : 0), y: nb[0][1] * 0.34 + (nb[0][0] ? -0.3 : 0), seed: s });
    else if (v < (T ? 0.62 : 0.72)) objs.push({ gx: t.gx, gy: t.gy, k: 'tree', n: r() < 0.4 ? 2 : 1, seed: s });
    else if (v < 0.76) objs.push({ gx: t.gx, gy: t.gy, k: 'bush', c: GREENS[Math.floor(r() * 5)], f: r() < 0.5 ? pick(['#ff7aa8', '#ffd84a', '#ffffff']) : null, seed: s });
    else if (v < 0.83) objs.push({ gx: t.gx, gy: t.gy, k: 'rock', seed: s });
  }
  objs.sort(function (a, b) { return (a.gx + a.gy) - (b.gx + b.gy) || a.gx - b.gx; });
  return { N: N, c: c, T: T, tiles: tiles, objs: objs };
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

/* ================= vue montée : boucle, animations ================= */
var st = { b: [], district: 0, hour: new Date().getHours() };
var host = null, cv = null, ctx = null, ro = null, raf = 0, W = 0, H = 0, DPR = 1;
var skyC = null, islC = null, clouds = [], cloudSpr = {}, stars = [], fx = null;
var LAYOUT = null, layoutSig = '', builtSig = '', CAM = null, pulses = [], bounceT = -9;
var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
function reduced() { return !!(mq && mq.matches); }
function now() { return (window.performance && performance.now ? performance.now() : Date.now()) / 1000; }

function camFor(L, w, h) {
  var N = L.N, D = 14 + N * 0.9, U = N * HH * 0.42 + 16, top = -N * HH, bot = N * HH + D + U;
  for (var i = 0; i < L.objs.length; i++) { var o = L.objs[i], t = tileO(o.gx, o.gy, N); top = Math.min(top, t[1] - objHeight(o) - 8); }
  var s = Math.min(w * 0.9 / (N * 2 * HW), h * 0.94 / (bot - top));
  return { s: s, ox: w / 2, oy: (h - (bot - top) * s) / 2 - top * s, D: D, U: U, N: N, top: top, bot: bot };
}
function sigOf() { return norm(st.b).join(',') + '|' + (st.district | 0); }
function rebuild() {
  var ls = sigOf(); if (ls !== layoutSig || !LAYOUT) { LAYOUT = layout(norm(st.b), st.district | 0); layoutSig = ls; }
  var band = bandOf(st.hour);
  CAM = camFor(LAYOUT, W, H);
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
    st = { b: s.b || [], district: s.district | 0, hour: s.hour == null ? new Date().getHours() : s.hour | 0 };
    start();
  },
  pulse: function (x, y) {
    if (!cv) return; var t = now();
    if (pulses.length > 10) pulses.shift();
    pulses.push({ x: +x || 0, y: +y || 0, t: t, a: Math.random() * TAU }); bounceT = t;
  },
  icon: icon
};
})();
