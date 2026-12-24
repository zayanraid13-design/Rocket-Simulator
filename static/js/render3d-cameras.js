// Four bespoke 3D cameras (pad, orbit, earth, vehicle) with drag and wheel input, no addons.
import * as THREE from './vendor/three/three.module.min.js';
import { SLOT } from './renderer-contract.js';
import { eciToThree, finiteNum, clampNum } from './render3d-math.js';
import { R_E_KM } from './render3d-world.js';

export const CAMERAS = Object.freeze(['pad', 'orbit', 'earth', 'vehicle']);
const tmpPos = [0, 0, 0];
const vPos = new THREE.Vector3();
const vUp = new THREE.Vector3();
const vEast = new THREE.Vector3();
const vTarget = new THREE.Vector3();
const vNorth = new THREE.Vector3();
const vSouth = new THREE.Vector3();

export function createCameraRig(camera) {
  let mode = 'pad';
  let canvas = null;
  let dragId = null;
  let lastX = 0;
  let lastY = 0;
  const orbit = { az: 0.7, el: 0.35, zoom: 1 };
  const earth = { az: 0.6, el: 0.35, zoom: 18000 };

  function onDown(event) {
    if (mode !== 'orbit' && mode !== 'earth') return;
    dragId = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    if (canvas && canvas.setPointerCapture) {
      try { canvas.setPointerCapture(event.pointerId); } catch (err) { /* capture unavailable */ }
    }
  }

  function onMove(event) {
    if (dragId === null || event.pointerId !== dragId) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    const target = mode === 'earth' ? earth : orbit;
    target.az -= dx * 0.006;
    target.el = clampNum(target.el + dy * 0.005, 0.05, Math.PI - 0.05);
  }

  function onUp(event) {
    if (dragId !== null && event.pointerId === dragId) dragId = null;
  }

  function onWheel(event) {
    if (mode !== 'orbit' && mode !== 'earth') return;
    event.preventDefault();
    const factor = event.deltaY > 0 ? 1.12 : 1 / 1.12;
    if (mode === 'earth') earth.zoom = clampNum(earth.zoom * factor, 9000, 60000);
    else orbit.zoom = clampNum(orbit.zoom * factor, 0.25, 40);
  }

  function attach(el) {
    canvas = el;
    if (!canvas || !canvas.addEventListener) return;
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
  }

  function detach() {
    if (!canvas || !canvas.removeEventListener) return;
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onUp);
    canvas.removeEventListener('wheel', onWheel);
    canvas = null;
    dragId = null;
  }

  function setCamera(id) {
    mode = CAMERAS.includes(id) ? id : 'pad';
    return mode;
  }

  function readPosition(frame, out) {
    if (frame && frame.length >= 64) {
      const rx = finiteNum(frame[SLOT.rx], NaN);
      const ry = finiteNum(frame[SLOT.ry], NaN);
      const rz = finiteNum(frame[SLOT.rz], NaN);
      if (Number.isFinite(rx) && Number.isFinite(ry) && Number.isFinite(rz) && (rx !== 0 || ry !== 0 || rz !== 0)) {
        eciToThree(rx, ry, rz, tmpPos);
        return true;
      }
    }
    return false;
  }

  function update(frame) {
    const hasPos = readPosition(frame, tmpPos);
    if (hasPos) {
      vPos.set(tmpPos[0], tmpPos[1], tmpPos[2]);
    } else {
      vPos.set(0, R_E_KM, 0);
    }
    const altKm = frame ? Math.max(0, finiteNum(frame[SLOT.alt]) * 0.001) : 0;
    const upLen = Math.hypot(vPos.x, vPos.y, vPos.z) || 1;
    vUp.set(vPos.x / upLen, vPos.y / upLen, vPos.z / upLen);
    // Three Y is ECI +Z: east is Y cross up, which is (pz, 0, -px).
    const eastX = vUp.z;
    const eastY = 0;
    const eastZ = -vUp.x;
    const eastLen = Math.hypot(eastX, eastY, eastZ);
    if (eastLen < 0.2) vEast.set(1, 0, 0);
    else vEast.set(eastX / eastLen, eastY / eastLen, eastZ / eastLen);

    if (mode === 'earth') {
      const r = earth.zoom;
      const ce = Math.cos(earth.el);
      camera.position.set(
        r * ce * Math.cos(earth.az),
        r * Math.sin(earth.el),
        r * ce * Math.sin(earth.az)
      );
      camera.lookAt(0, 0, 0);
    } else if (mode === 'orbit') {
      const base = clampNum(0.14 + altKm * 0.0012, 0.14, 40) * orbit.zoom;
      const ce = Math.cos(orbit.el);
      const ca = Math.cos(orbit.az);
      const sa = Math.sin(orbit.az);
      vNorth.crossVectors(vUp, vEast);
      vTarget.copy(vPos);
      camera.position.set(
        vPos.x + (vUp.x * Math.sin(orbit.el) + (vEast.x * ca + vNorth.x * sa) * ce) * base,
        vPos.y + (vUp.y * Math.sin(orbit.el) + (vEast.y * ca + vNorth.y * sa) * ce) * base,
        vPos.z + (vUp.z * Math.sin(orbit.el) + (vEast.z * ca + vNorth.z * sa) * ce) * base
      );
      camera.lookAt(vTarget);
    } else if (mode === 'vehicle') {
      camera.position.set(
        vPos.x + vUp.x * 0.055 + vEast.x * 0.075,
        vPos.y + vUp.y * 0.055 + vEast.y * 0.075,
        vPos.z + vUp.z * 0.055 + vEast.z * 0.075
      );
      camera.lookAt(vPos);
    } else {
      vSouth.set(-vEast.x, -vEast.y, -vEast.z);
      camera.position.set(
        vPos.x + vSouth.x * 0.08 + vUp.x * 0.035,
        vPos.y + vSouth.y * 0.08 + vUp.y * 0.035,
        vPos.z + vSouth.z * 0.08 + vUp.z * 0.035
      );
      camera.lookAt(vPos.x, vPos.y + 0.01, vPos.z);
    }
  }

  return { attach, detach, setCamera, update, getMode: () => mode, CAMERAS };
}
