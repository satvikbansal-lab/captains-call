import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

// Rigged human players with motion-captured idle / walk / run animation.
// The model is a Mixamo-rigged mannequin (from the three.js examples). We paint it
// in team kit with vertex colours, attach cricket gear (bat, helmet, pads, gloves,
// cap, name and number), and layer cricket actions (batting, bowling, keeping,
// appeals, umpire signals) on top of the animation by rotating bones.

export interface Kit {
  shirt: string;
  trousers: string;
  skin: string;
  helmet?: boolean;
  pads?: boolean;
  bat?: boolean;
  gloves?: string;
  cap?: string;
  backName?: string;
  backNumber?: number;
  shoes?: string;
}

export type Pose =
  | { kind: 'none' }
  | { kind: 'stance'; lift: number }
  | { kind: 'swing'; t: number; lofted: boolean; side: number }
  | { kind: 'leave'; t: number }
  | { kind: 'bowl'; t: number }
  | { kind: 'keeper' }
  | { kind: 'ready' }
  | { kind: 'appeal'; t: number }
  | { kind: 'signal'; sig: 'six' | 'four' | 'out' | 'wide' | 'noball' | 'notout' }
  | { kind: 'talk'; t: number; energy: number }
  | { kind: 'listen'; t: number }
  | { kind: 'shady'; t: number }
  | { kind: 'phone'; t: number; talking: boolean };

type Loco = 'idle' | 'walk' | 'run';

interface Asset { scene: THREE.Object3D; clips: THREE.AnimationClip[] }
let assetPromise: Promise<Asset> | null = null;

export function loadPlayerAsset(url = '/models/player.glb'): Promise<Asset> {
  assetPromise ??= new GLTFLoader().loadAsync(url).then((g) => ({ scene: g.scene, clips: g.animations }));
  return assetPromise;
}

// Body-space axes (the model faces +z, +x is its left, +y is up).
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const tmpV = new THREE.Vector3();

const paintedCache = new Map<string, THREE.BufferGeometry>();

/** Paint the mannequin's surface in kit colours, by region of the T-pose bind shape. */
function paint(geom: THREE.BufferGeometry, kit: Kit, joints: boolean): THREE.BufferGeometry {
  const key = `${geom.uuid}|${kit.shirt}|${kit.trousers}|${kit.skin}|${kit.gloves ?? ''}|${kit.shoes ?? ''}|${joints}`;
  const hit = paintedCache.get(key);
  if (hit) return hit;
  const g = geom.clone();
  const pos = g.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const shirt = new THREE.Color(kit.shirt), trousers = new THREE.Color(kit.trousers);
  const skin = new THREE.Color(kit.skin), shoes = new THREE.Color(kit.shoes ?? '#f2f2f2');
  const gloves = kit.gloves ? new THREE.Color(kit.gloves) : skin;
  const trim = new THREE.Color(kit.trousers).lerp(new THREE.Color('#ffffff'), 0.15);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = Math.abs(pos.getX(i)), y = pos.getY(i);
    if (y > 1.53 && x < 0.2) c.copy(skin); // head and neck
    else if (x > 0.66) c.copy(gloves); // hands
    else if (x > 0.42) c.copy(skin); // forearms below the sleeve
    else if (y < 0.085) c.copy(shoes);
    else if (y < 0.98) c.copy(trousers);
    else c.copy(shirt);
    if (joints && y >= 0.98 && x <= 0.42) c.copy(trim);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  paintedCache.set(key, g);
  return g;
}

function std(color: string, rough = 0.6, metal = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
}

export class Human {
  readonly root = new THREE.Group();
  private model: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private actions = new Map<Loco, THREE.AnimationAction>();
  private loco: Loco = 'idle';
  private bones = new Map<string, THREE.Bone>();
  pose: Pose = { kind: 'none' };
  private gear: { bat?: THREE.Group; helmet?: THREE.Object3D; cap?: THREE.Object3D; padL?: THREE.Mesh; padR?: THREE.Mesh; back?: THREE.Mesh } = {};
  private hipsRest = new THREE.Vector3();

  constructor(asset: Asset, readonly kit: Kit, scale = 1) {
    this.model = SkeletonUtils.clone(asset.scene);
    this.model.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh) {
        m.geometry = paint(m.geometry, kit, m.name.includes('Joints'));
        m.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.04 });
        m.castShadow = true;
        m.frustumCulled = false;
      }
      if ((o as THREE.Bone).isBone) this.bones.set(o.name.replace('mixamorig', '').replace(':', ''), o as THREE.Bone);
    });
    this.model.scale.setScalar(scale);
    this.root.add(this.model);
    this.hipsRest.copy(this.bone('Hips').position);

    this.mixer = new THREE.AnimationMixer(this.model);
    for (const name of ['idle', 'walk', 'run'] as Loco[]) {
      const clip = asset.clips.find((c) => c.name.toLowerCase() === name);
      if (!clip) continue;
      const a = this.mixer.clipAction(clip);
      a.enabled = true;
      a.setEffectiveWeight(name === 'idle' ? 1 : 0);
      a.play();
      this.actions.set(name, a);
    }
    this.mixer.update(Math.random() * 2); // de-sync idles
    this.addGear();
  }

  private bone(name: string): THREE.Bone {
    return this.bones.get(name)!;
  }

  private addGear() {
    const k = this.kit;
    if (k.bat) {
      const bat = new THREE.Group();
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.3, 10), std('#1d1d1d', 0.4));
      handle.position.y = -0.15;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.108, 0.56, 0.05), std('#ead9a8', 0.5));
      blade.position.y = -0.58;
      const sticker = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.18, 0.052), std('#c8102e', 0.4));
      sticker.position.y = -0.48;
      bat.add(handle, blade, sticker);
      bat.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
      this.gear.bat = bat;
      this.root.add(bat);
    }
    if (k.helmet) {
      const h = new THREE.Group();
      const shell = new THREE.Mesh(new THREE.SphereGeometry(0.135, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), std('#15203a', 0.25, 0.2));
      const peak = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.015, 0.1), std('#15203a', 0.3));
      peak.position.set(0, 0.02, 0.13);
      const grille = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.007, 6, 16, Math.PI), std('#cfcfcf', 0.2, 0.8));
      grille.position.set(0, -0.06, 0.07);
      grille.rotation.set(Math.PI / 2.3, 0, 0);
      h.add(shell, peak, grille);
      this.gear.helmet = h;
      this.root.add(h);
    } else if (k.cap) {
      const h = new THREE.Group();
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.118, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(k.cap, 0.7));
      const peak = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.012, 0.12), std(k.cap, 0.7));
      peak.position.set(0, 0.0, 0.13);
      h.add(crown, peak);
      this.gear.cap = h;
      this.root.add(h);
    }
    if (k.pads) {
      const m = std('#f4f4f4', 0.55);
      this.gear.padL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.5, 0.12), m);
      this.gear.padR = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.5, 0.12), m);
      this.gear.padL.castShadow = this.gear.padR.castShadow = true;
      this.root.add(this.gear.padL, this.gear.padR);
    }
    if (k.backName) {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 256;
      const g = c.getContext('2d')!;
      g.fillStyle = k.shirt; g.fillRect(0, 0, 256, 256);
      g.fillStyle = '#ffffff'; g.textAlign = 'center';
      g.font = 'bold 46px Arial Narrow, Arial, sans-serif'; g.fillText(k.backName, 128, 60);
      g.font = 'bold 150px Arial Narrow, Arial, sans-serif'; g.fillText(String(k.backNumber ?? ''), 128, 212);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.gear.back = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }));
      this.root.add(this.gear.back);
    }
  }

  /** Switch between idle / walk / run, cross-fading like a game character controller. */
  setLoco(next: Loco, speed = 1) {
    for (const [name, a] of this.actions) a.timeScale = name === next ? speed : 1;
    if (next === this.loco) return;
    const from = this.actions.get(this.loco), to = this.actions.get(next);
    if (to) {
      to.reset();
      to.setEffectiveWeight(1);
      to.play();
      if (from) from.crossFadeTo(to, 0.18, false);
    }
    this.loco = next;
  }

  // ---------- Pose layer: rotate bones about body-space axes ----------

  private rot(name: string, axis: THREE.Vector3, angle: number) {
    if (!angle) return;
    const b = this.bone(name);
    if (!b?.parent) return;
    // Express the body-space axis in the bone parent's local frame, then pre-rotate.
    this.root.getWorldQuaternion(tmpQ);
    tmpV.copy(axis).applyQuaternion(tmpQ);
    b.parent.getWorldQuaternion(tmpQ2);
    tmpV.applyQuaternion(tmpQ2.invert()).normalize();
    b.quaternion.premultiply(tmpQ.setFromAxisAngle(tmpV, angle));
    b.updateMatrixWorld(true);
  }

  /** Arm: forward = raise to the front (radians), side = raise out sideways, both from hanging down. */
  private arm(side: 'Left' | 'Right', forward: number, out = 0, elbow = 0) {
    const s = side === 'Left' ? 1 : -1;
    // Idle hangs the arms down; rotating about +X by a negative angle swings them forward.
    this.rot(`${side}Arm`, X, -forward);
    this.rot(`${side}Arm`, Z, -s * out);
    this.rot(`${side}ForeArm`, X, -elbow);
  }

  private leg(side: 'Left' | 'Right', forward: number, knee: number) {
    this.rot(`${side}UpLeg`, X, -forward);
    this.rot(`${side}Leg`, X, knee);
  }

  private applyPose() {
    const p = this.pose;
    const hips = this.bone('Hips');
    switch (p.kind) {
      case 'stance': {
        // Side-on stance, knees flexed, hands together low in front, bat grounded.
        hips.position.y = this.hipsRest.y - 9;
        this.leg('Left', 0.35, 0.55);
        this.leg('Right', 0.25, 0.5);
        this.rot('Spine', X, 0.35);
        this.rot('Spine1', Y, 0.25);
        const lift = p.lift;
        this.arm('Right', 0.55 + lift * 1.4, 0.15, 0.5 + lift * 0.9);
        this.arm('Left', 0.7 + lift * 1.2, -0.35, 0.6 + lift * 0.7);
        this.rot('Head', Y, 0.9);
        break;
      }
      case 'swing': {
        const e = p.t < 0.5 ? 2 * p.t * p.t : 1 - Math.pow(-2 * p.t + 2, 2) / 2;
        hips.position.y = this.hipsRest.y - 8;
        this.leg('Left', 0.45 * e + 0.2, 0.4);
        this.leg('Right', 0.15, 0.5);
        this.rot('Spine', X, 0.3 - (p.lofted ? 0.25 : 0) * e);
        this.rot('Spine1', Y, 0.25 - 1.3 * e * (p.side > 0 ? 0.6 : 1.1));
        const up = 2.0 - e * (p.lofted ? 0.6 : 1.6);
        this.arm('Right', up + (p.lofted ? 1.2 * e * e : 0), 0.2, 0.9 * (1 - e) + 0.2);
        this.arm('Left', up - 0.2 + (p.lofted ? 1.1 * e * e : 0), -0.3, 0.6 * (1 - e) + 0.2);
        this.rot('Head', Y, 0.9 - 0.4 * e);
        break;
      }
      case 'leave': {
        hips.position.y = this.hipsRest.y - 6;
        this.leg('Left', 0.3, 0.4);
        this.rot('Spine1', Y, 0.25);
        const k = Math.min(1, p.t * 3);
        this.arm('Right', 0.6 + 2.0 * k, 0.1, 0.6);
        this.arm('Left', 0.6 + 1.9 * k, -0.3, 0.6);
        this.rot('Head', Y, 0.9);
        break;
      }
      case 'bowl': {
        // Gather, then the bowling arm windmills over the top, front arm pulls down.
        const t = Math.min(1, p.t);
        this.leg('Left', 0.9 - t * 1.1, 0.2 + t * 0.3);
        this.leg('Right', -0.3 + t * 0.5, 0.5);
        this.rot('Spine', X, -0.25 + t * 0.85);
        this.arm('Right', -(Math.PI * 0.4) - t * Math.PI * 1.55, 0.1, 0);
        this.arm('Left', 2.6 - t * 2.2, 0.15, 0.3);
        break;
      }
      case 'keeper': {
        hips.position.y = this.hipsRest.y - 45;
        this.leg('Left', 1.4, 2.2);
        this.leg('Right', 1.4, 2.2);
        this.rot('Spine', X, 0.55);
        this.arm('Left', 1.1, -0.15, 0.4);
        this.arm('Right', 1.1, -0.15, 0.4);
        break;
      }
      case 'ready': {
        hips.position.y = this.hipsRest.y - 10;
        this.leg('Left', 0.45, 0.8);
        this.leg('Right', 0.45, 0.8);
        this.rot('Spine', X, 0.35);
        this.arm('Left', 0.7, -0.1, 0.5);
        this.arm('Right', 0.7, -0.1, 0.5);
        break;
      }
      case 'appeal': {
        const k = Math.min(1, p.t * 4);
        this.rot('Spine', X, -0.2 * k);
        this.arm('Left', 2.9 * k, 0.25 * k, 0.1);
        this.arm('Right', 2.9 * k, 0.25 * k, 0.1);
        hips.position.y = this.hipsRest.y + Math.abs(Math.sin(p.t * 9)) * 12 * k;
        break;
      }
      case 'talk': {
        // Conversational gestures: hands move with the words, head nods.
        const e = p.energy, t = p.t;
        this.arm('Right', 0.55 + 0.35 * e * (0.5 + 0.5 * Math.sin(t * 5.1)), 0.15, 0.9 + 0.3 * Math.sin(t * 3.7));
        this.arm('Left', 0.35 + 0.25 * e * (0.5 + 0.5 * Math.sin(t * 4.3 + 1)), 0.1, 0.7);
        this.rot('Head', X, 0.08 * Math.sin(t * 6.2));
        this.rot('Head', Y, 0.12 * Math.sin(t * 1.3));
        this.rot('Spine1', Y, 0.08 * Math.sin(t * 1.1));
        break;
      }
      case 'listen': {
        this.arm('Left', 0.15, 0.05, 0.2);
        this.arm('Right', 0.15, 0.05, 0.2);
        this.rot('Head', X, 0.05 + 0.04 * Math.sin(p.t * 1.7));
        break;
      }
      case 'shady': {
        // Hands in pockets, leaning in, glancing around.
        this.arm('Left', -0.15, -0.05, 1.2);
        this.arm('Right', -0.15, -0.05, 1.2);
        this.rot('Spine', X, 0.15);
        this.rot('Head', Y, 0.35 * Math.sin(p.t * 0.9));
        break;
      }
      case 'phone': {
        // Phone to the right ear, free hand moving when talking.
        this.arm('Right', 1.25, 0.45, 2.45);
        this.rot('Head', Z, -0.12);
        if (p.talking) this.arm('Left', 0.5 + 0.3 * Math.abs(Math.sin(p.t * 4)), 0.1, 0.9);
        else this.arm('Left', 0.15, 0.05, 0.3);
        this.rot('Head', X, 0.1 + (p.talking ? 0.05 * Math.sin(p.t * 6) : 0.15));
        break;
      }
      case 'signal': {
        if (p.sig === 'six') { this.arm('Left', 3.0, 0.15); this.arm('Right', 3.0, 0.15); }
        else if (p.sig === 'four') { this.arm('Right', 1.4, 0, 0); this.rot('RightArm', Y, Math.sin(performance.now() / 120) * 0.6); }
        else if (p.sig === 'out') { this.arm('Right', 2.6, 0, 0.2); }
        else if (p.sig === 'wide') { this.arm('Left', 0, 1.5); this.arm('Right', 0, 1.5); }
        else if (p.sig === 'noball') { this.arm('Right', 0, 1.5); }
        else if (p.sig === 'notout') { this.arm('Left', 0.2, 0.3); this.arm('Right', 0.2, 0.3); }
        break;
      }
    }
  }

  // ---------- Gear that follows the skeleton ----------

  private worldPos(name: string, out = new THREE.Vector3()) {
    return this.bone(name).getWorldPosition(out);
  }

  private placeGear() {
    const rootQ = this.root.getWorldQuaternion(new THREE.Quaternion());
    const toLocal = (v: THREE.Vector3) => this.root.worldToLocal(v);
    const head = this.worldPos('Head');
    const neck = this.worldPos('Neck');
    const headUp = head.clone().sub(neck).normalize();
    const headQ = this.bone('Head').getWorldQuaternion(new THREE.Quaternion());
    const rootInv = rootQ.clone().invert();
    const hat = this.gear.helmet ?? this.gear.cap;
    if (hat) {
      hat.position.copy(toLocal(head.clone().addScaledVector(headUp, 0.1)));
      // Face the same way as the head (Mixamo head bones point Y up, Z forward).
      hat.quaternion.copy(rootInv).multiply(headQ);
    }
    if (this.gear.back) {
      const chest = this.worldPos('Spine2');
      const back = toLocal(chest.clone());
      const spineQ = this.bone('Spine2').getWorldQuaternion(new THREE.Quaternion());
      this.gear.back.quaternion.copy(rootInv).multiply(spineQ).multiply(new THREE.Quaternion().setFromAxisAngle(Y, Math.PI));
      const backDir = new THREE.Vector3(0, 0, -1).applyQuaternion(rootInv.clone().multiply(spineQ));
      this.gear.back.position.copy(back).addScaledVector(backDir, 0.13).add(new THREE.Vector3(0, -0.02, 0));
    }
    for (const side of ['Left', 'Right'] as const) {
      const pad = side === 'Left' ? this.gear.padL : this.gear.padR;
      if (!pad) continue;
      const knee = this.worldPos(`${side}Leg`);
      const ankle = this.worldPos(`${side}Foot`);
      const mid = knee.clone().lerp(ankle, 0.5);
      pad.position.copy(toLocal(mid));
      const dir = knee.clone().sub(ankle).normalize().applyQuaternion(rootInv);
      pad.quaternion.setFromUnitVectors(Y, dir);
      pad.position.add(new THREE.Vector3(0, 0, 0.06).applyQuaternion(pad.quaternion));
    }
    if (this.gear.bat) {
      // The bat sits between both hands and points away from the forearms.
      const r = this.worldPos('RightHand');
      const l = this.worldPos('LeftHand');
      const grip = r.clone().lerp(l, 0.5);
      const forearm = r.clone().sub(this.worldPos('RightForeArm')).normalize();
      this.gear.bat.position.copy(toLocal(grip));
      const dir = forearm.applyQuaternion(rootInv).normalize();
      this.gear.bat.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    }
  }

  update(dt: number) {
    this.mixer.update(dt);
    this.bone('Hips').position.y = this.hipsRest.y; // reset before the pose layer
    this.root.updateMatrixWorld(true);
    this.applyPose();
    this.root.updateMatrixWorld(true);
    this.placeGear();
  }

  /** Where a caught ball sits. */
  handsWorld(out = new THREE.Vector3()) {
    return this.worldPos('RightHand', out);
  }
}
