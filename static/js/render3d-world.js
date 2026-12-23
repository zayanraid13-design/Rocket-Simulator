// 3D scene world: Earth spheroid, 15-degree graticule, stars, pad marker, trail line and renderer lifecycle.
import * as THREE from './vendor/three/three.module.min.js';
import { eciToThree, OMEGA_E } from './render3d-math.js';

export const R_E_KM = 6378.137;
const MAX_TRAIL = 2048;
const DEG = Math.PI / 180;

function makeColor(tokens, key, fallbackKey) {
  const raw = tokens[key] || tokens[fallbackKey] || tokens.ink || tokens.bg;
  return new THREE.Color(raw || '');
}

function buildGraticule(R) {
  const pos = [];
  const r = R * 1.0015;
  const push = (latDeg, lonDeg) => {
    const lat = latDeg * DEG;
    const lon = lonDeg * DEG;
    const x = r * Math.cos(lat) * Math.cos(lon);
    const y = r * Math.cos(lat) * Math.sin(lon);
    const z = r * Math.sin(lat);
    pos.push(x, z, -y);
  };
  const lonSeg = 48;
  for (let lat = -75; lat <= 75; lat += 15) {
    for (let i = 0; i < lonSeg; i += 1) {
      push(lat, (i / lonSeg) * 360);
      push(lat, ((i + 1) / lonSeg) * 360);
    }
  }
  const latSeg = 32;
  for (let lon = 0; lon < 360; lon += 15) {
    for (let i = 0; i < latSeg; i += 1) {
      push(-90 + (i / latSeg) * 180, lon);
      push(-90 + ((i + 1) / latSeg) * 180, lon);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return geo;
}

function buildStars() {
  const count = 800;
  const pos = new Float32Array(count * 3);
  let seed = 0x52534B31;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const radius = 120000;
  for (let i = 0; i < count; i += 1) {
    const z = rnd() * 2 - 1;
    const a = rnd() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - z * z));
    pos[i * 3] = radius * s * Math.cos(a);
    pos[i * 3 + 1] = radius * z;
    pos[i * 3 + 2] = radius * s * Math.sin(a);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return geo;
}

export function createWorld(container, tokens) {
  const doc = container.ownerDocument || document;
  const root = doc.createElement('div');
  root.className = 'rs-3d';
  const canvas = doc.createElement('canvas');
  canvas.className = 'rs-canvas-3d';
  canvas.setAttribute('aria-hidden', 'true');
  const hud = doc.createElement('div');
  hud.className = 'rs-3d-hud';
  hud.setAttribute('aria-hidden', 'true');
  hud.textContent = 'ALT -  T -';
  root.appendChild(canvas);
  root.appendChild(hud);
  container.appendChild(root);
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, alpha: false, logarithmicDepthBuffer: true, powerPreference: 'high-performance',
    });
  } catch (err) {
    root.remove();
    throw err;
  }
  const scene = new THREE.Scene();
  scene.background = makeColor(tokens, 'bg', 'surface');
  const camera = new THREE.PerspectiveCamera(50, 1, 0.0004, 320000);
  camera.position.set(0.09, R_E_KM + 0.05, 0.12);
  camera.lookAt(0, R_E_KM, 0);

  const hemi = new THREE.HemisphereLight(makeColor(tokens, 'ink', 'muted'), makeColor(tokens, 'bg', 'surface'), 1.15);
  const sun = new THREE.DirectionalLight(makeColor(tokens, 'ink', 'muted'), 1.9);
  sun.position.set(1, 1.4, 0.8);
  scene.add(hemi, sun);

  const earthMat = new THREE.MeshLambertMaterial({ color: makeColor(tokens, 'earth', 'surface') });
  const earthGroup = new THREE.Group();
  const earth = new THREE.Mesh(new THREE.SphereGeometry(R_E_KM, 64, 32), earthMat);
  earth.scale.set(1, 0.996647, 1);
  earthGroup.add(earth);
  const gratMat = new THREE.LineBasicMaterial({ color: makeColor(tokens, 'earthLine', 'borderStrong'), transparent: true, opacity: 0.55 });
  const graticule = new THREE.LineSegments(buildGraticule(R_E_KM), gratMat);
  earthGroup.add(graticule);
  scene.add(earthGroup);

  const starMat = new THREE.PointsMaterial({ color: makeColor(tokens, 'star', 'faint'), size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.85, depthWrite: false });
  const stars = new THREE.Points(buildStars(), starMat);
  scene.add(stars);

  const pad = new THREE.Group();
  const padMat = new THREE.MeshBasicMaterial({ color: makeColor(tokens, 'ink', 'vehicle'), side: THREE.DoubleSide });
  const plate = new THREE.Mesh(new THREE.CircleGeometry(0.022, 24), padMat);
  plate.rotation.x = -Math.PI / 2;
  pad.add(plate);
  const padLineMat = new THREE.LineBasicMaterial({ color: makeColor(tokens, 'borderStrong', 'muted') });
  const cross = new THREE.BufferGeometry();
  cross.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.03, 0, 0, 0.03, 0, 0, 0, 0, -0.03, 0, 0, 0.03, 0, 0, 0, 0, 0.03, 0,
  ], 3));
  pad.add(new THREE.LineSegments(cross, padLineMat));
  pad.visible = false;
  scene.add(pad);

  const trailPos = new Float32Array(MAX_TRAIL * 3);
  const trailGeo = new THREE.BufferGeometry();
  const trailAttr = new THREE.BufferAttribute(trailPos, 3);
  trailAttr.setUsage(THREE.DynamicDrawUsage);
  trailGeo.setAttribute('position', trailAttr);
  trailGeo.setDrawRange(0, 0);
  const trailMat = new THREE.LineBasicMaterial({ color: makeColor(tokens, 'info', 'accent'), transparent: true, opacity: 0.8 });
  const trailLine = new THREE.Line(trailGeo, trailMat);
  trailLine.frustumCulled = false;
  scene.add(trailLine);

  let padSet = false;
  let lastT = -1;
  const tmp = [0, 0, 0];
  let trailCount = -1;

  function applyTheme(next) {
    const t = next || tokens;
    scene.background.copy(makeColor(t, 'bg', 'surface'));
    hemi.color.copy(makeColor(t, 'ink', 'muted'));
    hemi.groundColor.copy(makeColor(t, 'bg', 'surface'));
    sun.color.copy(makeColor(t, 'ink', 'muted'));
    earthMat.color.copy(makeColor(t, 'earth', 'surface'));
    gratMat.color.copy(makeColor(t, 'earthLine', 'borderStrong'));
    starMat.color.copy(makeColor(t, 'star', 'faint'));
    padMat.color.copy(makeColor(t, 'ink', 'vehicle'));
    padLineMat.color.copy(makeColor(t, 'borderStrong', 'muted'));
    trailMat.color.copy(makeColor(t, 'info', 'accent'));
  }

  function updatePad(px, py, pz, t) {
    if (t < lastT - 1e-6) padSet = false;
    lastT = t;
    if (padSet) return;
    padSet = true;
    pad.position.set(px, py, pz);
    const up = new THREE.Vector3(px, py, pz).normalize();
    pad.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
    pad.visible = true;
  }

  function updateTrail(trail) {
    const pts = trail && Array.isArray(trail.points) ? trail.points : null;
    if (!pts) {
      if (trailCount !== 0) {
        trailCount = 0;
        trailGeo.setDrawRange(0, 0);
      }
      return;
    }
    const n = Math.min(pts.length, MAX_TRAIL);
    for (let i = 0; i < n; i += 1) {
      const p = pts[i];
      if (!p) continue;
      eciToThree(p[0], p[1], p[2], tmp);
      trailPos[i * 3] = tmp[0];
      trailPos[i * 3 + 1] = tmp[1];
      trailPos[i * 3 + 2] = tmp[2];
    }
    trailAttr.needsUpdate = true;
    trailGeo.setDrawRange(0, n);
    trailCount = n;
  }

  function resize(width, height, dpr) {
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
  }

  function dispose() {
    scene.traverse((obj) => {
      if (obj.geometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
      if (obj.material) {
        const list = Array.isArray(obj.material) ? obj.material : [obj.material];
        list.forEach((m) => { if (m && typeof m.dispose === 'function') m.dispose(); });
      }
    });
    try { renderer.dispose(); } catch (err) { /* context already gone */ }
    try { renderer.forceContextLoss(); } catch (err) { /* context already gone */ }
    root.remove();
  }

  return {
    scene, camera, canvas, root, renderer, applyTheme, updatePad, updateTrail, resize, dispose,
    updateScene(t, trail) {
      const theta = OMEGA_E * (Number.isFinite(t) ? t : 0);
      earthGroup.rotation.y = theta;
      stars.rotation.y = theta;
      updateTrail(trail);
    },
    render() { renderer.render(scene, camera); },
    setHud(text) { if (hud.textContent !== text) hud.textContent = text; },
  };
}
