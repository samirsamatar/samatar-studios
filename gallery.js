/* Samatar Studios · the gallery walk.
   Needs three.js, pictures.js (what hangs), letters.js and world.js (the building), light/ (the baked light) and tex/.
   This file draws the building, moves you through it and runs the few controls. It is the source: edit it directly. */
(function () {
  'use strict';

  var THREE = window.THREE, DATA = window.SAMATAR, WORLD = window.WORLD;
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage');

  function webglOK() { try { return !!document.createElement('canvas').getContext('webgl2'); } catch (e) { return false; } }
  if (!THREE || !DATA || !WORLD || !webglOK()) { plainPage(); return; }

  /* ───────── numbers ───────── */
  var EYE = 1.6, RH = WORLD.RH, FOY = WORLD.FOY, ENT = WORLD.ENT, ROOM_IDS = WORLD.ROOM_IDS;
  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var INTRO = [0.0036, 0.0056, 0.0108];               // the night sky, as light

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function easeIO(t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function damp(a, b, k, dt) { return a + (b - a) * (1 - Math.exp(-k * dt)); }
  function angDiff(a, b) { var d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }
  function angLerp(a, b, t) { return a + angDiff(a, b) * t; }
  function V(x, y, z) { return new THREE.Vector3(x, y, z); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  /* ───────── renderer ───────── */
  var renderer = new THREE.WebGLRenderer({ canvas: stage, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;     // every material here finishes its own colour
  renderer.info.autoReset = false;
  var maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(50, 1, 0.05, 80);
  camera.rotation.order = 'YXZ';
  var view = { w: 1, h: 1, aspect: 1, vfov: 50, tanV: 0, tanH: 0, narrow: false, small: false, q: 1 };

  /* ───────── loading ───────── */
  var loadedN = 0, loadedOf = 0;
  function counted(p) { loadedOf++; return p.then(function (v) { loadedN++; document.documentElement.style.setProperty('--load', (loadedN / loadedOf).toFixed(3)); return v; }); }
  function image(src) { return new Promise(function (ok, no) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { no(new Error(src)); }; im.src = src; }).then(function (im) { return im.decode ? im.decode().then(function () { return im; }, function () { return im; }) : im; }); }
  function bytes(src) { return fetch(src).then(function (r) { if (!r.ok) throw new Error(src); return r.arrayBuffer(); }); }
  function texture(im, colour, tile) {
    var t = new THREE.Texture(im); t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = maxAniso;
    if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.needsUpdate = true; return t;
  }
  var TEX = {}, texWait = {};
  function tile(name) {
    if (!texWait[name]) texWait[name] = image('tex/' + name + '.webp').then(function (im) { TEX[name].value = texture(im, !/h$|plaster/.test(name), true); renderer.initTexture(TEX[name].value); });
    TEX[name] = TEX[name] || { value: null };
    return texWait[name];
  }

  /* ───────── light on surfaces ─────────
     The light of every lamp, its shadows and its bounces are baked (see _bake). The page adds what depends on where you
     stand: the relief of plaster and brick, the sheen of paint and brass, and the mirror in the floor. */
  var U = {                                             // shared by everything
    uOut: { value: 1 }, uExp: { value: 1.22 }, uMirOn: { value: 1 }, uRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uReflPx: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }
  };
  var VS = [
    'attribute vec2 lm; attribute vec4 vl; varying vec3 vW; varying vec3 vN; varying vec2 vT; varying vec2 vLm; varying vec4 vVl;',
    'void main(){ vT = uv; vLm = lm; vVl = vl; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }'
  ].join('\n');
  var LIB = [
    'precision highp float;',
    'uniform float uOut, uExp, uMirOn, uLmMax, uLight, uTime; uniform sampler2D uLm; uniform samplerCube uEnv; uniform vec3 uBoxA, uBoxB, uBoxC; uniform vec4 uFocus;',
    'varying vec3 vW; varying vec3 vN; varying vec2 vT; varying vec2 vLm; varying vec4 vVl;',
    'float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }',
    /* when you step up to one picture, the house lights go down round it */
    'float house(){ float d = length((vW - uFocus.xyz) * vec3(1.0, 0.8, 1.0)); return uLight * mix(1.0, 0.13 + 0.87 * smoothstep(1.55, 0.55, d), uFocus.w); }',
    'vec3 baked(vec3 e){ return e * e * uLmMax; }',
    /* a mirror image of the room, bent to its walls so lamps stay where they hang */
    'vec3 around(vec3 p, vec3 r, float lod){ vec3 a = (uBoxB - p) / r, b = (uBoxA - p) / r, f = max(a, b); float d = max(0.05, min(min(f.x, f.y), f.z)); return textureLod(uEnv, p + r * d - uBoxC, lod).rgb; }',
    'vec3 film(vec3 c){ c *= uExp; float p = max(c.r, max(c.g, c.b)); c += p * p / (p + 1.2) * 0.05; return clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0); }',
    'vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }',
    'vec4 finish(vec3 c, float raw){ if (uOut < 0.5) return vec4(min(c, vec3(24.0)), max(0.0, vW.y)); c = srgb(mix(film(c), clamp(c, 0.0, 1.0), raw)); return vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1.0); }'
  ].join('\n');
  var FS = [
    '#ifdef FLAT', '#define GRAIN 0.08', '#else', '#define GRAIN 0.35', '#endif',
    'uniform vec3 uCol, uMetal, uShow; uniform sampler2D uA, uH; uniform vec2 uTile; uniform float uBump, uRel, uRough, uF0, uSpec, uFront; uniform sampler2D uRefl; uniform mat4 uReflM; uniform vec2 uReflPx;',
    'vec3 toName(){ vec3 d = vec3(clamp(vW.x, -1.9, 1.9) - vW.x - 0.12, clamp(vW.y, 3.4, 5.4) - vW.y + 0.1, 0.0); return normalize(d + vec3(0.0, 0.0, 0.42 + 0.75 * length(d))); }',
    'void main(){',
    '  vec3 N = normalize(vN), E = normalize(cameraPosition - vW), Np = N; vec2 t = vT * uTile; float h = 0.5;',
    '  if (dot(N, E) < 0.0) { N = -N; Np = N; }',
    '  #ifdef SHOW', '  vec3 sh = uShow;', '  #ifdef NEON', '  float face = smoothstep(0.4, 0.95, abs(N.z)); sh *= mix(vec3(0.42, 0.12, 0.12), vec3(1.0), face); if (uOut > 0.5) { gl_FragColor = finish(mix(vec3(0.72, 0.012, 0.008), vec3(1.0, 0.155, 0.095), face) * uLight, 1.0); return; }', '  #endif',
    '  #ifdef DUSK', '  sh = mix(sh, vec3(0.20, 0.085, 0.06), smoothstep(-4.0, 6.0, vW.x - uBoxC.x) * 0.75) ;', '  #endif', '  gl_FragColor = finish(sh * uLight, 0.0); return;', '  #endif',
    '  vec3 alb = uCol;',
    '  #ifdef A', '  alb *= texture2D(uA, t).rgb;', '  #endif',
    '  vec3 L = baked(vVl.a > 0.5 ? texture2D(uLm, vLm).rgb : vVl.rgb) * house();',
    '  #ifdef H',
    '    vec2 px = max(vec2(1.0 / 1024.0), fwidth(t) * 0.6); h = texture2D(uH, t).r;',
    '    vec2 g = vec2(texture2D(uH, t + vec2(px.x, 0.0)).r - h, texture2D(uH, t + vec2(0.0, px.y)).r - h) / px / 1024.0 * uBump;',
    '    vec3 T = abs(N.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), N)), B = abs(N.y) > 0.9 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0);',
    '    Np = normalize(N - (T * g.x + B * g.y) * 5.0);',
    '    #ifndef MIRROR',
    '      vec3 K = uFront > 0.5 && vW.z > 0.2 ? toName() : normalize(N * 1.5 + vec3(0.0, 4.05 - vW.y, 0.0));',
    '      L *= mix(1.0, clamp(max(dot(Np, K), 0.0) / max(dot(N, K), 0.4), 0.0, 1.5), uRel) * mix(1.0, 0.72 + 0.56 * h, uRel);',
    '    #endif',
    '  #endif',
    '  vec3 col = alb * L; float nv = clamp(dot(Np, E), 0.0, 1.0), lit = dot(L, vec3(0.34));',
    '  #ifdef MIRROR',
    '    float edge = pow(1.0 - clamp(dot(N, E), 0.0, 1.0), 5.0); vec4 rc = uReflM * vec4(vW, 1.0); vec2 ruv = rc.xy / rc.w; float dist = length(cameraPosition - vW);',
    '    float rough = uRough, f0 = uF0, k = 1.0; vec2 bend = -Np.xz * 0.05;',
    '    #ifdef WET',
    '      float pool = texture2D(uH, vW.xz * 0.043 + 0.31).r * 0.55 + texture2D(uH, vW.zx * 0.017).r * 0.45, low = (0.62 - h) * 0.35; pool = smoothstep(0.50, 0.60, pool + low);',
    '      rough = mix(0.5, 0.035, pool); f0 = mix(0.028, 0.045, pool); bend *= mix(1.6, 0.06, pool); col *= mix(0.72, 0.4, pool); k = mix(0.75, 1.0, pool);',
    '    #endif',
    '    #ifdef BOARDS', '      rough = clamp(uRough + (0.55 - h) * 0.7, 0.1, 0.8); k = 0.55 + 0.6 * h; bend *= 0.55;', '    #endif',
    '    float up = textureLod(uRefl, ruv, 3.5).a, sp = rough * (0.10 + up) / (0.6 + 0.35 * dist), lod = clamp(log2(1.0 + sp * uReflPx.y * 0.16), 0.0, 6.0); vec2 v = vec2(0.0, sp * 0.055);',
    '    ruv += bend * clamp(up * 1.2, 0.06, 1.0) / (0.5 + 0.35 * dist);',
    '    vec3 r = textureLod(uRefl, ruv, lod).rgb * 0.34 + (textureLod(uRefl, ruv + v, lod).rgb + textureLod(uRefl, ruv - v, lod).rgb) * 0.21 + (textureLod(uRefl, ruv + v * 2.2, lod + 0.5).rgb + textureLod(uRefl, ruv - v * 2.2, lod + 0.5).rgb) * 0.12;',
    '    float F = f0 + (1.0 - f0) * edge * (1.0 - rough * 0.75); col += r * F * k * uMirOn;',
    '  #else',
    '    if (uSpec > 0.0) { vec3 R = reflect(-E, normalize(mix(N, Np, GRAIN))); float F = uF0 + (max(1.0 - uRough, uF0) - uF0) * pow(1.0 - nv, 5.0);',
    '      vec3 r = around(vW, R, uRough * 7.0) * house(); col += r * mix(vec3(F), uMetal, step(0.01, uMetal.r)) * uSpec * smoothstep(-0.02, 0.10, lit + 0.02); }',
    '  #endif',
    '  gl_FragColor = finish(col, 0.0);',
    '}'
  ].join('\n');

  /* what belongs to one place: its light map, its surroundings, how far its lamps are turned up */
  function placeUniforms() {
    return { uLm: { value: null }, uLmMax: { value: 1 }, uEnv: { value: null }, uBoxA: { value: V(-1, 0, -1) }, uBoxB: { value: V(1, 1, 1) }, uBoxC: { value: V(0, 1, 0) }, uLight: { value: 1 }, uFocus: { value: new THREE.Vector4(0, 0, 0, 0) } };
  }
  function shaderMat(vs, fs, uni, defs, extra) {
    var o = { uniforms: uni, vertexShader: vs, fragmentShader: LIB + '\n' + fs, defines: defs || {} };
    for (var k in extra || {}) o[k] = extra[k];
    return new THREE.ShaderMaterial(o);
  }
  var need = [];
  function surface(name, pu, isFront) {
    var m = WORLD.MAT[name], d = {}, u = { uCol: { value: new THREE.Vector3().fromArray(m.col) }, uMetal: { value: new THREE.Vector3().fromArray(m.metal || [0, 0, 0]) }, uShow: { value: new THREE.Vector3().fromArray(m.show || [0, 0, 0]) },
      uTile: { value: new THREE.Vector2(1 / (m.tile || 1), 1 / (m.tileY || m.tile || 1)) }, uBump: { value: m.bump || 0 }, uRel: { value: m.rel || 0 }, uRough: { value: m.rough || 0.5 }, uF0: { value: m.f0 || 0.04 }, uSpec: { value: m.spec == null ? 0 : m.spec }, uFront: { value: isFront ? 1 : 0 } };
    if (m.show) d.SHOW = 1; if (m.neon) d.NEON = 1; if (m.dusk) d.DUSK = 1; if (/wall|foyer|title|foyceil|ceil|brick/.test(name)) d.FLAT = 1;
    if (m.a) { need.push(tile(m.a)); u.uA = TEX[m.a]; d.A = 1; }
    if (m.h) { need.push(tile(m.h)); u.uH = TEX[m.h]; d.H = 1; }
    if (m.mirror) { d.MIRROR = 1; if (m.mirror === 'wet') d.WET = 1; if (m.mirror === 'oak') d.BOARDS = 1; }
    for (var k in U) u[k] = U[k]; for (k in pu) u[k] = pu[k];
    return shaderMat(VS, FS, u, d, { side: name === 'neon' ? THREE.DoubleSide : THREE.FrontSide });
  }

  /* the kit of one place, as meshes: { group name: Group } */
  function meshes(kit, light, pu, isFront, box) {
    var mats = {}, groups = {};
    kit.order.forEach(function (key) {
      var P = kit.parts[key]; if (P.group === 'bake') return;
      var m = mats[P.mat] = mats[P.mat] || surface(P.mat, pu, isFront), mesh = new THREE.Mesh(kit.geometry(P, light), m);
      if (!groups[P.group]) { groups[P.group] = new THREE.Group(); box.add(groups[P.group]); }
      groups[P.group].add(mesh); if (P.group === 'ground') mesh.userData.floor = true;
      P.p = P.n = P.t = P.l = P.v = P.i = null;       // the graphics card has it now
    });
    groups.mats = mats;
    return groups;
  }
  /* a door leaf turns on its hinge */
  function hinge(g, x, z) { var inner = g.children.slice(); g.position.set(x, 0, z); inner.forEach(function (m) { m.position.set(-x, 0, -z); }); return g; }

  /* the surroundings of a place, photographed once from its middle, for everything that shines in it */
  function capture(pu, at, a, b, hide) {
    var rt = pu.rt || (pu.rt = new THREE.WebGLCubeRenderTarget(view.small ? 128 : 224, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })), cam = new THREE.CubeCamera(0.05, 60, rt);
    var out = U.uOut.value, li = pu.uLight.value, foc = pu.uFocus.value.w, on = U.uMirOn.value; U.uOut.value = 0; U.uMirOn.value = 0; pu.uLight.value = 1; pu.uFocus.value.w = 0; pu.uEnv.value = BLACK;
    (hide || []).forEach(function (o) { o.visible = false; });
    clear(true); cam.position.copy(at); scene.add(cam); cam.updateMatrixWorld(true); cam.update(renderer, scene); scene.remove(cam);
    (hide || []).forEach(function (o) { o.visible = true; });
    U.uOut.value = out; U.uMirOn.value = on; pu.uLight.value = li; pu.uFocus.value.w = foc;
    pu.uEnv.value = rt.texture; pu.uBoxA.value.copy(a); pu.uBoxB.value.copy(b); pu.uBoxC.value.copy(at);
    clear(false);
  }
  var BLACK = (function () { var t = new THREE.WebGLCubeRenderTarget(4, { type: THREE.HalfFloatType }); return t.texture; })();
  function clear(linear) {
    var c = INTRO; if (!linear) { c = c.map(function (v) { v *= U.uExp.value; v = v * (2.51 * v + 0.03) / (v * (2.43 * v + 0.59) + 0.14); return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; }); }
    renderer.setClearColor(new THREE.Color().setRGB(c[0], c[1], c[2], THREE.LinearSRGBColorSpace), linear ? 0 : 1);
  }

  /* ───────── the mirror in the floor ───────── */
  var mirrorCam = new THREE.PerspectiveCamera(50, 1, 0.05, 60); mirrorCam.rotation.order = 'YXZ';
  var mirrorRT = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 0 });
  U.uRefl.value = mirrorRT.texture;
  var toUv = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1), floors = [];
  function drawMirror() {
    if (camera.position.y < 0.05) return;
    mirrorCam.fov = Math.min(100, camera.fov * 1.12); mirrorCam.aspect = camera.aspect;
    if (camera.view && camera.view.enabled) mirrorCam.setViewOffset(view.w, view.h, camera.view.offsetX, -camera.view.offsetY, view.w, view.h); else if (mirrorCam.view) mirrorCam.clearViewOffset();
    mirrorCam.updateProjectionMatrix();
    mirrorCam.position.set(camera.position.x, -camera.position.y, camera.position.z); mirrorCam.rotation.set(-camera.rotation.x, camera.rotation.y, 0); mirrorCam.updateMatrixWorld();
    U.uReflM.value.copy(toUv).multiply(mirrorCam.projectionMatrix).multiply(mirrorCam.matrixWorldInverse);
    floors.forEach(function (f) { f.visible = false; });
    U.uOut.value = 0; clear(true); renderer.setRenderTarget(mirrorRT); renderer.clear(); renderer.render(scene, mirrorCam); renderer.setRenderTarget(null); clear(false); U.uOut.value = 1;
    floors.forEach(function (f) { f.visible = true; });
  }

  /* ───────── photographs ─────────
     Shown in their own colours. The lamp over a print only shades it a little, and not at all once you stand in front of it. */
  var PVS = 'varying vec3 vW; varying vec3 vN; varying vec2 vT; varying vec2 vLm; varying vec4 vVl; uniform vec4 uLmR; void main(){ vT = uv; vLm = uLmR.xy + uv * uLmR.zw; vVl = vec4(0.0); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }';
  var PFS = [
    'uniform sampler2D map; uniform vec2 uScale, uOffset, uSize; uniform float uFade, uEven, uGlass, uBack;',
    'void main(){',
    '  vec3 N = normalize(vN), E = normalize(cameraPosition - vW), L = baked(texture2D(uLm, vLm).rgb); float l = dot(L, vec3(0.3, 0.5, 0.2)), hs = house();',
    '  float g = mix(clamp(0.30 + 0.72 * l, 0.0, 1.0) * uBack, 1.0, uEven) * hs;',
    '  vec3 c = mix(vec3(0.05, 0.035, 0.03), texture2D(map, vT * uScale + uOffset, -0.6).rgb, uFade) * g;',
    '  vec2 e = min(vT, 1.0 - vT) * uSize; c *= 0.72 + 0.28 * smoothstep(0.0, 0.004, min(e.x, (1.0 - vT.y) * uSize.y)) ;',       // the cut edge of the mount
    '  vec3 R = reflect(-E, N); float F = 0.012 + 0.5 * pow(1.0 - clamp(dot(N, E), 0.0, 1.0), 5.0); c += around(vW, R, 1.2) * F * uGlass * hs * (1.0 - 0.7 * uEven);',
    '  gl_FragColor = finish(c, 1.0);',
    '}'
  ].join('\n');
  var unitPlane = new THREE.PlaneGeometry(1, 1), hitMat = new THREE.MeshBasicMaterial({ visible: false });
  var emptyTex = (function () { var c = document.createElement('canvas'); c.width = c.height = 4; var x = c.getContext('2d'); x.fillStyle = '#2a2422'; x.fillRect(0, 0, 4, 4); return texture(c, true); })();
  function photo(kit, f, m, w, h, pu) {
    var a = kit.lm(f.r, (f.Wi - w) / 2 / f.Wi, (f.Hi - h) / 2 / f.Hi), b = kit.lm(f.r, (f.Wi + w) / 2 / f.Wi, (f.Hi + h) / 2 / f.Hi);
    var u = { map: { value: emptyTex }, uFade: { value: 0 }, uEven: { value: 0 }, uGlass: { value: 1 }, uBack: { value: 1 }, uSize: { value: new THREE.Vector2(w, h) }, uScale: { value: new THREE.Vector2(1, 1) }, uOffset: { value: new THREE.Vector2(0, 0) }, uLmR: { value: new THREE.Vector4(a[0], a[1], b[0] - a[0], b[1] - a[1]) } };
    for (var k in U) u[k] = U[k]; for (k in pu) u[k] = pu[k];
    var mat = shaderMat(PVS, PFS, u), mesh = new THREE.Mesh(unitPlane, mat);
    mesh.matrixAutoUpdate = false; mesh.matrix.copy(m).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.0172)).scale(V(w, h, 1));
    return mesh;
  }
  /* crop a photo to a frame of another shape, as a mount does */
  function cover(mat, t, w, h) {
    var im = t.image, a = im && im.width ? im.width / im.height : w / h, b = w / h, sx = 1, sy = 1;
    if (a > b) sx = b / a; else sy = a / b;
    mat.uniforms.uScale.value.set(sx, sy); mat.uniforms.uOffset.value.set((1 - sx) / 2, (1 - sy) / 2);
  }

  /* flat things with writing on them, lit like the wall they are on */
  var TFS = 'uniform sampler2D map; void main(){ vec4 c = texture2D(map, vT); vec3 L = baked(texture2D(uLm, vLm).rgb) * house(); if (uOut < 0.5) { if (c.a < 0.5) discard; gl_FragColor = vec4(c.rgb * L, vW.y); return; } vec4 o = finish(c.rgb * L * 0.9, 0.0); gl_FragColor = vec4(o.rgb, c.a); }';
  function writing(kit, items, canvas, pu) {
    /* items: { wall, u, v, w, h, uv: [x0, y0, x1, y1] } */
    var p = [], n = [], t = [], l = [], ix = [], vl = [];
    items.forEach(function (q) {
      var z = p.length / 3, W = q.wall, c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      c.forEach(function (s, i) {
        var u = q.u + s[0] * q.w / 2, v = q.v + s[1] * q.h / 2, P = W.at(u, v, 0.004), k = kit.lm(W.rect, u / W.L, v / W.H);
        p.push(P.x, P.y, P.z); n.push(W.n.x, W.n.y, W.n.z); t.push(i === 0 || i === 3 ? q.uv[0] : q.uv[2], i < 2 ? q.uv[1] : q.uv[3]); l.push(k[0], k[1]); vl.push(0, 0, 0, 1);
      });
      ix.push(z, z + 1, z + 2, z, z + 2, z + 3);
    });
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); g.setAttribute('lm', new THREE.Float32BufferAttribute(l, 2)); g.setAttribute('vl', new THREE.Float32BufferAttribute(vl, 4)); g.setIndex(ix);
    var u = { map: { value: texture(canvas, true) } }; for (var k in U) u[k] = U[k]; for (k in pu) u[k] = pu[k];
    var m = new THREE.Mesh(g, shaderMat(VS, TFS, u, {}, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })); m.renderOrder = 2; return m;
  }
  function fit(x, weight, str, max, size) { do { x.font = weight + ' ' + size + 'px Bitter, Georgia, serif'; if (x.measureText(str).width <= max) break; size -= 1; } while (size > 12); }

  /* light in the air: soft additive glows (the name on the front, the lamps) */
  function glowSprite(canvas, w, h, x, y, z, k, col) {
    var u = { map: { value: texture(canvas, false) }, uK: { value: k }, uC: { value: new THREE.Vector3().fromArray(col) } }; for (var q in U) u[q] = U[q]; u.uLight = frontU.uLight;
    var m = new THREE.Mesh(unitPlane, new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec2 vT; void main(){ vT = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'precision highp float; uniform sampler2D map; uniform float uK, uLight; uniform vec3 uC; varying vec2 vT; float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); } void main(){ float a = texture2D(map, vT).r; a *= a; gl_FragColor = vec4(uC * a * uK * uLight + (hash(gl_FragCoord.xy) - 0.5) / 200.0 * step(0.002, a), 0.0); }',
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
    m.scale.set(w, h, 1); m.position.set(x, y, z); m.renderOrder = 5; return m;
  }

  /* ───────── the front: street, door, foyer ───────── */
  var frontU = placeUniforms(), foyU = placeUniforms(), foyer = null;
  function readLight(name) { return Promise.all([image('light/' + name + '.webp'), bytes('light/' + name + '.bin')]); }
  function useLight(pu, r) {
    var t = new THREE.Texture(r[0]); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    pu.uLm.value = t; pu.uLmMax.value = new Float32Array(r[1].slice(0, 4))[0]; renderer.initTexture(t);
    return new Uint8Array(r[1], 4);
  }
  function buildFront(light) {
    var F = WORLD.front(), g = new THREE.Group(), G, k;
    G = meshes(F.kit, useLight(frontU, light), frontU, true, g);
    /* paint and metal inside the foyer mirror the foyer, those outside the street */
    for (k in foyU) if (k !== 'uEnv' && !/^uBox/.test(k)) foyU[k] = frontU[k];
    ['foyer', 'foytrim', 'foyceil', 'letter', 'ink', 'brass', 'steel'].forEach(function (n) { var m = G.mats[n]; if (m) { ['uEnv', 'uBoxA', 'uBoxB', 'uBoxC'].forEach(function (q) { m.uniforms[q] = foyU[q]; }); } });
    G.ground.children.forEach(function (m) { floors.push(m); });
    var doors = [], hits = [], T = ENT.T;
    FOY.doorX.forEach(function (dx, i) {
      var hit = new THREE.Mesh(new THREE.BoxGeometry(FOY.doorW + 1.0, 4.0, 0.5), hitMat); hit.position.set(dx, 2.0, -FOY.D + 0.1); hit.userData.door = i; g.add(hit); hits.push(hit);
      var wm = G['word' + i].children[0].material.clone(); wm.uniforms = Object.assign({}, G.mats.letter.uniforms, { uCol: { value: new THREE.Vector3().fromArray(WORLD.MAT.letter.col) } }); G['word' + i].children.forEach(function (m) { m.material = wm; });
      doors.push({ hinge: hinge(G['door' + i], dx - FOY.doorW / 2 + 0.012, -FOY.D - 0.11), glow: null, word: wm.uniforms.uCol.value, angle: 0, target: 0, hot: 0 });
    });
    /* what glows behind the doors is one mesh; give each door its own */
    var b = G.behind.children[0]; G.behind.remove(b);
    FOY.doorX.forEach(function (dx, i) { var m = new THREE.Mesh(new THREE.PlaneGeometry(FOY.doorW, FOY.doorH), b.material); m.position.set(dx, FOY.doorH / 2, -FOY.D - 0.49); G.behind.add(m); doors[i].glow = m; });
    var L = hinge(G.entL, -ENT.W / 2 + 0.02, 0.26), R = hinge(G.entR, ENT.W / 2 - 0.02, 0.26);
    var entHit = new THREE.Mesh(new THREE.BoxGeometry(ENT.W + 1.4, ENT.H + 2.9, 0.4), hitMat); entHit.position.set(0, 2.8, T + 0.2); g.add(entHit);

    /* what hangs in the two windows */
    var win = (DATA.windows || []).map(function (key) { for (var r in DATA.rooms) for (var i = 0, l = DATA.rooms[r]; i < l.length; i++) { var a = l[i].pictures || [l[i]]; for (var j = 0; j < a.length; j++) if (a[j].src && a[j].src.indexOf(key) >= 0) return a[j]; } return null; });
    F.show.forEach(function (f, i) {
      var it = win[i], m = photo(F.kit, f, f.m, f.w, f.h, frontU); m.material.uniforms.uGlass.value = 0; g.add(m); if (!it) return;
      image(it.small || it.src).then(function (im) { var t = texture(im, true); cover(m.material, t, f.w, f.h); m.material.uniforms.map.value = t; m.userData.fade = true; foyer.fades.push(m.material.uniforms.uFade); });
    });
    /* window glass: only what it mirrors */
    var gu = {}; for (k in U) gu[k] = U[k]; for (k in frontU) gu[k] = frontU[k];
    var glass = shaderMat(VS, 'void main(){ vec3 N = normalize(vN), E = normalize(cameraPosition - vW), R = reflect(-E, N); float F = 0.03 + 0.7 * pow(1.0 - clamp(dot(N, E), 0.0, 1.0), 5.0); vec3 c = around(vW, R, 2.6) * F * uLight; if (uOut > 0.5) c = srgb(film(c)); gl_FragColor = vec4(c, 0.0); }', gu, {}, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    [-3.75, 3.75].forEach(function (x) { var m = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 2.3), glass); m.position.set(x, 1.97, T - 0.045); m.renderOrder = 4; g.add(m); });

    /* the light the name throws into the damp air */
    var c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 760; c.height = 460;
    x.fillStyle = '#000'; x.fillRect(0, 0, 760, 460); x.fillStyle = '#fff'; x.textAlign = 'center';
    [[44, 0.55], [18, 0.6], [6, 0.5]].forEach(function (q) { x.globalAlpha = q[1]; x.shadowColor = '#fff'; x.shadowBlur = q[0]; x.globalCompositeOperation = 'lighter'; x.font = '400 88px Shrikhand'; [['Samatar', 380, 208], ['Studios', 380, 300]].forEach(function (w) { x.shadowOffsetX = 2000; x.shadowOffsetY = 0; x.fillText(w[0], w[1] - 2000 / 1, w[2]); }); });
    var s = 3.55 / 414, halo = glowSprite(c, 760 * s, 460 * s, 0, 4.42 + (208 - 230) * s + 0.0, T + 0.22, 0.5, [1, 0.10, 0.045]); g.add(halo);
    scene.add(g);
    foyer = {
      group: g, G: G, doors: doors, hits: hits, entHit: entHit, halo: halo, fades: [], ent: { L: L, R: R, angle: 0, target: 0 },
      shoot: function () {
        capture(frontU, V(0, 1.7, 5.2), V(-26, 0, T), V(26, 11, 24), []);
        capture(foyU, V(0, 1.75, -4.2), V(-FOY.W / 2, 0, -FOY.D), V(FOY.W / 2, RH, 0), []);
      },
      update: function (dt) {
        var e = this.ent; e.angle = damp(e.angle, e.target, 3.0, dt); e.L.rotation.y = e.angle; e.R.rotation.y = -e.angle;
        this.fades = this.fades.filter(function (f) { f.value = Math.min(1, f.value + dt * 1.4); return f.value < 1; });
        doors.forEach(function (d) {
          d.angle = damp(d.angle, d.target, d.target > 1 ? 2.6 : 5, dt); d.hinge.rotation.y = d.angle;
          d.hot = damp(d.hot, d.target > 0.05 ? 1 : 0, 7, dt); var a = WORLD.MAT.letter.col; d.word.set(lerp(a[0], 0.86, d.hot), lerp(a[1], 0.79, d.hot), lerp(a[2], 0.7, d.hot));
        });
      }
    };
  }

  /* ───────── the rooms ─────────
     The shell of a room (walls, frames, light) is made once and kept; its photographs come and go with you. */
  var shells = [null, null, null];
  function shell(idx) {
    if (shells[idx]) return shells[idx];
    return (shells[idx] = readLight(ROOM_IDS[idx]).then(function (light) { return idle(function () { return makeShell(idx, light); }); }).then(function (s) { shells[idx].ready = s; return s; }));
  }
  function idle(fn) { return new Promise(function (ok) { var go = function () { ok(fn()); }; if (S.mode === 'boot' || S.wait) go(); else if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 400 }); else setTimeout(go, 30); }); }
  function makeShell(idx, light) {
    var R = WORLD.room(idx), pu = placeUniforms(), g = new THREE.Group(), kit = R.kit, def = R.def, plan = R.plan, origin = V(FOY.doorX[idx], 0, -(FOY.D + FOY.wallT)), targets = [], G;
    g.position.copy(origin); g.visible = false;
    G = meshes(kit, useLight(pu, light), pu, false, g); G.ground.children.forEach(function (m) { floors.push(m); });
    function world(v) { return v.clone().add(origin); }
    plan.hangs.forEach(function (h) {
      var wall = R.walls[h.wall], pic = def.pics[h.pic], m = wall.m().multiply(new THREE.Matrix4().makeTranslation(h.u, h.v, 0)), mesh = photo(kit, h.f, m, h.w, h.h, pu), hit = new THREE.Mesh(unitPlane, hitMat);
      g.add(mesh); hit.matrixAutoUpdate = false; hit.matrix.copy(m).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.05)).scale(V(h.f.Wo, h.f.Ho, 1)); hit.userData.pic = pic; g.add(hit); targets.push(hit);
      pic.mesh = mesh; pic.u = mesh.material.uniforms; pic.w = h.w; pic.h = h.h; pic.Wo = h.f.Wo; pic.Ho = h.f.Ho; pic.center = world(wall.at(h.u, h.v, 0)); pic.normal = wall.n; pic.yaw = wall.theta; pic.fade = 0; pic.tex = null;
    });
    /* the small card beside each picture, or beside each shoot */
    var c = document.createElement('canvas'), x, cw = 384, ch = 208, cols = 5; c.width = cw * cols; c.height = ch * Math.ceil(plan.cards.length / cols); x = c.getContext('2d'); x.textBaseline = 'alphabetic';
    g.add(writing(kit, plan.cards.map(function (q, i) {
      var X = (i % cols) * cw, Y = Math.floor(i / cols) * ch;
      x.fillStyle = '#f1ebe0'; x.fillRect(X, Y, cw, ch); x.fillStyle = '#2a1510'; fit(x, '600', q.name, cw - 56, 44); x.fillText(q.name, X + 28, Y + 74);
      x.font = '400 27px Bitter, Georgia, serif'; x.fillText('Samatar Studios', X + 28, Y + 124); x.fillText(q.sub, X + 28, Y + 164);
      return { wall: R.walls[q.wall], u: q.u, v: q.v, w: 0.185, h: 0.1, uv: [X / c.width, 1 - (Y + ch) / c.height, (X + cw) / c.width, 1 - Y / c.height] };
    }), c, pu));
    scene.add(g);
    var doorStop = { center: world(R.walls.s.at(R.W / 2, 1.5, 0)), normal: R.walls.s.n, yaw: Math.PI, w: FOY.doorW + 1.3, h: 3.2, mH: 0.3, mV: 0.15, drop: 0.05, pics: [], door: true, maxD: 4.6 };
    var room = {
      id: def.id, idx: idx, def: def, group: g, W: R.W, D: R.D, pics: def.pics, targets: targets, origin: origin, pu: pu, light: 0, loading: 0, dead: true, G: G,
      threshold: { p: world(V(0, EYE, -0.3)), yaw: 0, pitch: 0.01 },
      /* where you stop. On a narrow screen a group of six becomes three stops */
      layout: function () {
        this.inside = view.narrow ? { p: world(V(0, EYE, -0.95)), yaw: 0, pitch: -0.035 } : { p: world(V(1.7, EYE, -1.5)), yaw: 0.46, pitch: 0.045 };
        var st = [{ over: true, pics: [], yaw: 0 }];
        plan.stops.forEach(function (s) {
          var wall = R.walls[s.wall], cut = s.items && view.narrow ? s.items.map(function (it) { return { u: it.u, w: it.w, pics: it.pics }; }) : [{ u: s.u, w: s.w, pics: s.pics }];
          cut.forEach(function (it) {
            var q = { center: world(wall.at(it.u, s.v, 0)), normal: wall.n, yaw: wall.theta, w: it.w, h: s.h, title: s.title, card: 0, pics: it.pics, mH: s.items ? 0.22 : 0.2, mV: view.narrow ? 0.5 : view.h < 460 ? 0.8 : 0.52, drop: view.narrow ? 0.12 : 0.2, maxD: s.wall === 'n' ? R.D - 8.7 : R.W / 2 - 2.1 };
            it.pics.forEach(function (k) { def.pics[k].stop = st.length; }); st.push(q);
          });
        });
        st.push(doorStop); this.stops = st; this.poses = st.map(function (s) { return s.over ? copyPose(room.inside) : stopPose(s); });
      },
      shoot: function () { var vis = g.visible; g.visible = true; capture(pu, world(V(0, 1.9, -R.D * 0.5 - 0.6)), world(V(-R.W / 2, 0, -R.D)), world(V(R.W / 2, RH, 0)), []); g.visible = vis; },
      open: function () { this.dead = false; this.light = 0; g.visible = true; this.layout(); if (!pu.rt) this.shoot(); },
      close: function () {
        this.dead = true; g.visible = false;
        def.pics.forEach(function (p) { if (p.tex) p.tex.dispose(); p.tex = null; p.srcNow = null; p.fade = 0; if (p.big) p.big.dispose(); p.big = null; p.bigSrc = null; p.sharpOn = false; p.u.map.value = emptyTex; p.u.uFade.value = 0; p.u.uEven.value = 0; });
      }
    };
    room.layout();
    return room;
  }

  /* ───────── where to stand ───────── */
  function fitDist(w, h, mH, mV, fracW, fracH) { return Math.max((h / 2 + mV) / (view.tanV * (fracH || 1)), (w / 2 + mH) / (view.tanH * (fracW || 1))); }
  function stopPose(s) {
    var d = Math.min(fitDist(s.w, s.h, s.mH, s.mV), s.maxD || 99), p = s.center.clone().addScaledVector(s.normal, d); p.y = EYE;
    return { p: p, yaw: s.yaw, pitch: Math.atan2(s.center.y - (s.drop || 0) - EYE, d) };
  }
  function focusPose(pic) {
    var fh = 1 - ui.space.y / view.h, d, m = 0.03;
    if (view.phone) d = fitDist(pic.w, pic.h, m, m, 1, fh); else if (view.narrow) d = fitDist(pic.Wo, pic.Ho, 0.05, 0.05, 1, fh); else d = fitDist(pic.Wo, pic.Ho, 0.02, 0.075, view.aspect > 1.2 ? 0.55 : 0.94, fh);
    d = Math.max(0.7, d);
    var p = pic.center.clone();
    if (S.near) {                                    // closer still: the pointer (or a finger) moves you over the print
      d = Math.max(0.42, d * 0.42);
      var hx = Math.max(0, pic.w / 2 - d * view.tanH * 0.8), hy = Math.max(0, pic.h / 2 - d * view.tanV * 0.8);
      p.add(V(Math.cos(pic.yaw), 0, -Math.sin(pic.yaw)).multiplyScalar(S.pan.x * hx)).add(V(0, S.pan.y * hy, 0));
    }
    p.addScaledVector(pic.normal, d);
    return { p: p, yaw: pic.yaw, pitch: 0 };
  }
  function introPose() {
    var d = Math.max(fitDist(3.7, 7.0, 0.42, 0.05), 6.6);
    return { p: V(0, 1.55, ENT.T + d), yaw: 0, pitch: Math.atan2((view.narrow ? 2.05 : 1.98) - 1.55, d) };
  }
  function foyerPose(sel) {
    if (!view.narrow) return { p: V(0, EYE, -FOY.D + clamp(5.0 / view.tanH, 5.6, 7.3)), yaw: -(sel - 1) * 0.04, pitch: 0.055 };
    var px = FOY.doorX[sel] * 0.42, pz = -0.9, dx = FOY.doorX[sel] - px, dz = -FOY.D - pz;
    return { p: V(px, EYE, pz), yaw: Math.atan2(-dx, -dz), pitch: 0.05 };
  }

  /* ───────── putting photos into frames ───────── */
  function loadPrint(room, pic) {
    var it = pic.item, src = view.small && it.small ? it.small : it.src;
    if (!src || (pic.srcNow === src && pic.tex)) return;
    pic.srcNow = src; room.loading++;
    image(src).then(function (im) {
      room.loading--; if (room.dead || pic.srcNow !== src) return;
      var t = texture(im, true); pic.tex = t; warmQ.push([room, pic, t]);
    }, function () { room.loading--; });
  }
  function loadRoomPrints(room) {       // the ones you meet first, first
    room.pics.forEach(function (p) { loadPrint(room, p); });
  }
  function showTex(pic, t) { pic.u.map.value = t; cover(pic.mesh.material, t, pic.w, pic.h); }

  /* The frame you step up to gets the sharpest file there is. `sharp` holds the few that are loaded. */
  var sharp = [], up = [], warmQ = [];
  function sharpSource(pic) { return pic.item.large || (view.small ? pic.item.src : ''); }
  function sharpen(room, pic, then) {
    var src = sharpSource(pic);
    if (!src) { if (then) then(); return; }
    if (pic.bigSrc === src) { if (then && pic.big) then(); return; }
    pic.bigSrc = src;
    image(src).then(function (im) {
      if (room.dead || pic.bigSrc !== src) return;
      var t = texture(im, true); renderer.initTexture(t); pic.big = t; sharp.push(pic);
      for (var i = 0; sharp.length > (view.small ? 3 : 5) && i < sharp.length;) { if (sharp[i] === S.focus || up.indexOf(sharp[i]) >= 0) i++; else dull(sharp[i]); }
      if (then) then();
    }, function () { if (pic.bigSrc === src) pic.bigSrc = null; });
  }
  function sharpUp(pic, on) {
    on = !!(on && pic.big); if (!!pic.sharpOn === on) return;
    pic.sharpOn = on; if (on) showTex(pic, pic.big); else if (pic.tex) showTex(pic, pic.tex);
  }
  function dull(pic) {
    var i = sharp.indexOf(pic); if (i >= 0) sharp.splice(i, 1); i = up.indexOf(pic); if (i >= 0) up.splice(i, 1);
    sharpUp(pic, false); pic.bigSrc = null; if (pic.big) { pic.big.dispose(); pic.big = null; }
  }
  function sharpTick() {
    var f = S.focus;
    if (f) { if (f.big && !f.sharpOn) { sharpUp(f, true); up.push(f); while (up.length > 2) sharpUp(up.shift(), false); } }
    else if (up.length && S.focusAmt < 0.05) while (up.length) sharpUp(up.shift(), false);
  }

  /* ───────── walking: where the camera is and how it gets there ───────── */
  var S = { mode: 'boot', sel: 1, room: null, scroll: 0, target: 0, focus: null, focusPic: null, focusAmt: 0, near: false, pan: { x: 0, y: 0 }, rail: null, lastInput: 0, acc: 0, accT: 0, cool: 0, keys: false, stopNow: -1, busy: false, wait: false, next: null, doorT: 0 };
  var pose = { p: V(0, 1.7, 8), yaw: 0, pitch: 0 };
  var look = { x: 0, y: 0, tx: 0, ty: 0, lead: 0, dx: 0, dy: 0, sx: 0, sy: 0 };
  var gait = { phase: 0, amp: 0, last: V(0, 0, 0), prevScroll: 0 };
  var ray = new THREE.Raycaster(), ndc = new THREE.Vector2();

  function copyPose(a) { return { p: a.p.clone(), yaw: a.yaw, pitch: a.pitch }; }
  function setMode(m) { S.mode = m; ui.mode(); }

  /* a rail is a camera move through key poses; key times follow the distance walked (a key's `pace` stretches the stretch that ends at it).
     opt.ease shapes the pace of the whole move. opt.step runs every frame of the move.
     opt.follow = [a, b, far]: from key a to key b the walk flows, and you look at the spot `far` metres ahead on your path. */
  function easeWalk(t) { t = clamp(t, 0, 1); var a = 0.14, b = 0.24, v = 1 / (1 - (a + b) / 2), q = 1 - t; return t < a ? v * t * t / (2 * a) : t > 1 - b ? 1 - v * q * q / (2 * b) : v * (t - a / 2); }
  function startRail(keys, speed, minDur, done, opt) {
    var len = [0], total = 0, i, fol = opt && opt.follow;
    for (i = 1; i < keys.length; i++) {
      total += Math.max(0.6, keys[i].p.distanceTo(keys[i - 1].p)) * (keys[i].pace || 1) + (fol && i > fol[0] && i <= fol[1] ? 0 : Math.abs(angDiff(keys[i - 1].yaw, keys[i].yaw)) * 1.1) + (keys[i].wait || 0);
      len.push(total);
    }
    keys.forEach(function (k, j) { k.t = len[j] / total; });
    look.dx = look.dy = 0;
    S.rail = { keys: keys, curve: new THREE.CatmullRomCurve3(keys.map(function (k) { return k.p; }), false, 'centripetal'), dur: REDUCED ? 0.01 : Math.max(minDur, isFinite(total) ? total / speed : minDur), t: 0, done: done, hurry: 1, ease: (opt && opt.ease) || easeIO, follow: fol, step: opt && opt.step, gaze: opt && opt.gaze };
    if (REDUCED) ui.blink();
  }
  function sampleRail(r, e) {
    var k = r.keys, i = 0; while (i < k.length - 2 && e > k[i + 1].t) i++;
    var h = Math.max(1e-6, k[i + 1].t - k[i].t), f = clamp((e - k[i].t) / h, 0, 1), sf = smooth(f), n = k.length - 1, m0 = paceAt(k, i), m1 = paceAt(k, i + 1), f2 = f * f, f3 = f2 * f;
    var g = (f3 - 2 * f2 + f) * h * m0 + (3 * f2 - 2 * f3) + (f3 - f2) * h * m1, u = clamp((i + g) / n, 0, 1);          // the pace carries over each key
    pose.p.copy(r.curve.getPoint(u));
    if (r.follow && i >= r.follow[0] && i < r.follow[1]) {
      var far = lookAhead(r, u); pose.yaw = Math.atan2(-(far.x - pose.p.x), -(far.z - pose.p.z));
      if (r.gaze) pose.yaw = r.gaze(pose.yaw);
    } else pose.yaw = angLerp(k[i].yaw, k[i + 1].yaw, sf);
    pose.pitch = lerp(k[i].pitch, k[i + 1].pitch, sf);
  }
  function paceAt(k, j) {
    var a = j > 0 ? 1 / Math.max(1e-6, k[j].t - k[j - 1].t) : 0, b = j < k.length - 1 ? 1 / Math.max(1e-6, k[j + 1].t - k[j].t) : 0;
    return !a ? b : !b ? a : 2 * a * b / (a + b);
  }
  function lookAhead(r, u) {
    var n = r.keys.length - 1, end = r.follow[1] / n, dist = r.follow[2] || 2, a = pose.p, da = 0, b, db, uu = u;
    for (var j = 0; j < 80; j++) {
      uu = Math.min(end, uu + 0.02); b = r.curve.getPoint(uu); db = b.distanceTo(pose.p);
      if (db >= dist) return a.clone().lerp(b, (dist - da) / Math.max(1e-6, db - da));
      if (uu >= end) return b.addScaledVector(r.curve.getTangent(end), dist - db);
      a = b; da = db;
    }
    return b;
  }

  function enterGallery() {
    if (S.mode !== 'intro' || S.rail || S.busy) return;
    foyer.ent.target = Math.PI / 2 + 0.06; setMode('toFoyer');
    startRail([copyPose(pose), { p: V(0, EYE, ENT.T + 2.2), yaw: 0, pitch: 0.04 }, { p: V(0, EYE, -0.8), yaw: 0, pitch: 0.05 }, foyerPose(S.sel)], 2.3, 3.6, function () { setMode('foyer'); });
  }

  function openRoom(room) {
    S.room = room; S.sel = room.idx; S.scroll = S.target = 0; S.stopNow = -1; gait.prevScroll = 0;
    foyer.doors[room.idx].glow.visible = false; room.open(); loadRoomPrints(room);
  }
  /* The room after this one gets its photographs while you stand at the end door. */
  function prepare(n) {
    var B = shells[n].ready; if (!B) return null;
    B.open(); B.group.visible = false; B.arriving = true; loadRoomPrints(B); return B;
  }
  function dropNext() { if (S.next) { S.next.close(); S.next = null; } }
  function closeRoom() {
    var room = S.room; if (!room) return;
    dropNext(); foyer.doors[room.idx].glow.visible = true;
    room.close(); S.room = null; S.focus = S.focusPic = null; S.focusAmt = 0; S.near = false; sharp.length = 0; up.length = 0; ui.panel(null);
  }
  /* a room whose walls are still on their way: hold still a moment, then go */
  function whenReady(idx, fn) {
    var p = shell(idx); if (p.ready) { fn(p.ready); return; }
    S.wait = S.busy = true; ui.loading(true);
    p.then(function (r) { S.wait = S.busy = false; ui.loading(false); fn(r); }, function () { S.wait = S.busy = false; ui.loading(false); shells[idx] = null; ui.say('That room did not load. Check the connection and try again.'); });
  }

  function walkIn(idx) {
    whenReady(idx, function (room) {
      var xk = FOY.doorX[idx]; openRoom(room);
      foyer.doors.forEach(function (d, k) { d.target = k === idx ? Math.PI / 2 : 0; });
      setMode('entering');
      startRail([copyPose(pose), { p: V(xk, EYE, -FOY.D + 2.7), yaw: 0, pitch: 0.03 }, { p: V(xk, EYE, -FOY.D + 0.6), yaw: 0, pitch: 0.02 }, copyPose(room.inside)], 2.3, 3.6, function () { setMode('room'); });
    });
  }

  function walkOut(then) {
    var room = S.room; if (!room) { if (then) then(); return; }
    unfocus();
    var idx = room.idx, xk = FOY.doorX[idx], keys = [copyPose(pose)], lz = pose.p.z - room.origin.z, lx = pose.p.x - room.origin.x;
    var ahead = Math.abs(angDiff(pose.yaw, Math.PI)) < 1.1, y = ahead ? Math.PI : 0, end = foyerPose(idx);
    if (lz < -5.4) keys.push({ p: V(room.origin.x + (lx >= 0 ? 3.0 : -3.0), EYE, room.origin.z - 6.1), yaw: y, pitch: 0 });      // round the title wall
    keys.push({ p: room.inside.p.clone(), yaw: y, pitch: 0 }, { p: room.threshold.p.clone(), yaw: y, pitch: 0 }, { p: V(xk, EYE, -FOY.D + 1.4), yaw: y, pitch: 0.03 });
    if (ahead) keys.push({ p: V((xk + end.p.x) / 2, EYE, (-FOY.D + 1.4 + end.p.z) / 2), yaw: xk > 0 ? Math.PI / 2 : -Math.PI / 2, pitch: 0.03 });
    keys.push(end);
    S.sel = idx; setMode('leaving');
    startRail(keys, 3.4, 2.6, function () {
      foyer.doors[idx].target = 0; setMode('foyer'); S.busy = true;
      setTimeout(function () { S.busy = false; if (S.room === room) closeRoom(); ui.mode(); if (then) then(); }, REDUCED ? 30 : 650);
    });
  }

  /* go to a room from wherever you are. Inside another room, the screen dips and you start at its door. */
  function goRoom(idx) {
    if (S.rail || S.busy) return;
    if (S.room && S.room.idx === idx) { if (S.mode === 'room') jumpStop(0); return; }
    if (S.mode === 'intro') { whenReady(idx, function () { foyer.ent.target = Math.PI / 2; ui.cut(function () { pose = copyPose(foyerPose(idx)); S.sel = idx; foyer.ent.angle = Math.PI / 2; setMode('foyer'); walkIn(idx); }); }); return; }
    if (S.room) {
      whenReady(idx, function () { ui.cut(function () { foyer.doors.forEach(function (d) { d.angle = d.target = 0; }); closeRoom(); pose = copyPose(foyerPose(idx)); S.sel = idx; setMode('foyer'); walkIn(idx); }); });
      return;
    }
    walkIn(idx);
  }
  function goFoyer() { if (S.rail || S.busy) return; if (S.mode === 'intro') enterGallery(); else if (S.room) walkOut(); }
  /* At the end of a room you stand facing its door. Next room is one unbroken walk: out through that door, round through the
     foyer in a half circle to the next door as it swings open, and in. Rooms share the same ground, so only one is shown;
     they change places just after you step into the foyer, when every door is behind your back. */
  function nextRoom() {
    var A = S.room; if (!A || S.rail || S.busy) return;
    var n = (A.idx + 1) % 3;
    whenReady(n, function () {
      var xa = FOY.doorX[A.idx], xb = FOY.doorX[n], dir = xb > xa ? 1 : -1, r = Math.abs(xb - xa) / 2, z0 = -FOY.D + 1.6, PI = Math.PI;
      unfocus(); while (sharp.length) dull(sharp[0]);
      var B = S.next && S.next.idx === n && !S.next.dead ? S.next : prepare(n); S.next = null; B.layout();
      var turn = r < 2 ? 1.25 : 0.85, swapped = false, opened = false;
      function arc(deg) { var t = deg * PI / 180; return { p: V(xa + dir * r * (1 - Math.cos(t)), EYE, z0 + r * Math.sin(t)), yaw: 0, pitch: 0.03, pace: turn }; }
      function swap() {
        swapped = true; foyer.doors[A.idx].target = 0; closeRoom();
        S.room = B; S.sel = n; S.scroll = S.target = 0; S.stopNow = -1; gait.prevScroll = 0; B.group.visible = true; foyer.doors[n].glow.visible = false;
      }
      function open() { opened = true; foyer.doors[n].target = PI / 2; }
      setMode('through');
      startRail([copyPose(pose), { p: V(xa, EYE, A.origin.z - 2.0), yaw: PI, pitch: 0 }, { p: V(xa, EYE, z0), yaw: PI, pitch: 0.02, pace: 0.9 }, arc(45), arc(90), arc(135), { p: V(xb, EYE, z0), yaw: 0, pitch: 0.02, pace: turn }, copyPose(B.threshold), copyPose(B.inside)], 2.9, 5.6, function () {
        if (!swapped) swap(); if (!opened) open(); B.arriving = false; B.lit = true; setMode('room');
      }, {
        ease: easeWalk, follow: [1, 7, Math.min(1.5 * r, 3.2)],
        gaze: function (yaw) { var w = smooth((dir * (pose.p.x - xa) / (2 * r) - 0.4) / 0.4); return w > 0 ? angLerp(yaw, Math.atan2(-(xb - pose.p.x), -(-FOY.D - 1.5 - pose.p.z)), w) : yaw; },
        step: function () {
          if (!swapped && pose.p.z > -FOY.D + 0.3) swap();
          if (swapped && !opened && Math.abs(pose.p.x - xb) < 2.2) open();
          if (opened && !B.lit && Math.abs(pose.p.x - xb) < 0.6) B.lit = true;
        }
      });
    });
  }
  function goStreet() {
    if (S.rail || S.busy || S.mode === 'intro') return;
    unfocus();
    ui.cut(function () { foyer.doors.forEach(function (d) { d.angle = d.target = 0; }); closeRoom(); foyer.ent.angle = foyer.ent.target = 0; pose = copyPose(introPose()); gait.last.copy(pose.p); setMode('intro'); setHash(''); });
  }

  function roomPose(room, sc) {
    var n = room.poses.length, i = clamp(Math.floor(sc), 0, n - 2), f = clamp(sc - i, 0, 1), A = room.poses[i], B = room.poses[i + 1], sf = A.yaw === B.yaw ? f : smooth(f);
    return { p: A.p.clone().lerp(B.p, sf), yaw: angLerp(A.yaw, B.yaw, sf), pitch: lerp(A.pitch, B.pitch, sf) };
  }
  function focusOn(pic) {
    if (!S.room || S.mode !== 'room') return;
    S.focus = S.focusPic = pic; S.near = false; look.dx = look.dy = 0;
    if (pic.stop != null) S.target = pic.stop;
    ui.panel(pic);
    var room = S.room, i = room.pics.indexOf(pic);
    sharpen(room, pic, function () { if (S.focus !== pic) return; [i + 1, i - 1].forEach(function (j) { if (room.pics[j]) sharpen(room, room.pics[j]); }); });
  }
  function unfocus() { if (!S.focus) return; S.focus = null; S.near = false; ui.panel(null); }
  function setNear(on) { S.near = on; S.pan.x = S.pan.y = 0; ui.near(); }
  function stepFocus(dir) { var pics = S.room.pics, i = pics.indexOf(S.focus) + dir; if (i >= 0 && i < pics.length) focusOn(pics[i]); }
  /* a long jump goes through a blink, so the camera never flies through the title wall */
  function jumpStop(i) {
    if (!S.room || S.rail || S.busy) return;
    unfocus(); look.dx = look.dy = 0; i = clamp(i, 0, S.room.stops.length - 1);
    if (Math.abs(i - S.scroll) <= 1.5) { S.target = i; S.lastInput = performance.now(); return; }
    ui.cut(function () { if (!S.room) return; S.target = S.scroll = gait.prevScroll = i; pose = copyPose(S.room.poses[i]); });
  }
  function stepStop(dir) { if (!S.room) return; look.dx = look.dy = 0; S.target = clamp(Math.round(S.target) + dir, 0, S.room.stops.length - 1); S.lastInput = performance.now(); }

  /* ───────── the frame ───────── */
  var lastT = 0, fps = { v: 60 }, still = 0;
  function tick(now) {
    requestAnimationFrame(tick);
    var raw = (now - lastT) / 1000 || 0.016, dt = Math.min(0.05, raw); lastT = now;
    if (raw > 0 && raw < 1) fps.v = fps.v * 0.95 + (1 / raw) * 0.05;
    var room = S.room, a;
    if (S.rail) {
      var r = S.rail; r.hurry = damp(r.hurry, 1, 1.2, dt); r.t += dt / r.dur * r.hurry;
      sampleRail(r, r.ease(Math.min(1, r.t)));
      if (r.follow && !REDUCED) { r.yaw = r.yaw == null ? pose.yaw : angLerp(r.yaw, pose.yaw, 1 - Math.exp(-9 * dt * r.hurry)); pose.yaw = r.yaw; }
      if (r.step) r.step();
      if (r.t >= 1) { S.rail = null; if (r.done) r.done(); }
      room = S.room;
    } else if (S.mode === 'intro' || S.mode === 'foyer') {
      var tp = S.mode === 'intro' ? introPose() : foyerPose(S.sel); a = 1 - Math.exp(-3.4 * dt);
      pose.p.lerp(tp.p, a); pose.yaw = angLerp(pose.yaw, tp.yaw, a); pose.pitch = lerp(pose.pitch, tp.pitch, a);
    } else if (S.mode === 'room' && room) {
      if (!ptr.down && now - S.lastInput > 150) S.target = Math.round(S.target);
      S.scroll = damp(S.scroll, S.target, REDUCED ? 40 : 4.6, dt);
      var want = S.focus ? focusPose(S.focus) : roomPose(room, S.scroll);
      a = 1 - Math.exp(-(REDUCED ? 60 : S.focus || S.focusAmt > 0.03 ? 4.0 : 16) * dt);
      pose.p.lerp(want.p, a); pose.yaw = angLerp(pose.yaw, want.yaw, a); pose.pitch = lerp(pose.pitch, want.pitch, a);
      var sn = Math.round(S.scroll); if (sn !== S.stopNow) { S.stopNow = sn; ui.caption(); }
      var endDoor = room.stops[sn] && room.stops[sn].door && Math.abs(S.scroll - sn) < 0.08 && !S.focus;
      S.doorT = endDoor ? (S.doorT || 0) + dt : 0;
      if (endDoor && S.doorT > 0.5 && !S.next) S.next = prepare((room.idx + 1) % 3); else if (S.next && sn < room.stops.length - 2) dropNext();
    }

    S.focusAmt = damp(S.focusAmt, S.focus ? 1 : 0, REDUCED ? 40 : 3.6, dt);
    if (!S.focus && S.focusAmt < 0.01) S.focusPic = null;
    sharpTick();
    if (room) {
      var lit = S.mode === 'leaving' ? 0.25 : S.mode === 'through' ? (room.arriving ? (room.lit ? 1 : 0) : 0.25) : (S.mode === 'entering' && S.rail && S.rail.t < 0.25) ? 0 : 1;
      room.light = damp(room.light, lit, 1.7, dt);
      var fa = smooth(S.focusAmt), fp = S.focusPic, F = room.pu.uFocus.value;
      room.pu.uLight.value = 0.10 + 0.90 * smooth(room.light);
      if (fp) { if (fa < 0.02) F.set(fp.center.x, fp.center.y, fp.center.z, fa); else { a = 1 - Math.exp(-5 * dt); F.x = lerp(F.x, fp.center.x, a); F.y = lerp(F.y, fp.center.y, a); F.z = lerp(F.z, fp.center.z, a); } }
      F.w = fa;
      room.pics.forEach(function (p) {
        if (p.ok && p.tex && p.fade < 1) p.fade = Math.min(1, p.fade + dt * 1.5);
        p.u.uFade.value = p.fade; p.u.uBack.value = 1 - 0.7 * fa; p.u.uEven.value = damp(p.u.uEven.value, p === S.focus ? 1 : p === hover.pic && !S.focus ? 0.7 : 0, 4, dt);
      });
    }
    foyer.update(dt);
    if (!S.rail && (S.mode === 'foyer' || S.mode === 'intro')) foyer.doors.forEach(function (d, k) { d.target = S.mode === 'foyer' && !S.room && (hover.door === k || ((view.narrow || S.keys) && k === S.sel)) ? 0.42 : 0; });
    foyer.ent.target = S.mode === 'intro' ? (hover.ent ? 0.12 : 0) : Math.PI / 2 + 0.06;

    if (!isFinite(pose.p.x + pose.p.y + pose.p.z + pose.yaw + pose.pitch)) {
      pose = copyPose(room && room.poses ? room.poses[clamp(Math.round(S.scroll) || 0, 0, room.poses.length - 1)] : S.mode === 'intro' ? introPose() : foyerPose(S.sel)); gait.last.copy(pose.p);
      if (S.rail) { var rr = S.rail; S.rail = null; if (rr.done) rr.done(); }
    }
    /* the head: a small lean with the mouse, a turn when you drag, a glance ahead while walking, a footstep */
    var kk = S.focus ? 0.22 : 1;
    look.x = damp(look.x, look.tx * kk, 3.2, dt); look.y = damp(look.y, look.ty * kk, 3.2, dt);
    look.sx = damp(look.sx, look.dx, 7, dt); look.sy = damp(look.sy, look.dy, 7, dt);
    var vel = (S.scroll - gait.prevScroll) / dt; gait.prevScroll = S.scroll;
    look.lead = damp(look.lead, S.mode === 'room' && !S.focus && !REDUCED ? clamp(vel * 0.08, -0.2, 0.2) : 0, 4, dt);
    var moved = pose.p.distanceTo(gait.last); gait.last.copy(pose.p);
    gait.phase += moved; gait.amp = damp(gait.amp, REDUCED || S.focus ? 0 : clamp(moved / dt / 1.3, 0, 1), 5, dt);
    camera.position.copy(pose.p); camera.position.y += Math.sin(gait.phase * 4.2) * 0.012 * gait.amp;
    camera.rotation.set(clamp(pose.pitch + look.y + look.sy, -1.2, 1.2), pose.yaw + look.x + look.sx - look.lead, 0);
    var sy = S.focus ? -ui.space.y / 2 : 0; view.sh = damp(view.sh || 0, sy, 4.5, dt);
    if (Math.abs(view.sh) > 0.5) camera.setViewOffset(view.w, view.h, 0, -view.sh, view.w, view.h); else if (camera.view) camera.clearViewOffset();
    camera.updateMatrixWorld();

    if (hover.dirty) { hover.dirty = false; doHover(); }
    while (warmQ.length && warmQ[0][0].dead) warmQ.shift()[2].dispose();
    if (warmQ.length && raw < Math.max(0.05, 1.6 / fps.v)) { var q = warmQ.shift(); renderer.initTexture(q[2]); q[1].ok = true; if (!q[1].sharpOn) showTex(q[1], q[2]); if (!warmQ.length && !q[0].loading) q[0].again = true; }
    if (room && room.again && !S.rail) { room.again = false; room.shoot(); }          // the pictures are up: let the shining things see them too

    U.uTime.value = now / 1000; renderer.info.reset();
    foyer.group.visible = true; drawMirror(); renderer.render(scene, camera);

    /* a machine that cannot keep up draws a lighter picture */
    if (raw < 0.25 && !window.__hold && S.mode !== 'boot' && !S.rail && now > 5000) {
      view.lag = fps.v < 44 ? (view.lag || 0) + raw : Math.max(0, (view.lag || 0) - raw * 0.5);
      if (view.lag > 3 && view.q > 0.7) { view.q -= 0.15; view.lag = 0; layout(true); }
    }
  }

  /* ───────── size ───────── */
  function layout(force) {
    var w = stage.clientWidth || window.innerWidth || 0, h = stage.clientHeight || window.innerHeight || 0;
    if (w < 16 || h < 16) { if (view.w >= 16) return; w = 1280; h = 720; }
    if (force !== true && w === view.w && h === view.h && view.dpr === (window.devicePixelRatio || 1)) return;
    var was = view.narrow;
    view.dpr = window.devicePixelRatio || 1; view.w = w; view.h = h; view.aspect = w / h;
    view.vfov = view.aspect >= 1 ? 50 : lerp(62, 50, clamp((view.aspect - 0.5) / 0.5, 0, 1));
    view.tanV = Math.tan(view.vfov * Math.PI / 360); view.tanH = view.tanV * view.aspect;
    view.narrow = 4.4 / view.tanH > 7.3; view.small = Math.min(w, h) < 560; view.phone = w < 760;
    var pr = Math.min(view.dpr, view.small ? 2.5 : 2) * view.q; pr = Math.min(pr, Math.sqrt(5.2e6 / (w * h)));
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
    var mk = Math.min(0.5, 760 / (h * pr)), mw = Math.max(64, Math.round(w * pr * mk)), mh = Math.max(64, Math.round(h * pr * mk)); mirrorRT.setSize(mw, mh); U.uReflPx.value.set(mw, mh);
    camera.fov = view.vfov; camera.aspect = view.aspect; camera.updateProjectionMatrix();
    document.body.classList.toggle('narrow', view.narrow); document.body.classList.toggle('phone', view.phone);
    ui.measure();
    [S.room, S.next].forEach(function (r) {
      if (!r) return; var at = r.stops[clamp(Math.round(S.target), 0, r.stops.length - 1)]; r.layout();
      if (r === S.room && was !== view.narrow) { var k = at.door ? r.stops.length - 1 : at.pics.length ? r.pics[at.pics[0]].stop : 0; S.target = S.scroll = k; S.stopNow = -1; ui.ticksFor = null; if (S.mode === 'room') ui.ticks(); }
    });
  }

  /* ───────── hands: wheel, drag, click, keys ───────── */
  var ptr = { down: false, x: 0, y: 0, x0: 0, y0: 0, t0: 0, moved: false, vx: 0 }, hover = { x: 0, y: 0, dirty: false, door: -1, ent: false, pic: null, on: false };
  function pick(cx, cy, list) {
    var r = stage.getBoundingClientRect(); ndc.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height * 2 - 1)); ray.setFromCamera(ndc, camera);
    var hit = ray.intersectObjects(list, false); return hit.length ? hit[0].object : null;
  }
  function doHover() {
    var d = -1, e = false, p = null, o;
    if (hover.on && !S.rail && !ptr.moved) {
      if (S.mode === 'foyer') { o = pick(hover.x, hover.y, foyer.hits); if (o) d = o.userData.door; }
      else if (S.mode === 'intro') e = !!pick(hover.x, hover.y, [foyer.entHit]);
      else if (S.mode === 'room' && S.room) { o = pick(hover.x, hover.y, S.room.targets); if (o) p = o.userData.pic; }
    }
    if (d >= 0 && d !== hover.door) { S.sel = d; S.keys = false; ui.sel(); }
    hover.door = d; hover.ent = e; hover.pic = p;
    stage.style.cursor = ptr.down && ptr.moved ? 'grabbing' : d >= 0 || e ? 'pointer' : p ? (p === S.focus ? (S.near ? 'zoom-out' : 'zoom-in') : 'pointer') : '';
  }
  function click(cx, cy) {
    if (S.rail) { S.rail.hurry = 3; return; }
    var o;
    if (S.mode === 'intro') { if (pick(cx, cy, [foyer.entHit])) enterGallery(); return; }
    if (S.mode === 'foyer') { o = pick(cx, cy, foyer.hits); if (o) goRoom(o.userData.door); return; }
    if (S.mode === 'room' && S.room) {
      o = pick(cx, cy, S.room.targets);
      if (o && o.userData.pic === S.focus) setNear(!S.near); else if (S.near) setNear(false); else if (o) focusOn(o.userData.pic); else if (S.focus) unfocus();
    }
  }
  function wheel(d) {
    var now = performance.now(); if (now - S.accT > 320) S.acc = 0; S.accT = now;
    if (S.rail) { S.rail.hurry = 2.2; return; }
    if (S.mode === 'intro') { S.acc += d; if (S.acc > 50) { S.acc = 0; enterGallery(); } return; }
    if (S.mode === 'foyer') { S.acc += d; if (Math.abs(S.acc) > 90) { S.sel = clamp(S.sel + (S.acc > 0 ? 1 : -1), 0, 2); S.acc = 0; S.keys = true; ui.sel(); } return; }
    if (S.mode === 'room' && S.room) {
      if (S.focus) { if (now < S.cool) return; S.acc += d; if (Math.abs(S.acc) > 80) { stepFocus(S.acc > 0 ? 1 : -1); S.acc = 0; S.cool = now + 420; } return; }
      look.dx = look.dy = 0; S.target = clamp(S.target + d / 250, 0, S.room.stops.length - 1); S.lastInput = now;
    }
  }
  window.addEventListener('wheel', function (e) {
    if (e.target.closest && e.target.closest('.sheet')) return;
    if (e.ctrlKey) return;                                        // a pinch belongs to the browser
    e.preventDefault(); var d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    wheel(d * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 500 : 1));
  }, { passive: false });

  stage.addEventListener('pointerdown', function (e) {
    if (e.button) return;
    ptr.down = true; ptr.x = ptr.x0 = e.clientX; ptr.y = ptr.y0 = e.clientY; ptr.t0 = performance.now(); ptr.moved = false; ptr.vx = 0;
    try { stage.setPointerCapture(e.pointerId); } catch (err) {}
  });
  stage.addEventListener('pointermove', function (e) {
    var mouse = e.pointerType === 'mouse', nx = e.clientX / view.w * 2 - 1, ny = e.clientY / view.h * 2 - 1;
    if (mouse) {
      hover.on = true; hover.x = e.clientX; hover.y = e.clientY; hover.dirty = true; look.tx = -nx * 0.085; look.ty = -ny * 0.045;
      if (S.near) { S.pan.x = clamp(nx * 1.25, -1, 1); S.pan.y = clamp(-ny * 1.25, -1, 1); }
    }
    if (!ptr.down) return;
    var dx = e.clientX - ptr.x, dy = e.clientY - ptr.y; ptr.x = e.clientX; ptr.y = e.clientY;
    if (Math.abs(ptr.x - ptr.x0) + Math.abs(ptr.y - ptr.y0) > 8) ptr.moved = true;
    if (!ptr.moved || S.rail) return;
    if (S.near && !mouse) { S.pan.x = clamp(S.pan.x - dx / view.w * 2.6, -1, 1); S.pan.y = clamp(S.pan.y + dy / view.h * 2.6, -1, 1); return; }
    if (S.focus) return;
    if (mouse) { look.dx = clamp(look.dx + dx * 0.0034, -2.4, 2.4); look.dy = clamp(look.dy + dy * 0.0026, -0.7, 0.7); }       // a mouse drag turns your head
    else if (S.mode === 'room' && S.room) {
      var step = (-dx - dy * 0.8) / Math.min(460, view.w * 0.62); S.target = clamp(S.target + step, 0, S.room.stops.length - 1); S.lastInput = performance.now(); ptr.vx = ptr.vx * 0.6 + step * 0.4;
    }
  });
  function pointerEnd(e) {
    if (!ptr.down) return; ptr.down = false; hover.dirty = true;
    var dx = ptr.x - ptr.x0, dy = ptr.y - ptr.y0, quick = performance.now() - ptr.t0 < 600, mouse = e.pointerType === 'mouse';
    if (!ptr.moved) { if (quick && e.type === 'pointerup') click(e.clientX, e.clientY); return; }
    ptr.moved = false; if (S.near || (mouse && !S.focus)) return;
    var swipe = Math.abs(dx) > Math.abs(dy) ? dx : dy * 0.9;
    if (S.mode === 'room' && S.room && !S.focus) { S.target = clamp(S.target + clamp(ptr.vx * 7, -1.4, 1.4), 0, S.room.stops.length - 1); S.lastInput = performance.now() - 100; }
    else if (S.mode === 'room' && S.focus && Math.abs(swipe) > 44) stepFocus(swipe < 0 ? 1 : -1);
    else if (S.mode === 'foyer' && Math.abs(swipe) > 40) { S.sel = clamp(S.sel + (swipe < 0 ? 1 : -1), 0, 2); S.keys = true; ui.sel(); }
    else if (S.mode === 'intro' && dy < -50) enterGallery();
  }
  stage.addEventListener('pointerup', pointerEnd); stage.addEventListener('pointercancel', pointerEnd);
  stage.addEventListener('pointerleave', function () { hover.on = false; hover.dirty = true; look.tx = look.ty = 0; });

  window.addEventListener('keydown', function (e) {
    var t = e.target, tag = t && t.tagName; if (e.metaKey || e.ctrlKey || e.altKey || tag === 'INPUT') return;
    if (!$('contact').hidden) { if (e.key === 'Escape') ui.contact(false); return; }
    var onButton = tag === 'BUTTON' || tag === 'A', key = e.key, fwd = key === 'ArrowRight' || key === 'ArrowDown' || key === 'PageDown', back = key === 'ArrowLeft' || key === 'ArrowUp' || key === 'PageUp', go = (key === 'Enter' || key === ' ') && !onButton;
    if (key === 'Escape') { if (S.near) setNear(false); else if (S.focus) unfocus(); else if (S.mode === 'room') goFoyer(); return; }
    if (S.rail) { if (go || fwd) S.rail.hurry = 3; return; }
    if (S.mode === 'intro') { if (go || fwd) { e.preventDefault(); enterGallery(); } return; }
    if (S.mode === 'foyer') { if (fwd || back) { e.preventDefault(); S.sel = clamp(S.sel + (fwd ? 1 : -1), 0, 2); S.keys = true; ui.sel(); } else if (go) { e.preventDefault(); goRoom(S.sel); } return; }
    if (S.mode === 'room' && S.room) {
      if (fwd || back) { e.preventDefault(); if (S.focus) stepFocus(fwd ? 1 : -1); else stepStop(fwd ? 1 : -1); }
      else if (key === 'Home') jumpStop(0); else if (key === 'End') jumpStop(S.room.stops.length - 1);
      else if (go) { e.preventDefault(); var st = S.room.stops[Math.round(S.scroll)]; if (S.focus) setNear(!S.near); else if (st && st.pics.length) focusOn(S.room.pics[st.pics[0]]); else if (st && st.door) nextRoom(); else stepStop(1); }
    }
  });
  window.addEventListener('resize', layout);
  if (window.ResizeObserver) { try { new ResizeObserver(layout).observe(stage); } catch (e) {} }

  /* ───────── the page around the stage ───────── */
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  var ui = {
    space: { y: 0 }, ticksFor: null,
    mode: function () {
      var m = S.mode, inRoom = m === 'room'; document.body.setAttribute('data-mode', m);
      $('intro').hidden = m !== 'intro'; $('foyerUi').hidden = m !== 'foyer' || !!S.room; $('roomUi').hidden = !inRoom;
      if (inRoom) { ui.ticks(); ui.caption(); setHash(S.room.id); } else if (m === 'foyer') setHash('foyer');
      ui.sel();
    },
    sel: function () {
      [].forEach.call(document.querySelectorAll('#chips [data-room]'), function (b) { b.setAttribute('aria-pressed', String(+b.getAttribute('data-room') === S.sel)); });
      var at = S.mode === 'intro' || S.mode === 'boot' ? -2 : S.room && S.mode !== 'leaving' ? S.room.idx : -1;
      [].forEach.call(document.querySelectorAll('#nav [data-go]'), function (b) { if (+b.getAttribute('data-go') === at) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    },
    ticks: function () {
      var room = S.room, box = $('ticks'); if (!room || ui.ticksFor === room.id + view.narrow) return;
      ui.ticksFor = room.id + view.narrow; box.textContent = '';
      room.stops.forEach(function (s, i) {
        var b = el('button', s.door || s.over ? 'tick door' : 'tick'); b.type = 'button';
        b.setAttribute('aria-label', s.door ? 'The door' : s.over ? 'The entrance' : (s.title || room.pics[s.pics[0]].title)); b.addEventListener('click', function () { jumpStop(i); toStage(); }); box.appendChild(b);
      });
    },
    caption: function () {
      var room = S.room; if (!room || S.mode !== 'room') return;
      var i = clamp(S.stopNow < 0 ? 0 : S.stopNow, 0, room.stops.length - 1), s = room.stops[i], n = room.pics.length;
      $('doorUi').hidden = !s.door; $('roomUi').classList.toggle('at-door', !!s.door);
      var p = s.pics && s.pics.length ? room.pics[s.pics[0]] : null;
      $('capTitle').textContent = s.door ? '' : s.over ? cap(room.id) : (s.title || p.name || 'Travel');
      $('count').textContent = s.door ? '' : s.over ? (room.def.bays ? room.def.bays.length + ' shoots, ' : '') + n + ' photographs' : room.def.bays ? (s.pics.length === p.of ? p.of + ' photographs' : s.pics.length > 1 ? s.pics.map(function (k) { return room.pics[k].at; }).sort().join(', ').replace(/, (\d+)$/, ' and $1') + ' of ' + p.of : p.at + ' of ' + p.of) : p.at + ' of ' + p.of;
      $('roomHint').hidden = !s.over;
      if (s.door) $('nextRoom').textContent = 'Next room: ' + ROOM_IDS[(room.idx + 1) % 3];
      [].forEach.call($('ticks').children, function (b, k) { b.setAttribute('aria-current', String(k === i)); });
    },
    panel: function (pic) {
      var p = $('panel');
      if (!pic) { if (!p.hidden) { p.hidden = true; ui.space.y = 0; document.body.classList.remove('focused'); } return; }
      var more = [pic.item.place, pic.item.year].filter(Boolean).join(', ');
      $('panelName').textContent = pic.name || 'Travel'; $('panelCount').textContent = (more ? more + '. ' : '') + pic.at + ' of ' + pic.of;
      var i = S.room.pics.indexOf(pic); $('prev').disabled = i === 0; $('next').disabled = i === S.room.pics.length - 1;
      p.hidden = false; document.body.classList.add('focused'); ui.near(); ui.measure();
    },
    near: function () { $('closer').textContent = S.near ? 'Step back' : 'Closer'; $('closer').setAttribute('aria-pressed', String(S.near)); document.body.classList.toggle('near', S.near); },
    measure: function () { var p = $('panel'); ui.space.y = !p || p.hidden || !(view.phone || view.narrow) ? 0 : Math.min(p.getBoundingClientRect().height, view.h * 0.4); },
    loading: function (on) { $('loadbar').hidden = !on; },
    cut: function (fn) {
      var v = $('veil'), lift = function () { v.classList.remove('on'); }; v.classList.add('on'); S.busy = true;
      setTimeout(function () { S.busy = false; try { fn(); } finally { requestAnimationFrame(lift); setTimeout(lift, 400); } }, 320);
    },
    blink: function () { var v = $('veil'); v.classList.add('on'); setTimeout(function () { v.classList.remove('on'); }, 160); },
    contact: function (on) {
      var c = $('contact'); if (c.hidden === !on) return; c.hidden = !on;
      if (on) { ui.from = document.activeElement; c.querySelector('.x').focus({ preventScroll: true }); } else if (ui.from && ui.from !== document.body && ui.from.focus) ui.from.focus({ preventScroll: true }); else toStage();
    },
    say: function (msg) { var t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(ui.sayT); ui.sayT = setTimeout(function () { t.hidden = true; }, 4200); }
  };

  /* Shown full screen inside another page (with ?site in the address): tell that page which room you are in, and take a room from it. */
  var FRAMED = window.parent !== window && /[?&]site\b/.test(location.search);
  function setHash(name) {
    try { if (location.hash.replace('#', '') !== name) history.replaceState(null, '', name ? '#' + name : location.pathname + location.search); } catch (e) {}
    if (FRAMED) try { window.parent.postMessage({ samatar: 'hash', hash: name }, '*'); } catch (e) {}
  }
  if (FRAMED) window.addEventListener('message', function (e) { var d = e.data; if (d && d.samatar === 'go' && /^#(foyer|portraits|brands|travel|contact)$/.test(d.hash)) location.hash = d.hash; });
  function route() {
    var name = (location.hash || '').replace('#', ''), idx = ROOM_IDS.indexOf(name);
    if (idx >= 0) goRoom(idx); else if (name === 'foyer' && S.mode === 'intro') enterGallery();
    else if (name === 'contact') { ui.contact(true); setHash(S.mode === 'intro' ? '' : S.room ? S.room.id : 'foyer'); }
  }

  function toStage() { try { stage.focus({ preventScroll: true }); } catch (e) {} }
  function bindUi() {
    function act(id, fn) { $(id).addEventListener('click', function () { fn(); toStage(); }); }
    act('enter', enterGallery); act('home', goStreet); act('toFoyer', goFoyer); act('nextRoom', nextRoom); act('panelClose', unfocus);
    act('closer', function () { setNear(!S.near); });
    [].forEach.call(document.querySelectorAll('[data-room],[data-go]'), function (b) { b.addEventListener('click', function () { var i = +(b.getAttribute('data-room') || b.getAttribute('data-go')); if (i < 0) goFoyer(); else goRoom(i); toStage(); }); });
    $('prev').addEventListener('click', function () { stepFocus(-1); }); $('next').addEventListener('click', function () { stepFocus(1); });
    $('contactBtn').addEventListener('click', function () { ui.contact(true); });
    $('contact').addEventListener('click', function (e) { if (e.target === this || e.target.closest('.x')) ui.contact(false); });
    $('contact').addEventListener('keydown', function (e) { if (e.key !== 'Tab') return; var f = [].filter.call(this.querySelectorAll('button,a[href]'), function (n) { return n.offsetParent; }), a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } });
    $('mail').textContent = DATA.studio.email; $('mail').href = 'mailto:' + DATA.studio.email;
    $('mailCopy').addEventListener('click', function () { var b = this; function sel() { var r = document.createRange(); r.selectNodeContents($('mail')); var s = getSelection(); s.removeAllRanges(); s.addRange(r); } try { navigator.clipboard.writeText(DATA.studio.email).then(function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy'; }, 1600); }, sel); } catch (e) { sel(); } });
    $('instaName').textContent = '@' + DATA.studio.instagram; $('insta').href = 'https://instagram.com/' + DATA.studio.instagram;
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) { $('roomHint').textContent = 'Swipe to walk, tap a picture'; $('foyerHint').textContent = 'Swipe to look, tap a door'; $('introHint').textContent = 'or swipe up to open the door'; }
    window.addEventListener('hashchange', route);
  }

  /* without WebGL: the same pictures as a plain page */
  function plainPage() {
    var box = document.getElementById('plain'), data = window.SAMATAR; if (!box) return;
    document.body.setAttribute('data-mode', 'plain'); document.body.classList.add('ready'); box.hidden = false; if (!data) return;
    function section(title) { var s = document.createElement('section'), h = document.createElement('h2'); h.textContent = title; s.appendChild(h); box.appendChild(s); return s; }
    function grid(sec, items, alt, caption) {
      var g = document.createElement('div'); g.className = 'plain-grid';
      items.forEach(function (t, i) { if (!t.src) return; var f = document.createElement('figure'), im = document.createElement('img'); im.src = t.src; if (t.small) { im.srcset = t.small + ' 600w, ' + t.src + ' 1067w'; im.sizes = '(max-width: 700px) 46vw, 280px'; } im.alt = alt(t, i); im.loading = 'lazy'; f.appendChild(im); if (caption && t.title) { var c = document.createElement('figcaption'); c.textContent = t.title; f.appendChild(c); } g.appendChild(f); });
      sec.appendChild(g);
    }
    grid(section('portraits'), data.rooms.portraits, function (t) { return 'Portrait of ' + t.title; }, true);
    var br = section('brands'); data.rooms.brands.forEach(function (b) { var h = document.createElement('h3'); h.textContent = b.title; br.appendChild(h); grid(br, b.pictures, function (t, i) { return b.title + ', picture ' + (i + 1); }, false); });
    grid(section('travel'), data.rooms.travel, function (t, i) { return 'Travel picture ' + (i + 1); }, false);
    var co = section('contact'), a = document.createElement('a'); a.href = 'mailto:' + data.studio.email; a.textContent = data.studio.email; co.appendChild(a);
  }

  /* ───────── start ───────── */
  stage.addEventListener('webglcontextlost', function (e) { e.preventDefault(); });
  stage.addEventListener('webglcontextrestored', function () { location.reload(); });
  bindUi(); layout();
  var fonts = document.fonts && document.fonts.load ? Promise.all(['400 80px Shrikhand', '600 24px Bitter', '400 24px Bitter'].map(function (f) { return document.fonts.load(f); })).catch(function () {}) : Promise.resolve();
  var light = readLight('front');
  ['brick', 'brickh', 'pave', 'paveh', 'plaster', 'stone'].forEach(function (n) { counted(tile(n)); }); counted(light); counted(fonts);
  light.then(function (r) {
    return Promise.all(Object.keys(texWait).map(function (k) { return texWait[k]; }).concat(fonts)).then(function () { return new Promise(function (ok) { setTimeout(ok, 20); }); }).then(function () {
      buildFront(r); pose = copyPose(introPose()); gait.last.copy(pose.p);
      renderer.compile(scene, camera); foyer.shoot(); setMode('intro'); requestAnimationFrame(tick);
      setTimeout(function () { document.body.classList.add('ready'); }, 60);
      tile('oak'); tile('oakh'); route();
      /* the rooms are made ready one by one while you stand outside */
      var order = [1, 0, 2]; (function next() { if (!order.length) return; var i = order.shift(); shell(i).then(function () { setTimeout(next, 120); }, function () { shells[i] = null; next(); }); })();
    });
  }).catch(function (e) { if (window.console) console.error(e); plainPage(); });

  window.__gallery = {
    state: function () { return { warm: warmQ.length, next: S.next ? S.next.id : null, mode: S.mode, room: S.room && S.room.id, scroll: S.scroll, target: S.target, stops: S.room ? S.room.stops.length : 0, focus: S.focus && S.focus.key, near: S.near, rail: !!S.rail, busy: S.busy, loading: S.room ? S.room.loading : 0, shells: shells.map(function (s) { return !!(s && s.ready); }), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, fps: Math.round(fps.v), px: +renderer.getPixelRatio().toFixed(2), q: view.q, sharp: sharp.map(function (p) { return p.key + ':' + (p.big ? p.big.image.width : 0) + (p.sharpOn ? '*' : ''); }) }; },
    skip: function () { if (S.rail) S.rail.t = 0.9999; }, room: goRoom, enter: enterGallery, foyer: goFoyer, street: goStreet, next: nextRoom, contact: function () { ui.contact(true); },
    stop: function (i) { unfocus(); S.target = S.scroll = i; S.lastInput = performance.now(); if (S.room && i === Math.round(i)) pose = copyPose(S.room.poses[i]); },
    focus: function (i) { if (S.room) focusOn(S.room.pics[i]); }, unfocus: unfocus, near: setNear, look: function (x, y) { look.dx = x; look.dy = y; }, U: U
  };
})();
