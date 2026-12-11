import * as THREE from 'three';

// Stylised low-poly cricketers built from primitives, with joints that the
// world animates procedurally (run cycle, bowling action, batting swing).

export interface Kit {
  shirt: string;
  trousers: string;
  skin: string;
  helmet?: boolean;
  pads?: boolean;
  bat?: boolean;
  gloves?: string;
  cap?: string;
  backName?: string; // printed on the back of the shirt
  backNumber?: number;
}

export interface Rig {
  root: THREE.Group; // positioned on the ground, faces +z by default
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Mesh;
  armL: THREE.Group; // shoulder pivots
  armR: THREE.Group;
  forearmL: THREE.Group;
  forearmR: THREE.Group;
  legL: THREE.Group; // hip pivots
  legR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  bat?: THREE.Group;
  hands: THREE.Object3D; // where a ball is held / caught
}

const geoCache = new Map<string, THREE.BufferGeometry>();
function capsule(r: number, len: number): THREE.BufferGeometry {
  const k = `c${r}-${len}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.CapsuleGeometry(r, len, 4, 10));
  return geoCache.get(k)!;
}
function mat(color: string, rough = 0.7): THREE.MeshStandardMaterial {
  return new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: 0.02, sheen: 0.4, sheenRoughness: 0.6, sheenColor: new THREE.Color('#ffffff') });
}

/** A limb segment hanging down from its pivot. */
function segment(r: number, len: number, m: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(capsule(r, len), m);
  mesh.position.y = -(len / 2 + r * 0.6);
  mesh.castShadow = true;
  return mesh;
}

export function makePlayer(kit: Kit, scale = 1): Rig {
  const shirt = mat(kit.shirt);
  const trousers = mat(kit.trousers);
  const skin = mat(kit.skin, 0.6);
  const padM = mat('#f2f2f2', 0.5);

  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 0.95;
  root.add(hips);

  // Legs: thigh pivot at the hip, shin pivot at the knee.
  const makeLeg = (side: number) => {
    const leg = new THREE.Group();
    leg.position.set(0.1 * side, 0, 0);
    const thigh = segment(0.075, 0.32, trousers);
    leg.add(thigh);
    const knee = new THREE.Group();
    knee.position.y = -0.46;
    leg.add(knee);
    const shin = segment(kit.pads ? 0.085 : 0.065, 0.32, kit.pads ? padM : trousers);
    knee.add(shin);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.24), mat('#eeeeee'));
    shoe.position.set(0, -0.47, 0.05);
    knee.add(shoe);
    hips.add(leg);
    return { leg, knee };
  };
  const L = makeLeg(1);
  const R = makeLeg(-1);

  const torso = new THREE.Group();
  hips.add(torso);
  const chest = new THREE.Mesh(capsule(0.16, 0.34), shirt);
  chest.position.y = 0.3;
  chest.scale.set(1.15, 1, 0.75);
  chest.castShadow = true;
  torso.add(chest);

  if (kit.backName) {
    // Name and number on the back of the shirt (the player faces +z, so the back is -z).
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const g = c.getContext('2d')!;
    g.fillStyle = kit.shirt; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#ffffff'; g.textAlign = 'center';
    g.font = 'bold 44px Arial Narrow, Arial, sans-serif'; g.fillText(kit.backName, 128, 62);
    g.font = 'bold 150px Arial Narrow, Arial, sans-serif'; g.fillText(String(kit.backNumber ?? ''), 128, 210);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
    back.position.set(0, 0.34, -0.125);
    back.rotation.y = Math.PI;
    torso.add(back);
  }

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), skin);
  head.position.y = 0.72;
  torso.add(head);
  if (kit.helmet) {
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), mat('#16213e', 0.3));
    helmet.position.y = 0.74;
    torso.add(helmet);
    const grille = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.008, 4, 12, Math.PI), mat('#c0c0c0', 0.3));
    grille.position.set(0, 0.68, 0.09);
    grille.rotation.set(Math.PI / 2.4, 0, 0);
    torso.add(grille);
  } else if (kit.cap) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(kit.cap));
    cap.position.y = 0.75;
    torso.add(cap);
    const peak = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.012, 0.11), mat(kit.cap));
    peak.position.set(0, 0.76, 0.12);
    torso.add(peak);
  }

  const makeArm = (side: number) => {
    const arm = new THREE.Group();
    arm.position.set(0.24 * side, 0.52, 0);
    arm.add(segment(0.055, 0.22, shirt));
    const fore = new THREE.Group();
    fore.position.y = -0.33;
    arm.add(fore);
    fore.add(segment(0.048, 0.2, skin));
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), kit.gloves ? mat(kit.gloves) : skin);
    hand.position.y = -0.32;
    fore.add(hand);
    torso.add(arm);
    return { arm, fore, hand };
  };
  const aL = makeArm(1);
  const aR = makeArm(-1);

  let bat: THREE.Group | undefined;
  if (kit.bat) {
    bat = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.3, 8), mat('#2b2b2b'));
    handle.position.y = -0.15;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.56, 0.045), mat('#e9d8a6', 0.55));
    blade.position.y = -0.58;
    blade.castShadow = true;
    bat.add(handle, blade);
    aR.hand.add(bat);
  }

  root.scale.setScalar(scale);
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });

  return {
    root, hips, torso, head: head,
    armL: aL.arm, armR: aR.arm, forearmL: aL.fore, forearmR: aR.fore,
    legL: L.leg, legR: R.leg, kneeL: L.knee, kneeR: R.knee,
    bat, hands: aR.hand,
  };
}

/** Running / walking cycle. phase in radians, amount 0..1. */
export function runPose(r: Rig, phase: number, amount: number) {
  const s = Math.sin(phase) * amount;
  r.legL.rotation.x = s * 0.9;
  r.legR.rotation.x = -s * 0.9;
  r.kneeL.rotation.x = Math.max(0, -Math.sin(phase + 0.8)) * 1.1 * amount;
  r.kneeR.rotation.x = Math.max(0, Math.sin(phase + 0.8)) * 1.1 * amount;
  r.armL.rotation.x = -s * 0.8;
  r.armR.rotation.x = s * 0.8;
  r.forearmL.rotation.x = -0.6 * amount;
  r.forearmR.rotation.x = -0.6 * amount;
  r.hips.position.y = 0.95 + Math.abs(Math.cos(phase)) * 0.05 * amount;
  r.torso.rotation.x = 0.15 * amount;
}

export function neutralPose(r: Rig) {
  for (const j of [r.legL, r.legR, r.kneeL, r.kneeR, r.armL, r.armR, r.forearmL, r.forearmR, r.torso]) j.rotation.set(0, 0, 0);
  r.hips.position.y = 0.95;
}

/** Fielder / keeper ready position: knees bent, hands out. */
export function readyPose(r: Rig, crouch = 0.4) {
  neutralPose(r);
  r.legL.rotation.x = -crouch;
  r.legR.rotation.x = -crouch;
  r.kneeL.rotation.x = crouch * 2;
  r.kneeR.rotation.x = crouch * 2;
  r.hips.position.y = 0.95 - crouch * 0.35;
  r.torso.rotation.x = crouch * 0.8;
  r.armL.rotation.set(-0.9, 0, 0.3);
  r.armR.rotation.set(-0.9, 0, -0.3);
}

/** Batting stance (right-hander, side-on): bat grounded behind the back foot. */
export function stancePose(r: Rig, backlift = 0) {
  neutralPose(r);
  r.legL.rotation.x = -0.15;
  r.kneeL.rotation.x = 0.3;
  r.kneeR.rotation.x = 0.3;
  r.hips.position.y = 0.9;
  r.torso.rotation.x = 0.25;
  r.armR.rotation.set(-0.5 - backlift * 1.6, 0, -0.5 + backlift * 0.4);
  r.armL.rotation.set(-0.55 - backlift * 1.4, 0, 0.7 - backlift * 0.3);
  r.forearmR.rotation.x = -0.3 - backlift * 0.8;
  r.forearmL.rotation.x = -0.3 - backlift * 0.8;
  if (r.bat) r.bat.rotation.set(0.2 + backlift * 1.2, 0, 0);
}

/**
 * Swing at progress t (0..1). The bat sweeps from the backlift through the line
 * of the shot. `lofted` finishes high; `side` is -1 leg side, +1 off side.
 */
export function swingPose(r: Rig, t: number, lofted: boolean, side: number) {
  const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  stancePose(r, 1 - e);
  const through = Math.sin(e * Math.PI);
  r.torso.rotation.y = -side * 0.9 * e;
  r.armR.rotation.x = -2.1 + e * (lofted ? 0.2 : 1.6);
  r.armL.rotation.x = -1.9 + e * (lofted ? 0.3 : 1.5);
  r.armR.rotation.z = -0.4 + side * through * 0.9;
  r.armL.rotation.z = 0.5 + side * through * 0.9;
  if (r.bat) r.bat.rotation.x = 1.4 - e * (lofted ? 3.6 : 2.6);
  r.legL.rotation.x = -0.35 * e;
}

/** Bowling action at progress t (0..1): gather, arm windmill, release, follow-through. */
export function bowlPose(r: Rig, t: number) {
  neutralPose(r);
  // Bowling arm (right) rotates a full circle backwards-over.
  r.armR.rotation.x = -Math.PI * 2 * Math.min(1, t * 1.05) + 0.3;
  r.armL.rotation.x = -Math.PI * (0.9 - t * 0.9);
  r.torso.rotation.x = -0.25 + t * 0.9;
  r.legL.rotation.x = -0.7 + t * 0.9;
  r.legR.rotation.x = 0.4 - t * 0.5;
  r.kneeR.rotation.x = 0.4;
}

/** Arms up: appeal or celebration. */
export function appealPose(r: Rig, t: number) {
  neutralPose(r);
  const k = Math.min(1, t * 3);
  r.armL.rotation.set(-Math.PI * 0.95 * k, 0, 0.3);
  r.armR.rotation.set(-Math.PI * 0.95 * k, 0, -0.3);
  r.torso.rotation.x = -0.15 * k;
  r.hips.position.y = 0.95 + Math.abs(Math.sin(t * 10)) * 0.08;
}
