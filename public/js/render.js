// Cena, céu, gosma e construção visual dos mapas.
import * as THREE from 'three';
import { makeCrown } from './character.js';
import { TILE_DELAY, gooRise } from '../shared/physics.js';

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 600);
  const hemi = new THREE.HemisphereLight('#ffffff', '#8a6fb0', 1.4); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff4e0', 2.2);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = -40; sc.right = 40; sc.top = 40; sc.bottom = -40; sc.near = 1; sc.far = 160;
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);
  const resize = () => {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize); resize();
  return { renderer, scene, camera, sun, hemi };
}

function skyDome(top, bottom) {
  const g = new THREE.SphereGeometry(400, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(top) }, bottom: { value: new THREE.Color(bottom) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(normalize(vP).y*0.8+0.35,0.0,1.0); gl_FragColor = vec4(mix(bottom, top, h),1.0); }',
  });
  return new THREE.Mesh(g, m);
}

function stripeTex(c1, c2, n = 4, diag = true) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = c1; x.fillRect(0, 0, 128, 128);
  x.fillStyle = c2;
  const w = 128 / n / 2;
  for (let i = -n * 2; i < n * 2; i++) {
    x.beginPath();
    if (diag) { x.moveTo(i * w * 2, 0); x.lineTo(i * w * 2 + w, 0); x.lineTo(i * w * 2 + w + 128, 128); x.lineTo(i * w * 2 + 128, 128); }
    else { x.rect(0, i * w * 2, 128, w); }
    x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function dotsTex(c1, c2) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = c1; x.fillRect(0, 0, 128, 128); x.fillStyle = c2;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.beginPath(); x.arc(16 + i * 32 + (j % 2) * 16, 16 + j * 32, 7, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function checkerTex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const x = c.getContext('2d');
  for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#222' : '#fff'; x.fillRect(i * 16, j * 16, 16, 16); }
  x.fillStyle = '#ff4fa3'; x.fillRect(40, 8, 176, 48);
  x.font = 'bold 34px sans-serif'; x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('CHEGADA', 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const shade = (hex, k) => { const c = new THREE.Color(hex); c.offsetHSL(0, 0, k); return '#' + c.getHexString(); };

export class MapView {
  constructor(scene, map) {
    this.scene = scene; this.map = map;
    this.group = new THREE.Group(); scene.add(this.group);
    this.dyn = []; this.tiles = []; this.belts = []; this.crowns = [];
    const T = map.theme;
    scene.fog = new THREE.Fog(T.sky[1], 70, 260);
    this.group.add(skyDome(T.sky[0], T.sky[1]));
    // Gosma
    const gooY = map.killY + 4;
    const gooTex = dotsTex(T.goo, shade(T.goo, 0.08));
    gooTex.repeat.set(60, 60);
    this.goo = new THREE.Mesh(new THREE.PlaneGeometry(800, 800, 1, 1), new THREE.MeshStandardMaterial({ color: '#ffffff', map: gooTex, roughness: 0.25, metalness: 0.1, emissive: T.goo, emissiveIntensity: 0.25 }));
    this.goo.rotation.x = -Math.PI / 2; this.goo.position.y = gooY; this.goo.receiveShadow = true;
    this.gooTex = gooTex;
    this.group.add(this.goo);
    // Ilhas e nuvens decorativas
    const rnd = mulberry(map.objects.length * 31 + 7);
    const cloudM = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.25 });
    const sg = new THREE.SphereGeometry(1, 12, 10);
    for (let i = 0; i < 22; i++) {
      const g = new THREE.Group();
      const a = rnd() * Math.PI * 2, d = 90 + rnd() * 120;
      g.position.set(Math.cos(a) * d, 15 + rnd() * 50, Math.sin(a) * d + 50);
      for (let k = 0; k < 5; k++) { const s = new THREE.Mesh(sg, cloudM); s.scale.setScalar(4 + rnd() * 6); s.position.set((k - 2) * 5, rnd() * 3, rnd() * 4); g.add(s); }
      this.group.add(g);
    }
    const isl = [T.a, T.b, T.c, T.d, T.e];
    for (let i = 0; i < 14; i++) {
      const a = rnd() * Math.PI * 2, d = 70 + rnd() * 90;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(4 + rnd() * 8, 1 + rnd() * 3, 10 + rnd() * 20, 7), new THREE.MeshStandardMaterial({ color: isl[i % 5], roughness: 0.8, flatShading: true }));
      m.position.set(Math.cos(a) * d, gooY - 2 + rnd() * 6, Math.sin(a) * d + 50);
      this.group.add(m);
    }
    for (const o of map.objects) this.addObject(o);
  }

  addObject(o) {
    if (o.zone) return;
    if (o.deco === 'arch') return this.addArch(o);
    if (o.deco === 'crown') { const c = makeCrown(0.7); c.position.set(...o.p); c.userData.baseY = o.p[1]; this.group.add(c); this.crowns.push(c); return; }
    let g;
    if (o.shape === 'sphere') g = new THREE.SphereGeometry(o.size[0] / 2, 28, 18);
    else if (o.shape === 'cyl') g = new THREE.CylinderGeometry(o.size[0] / 2, o.size[0] / 2, o.size[1], 40);
    else g = roundedBox(o.size[0], o.size[1], o.size[2], o.crumble ? 0.12 : Math.min(0.18, Math.min(...o.size) * 0.2));
    let m;
    const col = o.color || '#cccccc';
    if (o.striped) { const t = stripeTex(col, '#ffffff', 3); t.repeat.set(Math.max(1, o.size[0] / 2), Math.max(1, o.size[2] / 2)); m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }); }
    else if (o.belt) { const t = stripeTex('#3d4260', '#ffd23f', 6, false); t.repeat.set(1, o.size[2] / 4); m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }); this.belts.push({ t, speed: -(o.conveyor[2]) / 4 }); }
    else if (o.pad) { const t = dotsTex(col, '#ffffff'); t.repeat.set(o.size[0] / 3, o.size[2] / 3); m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.4, emissive: col, emissiveIntensity: 0.3 }); }
    else if (o.ballSpin) { const t = stripeTex(col, shade(col, 0.15), 2, false); m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.35 }); }
    else if (o.bumper) { const t = stripeTex(col, '#ffffff', 4, false); m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.4, emissive: col, emissiveIntensity: 0.2 }); }
    else if (o.crumble) m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, transparent: true });
    else if (o.paint) m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 });
    else if (o.deco === 'zonelight') { m = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.8, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }); }
    else if (o.ice) m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.08, metalness: 0.15, emissive: '#bfefff', emissiveIntensity: 0.15 });
    else if (o.deco === 'sign') m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.3, emissive: col, emissiveIntensity: 0.5 });
    else m = new THREE.MeshStandardMaterial({ color: col, roughness: o.deco && o.deco !== 'door' && o.deco !== 'fake' ? 0.6 : 0.55, transparent: o.deco === 'door' || o.deco === 'fake' });
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = !o.crumble || true; mesh.receiveShadow = true;
    mesh.position.set(...o.p); mesh.rotation.set(...o.r);
    if (!o.deco && !o.knock && !o.crumble && !o.ice && o.shape === 'box' && o.size[1] <= 1.01 && o.size[0] > 3) {
      // Borda decorativa em plataformas
      const edge = new THREE.Mesh(roundedBox(o.size[0] + 0.1, 0.25, o.size[2] + 0.1, 0.1), new THREE.MeshStandardMaterial({ color: shade(col, -0.12), roughness: 0.6 }));
      edge.position.y = -0.45; mesh.add(edge);
    }
    this.group.add(mesh);
    o.mesh = mesh;
    if (o.pose) this.dyn.push(o);
    if (o.colorAt) (this.colored ||= []).push(o);
    if (o.deco === 'door' || o.deco === 'fake') (this.fakeDoors ||= []).push(o);
    if (o.crumble) this.tiles.push(o);
  }
  setPaint(id, color) {
    const o = this.map.objects[id];
    if (o && o.mesh) { o.mesh.material.color.set(color); o.mesh.material.emissive?.set(color); if (o.mesh.material.emissiveIntensity !== undefined) o.mesh.material.emissiveIntensity = 0.15; }
  }
  addArch(o) {
    const g = new THREE.Group(); g.position.set(...o.p);
    const w = o.size[0], pm = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 6, 16), new THREE.MeshStandardMaterial({ map: stripeTex('#ff4fa3', '#ffffff', 3, false) }));
      p.position.set(s * (w / 2 - 0.3), 3, 0); p.castShadow = true; g.add(p);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.8, 16, 12), new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#806000', emissiveIntensity: 0.4 }));
      ball.position.set(s * (w / 2 - 0.3), 6.4, 0); g.add(ball);
    }
    const banner = new THREE.Mesh(new THREE.BoxGeometry(w - 1, 1.6, 0.3), [pm, pm, pm, pm, new THREE.MeshStandardMaterial({ map: checkerTex() }), new THREE.MeshStandardMaterial({ map: checkerTex() })]);
    banner.position.y = 5.4; banner.castShadow = true; g.add(banner);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.2), new THREE.MeshStandardMaterial({ map: checkerTex(), polygonOffset: true, polygonOffsetFactor: -2 }));
    line.rotation.x = -Math.PI / 2; line.position.y = 0.02; g.add(line);
    this.group.add(g);
  }

  update(t, dt, tileFall) {
    for (const o of this.dyn) {
      const ps = o.pose(t);
      if (!ps) { o.mesh.visible = false; continue; }
      o.mesh.visible = true;
      o.mesh.position.set(ps.p[0], ps.p[1], ps.p[2]);
      const r = ps.r || [0, 0, 0]; o.mesh.rotation.set(r[0], r[1], r[2]);
    }
    for (const o of this.tiles) {
      const f = tileFall.get(o.id);
      const m = o.mesh;
      if (f === undefined) { m.visible = true; m.position.set(...o.p); m.material.opacity = 1; continue; }
      const k = t - (f - TILE_DELAY);
      if (t < f) {
        m.position.set(o.p[0] + Math.sin(t * 60) * 0.04 * k, o.p[1] - k * 0.05, o.p[2] + Math.cos(t * 55) * 0.04 * k);
        m.material.color.set(o.color).lerp(new THREE.Color('#ffffff'), Math.min(1, k / TILE_DELAY) * 0.6);
      } else {
        const d = t - f;
        if (d > 1.2) { m.visible = false; continue; }
        m.position.set(o.p[0], o.p[1] - d * d * 12, o.p[2]);
        m.material.opacity = 1 - d / 1.2;
      }
    }
    for (const b of this.belts) b.t.offset.y = (b.t.offset.y + b.speed * dt) % 1;
    for (const c of this.crowns) { c.rotation.y += dt * 1.5; c.position.y = c.userData.baseY + Math.sin(t * 2) * 0.25; }
    for (const o of this.colored || []) { const c = o.colorAt(t); if (c !== o.lastCol) { o.lastCol = c; o.mesh.material.color.set(c); if (o.deco === 'sign') o.mesh.material.emissive.set(c); } }
    for (const o of this.fakeDoors || []) {
      if (o.brokenAt == null) continue;
      const d = (performance.now() - o.brokenAt) / 1000;
      if (d > 0.7) { o.mesh.visible = false; continue; }
      if (o.deco === 'fake') { o.mesh.position.y = o.p[1] - d * d * 14; o.mesh.rotation.z = d * 0.8; } else { o.mesh.rotation.x = -d * 2.4; o.mesh.position.y = o.p[1] - d * 2.5; }
      o.mesh.material.opacity = 1 - d / 0.7;
    }
    this.gooTex.offset.x = (t * 0.01) % 1; this.gooTex.offset.y = (t * 0.006) % 1;
    this.goo.position.y = this.map.killY + 4 + gooRise(this.map, t) + Math.sin(t * 0.8) * 0.15;
  }
  // Portas falsas se quebram quando alguém passa por elas.
  touchDoors(points) {
    let hit = false;
    for (const o of this.fakeDoors || []) {
      if (o.brokenAt != null) continue;
      for (const q of points) if (Math.abs(q[0] - o.p[0]) < o.size[0] / 2 + 0.25 && Math.abs(q[2] - o.p[2]) < o.size[2] / 2 + 0.35 && Math.abs(q[1] - o.p[1]) < o.size[1] / 2 + 0.6) { o.brokenAt = performance.now(); hit = true; break; }
    }
    return hit;
  }
  dispose() {
    this.scene.remove(this.group);
    this.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { for (const m of [].concat(o.material)) { if (m.map) m.map.dispose(); m.dispose(); } } });
  }
}

function roundedBox(w, h, d, r) {
  // Caixa com bordas chanfradas simples (visual mais "macio").
  r = Math.min(r, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01);
  if (r <= 0.02) return new THREE.BoxGeometry(w, h, d);
  const shape = new THREE.Shape();
  const x = -w / 2 + r, y = -d / 2 + r, ww = w - 2 * r, dd = d - 2 * r;
  shape.moveTo(x, y - r); shape.lineTo(x + ww, y - r); shape.quadraticCurveTo(x + ww + r, y - r, x + ww + r, y);
  shape.lineTo(x + ww + r, y + dd); shape.quadraticCurveTo(x + ww + r, y + dd + r, x + ww, y + dd + r);
  shape.lineTo(x, y + dd + r); shape.quadraticCurveTo(x - r, y + dd + r, x - r, y + dd);
  shape.lineTo(x - r, y); shape.quadraticCurveTo(x - r, y - r, x, y - r);
  const g = new THREE.ExtrudeGeometry(shape, { depth: h - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: 0, bevelSegments: 2, curveSegments: 3 });
  g.rotateX(-Math.PI / 2); g.translate(0, -(h - 2 * r) / 2, 0);
  // UVs planos (topo) para texturas repetidas
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getZ(i) / d + 0.5);
  g.computeVertexNormals();
  return g;
}

function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
