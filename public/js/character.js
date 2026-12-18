// Personagem original do Tombo Royale: "Gominho", uma bolinha de goma com antena.
import * as THREE from 'three';

const geo = {
  body: gumdropGeometry(),
  belly: bellyGeometry(),
  ball: new THREE.SphereGeometry(1, 16, 12),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 14),
  cone: new THREE.ConeGeometry(1, 1, 16),
  torus: new THREE.TorusGeometry(1, 0.18, 8, 20),
};
// Corpo de "goma": um pouco mais largo embaixo e com a base achatada, como uma bala de goma.
function gumdrop(g, r = 0.55) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.08 * (-y / r);
    x *= k; z *= k;
    if (y < -0.45 * r / 0.55) y = -0.45 * r / 0.55 + (y + 0.45 * r / 0.55) * 0.5;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}
function gumdropGeometry() { return gumdrop(new THREE.SphereGeometry(0.55, 32, 24)); }
// Barriga: um pedaço da própria superfície do corpo, levemente por fora dela, então fica
// rente como uma mancha pintada em vez de um volume grudado na frente.
function bellyGeometry() {
  const g = new THREE.SphereGeometry(0.556, 24, 8, 0, Math.PI * 2, 0, 0.4);
  g.rotateX(Math.PI / 2 + 0.78);  // eixo da calota apontando para frente e um pouco para baixo
  return gumdrop(g, 0.556);
}
const matCache = new Map();
// Material brilhante de bala (verniz por cima), usado no corpo e nas mãos.
function gummy(color) {
  const k = 'gummy' + color;
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshPhysicalMaterial({ color, roughness: 0.38, metalness: 0, clearcoat: 0.9, clearcoatRoughness: 0.18, sheen: 0.4, sheenColor: new THREE.Color('#ffffff'), sheenRoughness: 0.5 }));
  return matCache.get(k);
}
function mat(color, opts = {}) {
  const k = color + JSON.stringify(opts);
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.02, ...opts }));
  return matCache.get(k);
}
function mesh(g, m, sx = 1, sy = sx, sz = sx) { const o = new THREE.Mesh(g, m); o.scale.set(sx, sy, sz); o.castShadow = true; return o; }

export const HATS = ['Nenhum', 'Chapéu de festa', 'Cartola', 'Brotinho', 'Laço', 'Auréola', 'Boné', 'Gorro'];
export const EYES = ['Redondos', 'Ciclope', 'Sonolentos'];

export function makeCharacter({ color = '#ff5d8f', color2 = '#4dd4ff', hat = 0, eyes = 0, name = '' } = {}) {
  const root = new THREE.Group();     // posição no mundo (pés)
  const tilt = new THREE.Group();     // inclinação/rolagem
  const body = new THREE.Group();     // squash & stretch
  root.add(tilt); tilt.add(body);
  tilt.position.y = 0.6; body.position.y = 0;
  const main = gummy(color), sec = mat(color2), dark = mat('#2a2238'), white = mat('#ffffff'), shine = mat('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.6 });

  const b = mesh(geo.body, main, 1, 1.08, 0.95); body.add(b);
  const belly = mesh(geo.belly, sec, 1, 1.08, 0.95); belly.castShadow = false; body.add(belly);
  // Olhos
  const face = new THREE.Group(); face.position.set(0, 0.14, 0.46); body.add(face);
  if (eyes === 1) {
    const e = mesh(geo.ball, white, 0.21, 0.21, 0.1); face.add(e);
    const pu = mesh(geo.ball, dark, 0.1, 0.1, 0.06); pu.position.z = 0.08; face.add(pu);
    const hl = mesh(geo.ball, shine, 0.032); hl.position.set(-0.035, 0.035, 0.13); face.add(hl);
    const lid = mesh(geo.ball, main, 0.22, 0.1, 0.11); lid.position.set(0, 0.17, 0.01); face.add(lid);
  } else {
    for (const sx of [-1, 1]) {
      const e = mesh(geo.ball, white, 0.15, 0.17, 0.09); e.position.x = sx * 0.17; face.add(e);
      const pu = mesh(geo.ball, dark, 0.075, 0.085, 0.05); pu.position.set(sx * 0.17, eyes === 2 ? -0.04 : 0.01, 0.07); face.add(pu);
      if (eyes !== 2) { const hl = mesh(geo.ball, shine, 0.024); hl.position.set(sx * 0.17 - 0.025, 0.04, 0.115); face.add(hl); }
      if (eyes === 2) { const lid = mesh(geo.ball, main, 0.16, 0.09, 0.1); lid.position.set(sx * 0.17, 0.08, 0.01); face.add(lid); }
    }
  }
  const mouth = mesh(geo.torus, dark, 0.07, 0.05, 0.05); mouth.position.set(0, -0.1, 0.51); mouth.rotation.z = Math.PI; body.add(mouth);
  for (const sx of [-1, 1]) { const ch = mesh(geo.ball, mat('#ff9fb8'), 0.06, 0.04, 0.02); ch.position.set(sx * 0.3, -0.04, 0.44); body.add(ch); }
  // Antena
  const ant = new THREE.Group(); ant.position.set(0, 0.55, -0.05); body.add(ant);
  const stem = mesh(geo.cyl, dark, 0.025, 0.32, 0.025); stem.position.y = 0.16; ant.add(stem);
  const bob = mesh(geo.ball, sec, 0.08); bob.position.y = 0.34; ant.add(bob);
  // Mãos e pés
  const hands = [-1, 1].map(sx => { const h = mesh(geo.ball, main, 0.12); h.position.set(sx * 0.58, -0.1, 0.05); body.add(h); return h; });
  const feet = [-1, 1].map(sx => { const f = mesh(geo.ball, dark, 0.14, 0.08, 0.2); f.position.set(sx * 0.2, -0.56, 0.04); tilt.add(f); return f; });
  // Chapéu
  const hatG = new THREE.Group(); hatG.position.y = 0.55; body.add(hatG);
  addHat(hatG, hat, color2);
  // Bandeira (modo caça)
  const flag = new THREE.Group(); flag.visible = false; flag.position.set(-0.3, 0.2, -0.45); body.add(flag);
  const pole = mesh(geo.cyl, mat('#d9d9e6'), 0.03, 1.4, 0.03); pole.position.y = 0.5; flag.add(pole);
  const cloth = mesh(new THREE.BoxGeometry(0.6, 0.38, 0.03), mat('#ffd23f', { emissive: '#664400' })); cloth.position.set(-0.3, 1.0, 0); flag.add(cloth);
  // Coroa (vencedor)
  const crown = makeCrown(0.32); crown.visible = false; crown.position.y = 0.72; body.add(crown);

  const label = name ? makeLabel(name) : null;
  if (label) { label.position.y = 2.05; root.add(label); }
  root.userData = { tilt, body, hands, feet, ant, flag, crown, label, phase: Math.random() * 10, spin: 0, emote: null, emoteT: 0 };
  return root;
}

function addHat(g, hat, c2) {
  const m2 = mat(c2), w = mat('#ffffff'), k = mat('#2a2238'), y = mat('#ffd23f', { emissive: '#4a3a00' }), gr = mat('#4fd06b');
  if (hat === 1) { const c = mesh(geo.cone, m2, 0.22, 0.5, 0.22); c.position.y = 0.2; c.rotation.z = 0.15; g.add(c); const p = mesh(geo.ball, w, 0.07); p.position.set(-0.04, 0.47, 0); g.add(p); }
  if (hat === 2) { const br = mesh(geo.cyl, k, 0.36, 0.04, 0.36); g.add(br); const top = mesh(geo.cyl, k, 0.24, 0.4, 0.24); top.position.y = 0.2; g.add(top); const band = mesh(geo.cyl, m2, 0.245, 0.08, 0.245); band.position.y = 0.06; g.add(band); }
  if (hat === 3) { const st = mesh(geo.cyl, gr, 0.03, 0.2, 0.03); st.position.y = 0.08; g.add(st); for (const s of [-1, 1]) { const l = mesh(geo.ball, gr, 0.14, 0.05, 0.08); l.position.set(s * 0.12, 0.2, 0); l.rotation.z = s * 0.4; g.add(l); } }
  if (hat === 4) { for (const s of [-1, 1]) { const l = mesh(geo.cone, m2, 0.12, 0.22, 0.1); l.rotation.z = s * Math.PI / 2; l.position.set(s * 0.13, 0.02, 0.15); g.add(l); } const kn = mesh(geo.ball, m2, 0.06); kn.position.set(0, 0.02, 0.15); g.add(kn); g.position.z = 0.05; }
  if (hat === 5) { const h = mesh(geo.torus, y, 0.25, 0.25, 0.25); h.rotation.x = Math.PI / 2; h.position.y = 0.32; g.add(h); }
  if (hat === 6) { const cap = mesh(geo.ball, m2, 0.42, 0.22, 0.42); cap.position.y = -0.02; g.add(cap); const vis = mesh(geo.cyl, m2, 0.3, 0.03, 0.22); vis.position.set(0, -0.05, 0.36); g.add(vis); }
  if (hat === 7) { const b = mesh(geo.ball, m2, 0.46, 0.3, 0.46); b.position.y = -0.04; g.add(b); const pom = mesh(geo.ball, w, 0.1); pom.position.y = 0.27; g.add(pom); }
}

export function makeCrown(s = 1) {
  const g = new THREE.Group();
  const gold = mat('#ffd23f', { metalness: 0.6, roughness: 0.25, emissive: '#5a4300' });
  const band = mesh(new THREE.CylinderGeometry(1, 1, 0.5, 20, 1, true), gold); band.material.side = THREE.DoubleSide; g.add(band);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const sp = mesh(geo.cone, gold, 0.22, 0.6, 0.22); sp.position.set(Math.cos(a) * 0.9, 0.5, Math.sin(a) * 0.9); g.add(sp);
    const gem = mesh(geo.ball, mat(['#ff4d6d', '#4dd4ff', '#7ee081'][i % 3], { emissive: '#330011' }), 0.12); gem.position.set(Math.cos(a) * 1.0, 0, Math.sin(a) * 1.0); g.add(gem);
  }
  g.scale.setScalar(s);
  return g;
}

export function makeLabel(text, color = '#ffffff') {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const x = c.getContext('2d');
  x.font = 'bold 34px "Baloo 2", "Trebuchet MS", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 7; x.strokeStyle = 'rgba(30,20,50,0.85)'; x.strokeText(text, 128, 34);
  x.fillStyle = color; x.fillText(text, 128, 34);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(2.2, 0.55, 1); s.renderOrder = 10;
  return s;
}

// anim: 0 chão, 1 ar, 2 mergulho, 3 tombo, 4 agarrando. speed: velocidade horizontal.
export function animate(ch, anim, speed, dt, vy = 0) {
  const u = ch.userData; u.phase += dt * (4 + speed * 1.6);
  const { tilt, body, hands, feet, ant } = u;
  let pitch = 0, roll = 0, sy = 1, bob = 0;
  if (anim === 3) { u.spin += dt * 12; tilt.rotation.set(u.spin, 0, Math.sin(u.spin * 0.7) * 0.8); body.scale.set(1, 1, 1); return; }
  u.spin = 0;
  if (u.emote && u.emoteT > 0 && anim === 0 && speed < 1) {
    u.emoteT -= dt;
    const e = u.emote, k = performance.now() / 1000;
    tilt.rotation.set(0, e === 2 ? k * 8 : 0, e === 3 ? Math.sin(k * 10) * 0.25 : 0);
    body.position.y = e === 1 || e === 2 ? Math.abs(Math.sin(k * 8)) * 0.35 : 0;
    hands[1].position.y = e === 0 ? 0.35 + Math.sin(k * 14) * 0.1 : -0.1;
    hands[0].position.y = e === 3 ? 0.3 : -0.1;
    body.scale.set(1, 1, 1);
    return;
  }
  if (anim === 2) { pitch = 1.35; sy = 1; }
  else if (anim === 1) { sy = vy > 0 ? 1.12 : 0.97; pitch = 0.1; }
  else if (anim === 4) { pitch = 0.25; }
  else if (anim === 5) { pitch = 0.45; }
  else if (speed > 0.5) { bob = Math.abs(Math.sin(u.phase)) * 0.12; pitch = Math.min(0.25, speed * 0.03); roll = Math.sin(u.phase) * 0.08; sy = 1 + Math.sin(u.phase * 2) * 0.04; }
  else { sy = 1 + Math.sin(u.phase * 0.6) * 0.025; }
  tilt.rotation.x += (pitch - tilt.rotation.x) * Math.min(1, dt * 14);
  tilt.rotation.z += (roll - tilt.rotation.z) * Math.min(1, dt * 10);
  tilt.rotation.y = 0;
  body.position.y = bob;
  body.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
  const walk = anim === 0 && speed > 0.5;
  feet[0].position.z = 0.04 + (walk ? Math.sin(u.phase) * 0.2 : 0);
  feet[1].position.z = 0.04 - (walk ? Math.sin(u.phase) * 0.2 : 0);
  feet[0].position.y = -0.56 + (walk ? Math.max(0, Math.sin(u.phase)) * 0.1 : 0);
  feet[1].position.y = -0.56 + (walk ? Math.max(0, -Math.sin(u.phase)) * 0.1 : 0);
  const grab = anim === 4 || anim === 5;
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1;
    hands[i].position.set(s * (grab ? 0.28 : 0.58), grab ? 0.05 : -0.1 + (anim === 1 ? 0.35 : walk ? Math.sin(u.phase + i * Math.PI) * 0.06 : 0), grab ? (anim === 5 ? 1.0 : 0.85) : 0.05 + (walk ? -Math.sin(u.phase + i * Math.PI) * 0.15 : 0));
  }
  ant.rotation.x = -pitch * 0.8 + Math.sin(u.phase * 1.3) * 0.15;
  ant.rotation.z = Math.sin(u.phase * 0.9) * 0.12;
}
