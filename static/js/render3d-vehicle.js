// Procedural 3D vehicle: stacked stage cylinders, nozzle gimbal, exhaust plume and heating glow.
import * as THREE from './vendor/three/three.module.min.js';
import { SLOT, FLAG, flagOn } from './renderer-contract.js';
import { bodyQuatToThree, eciToThree, finiteNum, clampNum } from './render3d-math.js';

const DEFAULT_STAGES = [
  { lengthM: 47, diameterM: 3.7 },
  { lengthM: 12.6, diameterM: 3.7 },
  { lengthM: 6, diameterM: 3 },
];

function makeColor(tokens, key, fallbackKey) {
  const raw = tokens[key] || tokens[fallbackKey] || tokens.ink || tokens.bg;
  return new THREE.Color(raw || '');
}

export function createVehicle(ctx, tokens) {
  const source = ctx && ctx.vehicle && Array.isArray(ctx.vehicle.stages) ? ctx.vehicle.stages : [];
  const stages = [];
  const limit = Math.max(1, Math.min(3, Number(ctx && ctx.stageCount) || source.length || DEFAULT_STAGES.length));
  for (let i = 0; i < limit; i += 1) {
    const src = source[i] || {};
    stages.push({
      lengthM: Math.max(0.1, finiteNum(src.lengthM, DEFAULT_STAGES[i].lengthM)),
      diameterM: Math.max(0.05, finiteNum(src.diameterM, DEFAULT_STAGES[i].diameterM)),
    });
  }
  const root = new THREE.Group();
  const stack = new THREE.Group();
  root.add(stack);
  const bodyMat = new THREE.MeshLambertMaterial({ color: makeColor(tokens, 'vehicle', 'ink') });
  const bellMat = new THREE.MeshLambertMaterial({ color: makeColor(tokens, 'muted', 'borderStrong') });
  const stageParts = [];
  let yBase = 0;
  for (let i = 0; i < stages.length; i += 1) {
    const s = stages[i];
    const r = s.diameterM * 0.0005;
    const h = Math.max(0.0005, s.lengthM * 0.001);
    const geo = new THREE.CylinderGeometry(r, r, h, 16, 1);
    const mesh = new THREE.Mesh(geo, bodyMat);
    mesh.position.y = yBase + h / 2;
    stack.add(mesh);
    stageParts.push({ mesh, baseM: yBase * 1000, lengthM: s.lengthM, diameterM: s.diameterM });
    if (i === stages.length - 1) {
      const nose = new THREE.Mesh(new THREE.ConeGeometry(r, r * 2.2, 16, 1), bodyMat);
      nose.position.y = yBase + h + r * 1.1;
      stack.add(nose);
    }
    yBase += h;
  }
  const totalLenM = stages.reduce((sum, s) => sum + s.lengthM, 0);
  const maxDiaM = Math.max(...stages.map((s) => s.diameterM));

  const gimbal = new THREE.Group();
  root.add(gimbal);
  const bellH = Math.max(0.001, maxDiaM * 0.0006);
  const bellR = Math.max(0.0004, maxDiaM * 0.00032);
  const bell = new THREE.Mesh(new THREE.ConeGeometry(bellR, bellH, 14, 1, true), bellMat);
  bell.rotation.x = Math.PI;
  bell.position.y = -bellH / 2;
  gimbal.add(bell);

  const plumeMat = new THREE.MeshBasicMaterial({
    color: makeColor(tokens, 'plume', 'accent'), transparent: true, opacity: 0.7,
    depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const plume = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 12, 1, true), plumeMat);
  plume.rotation.x = Math.PI;
  plume.visible = false;
  gimbal.add(plume);

  const heatMat = new THREE.MeshBasicMaterial({
    color: makeColor(tokens, 'heat', 'danger'), transparent: true, opacity: 0,
    depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const heat = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), heatMat);
  heat.visible = false;
  root.add(heat);
  const alertMat = new THREE.MeshBasicMaterial({
    color: makeColor(tokens, 'danger', 'heat'), transparent: true, opacity: 0,
    depthWrite: false, side: THREE.DoubleSide,
  });
  const alertRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 24), alertMat);
  alertRing.rotation.x = -Math.PI / 2;
  alertRing.visible = false;
  root.add(alertRing);

  const pos = [0, 0, 0];
  const quat = [1, 0, 0, 0];
  let activeIndex = 0;

  function setTheme(next) {
    const t = next || tokens;
    bodyMat.color.copy(makeColor(t, 'vehicle', 'ink'));
    bellMat.color.copy(makeColor(t, 'muted', 'borderStrong'));
    plumeMat.color.copy(makeColor(t, 'plume', 'accent'));
    heatMat.color.copy(makeColor(t, 'heat', 'danger'));
    alertMat.color.copy(makeColor(t, 'danger', 'heat'));
  }

  function update(frame, paused) {
    if (!frame || frame.length < 64) {
      root.visible = false;
      return;
    }
    const rx = finiteNum(frame[SLOT.rx]);
    const ry = finiteNum(frame[SLOT.ry]);
    const rz = finiteNum(frame[SLOT.rz]);
    eciToThree(rx, ry, rz, pos);
    root.position.set(pos[0], pos[1], pos[2]);
    const stageIdx = Math.trunc(finiteNum(frame[SLOT.stage], 0));
    activeIndex = clampNum(stageIdx, 0, stages.length);
    if (activeIndex >= stages.length || activeIndex >= 4) {
      root.visible = false;
      return;
    }
    root.visible = true;
    const qw = finiteNum(frame[SLOT.qw], 1);
    const qx = finiteNum(frame[SLOT.qx], 0);
    const qy = finiteNum(frame[SLOT.qy], 0);
    const qz = finiteNum(frame[SLOT.qz], 0);
    quat[0] = qw; quat[1] = qx; quat[2] = qy; quat[3] = qz;
    const tq = bodyQuatToThree(quat);
    root.quaternion.set(tq[1], tq[2], tq[3], tq[0]);

    for (let i = 0; i < stageParts.length; i += 1) {
      stageParts[i].mesh.visible = i >= activeIndex;
    }
    const active = stages[Math.min(activeIndex, stages.length - 1)];
    const xComM = finiteNum(frame[SLOT.x_com], totalLenM * 0.45);
    const baseM = activeIndex > 0 ? stageParts[activeIndex].baseM : 0;
    stack.position.y = -xComM * 0.001;
    const bellTop = stack.position.y + baseM * 0.001;
    gimbal.position.y = bellTop - 0.0002;
    const pitch = clampNum(finiteNum(frame[SLOT.tvcPitch]), -0.35, 0.35);
    const yaw = clampNum(finiteNum(frame[SLOT.tvcYaw]), -0.35, 0.35);
    gimbal.rotation.set(0, yaw, pitch);

    const t = finiteNum(frame[SLOT.t]);
    const time = paused ? 0 : t;
    const throttle = clampNum(finiteNum(frame[SLOT.throttle]), 0, 1);
    const thrust = finiteNum(frame[SLOT.thrust]);
    const pressure = Math.max(0, finiteNum(frame[SLOT.pressure], 101325));
    const expansion = clampNum(1 - pressure / 101325, 0, 1);
    const engineOn = flagOn(frame, FLAG.ENGINE) && thrust > 1 && throttle > 0.01;
    if (engineOn) {
      const lengthM = 9 * (active.diameterM * 0.32) * throttle * (1 + 2.2 * expansion);
      const lengthKm = Math.max(0.002, lengthM * 0.001);
      const radiusKm = bellR * (2.2 + expansion * 2.6);
      plume.visible = true;
      plume.scale.set(radiusKm, lengthKm, radiusKm);
      plume.position.y = -bellH - lengthKm / 2;
      const flicker = 0.86 + 0.14 * Math.sin(time * 61);
      plumeMat.opacity = clampNum((0.35 + 0.45 * throttle) * flicker, 0, 0.95);
    } else {
      plume.visible = false;
    }

    const flux = Math.max(0, finiteNum(frame[SLOT.heat]));
    const intensity = clampNum((flux - 100000) / 1200000, 0, 1);
    if (intensity > 0.02) {
      heat.visible = true;
      const hs = Math.max(0.0012, active.diameterM * 0.001 * 0.9);
      heat.position.y = stack.position.y + baseM * 0.001 + hs * 0.5;
      heat.scale.set(hs, hs * 0.8, hs);
      heatMat.opacity = intensity * 0.55;
    } else {
      heat.visible = false;
    }
    if (flagOn(frame, FLAG.HEATING)) {
      alertRing.visible = true;
      const ringR = Math.max(0.002, active.diameterM * 0.0011);
      alertRing.position.y = stack.position.y + baseM * 0.001 + 0.001;
      alertRing.scale.set(ringR, ringR, ringR);
      alertMat.opacity = paused ? 0.8 : 0.55 + 0.35 * Math.sin(time * 9);
    } else {
      alertRing.visible = false;
    }
  }

  function dispose() {
    root.traverse((obj) => {
      if (obj.geometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
      if (obj.material) {
        const list = Array.isArray(obj.material) ? obj.material : [obj.material];
        list.forEach((m) => { if (m && typeof m.dispose === 'function') m.dispose(); });
      }
    });
  }

  return { root, update, setTheme, dispose };
}
