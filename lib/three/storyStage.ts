import * as THREE from 'three';
import { Human, loadPlayerAsset } from './human';
import { crowdTexture, grassTexture, pitchTexture } from './textures';
import type { CastMember, Env } from '@/lib/data/scenes';

// Cinematic 3D story scenes: the characters stand in the place the story happens
// (dressing room, hotel lobby, press room…) and act out the dialogue while the
// camera cuts between a wide shot, the speaker and you.

type Shot = 'wide' | 'speaker' | 'you';

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const std = (color: string | number, rough = 0.8, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
function box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z);
  b.castShadow = true;
  b.receiveShadow = true;
  return b;
}

export class StoryStage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
  private clock = new THREE.Clock();
  private raf = 0;
  private disposed = false;
  private speaker: Human | null = null;
  private you: Human | null = null;
  private extras: Human[] = [];
  private talking: 'speaker' | 'you' | null = null;
  private shot: Shot = 'wide';
  private camPos = new THREE.Vector3(1.4, 1.7, 4.6);
  private camLook = new THREE.Vector3(0, 1.35, 0);
  private look = new THREE.Vector3(0, 1.35, 0);
  private flashes: THREE.PointLight[] = [];
  private manners = new Map<Human, CastMember['manner']>();
  readonly loaded: Promise<void>;

  private phone = false;
  private phoneMesh: THREE.Mesh | null = null;
  private focusIdx = 0; // 0 = main speaker, 1.. = extras

  /** Who the camera and the talking animation follow: 0 = the main speaker, then the extras in order. */
  focus(i: number) {
    this.focusIdx = i;
  }
  private focused(): Human | null {
    return this.focusIdx === 0 ? this.speaker : this.extras[this.focusIdx - 1] ?? this.speaker;
  }

  constructor(canvas: HTMLCanvasElement, env: Env, speaker: CastMember | null, extras: CastMember[], you: CastMember, opts: { phone?: boolean } = {}) {
    this.phone = Boolean(opts.phone) || !speaker;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.buildEnv(env);
    this.camera.position.copy(this.camPos);
    this.loaded = loadPlayerAsset('models/player.glb').then((asset) => {
      if (this.disposed) return;
      this.you = new Human(asset, you.kit);
      if (this.phone || !speaker) {
        // A phone call: only you are in the room; the caller is a voice.
        this.you.root.position.set(0, 0, 0);
        this.you.root.rotation.y = 0.25;
        this.speaker = this.you;
        this.phoneMesh = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.15, 0.012), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0x3355ff, emissiveIntensity: 0.6 }));
        this.scene.add(this.phoneMesh);
      } else {
        this.speaker = new Human(asset, speaker.kit);
        this.speaker.root.position.set(0, 0, 0);
        this.speaker.root.rotation.y = 0.35;
        this.manners.set(this.speaker, speaker.manner);
        this.scene.add(this.speaker.root);
        this.you.root.position.set(-0.9, 0, 2.1);
        this.you.root.rotation.y = Math.PI - 0.4; // facing the speaker
      }
      this.scene.add(this.you.root);
      extras.forEach((c, i) => {
        const h = new Human(asset, c.kit);
        const side = i % 2 ? -1 : 1;
        h.root.position.set(side * (1.5 + i * 0.4), 0, -1.1 - i * 0.6);
        h.root.rotation.y = -side * 0.5;
        this.manners.set(h, c.manner);
        this.extras.push(h);
        this.scene.add(h.root);
      });
    });
    this.raf = requestAnimationFrame(this.tick);
  }

  // ---------- Places ----------

  private lights(ambient: number, key: number, keyColor = 0xfff1dc) {
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x333333, ambient));
    const k = new THREE.DirectionalLight(keyColor, key);
    k.position.set(3, 6, 4);
    k.castShadow = true;
    k.shadow.mapSize.set(1024, 1024);
    Object.assign(k.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
    this.scene.add(k);
  }

  private room(floor: string, wall: string, w = 10, d = 9, h = 3.4) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(w, d), std(floor, 0.7));
    f.rotation.x = -Math.PI / 2;
    f.receiveShadow = true;
    this.scene.add(f);
    const wm = std(wall, 0.95);
    this.scene.add(box(w, h, 0.1, wm, 0, h / 2, -d / 2 + 1.5));
    this.scene.add(box(0.1, h, d, wm, -w / 2, h / 2, 0));
    this.scene.add(box(0.1, h, d, wm, w / 2, h / 2, 0));
    const ceil = box(w, 0.1, d, std('#d8d4cc'), 0, h, 0);
    this.scene.add(ceil);
    this.scene.background = new THREE.Color(wall);
  }

  private poster(text: string, sub: string, bg: string, x: number, y: number, z: number, w = 2.4, h = 1.2) {
    const tex = canvasTex(512, 256, (g) => {
      g.fillStyle = bg; g.fillRect(0, 0, 512, 256);
      g.fillStyle = '#ffffff'; g.textAlign = 'center';
      g.font = 'bold 72px Arial Narrow, Arial'; g.fillText(text, 256, 130);
      g.font = '28px Arial'; g.fillText(sub, 256, 185);
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
    m.position.set(x, y, z);
    this.scene.add(m);
  }

  private buildEnv(env: Env) {
    const wood = '#8a6240';
    switch (env) {
      case 'dressing': {
        this.room('#6b4a30', '#1c2a4a');
        this.lights(1.0, 1.8);
        for (let i = 0; i < 8; i++) {
          this.scene.add(box(0.9, 2.2, 0.5, std(i % 2 ? '#1f4fd1' : '#1a3fa8', 0.6), -3.6 + i * 1.0, 1.1, -2.75));
          const shirt = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.6), std('#1f4fd1', 0.9, { side: THREE.DoubleSide }));
          shirt.position.set(-3.6 + i * 1.0, 1.55, -2.48);
          this.scene.add(shirt);
        }
        this.scene.add(box(6, 0.45, 0.45, std(wood), 0, 0.22, -1.9));
        this.scene.add(box(0.7, 0.35, 0.4, std('#222831'), 2.6, 0.18, -1.4)); // kit bag
        this.poster('INDIA', 'World Cup dressing room', '#0b2d6b', 0, 2.75, -2.99, 3, 0.9);
        break;
      }
      case 'lobby': {
        this.room('#d9d3c7', '#3b2f2a', 12, 10);
        this.lights(0.7, 1.4, 0xffd9a0);
        this.scene.add(box(3.2, 1.1, 0.8, std('#2a1d16', 0.4), 2.8, 0.55, -2.6)); // reception
        for (const x of [-3.5, 3.8]) this.scene.add(box(0.5, 3.4, 0.5, std('#e8e0d0', 0.3), x, 1.7, -1));
        this.scene.add(box(2.2, 0.5, 0.9, std('#5a3d2b', 0.9), -2.8, 0.25, -2.2)); // sofa
        const lamp = new THREE.PointLight(0xffc070, 6, 8);
        lamp.position.set(2.8, 2.4, -2);
        this.scene.add(lamp);
        this.poster('GRAND HOTEL', 'Welcome, World Cup teams', '#3b2f2a', -1.5, 2.5, -3.49, 2.8, 0.8);
        break;
      }
      case 'pitch': {
        const g = new THREE.Mesh(new THREE.CircleGeometry(60, 64), new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 0.95 }));
        g.rotation.x = -Math.PI / 2;
        g.receiveShadow = true;
        this.scene.add(g);
        const p = new THREE.Mesh(new THREE.PlaneGeometry(3, 22), new THREE.MeshStandardMaterial({ map: pitchTexture(), roughness: 0.9 }));
        p.rotation.x = -Math.PI / 2;
        p.rotation.z = Math.PI / 2;
        p.position.y = 0.01;
        p.receiveShadow = true;
        this.scene.add(p);
        const stands = new THREE.Mesh(new THREE.CylinderGeometry(45, 55, 24, 64, 1, true), new THREE.MeshStandardMaterial({ map: crowdTexture(), side: THREE.BackSide, emissive: 0x222222 }));
        stands.position.y = 10;
        this.scene.add(stands);
        this.scene.background = new THREE.Color('#0b1430');
        this.lights(1.1, 2.0);
        for (const dx of [-0.11, 0, 0.11]) this.scene.add(box(0.04, 0.71, 0.04, std('#f2e6c9'), 4 + dx, 0.355, 0.3));
        break;
      }
      case 'press': {
        this.room('#2b2b30', '#0b2d6b', 10, 9);
        this.lights(0.9, 1.6);
        this.poster('WORLD CUP', 'Press conference', '#0b2d6b', 0, 2.0, -2.99, 4, 1.6);
        this.scene.add(box(3.4, 0.08, 0.9, std('#f2f2f2', 0.5), 0, 0.78, -1.2));
        this.scene.add(box(3.4, 0.75, 0.05, std('#0b2d6b', 0.7), 0, 0.38, -0.76));
        for (let i = 0; i < 5; i++) this.scene.add(box(0.04, 0.3, 0.04, std('#111111', 0.3), -0.8 + i * 0.4, 0.97, -1.0));
        for (let i = 0; i < 3; i++) {
          const f = new THREE.PointLight(0xffffff, 0, 6);
          f.position.set(-2 + i * 2, 1.6, 3);
          this.flashes.push(f);
          this.scene.add(f);
        }
        break;
      }
      case 'meeting': {
        this.room('#4a4f57', '#cfd4dc', 10, 9);
        this.lights(1.1, 1.3, 0xffffff);
        this.scene.add(box(3.6, 0.08, 1.4, std(wood, 0.5), 0, 0.76, -1.6));
        const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.32), new THREE.MeshBasicMaterial({ color: 0x9ad1ff }));
        screen.position.set(0.6, 0.98, -1.5);
        screen.rotation.x = -0.3;
        this.scene.add(screen);
        this.poster('SELECTION', 'Strike rates · matchups · form', '#26313f', 0, 2.1, -2.99, 3, 1.1);
        break;
      }
      case 'physio': {
        this.room('#d8dde2', '#eef3f5', 10, 9);
        this.lights(1.3, 1.2, 0xffffff);
        this.scene.add(box(2, 0.7, 0.7, std('#2f6f6f', 0.6), 1.6, 0.35, -1.6));
        this.scene.add(box(0.5, 0.4, 0.4, std('#3a7bd5', 0.5), -2.4, 0.2, -1.6));
        this.poster('RECOVERY', 'Hydrate · stretch · ice', '#2f6f6f', -1, 2.1, -2.99, 2.6, 1);
        break;
      }
      case 'hotel': {
        // Hotel room at night: bed, lamp, city lights through the window.
        this.room('#5b4636', '#2a2f3a', 9, 8);
        this.lights(0.35, 0.6, 0x9db4ff);
        this.scene.add(box(2.2, 0.5, 2.0, std('#e7e2d8', 0.9), 2.2, 0.25, -1.4));
        this.scene.add(box(2.2, 0.7, 0.15, std('#4a3426', 0.6), 2.2, 0.6, -2.45));
        this.scene.add(box(0.5, 0.55, 0.45, std('#4a3426', 0.6), 0.8, 0.28, -2.1));
        const lamp = new THREE.PointLight(0xffb060, 5, 6);
        lamp.position.set(0.8, 1.0, -2.0);
        this.scene.add(lamp);
        const city = canvasTex(512, 256, (g) => {
          g.fillStyle = '#05070f'; g.fillRect(0, 0, 512, 256);
          for (let i = 0; i < 40; i++) {
            const x = Math.random() * 512, w = 12 + Math.random() * 30, h = 40 + Math.random() * 160;
            g.fillStyle = '#0d1424'; g.fillRect(x, 256 - h, w, h);
            for (let j = 0; j < 20; j++) if (Math.random() < 0.5) { g.fillStyle = Math.random() < 0.7 ? '#ffd27a' : '#9cc6ff'; g.fillRect(x + 2 + Math.random() * (w - 4), 256 - h + Math.random() * h, 2, 3); }
          }
        });
        const win = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.8), new THREE.MeshBasicMaterial({ map: city }));
        win.position.set(-1.6, 1.7, -2.94);
        this.scene.add(win);
        break;
      }
      case 'bus': {
        // Inside the team bus: rows of seats, windows streaming past.
        this.room('#2b2b2b', '#1f2933', 3.2, 12, 2.6);
        this.lights(0.8, 0.9, 0xffffff);
        for (let i = 0; i < 6; i++) for (const x of [-1.1, 1.1]) {
          this.scene.add(box(0.9, 0.9, 0.5, std('#1f4fd1', 0.7), x, 0.45, -3 + i * 1.3));
          this.scene.add(box(0.9, 0.7, 0.12, std('#1f4fd1', 0.7), x, 1.15, -3.2 + i * 1.3));
        }
        this.scene.background = new THREE.Color('#0b1220');
        break;
      }
      case 'party': {
        // Rooftop at night: bar, string lights, coloured light.
        const f = new THREE.Mesh(new THREE.PlaneGeometry(14, 12), std('#1c1917', 0.5, { metalness: 0.2 }));
        f.rotation.x = -Math.PI / 2;
        f.receiveShadow = true;
        this.scene.add(f);
        this.scene.background = new THREE.Color('#090616');
        this.lights(0.35, 0.5, 0xb18cff);
        this.scene.add(box(4, 1.1, 0.7, std('#3f2a1d', 0.4), 1.5, 0.55, -2.6));
        for (const [c, x] of [[0xff3ea5, -3], [0x3ec7ff, 0], [0xffc93e, 3]] as [number, number][]) {
          const l = new THREE.PointLight(c, 12, 9);
          l.position.set(x, 2.6, -1);
          this.flashes.push(l);
          this.scene.add(l);
        }
        for (let i = 0; i < 24; i++) {
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffe3a3 }));
          bulb.position.set(-5 + i * 0.45, 3 - Math.sin((i / 23) * Math.PI) * 0.4, -2.9);
          this.scene.add(bulb);
        }
        break;
      }
      case 'office': {
        this.room('#3a3a3a', '#5b5f66', 10, 9);
        this.lights(0.6, 1.9, 0xf4f8ff);
        this.scene.add(box(2.6, 0.08, 1.1, std('#202326', 0.5), 0, 0.76, -1.3));
        this.poster('ICC', 'Anti-Corruption Unit', '#111827', 0, 2.2, -2.99, 2.8, 1);
        break;
      }
    }
  }

  // ---------- Direction ----------

  setTalking(who: 'speaker' | 'you' | null) {
    this.talking = who;
    this.shot = who === 'speaker' ? 'speaker' : who === 'you' ? 'you' : 'wide';
  }

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 52 : 36;
    this.camera.updateProjectionMatrix();
  }

  private tick = () => {
    if (this.disposed) return;
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    const portrait = this.camera.aspect < 1;
    if (this.phone && this.you) {
      this.you.pose = { kind: 'phone', t, talking: this.talking === 'you' };
      this.you.update(dt);
      for (const e of this.extras) { e.pose = { kind: 'listen', t }; e.update(dt); }
      if (this.phoneMesh) {
        // Held against the right ear.
        const r = this.you.root;
        const off = new THREE.Vector3(-0.12, 1.58, 0.02).applyAxisAngle(new THREE.Vector3(0, 1, 0), r.rotation.y);
        this.phoneMesh.position.copy(r.position).add(off);
        this.phoneMesh.rotation.set(0, r.rotation.y - Math.PI / 2, 0.25);
      }
    } else if (this.speaker && this.you) {
      const manner = (h: Human) => this.manners.get(h);
      const f = this.focused();
      for (const h of [this.speaker, ...this.extras]) {
        h.pose = this.talking === 'speaker' && h === f ? { kind: 'talk', t, energy: 1 } : manner(h) === 'shady' ? { kind: 'shady', t } : { kind: 'listen', t: t + (h === this.speaker ? 0 : 1) };
      }
      this.you.pose = this.talking === 'you' ? { kind: 'talk', t, energy: 0.8 } : { kind: 'listen', t };
      for (const h of [this.speaker, this.you, ...this.extras]) h.update(dt);
    }
    // Camera cuts: a slow push-in on whoever is talking.
    const drift = Math.sin(t * 0.25) * 0.15;
    if (this.phone) {
      const close = this.shot !== 'wide';
      this.camPos.set(0.5 + drift, 1.6, close ? (portrait ? 2.2 : 1.7) : (portrait ? 4.8 : 3.6));
      this.camLook.set(0, 1.4, 0);
    } else if (this.shot === 'speaker') {
      // Close-up in front of whoever is talking.
      const h = this.focused();
      const p = h ? h.root.position : new THREE.Vector3();
      const ry = h ? h.root.rotation.y : 0.35;
      const fwd = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry)), right = new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry));
      const d = portrait ? 2.4 : 1.9;
      this.camPos.copy(p).addScaledVector(fwd, d).addScaledVector(right, 0.3 + drift).setY(1.62);
      this.camLook.copy(p).setY(1.45);
    } else if (this.shot === 'you') {
      const h = this.focused();
      const p = h ? h.root.position : new THREE.Vector3();
      this.camPos.set(p.x + 0.85 + drift, 1.66, p.z + 0.2); // over the speaker's shoulder
      this.camLook.set(-0.9, 1.45, 2.1);
    } else {
      this.camPos.set(1.6 + drift, 1.75, portrait ? 6.2 : 4.8);
      this.camLook.set(-0.2, 1.2, 0.4);
    }
    this.camera.position.lerp(this.camPos, 0.05);
    this.look.lerp(this.camLook, 0.06);
    this.camera.lookAt(this.look);
    // Press-room camera flashes.
    this.flashes.forEach((f, i) => {
      if (f.color.getHex() === 0xffffff) f.intensity = Math.random() < 0.015 ? 40 : f.intensity * 0.82; // press cameras
      else f.intensity = 8 + 6 * Math.sin(t * 3 + i * 2); // party lights
    });
    this.renderer.render(this.scene, this.camera);
    this.raf = requestAnimationFrame(this.tick);
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry && !(o as THREE.SkinnedMesh).isSkinnedMesh) m.geometry.dispose();
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
