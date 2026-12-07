/* =========================================================
   日新智造 · 南开津南图书馆 AI 微缩沙盘
   全离线 Three.js r128 展厅逻辑
   ========================================================= */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var clockNow = function () { return performance.now(); };
  var wait = function (ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); };

  var perf = window.__PERF__ = {
    bootStart: clockNow(),
    firstRenderMs: null,
    firstRenderAbsMs: null,
    readyMs: null,
    readyAbsMs: null,
    lastFps: 0,
    avgFps: 0,
    frames: 0,
    triangles: 0,
    modelBytes: 0,
    dpr: 1,
    palette: 'real',
    zones: null,
    zoneFallback: null,
    phases: {}
  };

  var SCALE = 166 / 220.0752;
  var RAW_FLOOR = -1.022666;
  var LAYER_COUNT = 4;
  var MODEL_HEIGHT = 1;
  var MODEL_WIDTH = 166;
  var MODEL_DEPTH = 102;
  var BASE64 = window.MODEL_STL_BASE64 || '';

  var ZONE_NAMES = ['base', 'wall', 'window', 'roof', 'solar', 'rail'];
  var PALETTES = {
    real: {
      label: '真楼原色（1:1）',
      material: 0xffffff,
      colors: {
        base: '#d4cfc5',
        wall: '#a5766e',
        window: '#485055',
        roof: '#b0ada2',
        solar: '#2f3b45',
        rail: '#6f7377'
      }
    },
    white: {
      label: '白模',
      material: 0xd4dce3,
      colors: { base: '#ffffff', wall: '#ffffff', window: '#ffffff', roof: '#ffffff', solar: '#ffffff', rail: '#ffffff' }
    }
  };

  var state = {
    ready: false,
    view: 'front',
    mode: 'solid',
    palette: 'real',
    cruise: false,
    explode: false,
    explodeT: 0,
    activeHotspot: -1,
    modal: null,
    lastFocus: null,
    cameraTween: null,
    isMobile: window.innerWidth < 900,
    resizeTimer: 0,
    fpsStart: 0,
    fpsFrames: 0,
    fpsLast: 0
  };

  var scene, camera, renderer, controls;
  var modelRoot, baseMesh, baseMaterial, wireMaterial, layerMeshes = [], layerMaterials = [];
  var zoneInfo = null;
  var hotspotData = [], hotspotEls = [];
  var dust = null;
  var canvas = $('#view');
  var loader = $('#loader');
  var loadBar = $('#loadBar');
  var loadText = $('#loadText');
  var loadPct = $('#loadPct');
  var fpsValue = $('#fpsValue');
  var detailPanel = $('#detailPanel');
  var detailScrim = $('#panelScrim');
  var explodeNote = $('#explodeNote');
  var toastEl = $('#toast');
  var toastTimer = 0;
  var shotBackground = null;

  var HOTSPOTS = [
    {
      no: '01',
      label: '屋面太阳能板',
      title: '屋面太阳能板阵列',
      kicker: 'HOTSPOT 01 / ROOFTOP',
      tag: '绿色能源 · 屋面系统',
      image: 'assets/photos/color_10.jpg',
      alt: '上色完成的图书馆模型屋面与太阳能板细节',
      raw: [-38, -10, 53.25],
      normal: new THREE.Vector3(0, 1, 0),
      side: 'right',
      text: '屋面按阵列排布光伏板，兼顾遮阳与发电。微缩模型用浅浮雕线条概括板缝与检修通道，让 1:1000 的屋面在近距离观看时仍有清晰的节奏。真实建筑的光伏系统为图书馆日常运行提供清洁电力，也让这座校园地标成为一座“会发电的图书馆”。'
    },
    {
      no: '02',
      label: '校徽浮雕',
      title: '校徽浮雕',
      kicker: 'HOTSPOT 02 / FACADE',
      tag: '南开标识 · 立面焦点',
      image: 'assets/photos/color_06.jpg',
      alt: '上色完成的图书馆模型正立面与校徽浮雕',
      raw: [-4.2, -23.9, 32.5],
      normal: new THREE.Vector3(0, 0, 1),
      side: 'right',
      text: '正立面中央的南开校徽以浅浮雕方式嵌入幕墙。建模时先提取 16 边外轮廓与内部星形，再逐层布尔裁切，确保在 0.2 mm 打印精度下仍能辨认。它既是最容易被认出的文化符号，也是整个模型在打印前被反复校对、修复的细节。'
    },
    {
      no: '03',
      label: '立面砖柱',
      title: '立面砖柱与竖向韵律',
      kicker: 'HOTSPOT 03 / RHYTHM',
      tag: '模数立面 · 参数化',
      image: 'assets/photos/color_12.jpg',
      alt: '上色完成的图书馆模型正面红砖立面',
      raw: [48, -23.9, 24.5],
      normal: new THREE.Vector3(0, 0, 1),
      side: 'left',
      text: '立面以连续竖向砖柱与水平窗带构成约 8.4 m 的模数节奏。打印时把柱、窗、墙拆成可拼装单元，既避免大平面翘曲，也方便后期分色上色。近看能读到砖缝与窗框，远看仍是完整的横向体量，这正是参数化拆件要守住的“尺度感”。'
    },
    {
      no: '04',
      label: '栏杆与榫卯',
      title: '栏杆与榫卯节点',
      kicker: 'HOTSPOT 04 / JOINT',
      tag: '参数化构件 · 拼装节点',
      image: 'assets/photos/print_assemble.jpg',
      alt: '图书馆微缩模型拼装过程照片',
      raw: [-32, -66.2, 7.0],
      normal: new THREE.Vector3(0, 0, 1),
      side: 'right',
      text: '屋面栏杆由参数化脚本批量生成：98 根横杆、1,680 个顶点在 Fusion 360 中一次成形，再以 0.2 mm 级误差预留插接余量。分件之间用榫卯定位，打印完成后可以干装组合，减少胶水痕迹。此处展示的是拼装节点的视觉示意，非真实受力结构。'
    }
  ];

  var VIEWS = {
    front:  { target: [0, 18, 4],    fitW: 255, fitH: 112, dir: [0, 0.14, 1],    min: 120 },
    side:   { target: [0, 18, 0],    fitW: 165, fitH: 100, dir: [1, 0.16, 0.08], min: 100 },
    aerial: { target: [0, 14, 0],    fitW: 245, fitH: 175, dir: [0.66, 0.8, 0.72], min: 135 },
    badge:  { target: [-1, 25, 18],  fitW: 46,  fitH: 38,  dir: [-0.16, 0.02, 1], min: 48 },
    roof:   { target: [-16, 38.5, 2], fitW: 100, fitH: 78,  dir: [-0.7, 0.7, 0.55], min: 72 }
  };

  function setProgress(value, text) {
    var v = Math.max(0, Math.min(100, Math.round(value)));
    if (loadBar) loadBar.style.width = v + '%';
    if (loadPct) loadPct.textContent = v + '%';
    if (loadText && text) loadText.textContent = text;
    if (loader) loader.setAttribute('aria-valuenow', String(v));
  }

  function failBoot(message) {
    console.error('[Exhibition]', message);
    window.__DSH_ERROR__ = String(message);
    if (!loader) return;
    loader.classList.add('has-error');
    if (loadText) loadText.textContent = '展厅初始化失败：' + message;
    if (loadPct) loadPct.textContent = '!';
    if (loadBar) loadBar.style.width = '100%';
    var title = $('.loader-title');
    if (title) title.textContent = '模型未能载入';
    var foot = $('.loader-foot');
    if (foot) foot.textContent = '请使用最新版 Edge / Chrome 打开 index.html';
  }

  function showToast(html, duration) {
    if (!toastEl) return;
    toastEl.innerHTML = html;
    toastEl.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-visible'); }, duration || 2600);
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function base64ToArrayBuffer(base64) {
    var binary = atob(base64);
    var len = binary.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  }

  function rawToWorld(raw) {
    return new THREE.Vector3(
      raw[0] * SCALE,
      (raw[2] - RAW_FLOOR) * SCALE,
      -raw[1] * SCALE
    );
  }

  function renderPixelRatio(w, h) {
    var device = Math.min(window.devicePixelRatio || 1, 1.6);
    var budget = w < 900 ? 600000 : 850000;
    return Math.max(0.7, Math.min(device, Math.sqrt(budget / Math.max(1, w * h))));
  }

  function addWorld() {
    scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x061019, 420, 1850);

    camera = new THREE.PerspectiveCamera(36, window.innerWidth / Math.max(1, window.innerHeight), 0.5, 2000);
    camera.position.set(0, 46, 180);

    renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance'
    });
    var dpr = renderPixelRatio(window.innerWidth, window.innerHeight);
    perf.dpr = +dpr.toFixed(3);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.82;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    canvas.style.width = '100%';
    canvas.style.height = '100%';

    var hemi = new THREE.HemisphereLight(0xd8eeff, 0x071018, 0.46);
    scene.add(hemi);

    var key = new THREE.DirectionalLight(0xfff4e8, 1.1);
    key.position.set(-145, 155, 95);
    key.target.position.set(0, 15, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(window.innerWidth < 900 ? 1024 : 1536, window.innerWidth < 900 ? 1024 : 1536);
    key.shadow.camera.near = 40;
    key.shadow.camera.far = 480;
    key.shadow.camera.left = -135;
    key.shadow.camera.right = 135;
    key.shadow.camera.top = 135;
    key.shadow.camera.bottom = -135;
    key.shadow.bias = -0.00018;
    key.shadow.normalBias = 0.035;
    key.shadow.radius = 3;
    scene.add(key);
    scene.add(key.target);

    var fill = new THREE.DirectionalLight(0x7bd6ff, 0.24);
    fill.position.set(165, 65, -115);
    scene.add(fill);

    var shadowCatcher = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 900),
      new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.42 })
    );
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = -0.545;
    shadowCatcher.receiveShadow = true;
    scene.add(shadowCatcher);

    var grid = new THREE.GridHelper(460, 46, 0x2e7b93, 0x17313f);
    grid.position.y = -0.28;
    grid.material.transparent = true;
    grid.material.opacity = 0.36;
    grid.material.depthWrite = false;
    scene.add(grid);

    addRing(112, 0x5ce1d2, 0.15);
    addRing(172, 0x3d8ca3, 0.09);
    addRing(238, 0x2a6174, 0.055);

    addFootprintFrame();
    addScaleBar();
    addContactShadow();
    addDust();

    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 18, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.062;
    controls.rotateSpeed = 0.64;
    controls.zoomSpeed = 0.82;
    controls.panSpeed = 0.72;
    controls.screenSpacePanning = true;
    controls.minDistance = 42;
    controls.maxDistance = 680;
    controls.minPolarAngle = 0.16;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.autoRotateSpeed = 0.55;
    controls.update();
  }

  function addRing(radius, color, opacity) {
    var pts = [];
    for (var i = 0; i <= 128; i++) {
      var a = i / 128 * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * radius, -0.25, Math.sin(a) * radius));
    }
    var geo = new THREE.BufferGeometry().setFromPoints(pts);
    var mat = new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: opacity, depthWrite: false });
    scene.add(new THREE.Line(geo, mat));
  }

  function addFootprintFrame() {
    var hx = MODEL_WIDTH / 2 + 12;
    var hz = MODEL_DEPTH / 2 + 11;
    var len = 16;
    var pts = [];
    var corners = [[-hx, -hz, 1, 1], [hx, -hz, -1, 1], [-hx, hz, 1, -1], [hx, hz, -1, -1]];
    corners.forEach(function (c) {
      pts.push(new THREE.Vector3(c[0], -0.23, c[1]));
      pts.push(new THREE.Vector3(c[0] + c[2] * len, -0.23, c[1]));
      pts.push(new THREE.Vector3(c[0], -0.23, c[1]));
      pts.push(new THREE.Vector3(c[0], -0.23, c[1] + c[3] * len));
    });
    var geo = new THREE.BufferGeometry().setFromPoints(pts);
    var mat = new THREE.LineBasicMaterial({ color: 0x5ce1d2, transparent: true, opacity: 0.3, depthWrite: false });
    scene.add(new THREE.LineSegments(geo, mat));
  }

  function addScaleBar() {
    var z = 68;
    var x0 = -50;
    var total = 100;
    var pts = [new THREE.Vector3(x0, -0.22, z), new THREE.Vector3(x0 + total, -0.22, z)];
    for (var i = 0; i <= 4; i++) {
      var x = x0 + i * 25;
      var tall = (i === 0 || i === 4) ? 4.6 : 2.6;
      pts.push(new THREE.Vector3(x, -0.22, z));
      pts.push(new THREE.Vector3(x, -0.22, z - tall));
    }
    var geo = new THREE.BufferGeometry().setFromPoints(pts);
    var mat = new THREE.LineBasicMaterial({ color: 0x5ce1d2, transparent: true, opacity: 0.72, depthWrite: false });
    scene.add(new THREE.LineSegments(geo, mat));
  }

  function addContactShadow() {
    var c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(128, 128, 10, 128, 128, 120);
    g.addColorStop(0, 'rgba(0,0,0,.74)');
    g.addColorStop(0.45, 'rgba(0,0,0,.38)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    var tex = new THREE.CanvasTexture(c);
    var mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      color: 0xffffff
    });
    var plane = new THREE.Mesh(new THREE.PlaneGeometry(285, 205), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = -0.33;
    plane.renderOrder = 1;
    scene.add(plane);
  }

  function addDust() {
    var count = 140;
    var pos = new Float32Array(count * 3);
    var seed = 20261128;
    function rnd() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    for (var i = 0; i < count; i++) {
      var a = rnd() * Math.PI * 2;
      var r = 45 + rnd() * 220;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = -2 + rnd() * 100;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var mat = new THREE.PointsMaterial({
      color: 0x79ded2,
      size: 0.9,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      sizeAttenuation: true,
      blending: THREE.AdditiveBlending
    });
    dust = new THREE.Points(geo, mat);
    scene.add(dust);
  }

  function srgbToLinear(v) {
    // Three.js r128 has no THREE.SRGBColorSpace constant: store sRGB samples
    // as linear vertex colors and let renderer.outputEncoding = sRGBEncoding
    // perform the equivalent sRGBColorSpace output conversion.
    var c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function hexToLinear(hex) {
    return [
      srgbToLinear((hex >> 16) & 255),
      srgbToLinear((hex >> 8) & 255),
      srgbToLinear(hex & 255)
    ];
  }

  function buildZoneData(geometry) {
    var t0 = clockNow();
    var position = geometry.getAttribute('position');
    var p = position.array;
    var triCount = position.count / 3;
    var parent = new Int32Array(triCount);
    var compOfTri = new Int32Array(triCount);
    var faceArea = new Float32Array(triCount);
    var faceN = new Float32Array(triCount * 3);
    var faceCentroid = new Float32Array(triCount * 3);
    var owner = new Map();
    var i, k, o;

    for (i = 0; i < triCount; i++) parent[i] = i;

    function find(a) {
      var r = a;
      while (parent[r] !== r) r = parent[r];
      while (parent[a] !== a) {
        var next = parent[a];
        parent[a] = r;
        a = next;
      }
      return r;
    }

    function union(a, b) {
      var ra = find(a);
      var rb = find(b);
      if (ra !== rb) parent[rb] = ra;
    }

    for (i = 0; i < triCount; i++) {
      o = i * 9;
      var ax = p[o], ay = p[o + 1], az = p[o + 2];
      var bx = p[o + 3], by = p[o + 4], bz = p[o + 5];
      var cx = p[o + 6], cy = p[o + 7], cz = p[o + 8];
      var e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      var e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      var nx = e1y * e2z - e1z * e2y;
      var ny = e1z * e2x - e1x * e2z;
      var nz = e1x * e2y - e1y * e2x;
      var len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      faceArea[i] = len * 0.5;
      faceN[i * 3] = nx / len;
      faceN[i * 3 + 1] = ny / len;
      faceN[i * 3 + 2] = nz / len;
      faceCentroid[i * 3] = (ax + bx + cx) / 3;
      faceCentroid[i * 3 + 1] = (ay + by + cy) / 3;
      faceCentroid[i * 3 + 2] = (az + bz + cz) / 3;

      // Weld vertices at 0.005 model-unit precision for component detection.
      for (k = 0; k < 3; k++) {
        var vx = p[o + k * 3], vy = p[o + k * 3 + 1], vz = p[o + k * 3 + 2];
        var ix = Math.round(vx * 200);
        var iy = Math.round(vy * 200);
        var iz = Math.round(vz * 200);
        var key = ((ix + 20000) * 12000 + iy) * 30000 + (iz + 20000);
        var prev = owner.get(key);
        if (prev === undefined) owner.set(key, i);
        else union(i, prev);
      }
    }
    owner = null;

    var rootToComp = new Map();
    var comps = [];
    for (i = 0; i < triCount; i++) {
      var root = find(i);
      var ci = rootToComp.get(root);
      if (ci === undefined) {
        ci = comps.length;
        rootToComp.set(root, ci);
        comps.push({
          n: 0, area: 0,
          minX: Infinity, minY: Infinity, minZ: Infinity,
          maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity,
          sumY: 0
        });
      }
      compOfTri[i] = ci;
      var c = comps[ci];
      c.n++;
      c.area += faceArea[i];
      c.sumY += faceCentroid[i * 3 + 1];
      o = i * 9;
      for (k = 0; k < 3; k++) {
        var x = p[o + k * 3], y = p[o + k * 3 + 1], z = p[o + k * 3 + 2];
        if (x < c.minX) c.minX = x;
        if (x > c.maxX) c.maxX = x;
        if (y < c.minY) c.minY = y;
        if (y > c.maxY) c.maxY = y;
        if (z < c.minZ) c.minZ = z;
        if (z > c.maxZ) c.maxZ = z;
      }
    }

    var railingComp = new Uint8Array(comps.length);
    for (i = 0; i < comps.length; i++) {
      var cp = comps[i];
      var dx = cp.maxX - cp.minX;
      var dy = cp.maxY - cp.minY;
      var dz = cp.maxZ - cp.minZ;
      var dims = [dx, dy, dz].sort(function (a, b) { return a - b; });
      var vertical = dy >= 2.2 && dx <= 0.7 && dz <= 0.7;
      var longThin = dims[2] >= 2.5 && dims[1] <= 1.2 && dims[0] <= 0.8;
      var centerY = cp.sumY / cp.n;
      if ((vertical || longThin) && cp.area < 1500 && cp.maxY > 3.0 && centerY < 39.4) {
        railingComp[i] = 1;
      }
    }

    var baseCut = MODEL_HEIGHT * 0.0464;
    var solarCut = MODEL_HEIGHT * 0.932;
    var roofCut = MODEL_HEIGHT * 0.256;
    var stepSeedMaxY = MODEL_HEIGHT * 0.256;
    var stepMinZ = MODEL_DEPTH * 0.172;
    var stepMaxX = MODEL_WIDTH * 0.193;
    var stepTread = new Uint8Array(triCount);
    var stepRiser = new Uint8Array(triCount);
    var stepRiserOk = new Uint8Array(triCount);
    var stepCompOfTri = new Uint8Array(triCount);
    var stepParent = new Int32Array(triCount);
    var stepActiveCount = 0;

    for (i = 0; i < triCount; i++) {
      stepParent[i] = i;
      var sx = faceCentroid[i * 3];
      var sy = faceCentroid[i * 3 + 1];
      var sz = faceCentroid[i * 3 + 2];
      var sny = faceN[i * 3 + 1];
      if (sy < stepSeedMaxY && sz > stepMinZ && Math.abs(sx) < stepMaxX) {
        if (sny > 0.85) stepTread[i] = 1;
        if (Math.abs(sny) < 0.5) stepRiser[i] = 1;
      }
      if (stepTread[i] || stepRiser[i]) stepActiveCount++;
    }

    function stepFind(a) {
      var r = a;
      while (stepParent[r] !== r) r = stepParent[r];
      while (stepParent[a] !== a) {
        var next = stepParent[a];
        stepParent[a] = r;
        a = next;
      }
      return r;
    }

    function stepUnion(a, b) {
      var ra = stepFind(a);
      var rb = stepFind(b);
      if (ra !== rb) stepParent[rb] = ra;
    }

    function stepVertexKey(offset) {
      var ix = Math.round(p[offset] * 200);
      var iy = Math.round(p[offset + 1] * 200);
      var iz = Math.round(p[offset + 2] * 200);
      return ((ix + 20000) * 40000 + iy + 20000) * 40000 + iz + 20000;
    }

    function stepEdgeKey(a, b) {
      return a < b ? a + ':' + b : b + ':' + a;
    }

    // Edge map for the candidate tread/riser shell. A riser is valid only when
    // it shares at least one edge with a tread; this rejects facade ribs.
    var stepEdgeMap = new Map();
    for (i = 0; i < triCount; i++) {
      if (!stepTread[i] && !stepRiser[i]) continue;
      o = i * 9;
      var edgeKeys = [
        stepEdgeKey(stepVertexKey(o), stepVertexKey(o + 3)),
        stepEdgeKey(stepVertexKey(o + 3), stepVertexKey(o + 6)),
        stepEdgeKey(stepVertexKey(o + 6), stepVertexKey(o))
      ];
      for (k = 0; k < 3; k++) {
        var list = stepEdgeMap.get(edgeKeys[k]);
        if (list) list.push(i);
        else stepEdgeMap.set(edgeKeys[k], [i]);
      }
    }

    for (i = 0; i < triCount; i++) {
      if (!stepRiser[i]) continue;
      o = i * 9;
      var rEdges = [
        stepEdgeKey(stepVertexKey(o), stepVertexKey(o + 3)),
        stepEdgeKey(stepVertexKey(o + 3), stepVertexKey(o + 6)),
        stepEdgeKey(stepVertexKey(o + 6), stepVertexKey(o))
      ];
      for (k = 0; k < 3; k++) {
        var neighbours = stepEdgeMap.get(rEdges[k]);
        if (!neighbours) continue;
        for (var ni = 0; ni < neighbours.length; ni++) {
          if (neighbours[ni] !== i && stepTread[neighbours[ni]]) {
            stepRiserOk[i] = 1;
            break;
          }
        }
        if (stepRiserOk[i]) break;
      }
    }

    // Grow tread + valid-riser components across shared edges.
    var stepLinks = new Map();
    for (i = 0; i < triCount; i++) {
      if (!stepTread[i] && !stepRiserOk[i]) continue;
      o = i * 9;
      var activeEdges = [
        stepEdgeKey(stepVertexKey(o), stepVertexKey(o + 3)),
        stepEdgeKey(stepVertexKey(o + 3), stepVertexKey(o + 6)),
        stepEdgeKey(stepVertexKey(o + 6), stepVertexKey(o))
      ];
      for (k = 0; k < 3; k++) {
        var prev = stepLinks.get(activeEdges[k]);
        if (prev === undefined) stepLinks.set(activeEdges[k], i);
        else stepUnion(i, prev);
      }
    }

    var stepStats = new Map();
    for (i = 0; i < triCount; i++) {
      if (!stepTread[i] && !stepRiserOk[i]) continue;
      var root = stepFind(i);
      var st = stepStats.get(root);
      if (!st) {
        st = {
          n: 0, area: 0, treadArea: 0,
          minX: Infinity, minY: Infinity, minZ: Infinity,
          maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity
        };
        stepStats.set(root, st);
      }
      st.n++;
      st.area += faceArea[i];
      if (stepTread[i]) st.treadArea += faceArea[i];
      var scx = faceCentroid[i * 3];
      var scy = faceCentroid[i * 3 + 1];
      var scz = faceCentroid[i * 3 + 2];
      if (scx < st.minX) st.minX = scx;
      if (scx > st.maxX) st.maxX = scx;
      if (scy < st.minY) st.minY = scy;
      if (scy > st.maxY) st.maxY = scy;
      if (scz < st.minZ) st.minZ = scz;
      if (scz > st.maxZ) st.maxZ = scz;
    }

    var stepSelected = new Set();
    stepStats.forEach(function (st, root) {
      if (st.n >= 20 && st.area > 0 && st.treadArea / st.area >= 0.35) stepSelected.add(root);
    });

    var stepBoxes = [];
    stepSelected.forEach(function (root) {
      var st = stepStats.get(root);
      stepBoxes.push([st.minX, st.maxX, st.minY, st.maxY, st.minZ, st.maxZ]);
    });

    // Close triangulation gaps inside each selected stair body. Faces outside
    // these component bounds (including facade ribs) keep the wall color.
    var stepSelectedFaces = 0;
    for (i = 0; i < triCount; i++) {
      if (stepTread[i] || stepRiserOk[i]) {
        if (stepSelected.has(stepFind(i))) stepCompOfTri[i] = 1;
      }
      if (stepCompOfTri[i]) {
        stepSelectedFaces++;
        continue;
      }
      var fx = faceCentroid[i * 3];
      var fy = faceCentroid[i * 3 + 1];
      var fz = faceCentroid[i * 3 + 2];
      for (var bi = 0; bi < stepBoxes.length; bi++) {
        var b = stepBoxes[bi];
        if (fx >= b[0] - 0.08 && fx <= b[1] + 0.08 &&
            fy >= b[2] - 0.08 && fy <= b[3] + 0.08 &&
            fz >= b[4] - 0.08 && fz <= b[5] + 0.08) {
          stepCompOfTri[i] = 1;
          stepSelectedFaces++;
          break;
        }
      }
    }
    stepEdgeMap = null;
    stepLinks = null;
    stepStats = null;

    var windowZ0 = MODEL_DEPTH * 0.1685;
    var windowZ1 = MODEL_DEPTH * 0.1725;
    var windowY0 = MODEL_HEIGHT * 0.232;
    var windowY1 = MODEL_HEIGHT * 0.942;
    var zones = new Uint8Array(triCount);
    var counts = [0, 0, 0, 0, 0, 0];
    var areas = [0, 0, 0, 0, 0, 0];
    var totalArea = 0;

    for (i = 0; i < triCount; i++) {
      var x = faceCentroid[i * 3];
      var y = faceCentroid[i * 3 + 1];
      var z = faceCentroid[i * 3 + 2];
      var normalY = faceN[i * 3 + 1];
      var normalZ = faceN[i * 3 + 2];
      var zone;
      if (y < baseCut) zone = 0;
      else if (railingComp[compOfTri[i]]) zone = 5;
      else if (stepCompOfTri[i]) zone = 0;
      else if (y >= solarCut && normalY > 0.1) zone = 4;
      else if (y > roofCut && normalY > 0.55) zone = 3;
      else if (Math.abs(normalZ) > 0.4 && Math.abs(z) > windowZ0 && Math.abs(z) < windowZ1 && y > windowY0 && y < windowY1) zone = 2;
      else zone = 1;
      zones[i] = zone;
      counts[zone]++;
      areas[zone] += faceArea[i];
      totalArea += faceArea[i];
    }

    // Conservative fallback: if a decorative zone is too sparse, merge it into a neighbor.
    if (counts[5] < 50 || areas[5] / totalArea < 0.003) {
      for (i = 0; i < triCount; i++) if (zones[i] === 5) zones[i] = 1;
      perf.zoneFallback = '栏杆识别过少，已并入墙体';
    }
    if (counts[4] < 30 || areas[4] / totalArea < 0.003) {
      for (i = 0; i < triCount; i++) if (zones[i] === 4) zones[i] = 3;
      perf.zoneFallback = '太阳能板识别过少，已并入屋面';
    }
    if (counts[3] < 50) {
      for (i = 0; i < triCount; i++) if (zones[i] === 3) zones[i] = 1;
      perf.zoneFallback = '屋面识别过少，已并入墙体';
    }
    if (counts[2] < 100 || areas[2] / totalArea < 0.005) {
      for (i = 0; i < triCount; i++) if (zones[i] === 2) zones[i] = 1;
      perf.zoneFallback = '窗带识别过少，已并入墙体';
    }

    counts = [0, 0, 0, 0, 0, 0];
    areas = [0, 0, 0, 0, 0, 0];
    totalArea = 0;
    for (i = 0; i < triCount; i++) {
      var z = zones[i];
      counts[z]++;
      areas[z] += faceArea[i];
      totalArea += faceArea[i];
    }
    var stats = {};
    for (i = 0; i < ZONE_NAMES.length; i++) {
      stats[ZONE_NAMES[i]] = {
        triangles: counts[i],
        trianglePct: +(counts[i] / triCount * 100).toFixed(2),
        area: +areas[i].toFixed(2),
        areaPct: +(areas[i] / totalArea * 100).toFixed(2)
      };
    }

    var colorArray = new Float32Array(position.count * 3);
    colorArray.fill(1);
    var colorAttr = new THREE.BufferAttribute(colorArray, 3);
    colorAttr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('color', colorAttr);

    zoneInfo = {
      zones: zones,
      stats: stats,
      colorAttr: colorAttr,
      thresholds: {
        base: +baseCut.toFixed(2),
        stepTreadNormalY: 0.85,
        stepRiserNormalY: 0.5,
        stepSeedMaxY: +stepSeedMaxY.toFixed(2),
        stepMinZ: +stepMinZ.toFixed(2),
        stepMaxAbsX: +stepMaxX.toFixed(2),
        stepMinFaces: 20,
        stepTreadRatio: 0.35,
        stepSelectedComponents: stepSelected.size,
        stepSelectedFaces: stepSelectedFaces,
        roof: +roofCut.toFixed(2),
        solar: +solarCut.toFixed(2),
        windowZ: [+windowZ0.toFixed(2), +windowZ1.toFixed(2)],
        windowY: [+windowY0.toFixed(2), +windowY1.toFixed(2)]
      }
    };
    perf.zones = stats;
    perf.zoneFallback = perf.zoneFallback || null;
    perf.phases.zonesMs = +(clockNow() - perf.bootStart).toFixed(1);
    return zoneInfo;
  }

  function paintPalette(name, silent) {
    var key = PALETTES[name] ? name : 'white';
    var palette = PALETTES[key];
    if (!zoneInfo || !baseMaterial) return;
    var linear = {};
    ZONE_NAMES.forEach(function (zone) {
      linear[zone] = hexToLinear(parseInt(palette.colors[zone].slice(1), 16));
    });
    var attr = zoneInfo.colorAttr;
    var colors = attr.array;
    var zones = zoneInfo.zones;
    for (var i = 0; i < zones.length; i++) {
      var c = linear[ZONE_NAMES[zones[i]]];
      var o = i * 9;
      colors[o] = c[0]; colors[o + 1] = c[1]; colors[o + 2] = c[2];
      colors[o + 3] = c[0]; colors[o + 4] = c[1]; colors[o + 5] = c[2];
      colors[o + 6] = c[0]; colors[o + 7] = c[1]; colors[o + 8] = c[2];
    }
    attr.needsUpdate = true;

    var mats = [baseMaterial, wireMaterial].concat(layerMaterials);
    mats.forEach(function (mat) {
      if (mat) mat.color.setHex(palette.material);
    });

    state.palette = key;
    perf.palette = key;
    $$('.palette-btn[data-palette]').forEach(function (btn) {
      var on = btn.getAttribute('data-palette') === key;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    if (!silent && state.ready) {
      showToast('<b>配色已切换</b> · ' + palette.label, 1800);
    }
  }

  function setPalette(name) {
    paintPalette(name, false);
  }

  function cyclePalette() {
    var order = ['real', 'white'];
    var idx = order.indexOf(state.palette);
    setPalette(order[(idx + 1) % order.length]);
  }

  function buildModel(geometry) {
    modelRoot = new THREE.Group();
    scene.add(modelRoot);

    geometry.rotateX(-Math.PI / 2);
    geometry.computeBoundingBox();
    var bb = geometry.boundingBox;
    var cx = (bb.min.x + bb.max.x) / 2;
    var cz = (bb.min.z + bb.max.z) / 2;
    geometry.translate(-cx, -bb.min.y, -cz);
    geometry.scale(SCALE, SCALE, SCALE);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    var box = geometry.boundingBox;
    MODEL_WIDTH = box.max.x - box.min.x;
    MODEL_HEIGHT = box.max.y - box.min.y;
    MODEL_DEPTH = box.max.z - box.min.z;
    perf.triangles = geometry.attributes.position.count / 3;

    buildZoneData(geometry);

    baseMaterial = new THREE.MeshLambertMaterial({
      color: 0xd4dce3,
      vertexColors: true,
      side: THREE.FrontSide
    });
    wireMaterial = new THREE.MeshBasicMaterial({
      color: 0xd4dce3,
      vertexColors: true,
      wireframe: true
    });

    baseMesh = new THREE.Mesh(geometry, baseMaterial);
    // First paint is shadow-free for sub-second startup; the static shadow map
    // is enabled immediately after the first frame, while the loader is visible.
    baseMesh.castShadow = false;
    baseMesh.receiveShadow = true;
    baseMesh.position.y = 0;
    modelRoot.add(baseMesh);

    createExplosionLayers(geometry);
    paintPalette('real', true);
  }

  function makeLayerMaterial(minY, maxY, index) {
    var mat = baseMaterial.clone();
    mat.side = THREE.DoubleSide;
    mat.onBeforeCompile = function (shader) {
      shader.uniforms.uLayerMin = { value: minY };
      shader.uniforms.uLayerMax = { value: maxY };
      shader.vertexShader = 'varying float vLocalY;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vLocalY = position.y;'
      );
      shader.fragmentShader = 'varying float vLocalY;\nuniform float uLayerMin;\nuniform float uLayerMax;\n' + shader.fragmentShader.replace(
        'void main() {',
        'void main() {\n  if ( vLocalY < uLayerMin || vLocalY > uLayerMax ) discard;'
      );
    };
    mat.customProgramCacheKey = function () {
      return 'dsh-layer-' + minY.toFixed(3) + '-' + maxY.toFixed(3);
    };
    return mat;
  }

  function createExplosionLayers(geometry) {
    var layerH = MODEL_HEIGHT / LAYER_COUNT;
    for (var i = 0; i < LAYER_COUNT; i++) {
      var minY = i * layerH - 0.035;
      var maxY = (i + 1) * layerH + 0.035;
      if (i === 0) minY = -0.2;
      if (i === LAYER_COUNT - 1) maxY = MODEL_HEIGHT + 0.2;
      var mat = makeLayerMaterial(minY, maxY, i);
      var mesh = new THREE.Mesh(geometry, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.userData.offset = [
        [0, 0, 0],
        [-5, 5, 2.2],
        [5, 10, -2.1],
        [0, 16, 0]
      ][i];
      modelRoot.add(mesh);
      layerMeshes.push(mesh);
      layerMaterials.push(mat);
    }
  }

  function hotspotHtml(h, i) {
    return '<span class="hs-ping" aria-hidden="true"></span>' +
      '<span class="hs-core">' + h.no + '</span>' +
      '<span class="hs-label">' + h.label + '</span>';
  }

  function buildHotspots() {
    var layer = $('#hotspotLayer');
    HOTSPOTS.forEach(function (h, i) {
      var point = rawToWorld(h.raw);
      h.point = point;
      var el = document.createElement('button');
      el.type = 'button';
      el.className = 'hotspot' + (h.side === 'left' ? ' label-left' : '');
      el.setAttribute('aria-label', '查看讲解：' + h.title);
      el.innerHTML = hotspotHtml(h, i);
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        openDetail(i);
      });
      layer.appendChild(el);
      hotspotEls.push(el);
    });
  }

  function projectHotspots() {
    if (!state.ready) return;
    var w = window.innerWidth;
    var h = window.innerHeight;
    var camPos = camera.position;
    for (var i = 0; i < HOTSPOTS.length; i++) {
      var hd = HOTSPOTS[i];
      var el = hotspotEls[i];
      var p = hd.point.clone();
      var toCam = camPos.clone().sub(p);
      var facing = hd.normal.dot(toCam) > 0.5;
      p.project(camera);
      var x = (p.x * 0.5 + 0.5) * w;
      var y = (-p.y * 0.5 + 0.5) * h;
      var visible = facing && p.z > -1 && p.z < 1 && x > 12 && x < w - 12 && y > 76 && y < h - 74;
      el.style.left = x.toFixed(1) + 'px';
      el.style.top = y.toFixed(1) + 'px';
      el.classList.toggle('is-visible', visible && !state.explode);
      el.classList.toggle('is-offscreen', !visible || state.explode);
    }
  }

  function openDetail(index) {
    var h = HOTSPOTS[index];
    if (!h) return;
    state.activeHotspot = index;
    hotspotEls.forEach(function (el, i) { el.classList.toggle('is-active', i === index); });
    $('#detailImage').src = h.image;
    $('#detailImage').alt = h.alt;
    $('#detailTag').textContent = h.tag;
    $('#detailKicker').textContent = h.kicker;
    $('#detailTitle').textContent = h.title;
    $('#detailText').textContent = h.text;
    $('#detailCount').textContent = h.no + ' / ' + String(HOTSPOTS.length).padStart(2, '0');
    detailPanel.classList.add('is-open');
    detailPanel.setAttribute('aria-hidden', 'false');
    detailScrim.classList.add('is-open');
    setTimeout(function () {
      detailPanel.setAttribute('tabindex', '-1');
      detailPanel.focus({ preventScroll: true });
    }, 80);
  }

  function closeDetail() {
    state.activeHotspot = -1;
    hotspotEls.forEach(function (el) { el.classList.remove('is-active'); });
    detailPanel.classList.remove('is-open');
    detailPanel.setAttribute('aria-hidden', 'true');
    detailScrim.classList.remove('is-open');
  }

  function viewDistance(def) {
    var halfFov = camera.fov * Math.PI / 360;
    var narrow = camera.aspect < 0.85 ? 0.86 : 1;
    var dV = (def.fitH * narrow / 2) / Math.tan(halfFov);
    var dH = (def.fitW * narrow / 2) / (Math.tan(halfFov) * Math.max(0.2, camera.aspect));
    return Math.max(dV, dH, def.min || 0) * 1.045;
  }

  function targetCamera(def) {
    var target = new THREE.Vector3(def.target[0], def.target[1], def.target[2]);
    var dir = new THREE.Vector3(def.dir[0], def.dir[1], def.dir[2]).normalize();
    var dist = viewDistance(def);
    var pos = target.clone().add(dir.multiplyScalar(dist));
    return { pos: pos, target: target };
  }

  function setView(name, instant) {
    var def = VIEWS[name];
    if (!def) return;
    closeDetail();
    if (state.cruise) setCruise(false);
    clearViewActive();
    var btn = $('.view-btn[data-view="' + name + '"]');
    if (btn) btn.classList.add('is-active');
    state.view = name;
    var cam = targetCamera(def);
    if (instant || !state.ready) {
      camera.position.copy(cam.pos);
      controls.target.copy(cam.target);
      controls.update();
      return;
    }
    state.cameraTween = {
      start: clockNow(),
      dur: 880,
      fromPos: camera.position.clone(),
      toPos: cam.pos,
      fromTarget: controls.target.clone(),
      toTarget: cam.target
    };
    controls.enabled = false;
  }

  function clearViewActive() {
    $$('.view-btn').forEach(function (b) { b.classList.remove('is-active'); });
  }

  function updateCameraTween(now) {
    var tw = state.cameraTween;
    if (!tw) return;
    var t = Math.min(1, (now - tw.start) / tw.dur);
    var e = easeInOutCubic(t);
    camera.position.lerpVectors(tw.fromPos, tw.toPos, e);
    controls.target.lerpVectors(tw.fromTarget, tw.toTarget, e);
    if (t >= 1) {
      state.cameraTween = null;
      controls.enabled = true;
      controls.update();
    }
  }

  function cancelTween() {
    if (state.cameraTween) {
      state.cameraTween = null;
      controls.enabled = true;
    }
  }

  function setCruise(on) {
    state.cruise = !!on;
    controls.autoRotate = state.cruise;
    var btn = $('#cruiseBtn');
    btn.classList.toggle('is-active', state.cruise);
    btn.setAttribute('aria-pressed', String(state.cruise));
    if (state.cruise) {
      clearViewActive();
      showToast('<b>自动巡航已开启</b> · 拖动模型可随时接管', 2200);
    }
  }

  function setDisplayMode(mode) {
    state.mode = mode === 'wire' ? 'wire' : 'solid';
    var wire = state.mode === 'wire';
    if (baseMesh && wireMaterial) baseMesh.material = wire ? wireMaterial : baseMaterial;
    layerMaterials.forEach(function (m) { m.wireframe = wire; });
    $$('.seg-btn').forEach(function (btn) {
      var active = btn.getAttribute('data-mode') === state.mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    applyRenderResolution();
  }

  function setExplode(on) {
    state.explode = !!on;
    var btn = $('#explodeBtn');
    btn.classList.toggle('is-active', state.explode);
    btn.setAttribute('aria-pressed', String(state.explode));
    document.body.classList.toggle('is-exploded', state.explode);
    explodeNote.classList.toggle('is-visible', state.explode);
    if (state.explode) {
      closeDetail();
      layerMeshes.forEach(function (m) { m.visible = true; });
      baseMesh.visible = false;
      showToast('<b>分件爆炸</b> · 按高度分层平移，属视觉示意', 2600);
    }
    applyRenderResolution();
  }

  function updateExplosion(dt) {
    var target = state.explode ? 1 : 0;
    var speed = 4.8;
    state.explodeT += (target - state.explodeT) * Math.min(1, dt * speed);
    if (Math.abs(target - state.explodeT) < 0.0015) state.explodeT = target;
    var t = easeOutCubic(state.explodeT);
    for (var i = 0; i < layerMeshes.length; i++) {
      var off = layerMeshes[i].userData.offset;
      layerMeshes[i].position.set(off[0] * t, off[1] * t, off[2] * t);
    }
    if (state.explodeT < 0.004 && !state.explode) {
      layerMeshes.forEach(function (m) { m.visible = false; });
      baseMesh.visible = true;
    } else {
      baseMesh.visible = false;
      layerMeshes.forEach(function (m) { m.visible = true; });
    }
  }

  function openModal(id) {
    var modal = document.getElementById(id);
    if (!modal) return;
    closeDetail();
    if (state.cruise) setCruise(false);
    if (toastEl) toastEl.classList.remove('is-visible');
    state.lastFocus = document.activeElement;
    state.modal = id;
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    var closeBtn = $('.modal-close', modal);
    if (closeBtn) setTimeout(function () { closeBtn.focus(); }, 80);
  }

  function closeModal(id) {
    var modal = document.getElementById(id || state.modal);
    if (!modal) return;
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    if (state.modal === id || !id) state.modal = null;
    if (state.lastFocus && state.lastFocus.focus) {
      try { state.lastFocus.focus({ preventScroll: true }); } catch (e) {}
    }
  }

  function closeTopOverlay() {
    if (state.modal) {
      closeModal(state.modal);
      return true;
    }
    if (detailPanel.classList.contains('is-open')) {
      closeDetail();
      return true;
    }
    return false;
  }

  function setCompareImage(src, caption) {
    var img = $('#compareImage');
    if (!img) return;
    img.src = src;
    img.alt = '打印模型与真实建筑同框对比 · ' + caption;
    $('#compareCaption').textContent = caption;
    $$('.cmp-tab').forEach(function (tab) {
      var on = tab.getAttribute('data-compare') === src;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', String(on));
    });
    $$('.cmp-thumb-btn').forEach(function (tab) {
      tab.classList.toggle('is-active', tab.getAttribute('data-compare') === src);
    });
  }

  function getShotBackground() {
    if (shotBackground) return shotBackground;
    var c = document.createElement('canvas');
    c.width = 1024;
    c.height = 640;
    var ctx = c.getContext('2d');
    var base = ctx.createLinearGradient(0, 0, 1024, 640);
    base.addColorStop(0, '#07131d');
    base.addColorStop(0.55, '#050b12');
    base.addColorStop(1, '#04080d');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 1024, 640);
    var teal = ctx.createRadialGradient(770, 160, 0, 770, 160, 430);
    teal.addColorStop(0, 'rgba(40,112,137,.24)');
    teal.addColorStop(1, 'rgba(40,112,137,0)');
    ctx.fillStyle = teal;
    ctx.fillRect(0, 0, 1024, 640);
    var warm = ctx.createRadialGradient(220, 540, 0, 220, 540, 380);
    warm.addColorStop(0, 'rgba(112,83,41,.18)');
    warm.addColorStop(1, 'rgba(112,83,41,0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, 1024, 640);
    shotBackground = new THREE.CanvasTexture(c);
    shotBackground.encoding = THREE.sRGBEncoding;
    return shotBackground;
  }

  function takeScreenshot() {
    if (!renderer || !scene || !camera) return;
    var d = new Date();
    var pad = function (n) { return String(n).padStart(2, '0'); };
    var stamp = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '_' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
    var name = '日新智造_南开津南图书馆_' + stamp + '.png';
    var oldRatio = renderer.getPixelRatio();
    var oldBg = scene.background;
    var w = window.innerWidth;
    var h = window.innerHeight;
    var shotRatio = Math.max(0.5, Math.min(window.devicePixelRatio || 1, 1.6, Math.sqrt(3200000 / Math.max(1, w * h))));
    var dataUrl;
    try {
      scene.background = getShotBackground();
      renderer.setPixelRatio(shotRatio);
      renderer.setSize(w, h, false);
      renderer.render(scene, camera);
      dataUrl = canvas.toDataURL('image/png');
    } catch (err) {
      showToast('截图失败：' + err.message);
    } finally {
      scene.background = oldBg;
      renderer.setPixelRatio(oldRatio);
      renderer.setSize(w, h, false);
      renderer.render(scene, camera);
    }
    if (!dataUrl) return;
    try {
      var a = document.createElement('a');
      a.href = dataUrl;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast('<b>截图已下载</b> · ' + name, 3200);
    } catch (err) {
      showToast('截图失败：' + err.message);
    }
  }

  function effectivePixelRatio(w, h) {
    var base = renderPixelRatio(w, h);
    var scale = 1;
    if (state.mode === 'wire') scale *= 0.78;
    if (state.explode) scale *= 0.66;
    return Math.max(0.48, base * scale);
  }

  function applyRenderResolution() {
    if (!renderer) return;
    var w = window.innerWidth;
    var h = Math.max(1, window.innerHeight);
    var dpr = effectivePixelRatio(w, h);
    perf.dpr = +dpr.toFixed(3);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
  }

  function onResize() {
    if (!renderer || !camera) return;
    var w = window.innerWidth;
    var h = Math.max(1, window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    applyRenderResolution();
    var wasMobile = state.isMobile;
    state.isMobile = w < 900;
    if (state.ready && wasMobile !== state.isMobile) {
      clearTimeout(state.resizeTimer);
      state.resizeTimer = setTimeout(function () {
        if (!state.ready) return;
        setView(state.isMobile ? 'aerial' : state.view, true);
      }, 220);
    }
  }

  function bindUI() {
    $$('.view-btn').forEach(function (btn) {
      btn.addEventListener('click', function () { setView(btn.getAttribute('data-view')); });
    });
    $$('.seg-btn').forEach(function (btn) {
      btn.addEventListener('click', function () { setDisplayMode(btn.getAttribute('data-mode')); });
    });
    $$('.palette-btn[data-palette]').forEach(function (btn) {
      btn.addEventListener('click', function () { setPalette(btn.getAttribute('data-palette')); });
    });
    $('#cruiseBtn').addEventListener('click', function () {
      cancelTween();
      setCruise(!state.cruise);
    });
    $('#explodeBtn').addEventListener('click', function () {
      setExplode(!state.explode);
    });
    $('#shotBtn').addEventListener('click', takeScreenshot);
    $('#panelClose').addEventListener('click', closeDetail);
    detailScrim.addEventListener('click', closeDetail);
    $('#compareOpen').addEventListener('click', function () { openModal('compareModal'); });
    $('#processBtn').addEventListener('click', function () { openModal('processModal'); });
    $('#sampleOpen').addEventListener('click', function () { openModal('samplingModal'); });
    $$('[data-close]').forEach(function (el) {
      el.addEventListener('click', function () {
        var id = el.getAttribute('data-close');
        closeModal(id);
      });
    });
    $$('.cmp-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        setCompareImage(tab.getAttribute('data-compare'), tab.getAttribute('data-caption'));
      });
    });
    $$('.cmp-thumb-btn').forEach(function (tab) {
      tab.addEventListener('click', function () {
        setCompareImage(tab.getAttribute('data-compare'), tab.getAttribute('data-caption'));
      });
    });
    canvas.addEventListener('dblclick', function () { setView('front'); });
    canvas.addEventListener('pointerdown', function () {
      if (state.cameraTween) cancelTween();
    });
    controls.addEventListener('start', function () {
      if (state.cameraTween) cancelTween();
      if (state.cruise) setCruise(false);
      clearViewActive();
    });

    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', function () {
      setTimeout(onResize, 160);
    });

    document.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var key = e.key;
      if (key === 'Escape') {
        closeTopOverlay();
        return;
      }
      if (state.modal) return;
      var viewMap = { '1': 'front', '2': 'side', '3': 'aerial', '4': 'badge', '5': 'roof' };
      if (viewMap[key]) {
        setView(viewMap[key]);
        return;
      }
      if (key === 'w' || key === 'W') {
        setDisplayMode(state.mode === 'wire' ? 'solid' : 'wire');
      } else if (key === 'e' || key === 'E') {
        setExplode(!state.explode);
      } else if (key === 'c' || key === 'C') {
        cyclePalette();
      } else if (key === 's' || key === 'S') {
        takeScreenshot();
      } else if (key === 'r' || key === 'R') {
        setView('front');
      }
    });

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) {
        state.fpsStart = clockNow();
        state.fpsFrames = 0;
        state.fpsLast = state.fpsStart;
      }
    });

    var touchHint = $('.hint-bar');
    if (touchHint && window.matchMedia && window.matchMedia('(max-width:900px)').matches) {
      touchHint.innerHTML = '<span>单指旋转</span><i>·</i><span>双指缩放 / 平移</span><i>·</i><span>点击热点讲解</span>';
    }
  }

  function animate(now) {
    requestAnimationFrame(animate);
    if (!state.ready) return;
    var dt = 1 / 60;
    if (state.lastFrame) dt = Math.min(0.05, (now - state.lastFrame) / 1000);
    state.lastFrame = now;

    if (state.cameraTween) updateCameraTween(now);
    updateExplosion(dt);
    controls.update();
    if (dust) dust.rotation.y += dt * 0.006;
    projectHotspots();
    renderer.render(scene, camera);

    state.fpsFrames++;
    perf.frames++;
    if (now - state.fpsLast >= 1000) {
      var fps = Math.round(state.fpsFrames * 1000 / (now - state.fpsLast));
      perf.lastFps = fps;
      if (fpsValue) {
        fpsValue.textContent = String(fps);
        fpsValue.style.color = fps >= 30 ? 'var(--accent)' : 'var(--danger)';
      }
      if (state.fpsStart) perf.avgFps = +(perf.frames / ((now - state.fpsStart) / 1000)).toFixed(1);
      state.fpsFrames = 0;
      state.fpsLast = now;
    }
  }

  function boot() {
    if (!window.THREE) {
      failBoot('Three.js 本地库未载入');
      return;
    }
    if (!THREE.OrbitControls) {
      failBoot('OrbitControls 本地库未载入');
      return;
    }
    if (!THREE.STLLoader) {
      failBoot('STLLoader 本地库未载入');
      return;
    }
    if (!BASE64) {
      failBoot('离线模型数据缺失');
      return;
    }

    setProgress(8, '装载离线三维引擎');
    wait(15).then(function () {
      addWorld();
      perf.phases.worldMs = +(clockNow() - perf.bootStart).toFixed(1);
      setProgress(26, '解码 4.4 MB 模型数据');
    }).then(function () {
      var buffer = base64ToArrayBuffer(BASE64);
      try { delete window.MODEL_STL_BASE64; } catch (e) {}
      perf.modelBytes = buffer.byteLength;
      perf.phases.decodeMs = +(clockNow() - perf.bootStart).toFixed(1);
      setProgress(48, '解析 89,313 个三角面');
      var geometry = new THREE.STLLoader().parse(buffer);
      if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
      perf.phases.parseMs = +(clockNow() - perf.bootStart).toFixed(1);
      setProgress(68, '自动划分 6 个几何分区');
      buildModel(geometry);
      perf.phases.modelMs = +(clockNow() - perf.bootStart).toFixed(1);
      setProgress(78, '写入分区顶点色');
      return geometry;
    }).then(function () {
      setProgress(82, '布置灯光、比例尺与讲解热点');
      buildHotspots();
      setView(window.innerWidth < 900 && window.innerHeight > window.innerWidth ? 'aerial' : 'front', true);
      setDisplayMode('solid');
      setExplode(false);
      perf.phases.sceneMs = +(clockNow() - perf.bootStart).toFixed(1);
      setProgress(94, '校准镜头 · 准备开展');
    }).then(function () {
      renderer.render(scene, camera);
      perf.firstRenderMs = +(clockNow() - perf.bootStart).toFixed(1);
      perf.firstRenderAbsMs = +clockNow().toFixed(1);
      baseMesh.castShadow = true;
      renderer.shadowMap.needsUpdate = true;
      setProgress(100, '展厅已就绪');
      state.ready = true;
      document.body.classList.add('is-ready');
      bindUI();
      window.__DSH_READY__ = true;
      state.fpsStart = clockNow();
      state.fpsFrames = 0;
      state.fpsLast = state.fpsStart;
      state.lastFrame = 0;
      requestAnimationFrame(animate);
      return wait(360);
    }).then(function () {
      loader.classList.add('is-hidden');
      perf.readyMs = +(clockNow() - perf.bootStart).toFixed(1);
      perf.readyAbsMs = +clockNow().toFixed(1);
      document.documentElement.setAttribute('data-ready', '1');
    }).catch(function (err) {
      failBoot(err && err.message ? err.message : '未知错误');
    });
  }

  window.__EXHIBIT__ = {
    setView: function (name) { setView(name); },
    setMode: setDisplayMode,
    setPalette: setPalette,
    cyclePalette: cyclePalette,
    setCruise: setCruise,
    setExplode: setExplode,
    openHotspot: openDetail,
    openCompare: function () { openModal('compareModal'); },
    openProcess: function () { openModal('processModal'); },
    screenshot: takeScreenshot,
    getCamera: function () {
      return {
        position: camera.position.toArray().map(function (v) { return +v.toFixed(2); }),
        target: controls.target.toArray().map(function (v) { return +v.toFixed(2); }),
        distance: +camera.position.distanceTo(controls.target).toFixed(2),
        autoRotate: controls.autoRotate
      };
    },
    getState: function () {
      return {
        ready: state.ready,
        view: state.view,
        mode: state.mode,
        palette: state.palette,
        cruise: state.cruise,
        explode: state.explode,
        activeHotspot: state.activeHotspot,
        hotspots: HOTSPOTS.length,
        dims: { width: +MODEL_WIDTH.toFixed(2), height: +MODEL_HEIGHT.toFixed(2), depth: +MODEL_DEPTH.toFixed(2) }
      };
    },
    getZones: function () {
      return zoneInfo ? { stats: zoneInfo.stats, thresholds: zoneInfo.thresholds, fallback: perf.zoneFallback } : null;
    },
    perf: perf
  };

  boot();
})();
