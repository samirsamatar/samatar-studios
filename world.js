/* Samatar Studios · the building.
   Every wall, moulding, frame, lamp and letter, in metres. Used twice: by the page, which draws it, and by the
   light baker (_bake/), which works out how the light of every lamp falls and bounces on it.
   If something here changes shape or place, the light has to be baked again (see README). */
(function () {
  'use strict';
  var THREE = window.THREE, DATA = window.SAMATAR, LETTERS = window.LETTERS;
  if (!THREE || !DATA) return;

  var RH = 4.3;                                   // ceiling height of the foyer and the rooms
  var FOY = { W: 10, D: 8, doorX: [-2.9, 0, 2.9], doorW: 1.5, doorH: 2.62, wallT: 0.5 };
  var ENT = { W: 2.0, H: 2.8, T: 0.5 };           // the front door, in a wall half a metre thick
  var ROOM_IDS = ['portraits', 'brands', 'travel'];
  function V(x, y, z) { return new THREE.Vector3(x, y, z); }
  function lin(hex) { var c = new THREE.Color(hex); return [c.r, c.g, c.b]; }

  /* ───────── what things are made of ─────────
     col: colour as paint would have it. For the baker only `col` and `emit` count (emit lights the scene, glow only shows). */
  var MAT = {
    wall:    { col: lin('#651a26'), bake: lin('#74202d'), h: 'plaster', tile: 1.9, bump: 0.55, rel: 0.85, rough: 0.62, f0: 0.035, spec: 0.5 },
    foyer:   { col: lin('#bd0c09'), h: 'plaster', tile: 1.9, bump: 0.5, rel: 0.8, rough: 0.72, f0: 0.03, spec: 0.45 },
    title:   { col: lin('#b80c09'), h: 'plaster', tile: 1.9, bump: 0.45, rel: 0.8, rough: 0.62, f0: 0.035, spec: 0.7 },
    ceil:    { col: lin('#4b2b2c'), rough: 0.9, f0: 0.02, spec: 0.2 },
    foyceil: { col: lin('#8a0706'), rough: 0.8, f0: 0.03, spec: 0.3 },
    trim:    { col: lin('#4a141d'), rough: 0.35, f0: 0.045, spec: 1 },
    foytrim: { col: lin('#8f0605'), rough: 0.3, f0: 0.045, spec: 1 },
    ink:     { col: lin('#4a1814'), rough: 0.3, f0: 0.045, spec: 1 },
    letter:  { col: lin('#1c0806'), rough: 0.85, f0: 0.03, spec: 0.4 },
    red:     { col: lin('#bd0b08'), rough: 0.34, f0: 0.05, spec: 1.1 },
    oak:     { col: [1, 1, 1], bake: [0.10, 0.062, 0.038], a: 'oak', h: 'oakh', tile: 3.6, bump: 0.35, rel: 0, rough: 0.4, f0: 0.045, mirror: 'oak' },
    bench:   { col: [1.5, 1.45, 1.4], bake: [0.15, 0.09, 0.055], a: 'oak', tile: 3.6, rough: 0.45, f0: 0.04, spec: 0.8 },
    stone:   { col: [2.4, 1.9, 1.85], bake: [0.07, 0.05, 0.05], a: 'stone', tile: 2, rough: 0.13, f0: 0.075, mirror: 'stone' },
    pave:    { col: [1, 1, 1], bake: [0.10, 0.10, 0.10], a: 'pave', h: 'paveh', tile: 2.4, bump: 1.5, rel: 0, rough: 0.6, f0: 0.03, mirror: 'wet' },
    road:    { col: [0.42, 0.42, 0.45], bake: [0.05, 0.05, 0.05], a: 'pave', h: 'paveh', tile: 1.2, bump: 1.8, rel: 0, rough: 0.6, f0: 0.03, mirror: 'wet' },
    kerb:    { col: [0.16, 0.155, 0.15], h: 'plaster', tile: 1, bump: 0.6, rel: 0, rough: 0.5, f0: 0.03, mirror: 'wet' },
    brick:   { col: [1, 1, 1], bake: [0.11, 0.055, 0.042], a: 'brick', h: 'brickh', tile: 1.76, tileY: 1.68, bump: 3.2, rel: 1, rough: 0.85, f0: 0.03, spec: 0.35 },
    ashlar:  { col: lin('#6d6664'), h: 'plaster', tile: 1.3, bump: 0.9, rel: 0.8, rough: 0.7, f0: 0.035, spec: 0.5 },
    steel:   { col: lin('#17161a'), rough: 0.38, f0: 0.08, spec: 1 },
    black:   { col: lin('#120e0d'), rough: 0.34, f0: 0.045, spec: 1.1 },
    walnut:  { col: lin('#4a2d1c'), rough: 0.4, f0: 0.045, spec: 1 },
    brass:   { col: lin('#5c4320'), metal: lin('#d9ab62'), rough: 0.26, f0: 0.7, spec: 1 },
    mat:     { col: lin('#efe9de'), bake: [0.42, 0.39, 0.36], rough: 0.9, f0: 0.02, spec: 0, glass: 1 },
    casing:  { col: lin('#5d1a24'), h: 'plaster', tile: 1.9, bump: 0.4, rel: 0.7, rough: 0.7, f0: 0.03, spec: 0.3 },
    print:   { col: [0.18, 0.16, 0.15] },          // a photograph, as far as the light is concerned
    dark:    { col: [0.004, 0.0035, 0.005], rough: 0.12, f0: 0.05, spec: 1.2 },
    neon:    { col: [0.3, 0.01, 0.01], emit: [15, 0.42, 0.26], show: [4.2, 0.13, 0.08], neon: 1 },
    strip:   { col: [0.8, 0.8, 0.8], emit: [36, 29, 22], show: [5, 4.1, 3.1] },
    case:    { col: [0.8, 0.8, 0.8], show: [9, 7.4, 5.4] },
    sky:     { col: [0.8, 0.8, 0.8], emit: [0.3, 0.38, 0.6], show: [0.036, 0.055, 0.115], dusk: 1 },
    door:    { col: [0.5, 0.02, 0.02], emit: [1.15, 0.05, 0.035], show: [1.1, 0.05, 0.03] },   // the red foyer seen from a room, for the baker
    behind:  { col: [0.1, 0.02, 0.03], emit: [0.085, 0.024, 0.026], show: [0.03, 0.0045, 0.005] },       // a lit room behind a closed door, for the baker
    lens:    { col: [0.02, 0.02, 0.02], show: [16, 14, 11.5] },
    lit:     { col: [0.02, 0.02, 0.02], show: [0.6, 0.36, 0.16] },
    lit2:    { col: [0.02, 0.02, 0.02], show: [0.22, 0.2, 0.17] }
  };

  /* ───────── the kit ─────────
     Flat faces that need fine shadows get a patch of the light map (d = texels per metre). Everything small
     is lit at its corners instead. */
  function Kit(name, size) {
    this.name = name; this.size = size; this.rects = []; this.pts = []; this.parts = {}; this.order = []; this.spots = []; this.skyCol = [0, 0, 0];
    this.m = new THREE.Matrix4(); this.g = 'static';
  }
  Kit.prototype.part = function (mat) {
    var k = this.g + '|' + mat;
    if (!this.parts[k]) { this.parts[k] = { group: this.g, mat: mat, p: [], n: [], t: [], l: [], v: [], i: [] }; this.order.push(k); }
    return this.parts[k];
  };
  Kit.prototype.at = function (m, fn) { var keep = this.m; this.m = keep.clone().multiply(m); fn(); this.m = keep; };
  Kit.prototype.group = function (g, fn) { var keep = this.g; this.g = g; fn(); this.g = keep; };

  /* a four-sided patch: corners seen from its front, counter-clockwise from bottom left */
  Kit.prototype.patch = function (mat, a, b, c, d, o) {
    o = o || {};
    var P = this.part(mat), m = this.m, A = a.clone().applyMatrix4(m), B = b.clone().applyMatrix4(m), C = c.clone().applyMatrix4(m), D = d.clone().applyMatrix4(m);
    var U = B.clone().sub(A), W = D.clone().sub(A), n = C.clone().sub(A).cross(D.clone().sub(B)).normalize();
    var lu = Math.max(U.length(), C.distanceTo(D)), lv = Math.max(W.length(), C.distanceTo(B)), uv = o.uv || [0, 0], base = P.p.length / 3, r = -1, i, j;
    if (o.d) {
      r = this.rects.length;
      this.rects.push({ a: A, b: B, c: C, e: D, n: n, w: Math.max(3, Math.round(lu * o.d)), h: Math.max(3, Math.round(lv * o.d)) });
    }
    var nx = o.d ? 1 : Math.max(1, Math.ceil(lu / (o.sub || 99))), ny = o.d ? 1 : Math.max(1, Math.ceil(lv / (o.sub || 99))), mid = A.clone().add(B).add(C).add(D).multiplyScalar(0.25);
    for (j = 0; j <= ny; j++) for (i = 0; i <= nx; i++) {
      var s = i / nx, t = j / ny, q = A.clone().multiplyScalar((1 - s) * (1 - t)).addScaledVector(B, s * (1 - t)).addScaledVector(C, s * t).addScaledVector(D, (1 - s) * t);
      P.p.push(q.x, q.y, q.z); P.n.push(n.x, n.y, n.z);
      if (o.turn) P.t.push(uv[0] + t * lv, uv[1] + s * lu); else P.t.push(uv[0] + s * lu, uv[1] + t * lv);
      if (r >= 0) { P.l.push(r, s, t); P.v.push(-1); } else { P.l.push(-1, 0, 0); P.v.push(this.pts.length / 6); var e = q.clone().lerp(mid, 0.05); this.pts.push(e.x, e.y, e.z, n.x, n.y, n.z); }
    }
    for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) { var z = base + j * (nx + 1) + i; P.i.push(z, z + 1, z + nx + 2, z, z + nx + 2, z + nx + 1); }
    return r;
  };
  /* a box; o.skip lists faces that touch something else: l r b t k f (left right bottom top back front) */
  Kit.prototype.box = function (mat, x0, x1, y0, y1, z0, z1, o) {
    o = o || {}; var k = o.skip || '', me = this;
    function f(c, a, b, cc, d) { if (k.indexOf(c) < 0) me.patch(mat, a, b, cc, d, o); }
    f('f', V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1));
    f('k', V(x1, y0, z0), V(x0, y0, z0), V(x0, y1, z0), V(x1, y1, z0));
    f('l', V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0));
    f('r', V(x1, y0, z1), V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1));
    f('t', V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0));
    f('b', V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), V(x0, y0, z1));
  };
  /* a moulding: `profile` [[out, up] …] carried along `path` [[x, y] …] in the plane z = 0, mitred at the corners.
     Going round counter-clockwise, `out` points away from the middle. */
  Kit.prototype.moulding = function (mat, profile, path, closed, o) {
    var n = path.length, segs = closed ? n : n - 1, mit = [], i, j;
    function dir(a, b) { var x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y); return [y / l, -x / l]; }
    for (i = 0; i < n; i++) {
      var p = closed || i > 0 ? dir(path[(i + n - 1) % n], path[i]) : null, q = closed || i < n - 1 ? dir(path[i], path[(i + 1) % n]) : null;
      p = p || q; q = q || p; var k = 1 / (1 + p[0] * q[0] + p[1] * q[1]); mit.push([(p[0] + q[0]) * k, (p[1] + q[1]) * k]);
    }
    function pt(i, j) { var c = path[i % n], w = mit[i % n], f = profile[j]; return V(c[0] + w[0] * f[0], c[1] + w[1] * f[0], f[1]); }
    for (i = 0; i < segs; i++) for (j = 0; j < profile.length - 1; j++) this.patch(mat, pt(i + 1, j), pt(i, j), pt(i, j + 1), pt(i + 1, j + 1), o || { sub: 0.4 });
  };
  /* a turned part: radius along z */
  Kit.prototype.turned = function (mat, prof, seg) {
    var P, me = this, i, j, m = this.m;
    P = this.part(mat);
    for (j = 0; j < prof.length - 1; j++) {
      var base = P.p.length / 3, dz = prof[j + 1][1] - prof[j][1], dr = prof[j + 1][0] - prof[j][0], L = Math.hypot(dz, dr) || 1;
      for (i = 0; i <= seg; i++) {
        var a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        for (var k = 0; k < 2; k++) {
          var f = prof[j + k], q = V(c * f[0], s * f[0], f[1]).applyMatrix4(m), nn = V(c * dz / L, s * dz / L, -dr / L).transformDirection(m);
          P.p.push(q.x, q.y, q.z); P.n.push(nn.x, nn.y, nn.z); P.t.push(0, 0); P.l.push(-1, 0, 0); P.v.push(me.pts.length / 6); me.pts.push(q.x + nn.x * 0.001, q.y + nn.y * 0.001, q.z + nn.z * 0.001, nn.x, nn.y, nn.z);
        }
      }
      for (i = 0; i < seg; i++) { var z = base + i * 2; P.i.push(z, z + 2, z + 3, z, z + 3, z + 1); }
    }
  };

  /* raised letters, standing `off` from the wall and `deep` thick; the word is centred on x = 0 and stands on y = 0 */
  Kit.prototype.word = function (word, wide, off, deep, face, side, back) {
    var L = LETTERS[word], k = wide / L.w, me = this, m = this.m;
    function area(c) { var s = 0; for (var i = 0, j = c.length - 1; i < c.length; j = i++) s += (c[j].x * c[i].y - c[i].x * c[j].y); return s / 2; }
    function inside(p, c) { var r = false; for (var i = 0, j = c.length - 1; i < c.length; j = i++) if ((c[i].y > p.y) !== (c[j].y > p.y) && p.x < (c[j].x - c[i].x) * (p.y - c[i].y) / (c[j].y - c[i].y) + c[i].x) r = !r; return r; }
    function put(P, x, y, z, n) {
      var q = V(x, y, z).applyMatrix4(m), nn = n.clone().transformDirection(m);
      P.p.push(q.x, q.y, q.z); P.n.push(nn.x, nn.y, nn.z); P.t.push(0, 0); P.l.push(-1, 0, 0); P.v.push(me.pts.length / 6);
      me.pts.push(q.x + nn.x * 0.002, q.y + nn.y * 0.002, q.z + nn.z * 0.002, nn.x, nn.y, nn.z);
    }
    L.g.forEach(function (glyph) {
      var cs = glyph.map(function (flat) {
        var c = [];
        for (var i = 0; i < flat.length; i += 2) { var p = new THREE.Vector2((flat[i] - L.w / 2) * k, flat[i + 1] * k), q = c[c.length - 1]; if (!q || q.distanceTo(p) > 0.0008) c.push(p); }
        if (c.length > 2 && c[0].distanceTo(c[c.length - 1]) < 0.0008) c.pop();
        return c;
      }).filter(function (c) { return c.length > 2; });
      if (!cs.length) return;
      var big = cs.reduce(function (a, b) { return Math.abs(area(b)) > Math.abs(area(a)) ? b : a; }), sign = area(big) > 0;
      var outer = cs.filter(function (c) { return area(c) > 0 === sign; }), holes = cs.filter(function (c) { return area(c) > 0 !== sign; });
      outer.forEach(function (c) {
        if (area(c) < 0) c.reverse();
        var mine = holes.filter(function (h) { return inside(h[0], c); }); mine.forEach(function (h) { if (area(h) > 0) h.reverse(); });
        var faces = THREE.ShapeUtils.triangulateShape(c, mine), all = c.concat.apply(c, mine);
        [[face, off + deep, 1], [back, off, -1]].forEach(function (f) {
          if (!f[0]) return;
          var P = me.part(f[0]), b = P.p.length / 3;
          all.forEach(function (p) { put(P, p.x, p.y, f[1], V(0, 0, f[2])); });
          faces.forEach(function (t) { if (f[2] > 0) P.i.push(b + t[0], b + t[1], b + t[2]); else P.i.push(b + t[0], b + t[2], b + t[1]); });
        });
        [c].concat(mine).forEach(function (r) {
          var P = me.part(side), N = r.length;
          function nor(i) { var a = r[(i + N) % N], b = r[(i + 1) % N]; return new THREE.Vector2(b.y - a.y, a.x - b.x).normalize(); }
          for (var i = 0; i < N; i++) {
            var e = nor(i), p = nor(i - 1), q = nor(i + 1), n0 = p.dot(e) > 0.75 ? p.add(e).normalize() : e, n1 = q.dot(e) > 0.75 ? q.add(e).normalize() : e, a = r[i], b = r[(i + 1) % N], z = P.p.length / 3;
            put(P, a.x, a.y, off, V(n0.x, n0.y, 0)); put(P, b.x, b.y, off, V(n1.x, n1.y, 0)); put(P, b.x, b.y, off + deep, V(n1.x, n1.y, 0)); put(P, a.x, a.y, off + deep, V(n0.x, n0.y, 0));
            P.i.push(z, z + 1, z + 2, z, z + 2, z + 3);
          }
        });
      });
    });
  };
  Kit.prototype.spot = function (p, t, cd, inner, outer, col, rad) {
    var a = p.clone().applyMatrix4(this.m), b = t.clone().applyMatrix4(this.m);
    this.spots.push({ p: a, d: b.sub(a).normalize(), I: cd, ci: Math.cos(inner * Math.PI / 180), co: Math.cos(outer * Math.PI / 180), col: col || [1, 0.86, 0.69], r: rad || 0.035 });
  };

  /* lay the light patches out on one sheet, tallest first, two texels apart */
  Kit.prototype.pack = function () {
    var W = this.size[0], H = this.size[1], x = 0, y = 0, row = 0, list = this.rects.map(function (r, i) { r.i = i; return r; }).sort(function (a, b) { return b.h - a.h || b.w - a.w || a.i - b.i; });
    list.forEach(function (r) {
      if (x + r.w + 4 > W) { x = 0; y += row; row = 0; }
      r.x = x + 2; r.y = y + 2; x += r.w + 4; row = Math.max(row, r.h + 4);
    });
    this.used = y + row;
    if (this.used > H) throw new Error(this.name + ': light map full, needs ' + this.used + ' rows');
    return this;
  };
  Kit.prototype.lm = function (r, s, t) { var q = this.rects[r], W = this.size[0], H = this.size[1]; return [(q.x + 0.5 + s * (q.w - 1)) / W, (q.y + 0.5 + t * (q.h - 1)) / H]; };
  /* everything the baker needs, as one binary file */
  Kit.prototype.forBaker = function () {
    var me = this, names = Object.keys(MAT), out = [], tri = [], skip = { across: 1 };
    this.order.forEach(function (key) {
      var P = me.parts[key]; if (skip[P.group]) return;
      for (var i = 0; i < P.i.length; i += 3) { for (var j = 0; j < 3; j++) { var v = P.i[i + j] * 3; tri.push(P.p[v], P.p[v + 1], P.p[v + 2]); } tri.push(names.indexOf(P.mat)); }
    });
    out.push(tri.length / 10, names.length, this.spots.length, this.rects.length, this.pts.length / 6, this.size[0], this.size[1]); out.push.apply(out, this.skyCol);
    names.forEach(function (n) { var m = MAT[n]; out.push.apply(out, m.bake || m.col); out.push.apply(out, m.emit || [0, 0, 0]); });
    var a = out;
    this.spots.forEach(function (s) { a.push(s.p.x, s.p.y, s.p.z, s.d.x, s.d.y, s.d.z, s.I, s.ci, s.co, s.col[0], s.col[1], s.col[2], s.r); });
    this.rects.forEach(function (r) { [r.a, r.b, r.c, r.e, r.n].forEach(function (q) { a.push(q.x, q.y, q.z); }); a.push(r.x, r.y, r.w, r.h); });
    var f = new Float32Array(a.length + tri.length + this.pts.length); f.set(a, 0); f.set(tri, a.length); f.set(this.pts, a.length + tri.length);
    return f;
  };
  /* geometry for the page. light: Uint8Array, three bytes for every corner-lit point */
  Kit.prototype.geometry = function (part, light) {
    var g = new THREE.BufferGeometry(), n = part.v.length, lm = new Float32Array(n * 2), vl = new Uint8Array(n * 4), i;
    for (i = 0; i < n; i++) {
      if (part.l[i * 3] >= 0) { var q = this.lm(part.l[i * 3], part.l[i * 3 + 1], part.l[i * 3 + 2]); lm[i * 2] = q[0]; lm[i * 2 + 1] = q[1]; vl[i * 4 + 3] = 255; }
      else if (light) { var k = part.v[i] * 3; vl[i * 4] = light[k]; vl[i * 4 + 1] = light[k + 1]; vl[i * 4 + 2] = light[k + 2]; }
      else vl[i * 4] = vl[i * 4 + 1] = vl[i * 4 + 2] = 90;
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(part.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(part.n), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(part.t), 2));
    g.setAttribute('lm', new THREE.BufferAttribute(lm, 2));
    g.setAttribute('vl', new THREE.BufferAttribute(vl, 4, true));
    g.setIndex(part.i);
    return g;
  };

  /* ───────── parts that come back ───────── */
  var ARCH = [[0, 0], [0, 0.016], [0.022, 0.022], [0.03, 0.034], [0.098, 0.04], [0.112, 0.052], [0.14, 0.052], [0.14, 0]];     // round a door
  var SKIRT = [[0, 0], [0, 0.022], [0.012, 0.024]];
  function rect(x0, y0, x1, y1) { return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; }

  /* one face of a panelled door, in the plane z = 0 looking at +z: stiles and rails, and sunken panels with a moulding */
  function doorFace(k, mat, w, h, panels, d) {
    var xs = [0, panels[0][0], panels[0][2], w];
    k.patch(mat, V(0, 0, 0), V(xs[1], 0, 0), V(xs[1], h, 0), V(0, h, 0), { d: d }); k.patch(mat, V(xs[2], 0, 0), V(w, 0, 0), V(w, h, 0), V(xs[2], h, 0), { d: d });
    var y = 0;
    panels.concat([[xs[1], h, xs[2], h]]).forEach(function (p) { k.patch(mat, V(xs[1], y, 0), V(xs[2], y, 0), V(xs[2], p[1], 0), V(xs[1], p[1], 0), { d: d }); y = p[3]; });
    panels.forEach(function (p) {
      var s = 0.034;
      k.moulding(mat, [[-s, -0.014], [-s * 0.45, -0.007], [-s * 0.2, 0.006], [0, 0.006], [0.006, 0]], rect(p[0], p[1], p[2], p[3]), true, { sub: 0.35 });
      k.patch(mat, V(p[0] + s, p[1] + s, -0.014), V(p[2] - s, p[1] + s, -0.014), V(p[2] - s, p[3] - s, -0.014), V(p[0] + s, p[3] - s, -0.014), { d: d });
    });
  }
  function mv(x, y, z, ry, rx) { var m = new THREE.Matrix4().makeRotationY(ry || 0); if (rx) m.multiply(new THREE.Matrix4().makeRotationX(rx)); m.setPosition(x, y, z); return m; }
  /* a door leaf standing shut, its hinge edge at x = 0, running to +x (or −x when mirrored) */
  function leaf(k, mat, w, h, panels, d, flip) {
    var x0 = flip ? -w : 0;
    k.at(mv(x0, 0, 0.025), function () { doorFace(k, mat, w, h, panels, d); });
    k.at(mv(x0 + w, 0, -0.025, Math.PI), function () { doorFace(k, mat, w, h, panels, d); });
    k.box(mat, x0, x0 + w, 0, h, -0.025, 0.025, { skip: 'fk', sub: 0.5 });
  }

  /* a spotlight on its track, aimed at a point */
  function lamp(k, from, to, cd, inner, outer, col) {
    var d = to.clone().sub(from).normalize(), z = d, x = V(0, 1, 0).cross(z).normalize(), y = z.clone().cross(x), m = new THREE.Matrix4().makeBasis(x, y, z); m.setPosition(from.x, from.y, from.z);
    k.at(m, function () {
      k.turned('steel', [[0.0, -0.13], [0.034, -0.128], [0.04, -0.12], [0.044, 0.072], [0.047, 0.076], [0.047, 0.09], [0.039, 0.09], [0.036, 0.06]], 18);
      k.group('glow', function () { k.turned('lens', [[0.037, 0.06], [0, 0.061]], 18); });
    });
    k.box('steel', from.x - 0.011, from.x + 0.011, from.y + 0.03, RH - 0.05, from.z - 0.011, from.z + 0.011, { skip: 'tb' });
    k.spot(from.clone().addScaledVector(d, 0.1), to, cd, inner, outer, col);
  }

  /* a framed print, its centre at 0,0 on the wall plane z = 0 */
  function framed(k, w, h, st) {
    var Wi = w + 2 * st.mat, Hi = h + 2 * st.mat, f = st.frame, d = st.depth;
    k.moulding(st.wood, [[0, 0.016], [0, d - 0.003], [0.003, d], [f - 0.004, d], [f, d - 0.004], [f, 0.004]], rect(-Wi / 2, -Hi / 2, Wi / 2, Hi / 2), true, { sub: 0.3 });
    var r = k.patch('mat', V(-Wi / 2, -Hi / 2, 0.016), V(Wi / 2, -Hi / 2, 0.016), V(Wi / 2, Hi / 2, 0.016), V(-Wi / 2, Hi / 2, 0.016), { d: st.d });
    return { r: r, Wi: Wi, Hi: Hi, Wo: Wi + 2 * f, Ho: Hi + 2 * f };
  }

  /* ───────── walls you can walk along ─────────
     u runs to the viewer's right, v up, the normal points into the room; theta is the yaw that faces the wall. */
  function Wall(origin, theta, L, H) {
    this.o = origin; this.theta = theta; this.L = L; this.H = H;
    this.ru = V(Math.cos(theta), 0, -Math.sin(theta)); this.n = V(Math.sin(theta), 0, Math.cos(theta));
  }
  Wall.prototype.at = function (u, v, off) { return this.o.clone().addScaledVector(this.ru, u).add(V(0, v, 0)).addScaledVector(this.n, off || 0); };
  Wall.prototype.m = function () { return mv(this.o.x, this.o.y, this.o.z, this.theta); };
  function fourWalls(W, D) {
    return { w: new Wall(V(-W / 2, 0, 0), Math.PI / 2, D, RH), n: new Wall(V(-W / 2, 0, -D), 0, W, RH), e: new Wall(V(W / 2, 0, -D), -Math.PI / 2, D, RH), s: new Wall(V(W / 2, 0, 0), Math.PI, W, RH) };
  }
  /* a plastered wall with its door openings cut out, a skirting, and a small cornice */
  function plastered(k, wall, mat, trim, d, opens) {
    k.at(wall.m(), function () {
      var cur = 0, first = -1; opens = opens || [];
      function q(u0, u1, v0, v1) { var r = k.patch(mat, V(u0, v0, 0), V(u1, v0, 0), V(u1, v1, 0), V(u0, v1, 0), { d: d, uv: [u0, v0] }); if (first < 0) first = r; }
      opens.forEach(function (o) { if (o.u0 > cur) q(cur, o.u0, 0, wall.H); q(o.u0, o.u1, o.top, wall.H); cur = o.u1; });
      if (cur < wall.L) q(cur, wall.L, 0, wall.H);
      wall.rect = first;
      var segs = [], c = 0; opens.forEach(function (o) { segs.push([c, o.u0 - 0.14]); c = o.u1 + 0.14; }); segs.push([c, wall.L]);
      segs.forEach(function (s) {
        k.patch(trim, V(s[0], 0, 0.02), V(s[1], 0, 0.02), V(s[1], 0.15, 0.02), V(s[0], 0.15, 0.02), { sub: 0.55 });
        k.patch(trim, V(s[0], 0.15, 0.02), V(s[1], 0.15, 0.02), V(s[1], 0.168, 0.004), V(s[0], 0.168, 0.004), { sub: 0.55 });
      });
      opens.forEach(function (o) { k.moulding(trim, ARCH, [[o.u1, 0], [o.u1, o.top], [o.u0, o.top], [o.u0, 0]], false, { sub: 0.45 }); });
      var H = wall.H; [[0, 0.07, 0.03, 0.055], [0.03, 0.055, 0.055, 0.02], [0.055, 0.02, 0.06, 0]].forEach(function (p) { k.patch(trim, V(0, H - p[1], p[0]), V(wall.L, H - p[1], p[0]), V(wall.L, H - p[3], p[2]), V(0, H - p[3], p[2]), { sub: 0.8 }); });
    });
  }
  /* the inside of a doorway cut through a wall of thickness t (behind the plane z = 0) */
  function jamb(k, wall, o, t, mat, front) {
    k.at(wall.m(), function () {
      var a = front || 0;
      k.patch(mat, V(o.u0, 0, a), V(o.u0, 0, a - t), V(o.u0, o.top, a - t), V(o.u0, o.top, a), { sub: 0.4 });
      k.patch(mat, V(o.u1, 0, a - t), V(o.u1, 0, a), V(o.u1, o.top, a), V(o.u1, o.top, a - t), { sub: 0.4 });
      k.patch(mat, V(o.u0, o.top, a), V(o.u0, o.top, a - t), V(o.u1, o.top, a - t), V(o.u1, o.top, a), { sub: 0.4 });
    });
  }
  function flat(k, mat, x0, x1, z0, z1, y, up, d, uv) {   // z0 < z1
    if (up) return k.patch(mat, V(x0, y, z1), V(x1, y, z1), V(x1, y, z0), V(x0, y, z0), { d: d, uv: uv || [x0, -z1] });
    return k.patch(mat, V(x0, y, z0), V(x1, y, z0), V(x1, y, z1), V(x0, y, z1), { d: d, uv: uv || [x0, z0] });
  }

  /* ───────── the front: the street, the door, the red foyer ───────── */
  function front() {
    var k = new Kit('front', [2048, 2048]), T = ENT.T, i;
    k.skyCol = [0.021, 0.029, 0.05];
    /* — the house front, brick with stone round the openings — */
    var FX = 11, FH = 9.2, win = { x0: 2.25, x1: 5.25, y0: 0.82, y1: 3.12 }, ups = [-7.6, -3.75, 0, 3.75, 7.6], DB = 104;
    k.at(mv(0, 0, T), function () {
      function br(x0, x1, y0, y1) { k.patch('brick', V(x0, y0, 0), V(x1, y0, 0), V(x1, y1, 0), V(x0, y1, 0), { d: DB, uv: [x0, y0] }); }
      var pl = 0.5;
      [-1, 1].forEach(function (s) {
        function b2(a, b, y0, y1) { if (s > 0) br(a, b, y0, y1); else br(-b, -a, y0, y1); }
        b2(1.0, win.x0, pl, win.y1); b2(win.x0, win.x1, pl, win.y0); b2(win.x1, FX, pl, win.y1);
      });
      br(-FX, -1.0, win.y1, 5.95); br(-1.0, 1.0, ENT.H, 5.95); br(1.0, FX, win.y1, 5.95);
      br(-FX, FX, 5.95, 6.55);
      var c = -FX; ups.forEach(function (x) { br(c, x - 0.62, 6.55, 8.5); c = x + 0.62; }); br(c, FX, 6.55, 8.5); br(-FX, FX, 8.5, FH);
      /* plinth, string course, cornice */
      [[-FX, -1.3], [1.3, FX]].forEach(function (p) { k.box('ashlar', p[0], p[1], 0, pl, 0, 0.05, { skip: 'kb', d: 50 }); });
      k.box('ashlar', -FX, FX, 5.86, 6.04, 0, 0.1, { skip: 'k', d: 24 }); k.box('ashlar', -FX, FX, FH - 0.32, FH, 0, 0.28, { skip: 'k', d: 14 });
      /* upstairs: dark sash windows */
      ups.forEach(function (x) {
        k.box('ashlar', x - 0.74, x + 0.74, 6.43, 6.55, -0.02, 0.12, { skip: 'k', sub: 0.4 }); k.box('ashlar', x - 0.74, x + 0.74, 8.5, 8.74, -0.02, 0.05, { skip: 'k', sub: 0.4 });
        k.at(mv(x, 0, 0), function () {
          k.patch('dark', V(-0.62, 6.55, -0.16), V(0.62, 6.55, -0.16), V(0.62, 8.5, -0.16), V(-0.62, 8.5, -0.16), { sub: 0.7 });
          k.moulding('ink', [[-0.07, -0.16], [-0.07, -0.1], [0, -0.1], [0, 0]], rect(-0.62, 6.55, 0.62, 8.5), true, { sub: 0.7 });
          k.box('ink', -0.55, 0.55, 7.48, 7.54, -0.16, -0.09, { skip: 'k' }); k.box('ink', -0.02, 0.02, 6.6, 8.45, -0.16, -0.1, { skip: 'k' });
        });
      });
      /* the stone round the door */
      k.moulding('ashlar', [[0, -0.2], [0, 0.03], [0.035, 0.045], [0.06, 0.075], [0.3, 0.075], [0.3, 0]], [[1.0, 0], [1.0, ENT.H], [-1.0, ENT.H], [-1.0, 0]], false, { d: 60 });
      k.box('ashlar', -1.36, 1.36, ENT.H + 0.3, ENT.H + 0.37, 0, 0.13, { skip: 'k', d: 40 }); k.box('ashlar', -1.44, 1.44, ENT.H + 0.37, ENT.H + 0.46, 0, 0.2, { skip: 'k', d: 40 });
    });
    k.box('ashlar', -1.75, 1.75, 0, 0.07, T - 0.2, T + 0.85, { skip: 'bk', d: 48 });
    /* — the two display windows — */
    var show = [];
    [-1, 1].forEach(function (s) {
      var xc = s * (win.x0 + win.x1) / 2, hw = (win.x1 - win.x0) / 2, hh = (win.y1 - win.y0) / 2, yc = (win.y0 + win.y1) / 2;
      k.at(mv(xc, yc, T), function () {
        k.moulding('ashlar', [[0, -0.05], [0, 0.03], [0.02, 0.045], [0.12, 0.045], [0.12, 0]], rect(-hw, -hh, hw, hh), true, { sub: 0.35 });
        k.box('ashlar', -hw - 0.16, hw + 0.16, -hh - 0.2, -hh - 0.09, 0, 0.13, { skip: 'k', d: 40 });
        k.moulding('steel', [[-0.035, -0.09], [-0.035, -0.03], [0, -0.03]], rect(-hw, -hh, hw, hh), true, { sub: 0.4 });
        var z = -0.4;
        k.patch('casing', V(-hw, -hh, z), V(hw, -hh, z), V(hw, hh, z), V(-hw, hh, z), { d: 70 });
        k.patch('casing', V(-hw, -hh, 0), V(hw, -hh, 0), V(hw, -hh, z), V(-hw, -hh, z), { d: 50 }); k.patch('casing', V(-hw, hh, z), V(hw, hh, z), V(hw, hh, 0), V(-hw, hh, 0), { d: 30 });
        k.patch('casing', V(-hw, -hh, 0), V(-hw, -hh, z), V(-hw, hh, z), V(-hw, hh, 0), { d: 40 }); k.patch('casing', V(hw, -hh, z), V(hw, -hh, 0), V(hw, hh, 0), V(hw, hh, z), { d: 40 });
        [-0.66, 0.66].forEach(function (x) {
          k.at(mv(x, -0.03, z), function () {
            var f = framed(k, 1.0, 1.5, { wood: 'black', mat: 0.07, frame: 0.024, depth: 0.04, d: 70 });
            f.m = k.m.clone(); f.w = 1.0; f.h = 1.5; show.push(f);
          });
        });
        k.group('glow', function () { k.box('case', -hw + 0.15, hw - 0.15, hh - 0.045, hh - 0.03, -0.12, -0.085, {}); });
        k.box('steel', -hw, hw, hh - 0.14, hh, -0.075, -0.06, { sub: 0.5 });
        for (var q = 0; q < 7; q++) { var lx = (q - 3) * 0.41; k.spot(V(lx, hh - 0.07, -0.11), V(lx, -hh, -0.24), 0.62, 30, 89, [1, 0.78, 0.55], 0.03); }
      });
    });
    /* — the name, in light — */
    k.at(mv(0, 4.42, T), function () { k.group('sign', function () { k.word('Samatar', 3.55, 0.09, 0.07, 'neon', 'neon', 'neon'); }); });
    k.at(mv(0.02, 3.54, T), function () { k.group('sign', function () { k.word('Studios', 3.09, 0.09, 0.07, 'neon', 'neon', 'neon'); }); });
    /* — pavement, kerb, road — */
    k.group('ground', function () {
      flat(k, 'pave', -FX, FX, T, 4.3, 0, true, 44); flat(k, 'kerb', -FX, FX, 4.3, 4.46, 0, true, 30); flat(k, 'road', -FX, FX, 4.46, 15, 0, true, 14);
    });
    /* — the houses across the street, for the glass and the wet stones to mirror — */
    k.group('across', function () {
      k.patch('dark', V(30, 0, 24), V(-30, 0, 24), V(-30, 11, 24), V(30, 11, 24));
      for (i = 0; i < 26; i++) {
        var h = Math.sin(i * 91.7) * 43758.5, r = h - Math.floor(h), x = -26 + (i % 13) * 4.2, y = i < 13 ? 1.2 : 5.6;
        if (r < 0.5) k.patch(r < 0.3 ? 'lit' : 'lit2', V(x + 1.1, y, 23.9), V(x - 1.1, y, 23.9), V(x - 1.1, y + 2.1, 23.9), V(x + 1.1, y + 2.1, 23.9));
      }
    });
    k.spot(V(-8.6, 6.8, 6.5), V(-4.6, 2.4, T), 92, 24, 58, [1, 0.72, 0.42], 0.12); k.spot(V(9.4, 6.8, 6.5), V(6.0, 2.4, T), 62, 22, 56, [1, 0.72, 0.42], 0.12);                       // a street lamp, out of view on the left
    k.spot(V(0, ENT.H + 0.27, T + 0.55), V(0, 0.4, T + 0.1), 5.5, 30, 62, [1, 0.8, 0.58], 0.05);            // the little lamp over the door

    /* — the foyer — */
    var W = FOY.W, D = FOY.D, wl = fourWalls(W, D);
    var opens = FOY.doorX.map(function (dx) { return { u0: dx + W / 2 - FOY.doorW / 2, u1: dx + W / 2 + FOY.doorW / 2, top: FOY.doorH }; });
    var ent = { u0: W / 2 - ENT.W / 2, u1: W / 2 + ENT.W / 2, top: ENT.H };
    plastered(k, wl.n, 'foyer', 'foytrim', 64, opens); plastered(k, wl.w, 'foyer', 'foytrim', 34); plastered(k, wl.e, 'foyer', 'foytrim', 34); plastered(k, wl.s, 'foyer', 'foytrim', 30, [ent]);
    opens.forEach(function (o) { jamb(k, wl.n, o, FOY.wallT, 'foytrim'); }); jamb(k, wl.s, ent, 0.24, 'foytrim');
    k.group('ground', function () {
      flat(k, 'stone', -W / 2, W / 2, -D, 0, 0, true, 40);
      FOY.doorX.forEach(function (dx) { flat(k, 'stone', dx - FOY.doorW / 2, dx + FOY.doorW / 2, -D - FOY.wallT, -D, 0, true, 40); });
      flat(k, 'stone', -ENT.W / 2, ENT.W / 2, 0, T, 0, true, 40);
    });
    flat(k, 'foyceil', -W / 2, W / 2, -D, 0, RH, false, 22);
    [-3.05, 3.05].forEach(function (x) {
      k.box('steel', x - 0.075, x + 0.075, RH - 0.05, RH, -6.2, -0.9, { skip: 't', sub: 0.8 });
      k.group('glow', function () { k.patch('strip', V(x - 0.05, RH - 0.052, -6.16), V(x + 0.05, RH - 0.052, -6.16), V(x + 0.05, RH - 0.052, -0.94), V(x - 0.05, RH - 0.052, -0.94)); });
    });
    k.box('steel', -4.2, 4.2, RH - 0.05, RH, -D + 1.33, -D + 1.37, { skip: 't', sub: 0.8 });
    FOY.doorX.forEach(function (dx, j) {
      lamp(k, V(dx, RH - 0.24, -D + 1.35), V(dx, 2.35, -D), 19, 18, 50, [1, 0.88, 0.74]);
      /* the word over the door, and the door */
      k.at(mv(dx, 3.12, -D), function () { k.group('word' + j, function () { k.word(ROOM_IDS[j], [2.5, 2.05, 1.75][j], 0.012, 0.045, 'letter', 'letter'); }); });
      k.at(mv(dx - FOY.doorW / 2 + 0.012, 0.006, -D - 0.11), function () {
        k.group('door' + j, function () {
          var w = FOY.doorW - 0.024, h = FOY.doorH - 0.014;
          leaf(k, 'ink', w, h, [[0.17, 0.26, w - 0.17, 0.98], [0.17, 1.2, w - 0.17, h - 0.2]], 62);
          [1, -1].forEach(function (s) {
            k.box('brass', w - 0.125, w - 0.075, 0.96, 1.2, s > 0 ? 0.025 : -0.031, s > 0 ? 0.031 : -0.025, {});
            k.at(mv(w - 0.1, 1.09, s * 0.03, s > 0 ? 0 : Math.PI), function () { k.turned('brass', [[0.013, 0], [0.013, 0.045]], 12); k.box('brass', s > 0 ? -0.13 : -0.012, s > 0 ? 0.012 : 0.13, -0.011, 0.011, 0.04, 0.058, {}); });
          });
        });
      });
      k.group('behind', function () { k.patch('behind', V(dx - 0.75, 0, -D - 0.52), V(dx + 0.75, 0, -D - 0.52), V(dx + 0.75, FOY.doorH, -D - 0.52), V(dx - 0.75, FOY.doorH, -D - 0.52)); });
    });
    /* the front door, two leaves */
    var lw = ENT.W / 2 - 0.006;
    [-1, 1].forEach(function (s) {
      k.at(mv(s * (ENT.W / 2 - 0.004), 0.072, 0.26), function () {
        k.group(s < 0 ? 'entL' : 'entR', function () {
          var h = ENT.H - 0.078;
          leaf(k, 'red', lw, h, [[0.14, 0.24, lw - 0.14, 0.94], [0.14, 1.14, lw - 0.14, h - 0.16]], 80, s > 0);
          [1, -1].forEach(function (f) {
            k.at(mv(-s * (lw - 0.075), 0.86, f * 0.025, f > 0 ? 0 : Math.PI), function () {
              [0.05, 0.55].forEach(function (y) { k.at(mv(0, y, 0), function () { k.turned('brass', [[0.012, 0], [0.012, 0.055]], 10); }); });
              k.at(mv(0, 0, 0.06, 0, -Math.PI / 2), function () { k.turned('brass', [[0, 0], [0.016, 0.002], [0.016, 0.598], [0, 0.6]], 14); });
            });
          });
        });
      });
    });
    k.pack();
    return { kit: k, walls: wl, show: show, box: null };
  }

  /* ───────── what hangs where ───────── */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function roomDef(idx) {
    var id = ROOM_IDS[idx], src = DATA.rooms[id], def = { id: id, idx: idx, title: id, pics: [], bays: null };
    function add(item, o) { o.item = item; o.n = def.pics.length; o.roomTitle = id; def.pics.push(o); }
    if (id === 'brands') {
      def.bays = [];
      src.forEach(function (shoot, s) {
        var bay = { title: shoot.title, pics: [] };
        shoot.pictures.forEach(function (item, j) {
          add(item, { key: 'brands-' + (s + 1) + '-' + (j + 1), title: shoot.title + ', no. ' + (j + 1), name: shoot.title, at: j + 1, of: shoot.pictures.length, bay: s });
          bay.pics.push(def.pics.length - 1);
        });
        def.bays.push(bay);
      });
    } else src.forEach(function (item, i) { add(item, { key: id + '-' + pad2(i + 1), title: item.title || 'Travel, no. ' + (i + 1), name: item.title || '', at: i + 1, of: src.length }); });
    return def;
  }
  function printSize(ratio, boxW, boxH) { return ratio < boxW / boxH ? { w: boxH * ratio, h: boxH } : { w: boxW, h: boxW / ratio }; }
  function split3(n) { var a = n >= 8 ? Math.round(n / 4) : 0; return [a, n - 2 * a, a]; }

  /* one row of large prints round three walls */
  function planRow(def) {
    var n = def.pics.length, cnt = split3(n), s = 2.2, m = 2.15, W = Math.max(13.2, 2 * m + (cnt[1] - 1) * s), D = Math.max(13.2, 2 * m + Math.max(0, cnt[0] - 1) * s), hangs = [], stops = [], k = 0;
    var st = { mat: 0.085, frame: 0.028, depth: 0.045, d: 74, wood: def.id === 'travel' ? 'walnut' : 'black' };
    ['w', 'n', 'e'].forEach(function (wc, wi) {
      var L = wc === 'n' ? W : D, c = cnt[wi], u0 = (L - (c - 1) * s) / 2;
      for (var i = 0; i < c; i++, k++) {
        var sz = printSize(def.pics[k].item.ratio, 1.1, 1.65);
        hangs.push({ wall: wc, u: u0 + i * s, v: 1.68, w: sz.w, h: sz.h, pic: k, style: st });
        stops.push({ wall: wc, u: u0 + i * s, v: 1.68, w: sz.w + 0.23, h: 1.88, pics: [k] });
      }
    });
    return { W: W, D: D, hangs: hangs, stops: stops, lamps: hangs.map(function (h) { return { wall: h.wall, u: h.u, v: 1.74, I: 60, a: 15, b: 32 }; }), cards: hangs.map(function (h) { var p = def.pics[h.pic]; return { wall: h.wall, u: h.u + (h.w + 2 * (st.mat + st.frame)) / 2 + 0.17, v: 1.28, name: p.name || 'Travel', sub: p.at + ' of ' + p.of }; }) };
  }
  /* each shoot as a group: two large prints and four small ones, two shoots to a wall. No two groups hang alike. */
  function planBays(def) {
    var nb = def.bays.length, per = Math.ceil(nb / 3), pitch = 6.7, m = 3.75, W = Math.max(13.2, 2 * m + (per - 1) * pitch), D = W, hangs = [], stops = [], lamps = [], cards = [];
    var H = 1.65, g = 0.17, st = { mat: 0.06, frame: 0.02, depth: 0.036, d: 74, wood: 'black' }, sm = { mat: 0.036, frame: 0.016, depth: 0.03, d: 74, wood: 'black' }, vc = 1.68;
    def.bays.forEach(function (bay, b) {
      var wc = ['w', 'n', 'e'][Math.min(2, Math.floor(b / per))], L = wc === 'n' ? W : D, u = (L - (per - 1) * pitch) / 2 + (b % per) * pitch;
      var tall = bay.pics.filter(function (p) { return def.pics[p].item.ratio < 1; }), wide = bay.pics.filter(function (p) { return def.pics[p].item.ratio >= 1; }), big = tall.slice(0, 2), rest = tall.slice(2), cols = [], x = 0, items = [];
      while (rest.length) cols.push(rest.splice(0, 2)); while (wide.length) cols.push(wide.splice(0, 2));
      var blocks = big.map(function (p) { return { p: [p], w: H * def.pics[p].item.ratio, st: st, h: H }; });
      cols.forEach(function (c) { var hh = (H + 2 * (st.mat + st.frame) - g - 4 * (sm.mat + sm.frame)) / 2, ra = def.pics[c[0]].item.ratio; blocks.push({ p: c, w: hh * ra, st: sm, h: hh }); });
      var ord = [[0, 1, 2, 3], [2, 0, 1, 3], [0, 2, 3, 1]][b % 3]; blocks = ord.map(function (i) { return blocks[i]; }).filter(Boolean);
      blocks.forEach(function (q) { var e = q.st.mat + q.st.frame; q.x = x + e + q.w / 2; q.full = q.w + 2 * e; x += q.full + g; }); x -= g;
      blocks.forEach(function (q) {
        q.p.forEach(function (p, r) {
          var e = q.st.mat + q.st.frame, v = q.p.length > 1 ? vc + (r ? -1 : 1) * (q.h / 2 + e + g / 2) : vc;
          hangs.push({ wall: wc, u: u - x / 2 + q.x, v: v, w: q.w, h: q.h, pic: p, style: q.st });
        });
      });
      blocks.forEach(function (q) { items.push({ u: u - x / 2 + q.x, w: q.full, pics: q.p }); });
      [-0.35, 0, 0.35].forEach(function (f) { lamps.push({ wall: wc, u: u + f * x, v: vc + 0.05, I: 45, a: 18, b: 36 }); });
      cards.push({ wall: wc, u: u + x / 2 + 0.17, v: 1.28, name: bay.title, sub: bay.pics.length + ' photographs' });
      stops.push({ wall: wc, u: u, v: vc, w: x, h: H + 0.16, pics: bay.pics.slice(), title: bay.title, items: items });
    });
    return { W: W, D: D, hangs: hangs, stops: stops, lamps: lamps, cards: cards };
  }

  /* ───────── a room ───────── */
  function room(idx) {
    var def = roomDef(idx), plan = def.bays ? planBays(def) : planRow(def), W = plan.W, D = plan.D, k = new Kit(def.id, [2048, 1536]), wl = fourWalls(W, D);
    var door = { u0: W / 2 - FOY.doorW / 2, u1: W / 2 + FOY.doorW / 2, top: FOY.doorH }, warm = [1, 0.85, 0.68];
    ['w', 'n', 'e'].forEach(function (c) { plastered(k, wl[c], 'wall', 'trim', 58); });
    plastered(k, wl.s, 'wall', 'trim', 30, [door]);
    k.group('ground', function () { flat(k, 'oak', -W / 2, W / 2, -D, 0, 0, true, 34); });
    /* ceiling, and in the travel room a roof light, with the evening sky over it */
    if (def.id === 'travel') {
      var sx = W * 0.31, z0 = -D + 4.0, z1 = -4.4, up = 0.42;
      flat(k, 'ceil', -W / 2, W / 2, z1, 0, RH, false, 14); flat(k, 'ceil', -W / 2, W / 2, -D, z0, RH, false, 14); flat(k, 'ceil', -W / 2, -sx, z0, z1, RH, false, 14); flat(k, 'ceil', sx, W / 2, z0, z1, RH, false, 14);
      k.box('ceil', -sx, sx, RH, RH + up, z0 - 0.02, z0, { skip: 'kltrb', sub: 0.8 }); k.box('ceil', -sx, sx, RH, RH + up, z1, z1 + 0.02, { skip: 'fltrb', sub: 0.8 });
      k.patch('ceil', V(-sx, RH, z1), V(-sx, RH, z0), V(-sx, RH + up, z0), V(-sx, RH + up, z1), { sub: 0.8 }); k.patch('ceil', V(sx, RH, z0), V(sx, RH, z1), V(sx, RH + up, z1), V(sx, RH + up, z0), { sub: 0.8 });
      k.group('glow', function () { k.patch('sky', V(-sx, RH + up, z0), V(sx, RH + up, z0), V(sx, RH + up, z1), V(-sx, RH + up, z1)); });
      var nb = 9; for (var q = 1; q < nb; q++) { var bx = -sx + 2 * sx * q / nb; k.box('steel', bx - 0.025, bx + 0.025, RH + 0.22, RH + 0.34, z0, z1, { skip: 'fkt', sub: 1 }); }
      k.box('steel', -sx, sx, RH + 0.2, RH + 0.34, (z0 + z1) / 2 - 0.03, (z0 + z1) / 2 + 0.03, { skip: 'lrt', sub: 1 });
    } else flat(k, 'ceil', -W / 2, W / 2, -D, 0, RH, false, 14);
    /* tracks and lamps */
    var out = 1.55;
    ['w', 'n', 'e'].forEach(function (c) {
      k.at(wl[c].m(), function () {
        var L = wl[c].L; k.box('steel', out - 0.2, L - out + 0.2, RH - 0.045, RH, out - 0.02, out + 0.02, { skip: 't', sub: 1 });
      });
      plan.lamps.forEach(function (l) { if (l.wall === c) lamp(k, wl[c].at(l.u, RH - 0.27, out), wl[c].at(l.u, l.v, 0), l.I, l.a, l.b, warm); });
    });
    /* the pictures */
    plan.hangs.forEach(function (h) {
      k.at(wl[h.wall].m(), function () { k.at(mv(h.u, h.v, 0), function () { h.f = framed(k, h.w, h.h, h.style); }); });
    });
    /* the title wall you meet when you walk in, and the benches behind it */
    var tw = 3.4, th = 2.55, tz = -6.1;
    k.at(mv(0, 0, tz), function () {
      k.patch('title', V(-tw / 2, 0, 0.15), V(tw / 2, 0, 0.15), V(tw / 2, th, 0.15), V(-tw / 2, th, 0.15), { d: 74 }); k.patch('wall', V(tw / 2, 0, -0.15), V(-tw / 2, 0, -0.15), V(-tw / 2, th, -0.15), V(tw / 2, th, -0.15), { d: 40 });
      k.box('title', -tw / 2, tw / 2, 0, th, -0.15, 0.15, { skip: 'fkb', sub: 0.4 });
      k.at(mv(0, 1.36, 0.15), function () { k.word(def.id, [2.42, 2.15, 1.95][idx], 0.01, 0.04, 'letter', 'letter'); });
    });
    [-0.95, 0.95].forEach(function (x) { lamp(k, V(x, RH - 0.27, tz + 3.0), V(x * 0.8, 1.35, tz + 0.15), 26, 10, 30, warm); });
    /* two lamps on top of the title wall light the ceiling, and two more light the wall beside the door you came in by */
    [-1.0, 1.0].forEach(function (x) { k.spot(V(x, th + 0.06, tz), V(x * 1.6, RH, tz), 17, 30, 88, warm, 0.1); });
    [-2.05, 2.05].forEach(function (x) { lamp(k, V(x, RH - 0.27, -out), V(x, 1.7, 0), 40, 14, 36, warm); });
    k.box('steel', -2.4, 2.4, RH - 0.045, RH, -out - 0.02, -out + 0.02, { skip: 't', sub: 1 });
    k.box('steel', -1.5, 1.5, RH - 0.045, RH, tz + 2.98, tz + 3.02, { skip: 't', sub: 1 });
    [-1.25, 1.25].forEach(function (bx) {
      k.box('bench', bx - 1.05, bx + 1.05, 0.39, 0.46, -8.35, -7.89, { sub: 0.35 });
      [-0.8, 0.8].forEach(function (lx) { k.box('bench', bx + lx - 0.035, bx + lx + 0.035, 0, 0.39, -8.31, -7.93, { skip: 'tb', sub: 0.2 }); });
    });
    /* the door back: its frame is part of the wall; for the baker, the red light that comes in through it */
    jamb(k, wl.s, door, 0.02, 'trim');
    k.group('bake', function () { k.patch('door', V(door.u1 - W / 2, 0, 0.45), V(door.u0 - W / 2, 0, 0.45), V(door.u0 - W / 2, door.top, 0.45), V(door.u1 - W / 2, door.top, 0.45)); });
    k.pack();
    return { kit: k, def: def, plan: plan, walls: wl, W: W, D: D, door: door };
  }

  window.WORLD = { MAT: MAT, RH: RH, FOY: FOY, ENT: ENT, ROOM_IDS: ROOM_IDS, Kit: Kit, Wall: Wall, front: front, room: room, V: V };
})();
