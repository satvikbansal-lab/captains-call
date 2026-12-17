import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { DELIVERIES, flightTimeMs } from '@/lib/engine/deliveries';
import { POSITION_BY_ID } from '@/lib/engine/field';
import type { BallRecord, DeliveryId, Field, FieldPositionId, ShotInput } from '@/lib/engine/types';
import { buildBeach, beachGrassTexture, beachSkyTexture, wetPitchTexture, wornSquareTexture, type Beach } from './beach';
import { Human, loadPlayerAsset, type Kit } from './human';
import { boardTexture, crowdTexture, glowTexture, grassBumpTexture, grassTexture, pitchTexture, skyTexture } from './textures';

// The 3D match view: a floodlit stadium shot from the TV camera behind the bowler.
// The world only ANIMATES what the engine decides: the result of each ball comes
// from lib/engine, and the world plays it out (ball flight, fielders, celebrations).
//
// World axes (metres): pitch centre at the origin, the bowler runs towards +z,
// the batter stands at the +z end facing -z. +x is the batter's off side.

const STUMPS_Z = 10.06;
const BAT_Z = 8.75;
const BOUNDARY = 66;
const RELEASE = new THREE.Vector3(-0.35, 2.25, -9.3);
const RUNUP_MS = 1300;
const LINE_X: Record<string, number> = { stumps: 0, off: 0.17, 'wide-off': 0.78, pads: -0.14 };
const BOUNCE_Z: Record<string, number> = { yorker: 8.25, full: 5.6, good: 3.2, short: -0.2, bouncer: -2.4 };
const HEIGHT_AT_BAT: Record<string, number> = { yorker: 0.1, full: 0.45, good: 0.85, short: 1.3, bouncer: 1.9 };
const BALL_SCALE = 2.6; // drawn larger than life so it reads on a phone

export interface Colours { shirt: string; trousers: string; cap?: string }

type Mover = { rig: Human; from: THREE.Vector3; to: THREE.Vector3; start: number; dur: number; face?: THREE.Vector3 };

export class CricketWorld {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 600);
  private ball: THREE.Mesh;
  private trail: THREE.Line;
  private trailPts: THREE.Vector3[] = [];
  private marker: THREE.Mesh;
  private bowler!: Human;
  private batter!: Human;
  private nonStriker!: Human;
  private keeper!: Human;
  private umpire!: Human;
  private fielders = new Map<FieldPositionId, Human>();
  private asset: Awaited<ReturnType<typeof loadPlayerAsset>> | null = null;
  private pendingField: Field | null = null;
  private umpireSignal: { sig: 'six' | 'four' | 'out' | 'wide' | 'noball' | 'notout'; at: number } | null = null;
  private clock = new THREE.Clock();
  /** Resolves once the player models have loaded. */
  readonly loaded: Promise<void>;
  private fieldGroup = new THREE.Group();
  private stumps: THREE.Mesh[] = [];
  private bails: THREE.Mesh[] = [];
  private bowlerName = '';
  private bowlerNumber = 0;
  private battingKit: Colours = { shirt: '#1f4fd1', trousers: '#1f4fd1' };
  private fieldingKit: Colours = { shirt: '#007a4d', trousers: '#ffb612' };
  private movers: Mover[] = [];
  private raf = 0;
  private disposed = false;
  // Adaptive quality: phones that can't keep up drop bloom, shadows and resolution.
  private quality = 2;
  private frameTimes: number[] = [];
  private lastFrame = 0;
  private size = { w: 1, h: 1 };
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private crowdTex: THREE.Texture | null = null;
  private shakeUntil = 0;
  private slowmo: { from: number; until: number; factor: number } | null = null;

  // Per-delivery state
  private mode: 'idle' | 'runup' | 'flight' | 'outcome' = 'idle';
  private t0 = 0; // run-up start
  private release = 0;
  private arrival = 0;
  private deliveryId: DeliveryId = 'good-length';
  private flightMs = 1000;
  private swingStart = 0;
  private swing: { lofted: boolean; side: number } | null = null;
  private outcomePath: ((t: number) => THREE.Vector3) | null = null;
  private outcomeStart = 0;
  private outcomeDur = 0;
  private outcomeDone: (() => void) | null = null;
  private celebrate: { rig: Human; start: number }[] = [];
  private stumpsHit = 0;
  private camMode: 'tv' | 'chase' | 'menu' = 'tv';
  private hemi: THREE.HemisphereLight | null = null;
  private keyLight: THREE.DirectionalLight | null = null;
  private stars: THREE.Points | null = null;
  private flightScale = 1;
  private tvPos = new THREE.Vector3(0, 5.0, -22);
  private tvLook = new THREE.Vector3(0, 0.45, 8.6);
  private lookAt = new THREE.Vector3().copy(this.tvLook);

  readonly theme: 'stadium' | 'beach';
  private beach: Beach | null = null;

  constructor(canvas: HTMLCanvasElement, opts: { theme?: 'stadium' | 'beach' } = {}) {
    this.theme = opts.theme ?? 'stadium';
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const beach = this.theme === 'beach';
    this.scene.background = beach ? beachSkyTexture() : skyTexture();
    this.scene.fog = beach ? new THREE.Fog(0xd7f0fb, 220, 700) : new THREE.Fog(0x0e1a33, 140, 320);
    this.camera.position.copy(this.tvPos);
    this.camera.lookAt(this.tvLook);

    this.buildGround();
    if (beach) this.beach = buildBeach(this.scene, BOUNDARY);
    else this.buildStadium();
    this.buildLights();

    // A taped tennis ball on the beach, a white ball in the stadium.
    const ballMat = beach
      ? new THREE.MeshStandardMaterial({ color: 0xd9ef3c, emissive: 0x2a3300, roughness: 0.7 })
      : new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x444444, roughness: 0.4 });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.036 * BALL_SCALE, 16, 12), ballMat);
    this.ball.visible = false;
    this.scene.add(this.ball);
    this.trail = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xfff6c8, transparent: true, opacity: 0.55 }));
    this.scene.add(this.trail);
    this.marker = new THREE.Mesh(new THREE.CircleGeometry(0.26, 24), new THREE.MeshBasicMaterial({ color: 0xffe600, transparent: true, opacity: 0, depthWrite: false }));
    this.marker.scale.set(1, 1.6, 1); // an oval spot on the pitch, like a bowler's mark
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.position.y = 0.02;
    this.scene.add(this.marker);

    this.scene.add(this.fieldGroup);
    this.loaded = loadPlayerAsset('models/player.glb').then((asset) => {
      this.asset = asset;
      this.buildPlayers();
      if (this.pendingField) this.setField(this.pendingField);
    });

    // Post-processing: floodlight glare / bloom, like a night match on TV.
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.6, 0.82);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    if (typeof window !== 'undefined' && /[?&]gfx=low/.test(window.location.search)) this.setQuality(0);
    this.raf = requestAnimationFrame(this.tick);
  }

  // ---------- Building the stadium ----------

  private buildGround() {
    const beach = this.theme === 'beach';
    if (beach) {
      // Seaside grass inside the boundary, with a worn sandy square around the pitch.
      const field = new THREE.Mesh(new THREE.CircleGeometry(BOUNDARY + 1, 96), new THREE.MeshStandardMaterial({ map: beachGrassTexture(9), roughness: 1 }));
      field.rotation.x = -Math.PI / 2;
      field.receiveShadow = true;
      this.scene.add(field);
      const square = new THREE.Mesh(new THREE.PlaneGeometry(9, 24), new THREE.MeshStandardMaterial({ map: wornSquareTexture(), roughness: 1, transparent: true }));
      square.rotation.x = -Math.PI / 2;
      square.position.y = 0.005;
      square.receiveShadow = true;
      this.scene.add(square);
    } else {
      const grass = new THREE.Mesh(
        new THREE.CircleGeometry(BOUNDARY + 6, 96),
        new THREE.MeshStandardMaterial({ map: grassTexture(), bumpMap: grassBumpTexture(), bumpScale: 0.6, roughness: 0.92 }),
      );
      grass.rotation.x = -Math.PI / 2;
      grass.receiveShadow = true;
      this.scene.add(grass);
      // A darker apron outside the rope.
      const apron = new THREE.Mesh(new THREE.RingGeometry(BOUNDARY + 6, 92, 96), new THREE.MeshStandardMaterial({ color: 0x1d4f2a, roughness: 1 }));
      apron.rotation.x = -Math.PI / 2;
      apron.position.y = -0.01;
      this.scene.add(apron);
    }

    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(3.05, 22), new THREE.MeshStandardMaterial({ map: beach ? wetPitchTexture() : pitchTexture(), roughness: 0.9 }));
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.y = 0.01;
    pitch.receiveShadow = true;
    this.scene.add(pitch);

    // 30-yard circle (dotted)
    const dots = new THREE.Group();
    for (let i = 0; i < 90; i++) {
      const a = (i / 90) * Math.PI * 2;
      const d = new THREE.Mesh(new THREE.CircleGeometry(0.18, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }));
      d.rotation.x = -Math.PI / 2;
      d.position.set(Math.sin(a) * 27.4, 0.015, Math.cos(a) * 27.4);
      dots.add(d);
    }
    if (!beach) this.scene.add(dots);

    const rope = new THREE.Mesh(new THREE.TorusGeometry(BOUNDARY, 0.12, 6, 160), new THREE.MeshStandardMaterial({ color: beach ? 0xff5a36 : 0xffffff, emissive: 0x333333 }));
    rope.rotation.x = Math.PI / 2;
    rope.position.y = 0.12;
    if (!beach) this.scene.add(rope);

    // Stumps at both ends
    for (const end of [-1, 1]) {
      for (const dx of [-0.114, 0, 0.114]) {
        const s = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.71, 8), new THREE.MeshStandardMaterial({ color: 0xf2e6c9 }));
        s.position.set(dx, 0.355, end * STUMPS_Z);
        s.castShadow = true;
        this.scene.add(s);
        if (end === 1) this.stumps.push(s);
      }
      for (const dx of [-0.057, 0.057]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.02, 0.02), new THREE.MeshStandardMaterial({ color: 0xf2e6c9 }));
        b.position.set(dx, 0.72, end * STUMPS_Z);
        this.scene.add(b);
        if (end === 1) this.bails.push(b);
      }
    }
  }

  private buildStadium() {
    // Advertising boards just outside the rope.
    const boardTex = boardTexture();
    boardTex.repeat.x = -boardTex.repeat.x; // seen from inside the cylinder, so mirror it back
    const boards = new THREE.Mesh(
      new THREE.CylinderGeometry(BOUNDARY + 3, BOUNDARY + 3, 1, 128, 1, true),
      new THREE.MeshBasicMaterial({ map: boardTex, side: THREE.BackSide }),
    );
    boards.position.y = 0.5;
    this.scene.add(boards);

    // Tiered stands as a bowl (a lathe of the seating profile).
    const profile = [
      new THREE.Vector2(BOUNDARY + 8, 0), new THREE.Vector2(BOUNDARY + 8, 3),
      new THREE.Vector2(BOUNDARY + 30, 22), new THREE.Vector2(BOUNDARY + 34, 30),
    ];
    this.crowdTex = crowdTexture();
    const stands = new THREE.Mesh(
      new THREE.LatheGeometry(profile, 96),
      new THREE.MeshStandardMaterial({ map: this.crowdTex, side: THREE.DoubleSide, roughness: 1, emissive: 0x111111 }),
    );
    this.scene.add(stands);
    const roof = new THREE.Mesh(
      new THREE.CylinderGeometry(BOUNDARY + 40, BOUNDARY + 34, 2, 96, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x20252f, side: THREE.DoubleSide }),
    );
    roof.position.y = 31;
    this.scene.add(roof);
  }

  private buildLights() {
    this.hemi = new THREE.HemisphereLight(0xdfe8ff, 0x1d3a22, 1.1);
    this.scene.add(this.hemi);
    const key = new THREE.DirectionalLight(0xfff4dc, 2.1);
    this.keyLight = key;
    key.position.set(-30, 60, -20);
    key.target.position.set(0, 0, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    Object.assign(key.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 10, far: 140 });
    this.scene.add(key, key.target);

    if (this.theme === 'beach') {
      // Bright midday sun on the beach.
      this.hemi.color.set(0xcfe9ff);
      this.hemi.groundColor.set(0xd9b77a);
      this.hemi.intensity = 1.5;
      key.intensity = 2.8;
      key.color.set(0xfff1d6);
      const fill = new THREE.DirectionalLight(0xffffff, 0.6);
      fill.position.set(40, 50, 30);
      this.scene.add(fill);
      return;
    }
    // Stars above the stadium.
    const starPos: number[] = [];
    for (let i = 0; i < 500; i++) {
      const a = Math.random() * Math.PI * 2, e = 0.25 + Math.random() * 1.2;
      starPos.push(Math.cos(a) * Math.cos(e) * 400, Math.sin(e) * 400, Math.sin(a) * Math.cos(e) * 400);
    }
    const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3)), new THREE.PointsMaterial({ color: 0xffffff, size: 1.2, sizeAttenuation: false, fog: false }));
    this.scene.add(stars);
    this.stars = stars;
    const fill = new THREE.DirectionalLight(0xdfe8ff, 0.8);
    fill.position.set(40, 50, 30);
    this.scene.add(fill);

    // Four floodlight towers with glowing heads.
    const glow = glowTexture();
    for (const a of [0.8, 2.35, 3.95, 5.5]) {
      const x = Math.sin(a) * (BOUNDARY + 38);
      const z = Math.cos(a) * (BOUNDARY + 38);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.0, 55, 8), new THREE.MeshStandardMaterial({ color: 0x3a3f4a }));
      pole.position.set(x, 27.5, z);
      this.scene.add(pole);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(9, 5, 0.6), new THREE.MeshBasicMaterial({ color: 0xfffbe8 }));
      panel.position.set(x, 56, z);
      panel.lookAt(0, 0, 0);
      this.scene.add(panel);
      const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xfff6d8, transparent: true, depthWrite: false, fog: false }));
      head.position.set(x, 56, z);
      head.scale.set(26, 26, 1);
      this.scene.add(head);
    }
  }

  private shadowBlob(): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.38, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.02;
    return m;
  }

  private human(kit: Kit): Human {
    const h = new Human(this.asset!, kit);
    h.root.add(this.shadowBlob());
    return h;
  }

  private all(): Human[] {
    if (!this.asset) return [];
    return [this.bowler, this.batter, this.nonStriker, this.keeper, this.umpire, ...this.fielders.values()];
  }

  private buildPlayers() {
    if (!this.asset) return;
    for (const r of [this.bowler, this.batter, this.nonStriker, this.keeper, this.umpire]) if (r) this.scene.remove(r.root);
    const fk = this.fieldingKit, bk = this.battingKit;
    const gear = this.theme !== 'beach'; // beach cricket: caps, no helmets or pads
    this.bowler = this.human({ shirt: fk.shirt, trousers: fk.trousers, skin: '#8d5524', cap: fk.cap ?? fk.shirt, backName: this.bowlerName, backNumber: this.bowlerNumber });
    this.batter = this.human({ shirt: bk.shirt, trousers: bk.trousers, skin: '#c68642', helmet: gear, pads: gear, cap: gear ? undefined : bk.cap ?? bk.shirt, bat: true, gloves: '#f5f5f5' });
    this.nonStriker = this.human({ shirt: bk.shirt, trousers: bk.trousers, skin: '#a86b3c', helmet: gear, pads: gear, cap: gear ? undefined : bk.cap ?? bk.shirt, bat: true, gloves: '#f5f5f5' });
    this.keeper = this.human({ shirt: fk.shirt, trousers: fk.trousers, skin: '#e0ac69', pads: gear, gloves: '#f3d36b', cap: fk.cap ?? fk.shirt });
    this.umpire = this.human({ shirt: '#f2f2f2', trousers: '#1e1e1e', skin: '#e0ac69', cap: '#f2f2f2', shoes: '#1e1e1e' });
    for (const r of [this.bowler, this.batter, this.nonStriker, this.keeper, this.umpire]) this.scene.add(r.root);
    this.resetPositions();
  }

  private resetPositions() {
    if (!this.asset) return;
    this.bowler.root.position.set(-1.1, 0, -26);
    this.bowler.root.rotation.y = 0;
    this.bowler.pose = { kind: 'none' };
    this.bowler.setLoco('idle');
    this.batter.root.position.set(-0.32, 0, BAT_Z + 0.25);
    this.batter.root.rotation.y = Math.PI / 2; // side-on, chest to the off side
    this.batter.pose = { kind: 'stance', lift: 0 };
    this.nonStriker.root.position.set(1.3, 0, -9.4);
    this.nonStriker.root.rotation.y = 0;
    this.nonStriker.pose = { kind: 'none' };
    this.nonStriker.setLoco('idle');
    this.keeper.root.position.set(0.2, 0, STUMPS_Z + 2.3);
    this.keeper.root.rotation.y = Math.PI;
    this.keeper.pose = { kind: 'keeper' };
    this.umpire.root.position.set(-1.7, 0, -11.8);
    this.umpire.root.rotation.y = 0;
    this.umpire.pose = { kind: 'none' };
    this.umpireSignal = null;
    this.stumps.forEach((s, i) => { s.position.set([-0.114, 0, 0.114][i], 0.355, STUMPS_Z); s.rotation.set(0, 0, 0); });
    this.bails.forEach((b, i) => { b.position.set([-0.057, 0.057][i], 0.72, STUMPS_Z); b.rotation.set(0, 0, 0); });
    this.stumpsHit = 0;
  }

  /** Name and number on the bowler's back (the TV camera sees it every ball). */
  setBowler(name: string) {
    const surname = name.split(' ').slice(-1)[0].toUpperCase();
    if (surname === this.bowlerName) return;
    this.bowlerName = surname;
    this.bowlerNumber = 1 + (surname.split('').reduce((a, c) => a + c.charCodeAt(0), 0) % 98);
    this.buildPlayers();
  }

  setKits(batting: Colours, fielding: Colours) {
    this.battingKit = batting;
    this.fieldingKit = fielding;
    this.buildPlayers();
    this.fielders.forEach((r) => this.fieldGroup.remove(r.root));
    this.fielders.clear();
  }

  /** World position of a fielding position (angles are measured from the batter). */
  static fieldPos(id: FieldPositionId): THREE.Vector3 {
    const p = POSITION_BY_ID[id];
    const r = p.deep ? 54 : 21;
    const t = (p.angle * Math.PI) / 180;
    return new THREE.Vector3(Math.sin(t) * r, 0, BAT_Z - Math.cos(t) * r);
  }

  setField(field: Field) {
    if (!this.asset) { this.pendingField = field; return; }
    // Remove fielders no longer needed, add new ones; existing ones jog to their new spot.
    for (const [id, rig] of this.fielders) {
      if (!field.includes(id)) { this.fieldGroup.remove(rig.root); this.fielders.delete(id); }
    }
    for (const id of field) {
      const target = CricketWorld.fieldPos(id);
      let rig = this.fielders.get(id);
      if (!rig) {
        rig = this.human({ shirt: this.fieldingKit.shirt, trousers: this.fieldingKit.trousers, skin: ['#8d5524', '#c68642', '#e0ac69', '#f1c27d'][this.fielders.size % 4], cap: this.fieldingKit.cap ?? this.fieldingKit.shirt });
        rig.root.position.copy(target);
        this.fielders.set(id, rig);
        this.fieldGroup.add(rig.root);
      } else {
        this.moveTo(rig, target, 700);
      }
      this.face(rig, new THREE.Vector3(0, 0, BAT_Z));
      rig.pose = { kind: 'none' };
    }
  }

  private face(rig: Human, p: THREE.Vector3) {
    rig.root.rotation.y = Math.atan2(p.x - rig.root.position.x, p.z - rig.root.position.z);
  }

  private moveTo(rig: Human, to: THREE.Vector3, dur: number, face?: THREE.Vector3) {
    this.movers = this.movers.filter((m) => m.rig !== rig);
    this.movers.push({ rig, from: rig.root.position.clone(), to: to.clone(), start: performance.now(), dur, face });
  }

  // ---------- A delivery ----------

  /** Day, dusk or night match: sky, light and floodlight glare. */
  setTimeOfDay(time: 'day' | 'dusk' | 'night') {
    if (time === 'night') {
      this.scene.background = skyTexture();
      (this.scene.fog as THREE.Fog).color.set(0x0e1a33);
      if (this.hemi) this.hemi.intensity = 1.1;
      if (this.keyLight) this.keyLight.intensity = 2.1;
      if (this.stars) this.stars.visible = true;
      this.bloom.strength = 0.55;
      this.renderer.toneMappingExposure = 1.05;
      return;
    }
    const c = document.createElement('canvas');
    c.width = 4; c.height = 256;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 0, 256);
    if (this.theme === 'beach' && time === 'day') {
      this.scene.background = beachSkyTexture();
      (this.scene.fog as THREE.Fog).color.set(0xd7f0fb);
      this.bloom.strength = 0.15;
      this.renderer.toneMappingExposure = 1.0;
      return;
    }
    if (time === 'day') { grad.addColorStop(0, '#3f7fd0'); grad.addColorStop(0.55, '#9cc8ef'); grad.addColorStop(1, '#e8f1f7'); }
    else { grad.addColorStop(0, '#1d2a5c'); grad.addColorStop(0.5, '#a0507a'); grad.addColorStop(0.8, '#f29a55'); grad.addColorStop(1, '#ffd28a'); }
    g.fillStyle = grad; g.fillRect(0, 0, 4, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.scene.background = tex;
    (this.scene.fog as THREE.Fog).color.set(time === 'day' ? 0xbcd6ea : 0x8a5a70);
    if (this.hemi) this.hemi.intensity = time === 'day' ? 1.6 : 1.2;
    if (this.keyLight) { this.keyLight.intensity = time === 'day' ? 2.8 : 2.0; this.keyLight.color.set(time === 'day' ? 0xffffff : 0xffc38a); }
    if (this.stars) this.stars.visible = false;
    this.bloom.strength = time === 'day' ? 0.18 : 0.4;
    this.renderer.toneMappingExposure = time === 'day' ? 1.0 : 1.05;
  }

  /** Slow, cinematic orbit around the ground for menus. */
  private menuStyle: 'orbit' | 'sea' = 'orbit';
  private batterShift = 0;
  /** Move the batter across the crease: -1 one way, 0 middle, 1 the other (screen left). */
  setBatterShift(v: number) {
    this.batterShift = v;
  }
  setMenu(on: boolean, style: 'orbit' | 'sea' = 'orbit') {
    this.menuStyle = style;
    this.camMode = on ? 'menu' : 'tv';
    if (on) { this.mode = 'idle'; this.ball.visible = false; }
  }

  /** Easy mode bowls a little slower so there is more time to react (1 = normal). */
  setFlightScale(f: number) {
    this.flightScale = f;
  }

  /** Starts the run-up. Returns the time (performance.now) the ball reaches the bat. */
  startDelivery(deliveryId: DeliveryId, bowlerKmh: number): { release: number; arrival: number } {
    this.resetPositions();
    this.movers = [];
    this.celebrate = [];
    this.deliveryId = deliveryId;
    this.flightMs = flightTimeMs(bowlerKmh, DELIVERIES[deliveryId]) * this.flightScale;
    this.t0 = performance.now();
    this.release = this.t0 + RUNUP_MS;
    this.arrival = this.release + this.flightMs;
    this.mode = 'runup';
    this.swing = null;
    this.outcomePath = null;
    this.camMode = 'tv';
    this.trailPts = [];
    this.ball.visible = false;
    (this.marker.material as THREE.MeshBasicMaterial).opacity = 0;
    // Fielders walk in as the bowler runs up.
    for (const rig of this.fielders.values()) {
      const p = rig.root.position.clone();
      const toBat = new THREE.Vector3(0, 0, BAT_Z).sub(p).setLength(1.2);
      this.moveTo(rig, p.add(toBat), RUNUP_MS + this.flightMs);
    }
    return { release: this.release, arrival: this.arrival };
  }

  /** The batter plays a shot now. */
  playShot(shot: ShotInput) {
    this.swing = { lofted: shot.lofted, side: shot.angle >= 0 ? 1 : -1 };
    this.swingStart = performance.now();
  }

  private bouncePoint(): THREE.Vector3 {
    const spec = DELIVERIES[this.deliveryId];
    const endX = LINE_X[spec.line] + (spec.deceptive === 'turn-in' ? 0.3 : 0);
    const bz = BOUNCE_Z[spec.length];
    const f = (bz - RELEASE.z) / (BAT_Z - RELEASE.z);
    return new THREE.Vector3(RELEASE.x + (endX - RELEASE.x) * f, 0, bz);
  }

  /** Ball position during the delivery at time `now`. Continues past the bat to the keeper. */
  private deliveryPos(now: number): THREE.Vector3 {
    const spec = DELIVERIES[this.deliveryId];
    let u = (now - this.release) / this.flightMs;
    // A slower ball looks quick early, then arrives late.
    if (spec.deceptive === 'slower') u = u < 0.4 ? u * 1.4 : u < 1 ? 0.56 + (u - 0.4) * (0.44 / 0.6) : u;
    const B = this.bouncePoint();
    const endX = LINE_X[spec.line];
    const C = new THREE.Vector3(endX, HEIGHT_AT_BAT[spec.length], BAT_Z);
    const d1 = RELEASE.distanceTo(B), d2 = B.distanceTo(C);
    const split = d1 / (d1 + d2);
    if (u <= split) {
      const s = u / split;
      const x = RELEASE.x + (B.x - RELEASE.x) * s;
      const z = RELEASE.z + (B.z - RELEASE.z) * s;
      const y = RELEASE.y * (1 - s * s * 0.35 - s * 0.65);
      return new THREE.Vector3(x, Math.max(0, y), z);
    }
    if (u <= 1) {
      const s = (u - split) / (1 - split);
      let x = B.x + (C.x - B.x) * s;
      if (spec.deceptive === 'turn-in') x = B.x + (C.x - 0.05 - B.x) * Math.pow(s, 0.8);
      const z = B.z + (C.z - B.z) * s;
      const y = C.y * Math.sin((s * Math.PI) / 2) + 0.04;
      return new THREE.Vector3(x, y, z);
    }
    // Past the bat: on to the keeper.
    const s = Math.min(1, (u - 1) * 2.2);
    const K = new THREE.Vector3(0.25, 0.75, STUMPS_Z + 2.0);
    return C.clone().lerp(K, s);
  }

  // ---------- The outcome ----------

  /** Plays out the engine's result for the ball. Resolves when the animation ends. */
  playOutcome(record: BallRecord): Promise<void> {
    const r = record.result;
    const shot = record.shot;
    const now = performance.now();
    const startAt = Math.max(now, this.arrival);
    const contact = this.deliveryPos(this.arrival);
    let path: (t: number) => THREE.Vector3;
    let dur = 1400;
    let chase = false;

    const dirOf = (deg: number) => {
      const t = (deg * Math.PI) / 180;
      return new THREE.Vector3(Math.sin(t), 0, -Math.cos(t));
    };
    const toPoint = (target: THREE.Vector3, peak: number, ms: number) => {
      const from = contact.clone();
      return (t: number) => {
        const s = Math.min(1, t / ms);
        const p = from.clone().lerp(target, s);
        p.y = from.y + (target.y - from.y) * s + peak * 4 * s * (1 - s);
        return p;
      };
    };
    const rolling = (target: THREE.Vector3, ms: number) => {
      const from = contact.clone();
      return (t: number) => {
        const s = Math.min(1, t / ms);
        const e = 1 - Math.pow(1 - s, 2.2); // slows down as it rolls
        const p = from.clone().lerp(target, e);
        p.y = Math.max(0.05, from.y * (1 - s * 4)) ;
        return p;
      };
    };

    const missed = !shot || r.quality === 'miss' || r.quality === 'left';
    if (r.extraType === 'wide' || (missed && !r.wicket && !r.lbw)) {
      path = (t) => this.deliveryPos(this.arrival + t);
      dur = 700;
    } else if (r.wicket === 'bowled') {
      const target = new THREE.Vector3(0, 0.3, STUMPS_Z);
      path = toPoint(target, 0, 160);
      dur = 1800;
      window.setTimeout(() => { this.stumpsHit = performance.now(); }, Math.max(0, startAt - now) + 160);
      this.celebrate.push({ rig: this.bowler, start: startAt + 200 });
    } else if (r.lbw) {
      const target = new THREE.Vector3(contact.x, 0.05, BAT_Z + 0.4);
      path = toPoint(target, 0.2, 400);
      dur = 1600;
      this.celebrate.push({ rig: this.bowler, start: startAt + 150 });
      this.celebrate.push({ rig: this.keeper, start: startAt + 150 });
    } else if (r.wicket && r.fielder) {
      const fp = r.fielder === 'keeper' ? new THREE.Vector3(0.25, 1.0, STUMPS_Z + 2.0) : this.fielderHands(r.fielder);
      const dist = contact.distanceTo(fp);
      const ms = Math.max(350, dist * 45);
      if (r.fielder !== 'keeper') {
        const rig = this.fielders.get(r.fielder);
        if (rig) this.moveTo(rig, new THREE.Vector3(fp.x, 0, fp.z), ms * 0.9, contact);
      }
      path = toPoint(fp, r.fielder === 'keeper' ? 0.1 : Math.min(26, dist * 0.45), ms);
      dur = ms + 1300;
      chase = dist > 25;
      const catcher = r.fielder === 'keeper' ? this.keeper : this.fielders.get(r.fielder);
      if (catcher) this.celebrate.push({ rig: catcher, start: startAt + ms });
      this.celebrate.push({ rig: this.bowler, start: startAt + ms });
    } else if (shot) {
      const dir = dirOf(shot.angle);
      const runs = r.runsOffBat;
      if (runs === 6) {
        const target = contact.clone().add(dir.clone().multiplyScalar(88));
        target.y = 14;
        path = toPoint(target, 30, 2600);
        dur = 3000;
        chase = true;
      } else if (runs === 4) {
        const target = contact.clone().add(dir.clone().multiplyScalar(BOUNDARY + 4));
        target.y = 0.05;
        path = shot.lofted ? toPoint(target, 9, 2100) : rolling(target, 2100);
        dur = 2500;
        chase = true;
        const f = this.nearestFielder(dir);
        if (f) this.moveTo(f.rig, f.rig.root.position.clone().add(dir.clone().multiplyScalar(6)), 1800, target);
      } else {
        // Into a fielder (dot ball, singles, twos).
        const f = this.nearestFielder(dir);
        const stop = f ? f.pos.clone() : contact.clone().add(dir.clone().multiplyScalar(runs === 0 ? 12 : 32));
        const along = contact.clone().add(dir.clone().multiplyScalar(Math.min(contact.distanceTo(stop), runs === 0 ? 18 : 45)));
        along.y = 0.05;
        const ms = 700 + contact.distanceTo(along) * 28;
        path = shot.lofted ? toPoint(along, 6, ms) : rolling(along, ms);
        if (f) this.moveTo(f.rig, along, ms * 0.95, contact);
        dur = ms + (runs > 0 ? 900 * runs : 400);
        chase = contact.distanceTo(along) > 28;
        if (runs > 0) this.runBetweenWickets(runs, startAt + 150);
      }
    } else {
      path = (t) => this.deliveryPos(this.arrival + t);
    }

    // The umpire signals the result.
    const sig = r.extraType === 'wide' ? 'wide' : r.extraType === 'no-ball' ? 'noball'
      : r.lbw ? (r.lbw.onFieldOut ? 'out' : 'notout') : r.wicket ? 'out'
      : r.runsOffBat === 6 ? 'six' : r.runsOffBat === 4 ? 'four' : null;
    this.umpireSignal = sig ? { sig, at: startAt + (sig === 'six' || sig === 'four' ? 1400 : 700) } : null;

    // Big moments get a slow-motion start and a camera jolt, like a TV replay.
    const big = r.runsOffBat === 6 || r.wicket === 'bowled' || (!!r.wicket && !!r.fielder && r.fielder !== 'keeper');
    this.slowmo = big ? { from: 0, until: 900, factor: 0.4 } : null;
    if (big) {
      dur += 900 * (1 - 0.4);
      window.setTimeout(() => { this.shakeUntil = performance.now() + 450; }, Math.max(0, startAt - now));
    }
    this.outcomePath = path;
    this.outcomeStart = startAt;
    this.outcomeDur = dur;
    this.mode = 'outcome';
    if (chase) window.setTimeout(() => { this.camMode = 'chase'; }, Math.max(0, startAt - now) + 120);
    return new Promise((resolve) => {
      this.outcomeDone = resolve;
    });
  }

  private fielderHands(id: FieldPositionId): THREE.Vector3 {
    const p = this.fielders.get(id)?.root.position ?? CricketWorld.fieldPos(id);
    return new THREE.Vector3(p.x, 1.3, p.z);
  }

  private nearestFielder(dir: THREE.Vector3): { rig: Human; pos: THREE.Vector3 } | null {
    let best: { rig: Human; pos: THREE.Vector3 } | null = null;
    let bestAng = 0.45; // ~26 degrees
    for (const rig of this.fielders.values()) {
      const v = rig.root.position.clone().sub(new THREE.Vector3(0, 0, BAT_Z));
      const ang = v.angleTo(dir);
      if (ang < bestAng) { bestAng = ang; best = { rig, pos: rig.root.position.clone() }; }
    }
    return best;
  }

  private runBetweenWickets(runs: number, at: number) {
    const ends = [BAT_Z + 0.2, -9.4];
    const legDur = 1000;
    for (let i = 0; i < runs; i++) {
      window.setTimeout(() => {
        if (this.disposed) return;
        const a = i % 2 === 0;
        this.moveTo(this.batter, new THREE.Vector3(-0.9, 0, a ? ends[1] : ends[0]), legDur);
        this.moveTo(this.nonStriker, new THREE.Vector3(0.9, 0, a ? ends[0] : ends[1]), legDur);
      }, Math.max(0, at - performance.now()) + i * legDur);
    }
  }

  /** Real time since the outcome started → animation time, with optional slow motion. */
  private warp(t: number): number {
    const sm = this.slowmo;
    if (!sm || t <= sm.from) return t;
    const slowSpan = (sm.until - sm.from);
    if (t <= sm.until) return sm.from + (t - sm.from) * sm.factor;
    return sm.from + slowSpan * sm.factor + (t - sm.until);
  }

  // ---------- Frame loop ----------

  /** 2 = full (bloom, shadows, sharp), 1 = no bloom, 0 = low resolution, no shadows. */
  setQuality(q: number) {
    this.quality = Math.max(0, Math.min(2, q));
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(this.quality === 2 ? Math.min(dpr, 2) : this.quality === 1 ? Math.min(dpr, 1.25) : 0.75);
    if (this.keyLight) this.keyLight.castShadow = this.quality >= 1;
    this.resize(this.size.w, this.size.h);
  }

  private render() {
    // Automated tests can pause drawing (the game keeps running) to test timing on slow machines.
    if ((window as unknown as { __ccNoRender?: boolean }).__ccNoRender) return;
    if (this.quality === 2) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  resize(w: number, h: number) {
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.bloom.resolution.set(w / 2, h / 2);
    this.camera.aspect = w / h;
    // Portrait screens look down from higher up (more pitch, less crowd), like a tall broadcast crop.
    const portrait = this.camera.aspect < 1;
    this.tvPos.set(0, portrait ? 7.4 : 4.8, portrait ? -23 : -22);
    this.tvLook.set(0, portrait ? -0.6 : 0.45, 8.6);
    // Keep the pitch framed: about 15 m across at the batter, whatever the screen shape.
    const halfWidth = this.camera.aspect < 1 ? 3.9 : 4.8, dist = this.tvPos.distanceTo(this.tvLook);
    const hfov = 2 * Math.atan(halfWidth / dist);
    const vfov = 2 * Math.atan(Math.tan(hfov / 2) / this.camera.aspect);
    this.camera.fov = Math.max(20, Math.min(50, (vfov * 180) / Math.PI));
    this.camera.updateProjectionMatrix();
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, this.clock.getDelta());
    this.beach?.update(now / 1000);
    if (!this.asset) {
      this.render();
      this.raf = requestAnimationFrame(this.tick);
      return;
    }

    // Movers (fielders, runners)
    for (const m of this.movers) {
      const s = Math.min(1, (now - m.start) / m.dur);
      m.rig.root.position.lerpVectors(m.from, m.to, s);
      const moving = s < 1 && m.from.distanceTo(m.to) > 0.3;
      if (moving) {
        const dir = m.to.clone().sub(m.from);
        m.rig.root.rotation.y = Math.atan2(dir.x, dir.z);
        const speed = m.from.distanceTo(m.to) / (m.dur / 1000); // m/s
        if (speed > 2.2) m.rig.setLoco('run', Math.min(1.6, Math.max(0.8, speed / 6)));
        else m.rig.setLoco('walk', Math.max(0.6, speed / 1.4));
      } else {
        m.rig.setLoco('idle');
        if (m.face) this.face(m.rig, m.face);
      }
    }
    this.movers = this.movers.filter((m) => now - m.start < m.dur + 50);

    // Bowler run-up and action
    if (this.mode === 'runup' || this.mode === 'flight' || this.mode === 'outcome') {
      const t = now - this.t0;
      if (t < RUNUP_MS - 300) {
        const s = t / (RUNUP_MS - 300);
        this.bowler.root.position.set(-1.1 + s * 0.6, 0, -26 + s * 15.2);
        this.bowler.setLoco('run', 1.35);
        this.bowler.pose = { kind: 'none' };
      } else if (t < RUNUP_MS + 450) {
        this.bowler.setLoco('idle');
        this.bowler.pose = { kind: 'bowl', t: Math.min(1, (t - (RUNUP_MS - 300)) / 360) };
        this.bowler.root.position.z = Math.min(-9.6, this.bowler.root.position.z + 0.06);
      } else if (!this.celebrate.some((c) => c.rig === this.bowler && now > c.start)) {
        // Follow-through, drifting off the pitch.
        const s = Math.min(1, (t - RUNUP_MS - 450) / 700);
        this.bowler.root.position.x = -0.5 - s * 3.6;
        this.bowler.root.rotation.y = -0.6 * s;
        this.bowler.pose = { kind: 'none' };
        this.bowler.setLoco(s < 1 ? 'walk' : 'idle');
      }
      // Batter: backlift as the ball is released; shoulders arms if no shot.
      if (!this.swing) {
        const lift = Math.max(0, Math.min(1, (now - (this.release - 250)) / 350));
        this.batter.pose = this.mode === 'outcome' && now > this.arrival - 120
          ? { kind: 'leave', t: (now - this.arrival + 120) / 1000 }
          : { kind: 'stance', lift: lift * 0.85 };
      }
      // Fielders crouch, ready, as the bowler delivers.
      for (const f of this.fielders.values()) {
        const moving = this.movers.some((m) => m.rig === f && now - m.start < m.dur && m.from.distanceTo(m.to) > 1.5);
        f.pose = !moving && (this.mode === 'runup' || this.mode === 'flight') && t > RUNUP_MS - 400 ? { kind: 'ready' } : f.pose.kind === 'ready' ? { kind: 'none' } : f.pose;
      }
    }
    if (this.batter && this.mode !== 'outcome') {
      const targetX = -0.32 + this.batterShift * 0.45;
      this.batter.root.position.x += (targetX - this.batter.root.position.x) * Math.min(1, dt * 10);
    }
    if (this.swing) this.batter.pose = { kind: 'swing', t: Math.min(1, (now - this.swingStart) / 280), lofted: this.swing.lofted, side: this.swing.side };

    // Ball
    if (this.mode === 'runup' && now > this.t0 + 350) {
      // Show the spot where the ball will pitch while the bowler runs in.
      const B = this.bouncePoint();
      this.marker.position.x = B.x;
      this.marker.position.z = B.z;
      (this.marker.material as THREE.MeshBasicMaterial).opacity = 0.95;
    }
    if (this.mode === 'runup' && now >= this.release) this.mode = 'flight';
    if (this.mode === 'flight') {
      this.ball.visible = true;
      this.ball.position.copy(this.deliveryPos(now));
      const B = this.bouncePoint();
      // Pitch marker: where the ball lands, shown as it is released.
      this.marker.position.x = B.x;
      this.marker.position.z = B.z;
      (this.marker.material as THREE.MeshBasicMaterial).opacity = now < this.release + (this.arrival - this.release) * 0.6 ? 0.95 : Math.max(0, 0.95 - (now - this.release) / 1400);
    } else if (this.mode === 'outcome' && this.outcomePath) {
      const t = this.warp(now - this.outcomeStart);
      if (t < 0) this.ball.position.copy(this.deliveryPos(now));
      else this.ball.position.copy(this.outcomePath(t));
      this.ball.visible = true;
      if (now - this.outcomeStart > this.outcomeDur && this.outcomeDone) {
        const done = this.outcomeDone;
        this.outcomeDone = null;
        done();
      }
    }
    // Trail
    if (this.ball.visible) {
      this.trailPts.push(this.ball.position.clone());
      if (this.trailPts.length > 14) this.trailPts.shift();
      this.trail.geometry.setFromPoints(this.trailPts);
    }

    // Stumps flying
    if (this.stumpsHit) {
      const s = Math.min(1, (now - this.stumpsHit) / 700);
      this.stumps.forEach((st, i) => { st.rotation.x = -0.6 * s * (i === 1 ? 1.4 : 0.8); st.rotation.z = (i - 1) * 0.5 * s; });
      this.bails.forEach((b, i) => {
        b.position.set((i ? 0.4 : -0.3) * s, 0.72 + 1.6 * s - 2.4 * s * s, STUMPS_Z + 1.4 * s);
        b.rotation.set(8 * s, 4 * s, 0);
      });
    }

    // Appeals and celebrations
    for (const c of this.celebrate) if (now > c.start) c.rig.pose = { kind: 'appeal', t: (now - c.start) / 1000 };
    if (this.umpireSignal && now > this.umpireSignal.at) this.umpire.pose = { kind: 'signal', sig: this.umpireSignal.sig };

    // Animate every player: motion-captured locomotion plus the cricket pose layer.
    for (const h of this.all()) h.update(dt);

    // Camera
    if (this.camMode === 'menu' && this.menuStyle === 'sea') {
      // Standing on the sand looking out to sea, drifting slowly along the beach.
      const a = Math.sin(now / 16000);
      this.camera.position.set(a * 30, 3.2, BOUNDARY + 6);
      this.lookAt.set(a * 30 + 18, 2.4, BOUNDARY + 120);
    } else if (this.camMode === 'menu') {
      const a = now / 24000;
      this.camera.position.set(Math.sin(a) * 58, 20 + Math.sin(a * 2.3) * 4, Math.cos(a) * 58);
      this.lookAt.set(0, 1.5, 0);
    } else if (this.camMode === 'chase' && this.ball.visible) {
      const b = this.ball.position;
      const want = new THREE.Vector3(b.x * 0.45, Math.max(14, b.y + 12), b.z * 0.45 + (b.z > 0 ? -22 : 22) * 0.4 - 10);
      this.camera.position.lerp(want, 0.06);
      this.lookAt.lerp(b, 0.15);
    } else {
      this.camera.position.lerp(this.tvPos, 0.08);
      this.lookAt.lerp(this.tvLook, 0.08);
    }
    if (now < this.shakeUntil) {
      const k = (this.shakeUntil - now) / 450;
      this.camera.position.x += (Math.random() - 0.5) * 0.25 * k;
      this.camera.position.y += (Math.random() - 0.5) * 0.18 * k;
    }
    this.camera.lookAt(this.lookAt);

    // The crowd bounces a little, more after a big moment.
    if (this.crowdTex) this.crowdTex.offset.y = Math.sin(now / (this.shakeUntil > now - 3000 ? 70 : 260)) * 0.004;

    this.render();
    // Measure the frame rate and step quality down if the device is struggling.
    if (this.lastFrame) {
      this.frameTimes.push(now - this.lastFrame);
      if (this.frameTimes.length >= 40) {
        const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
        if (avg > 38 && this.quality > 0) this.setQuality(this.quality - 1);
        this.frameTimes = [];
      }
    }
    this.lastFrame = now;
    this.raf = requestAnimationFrame(this.tick);
  };

  /** Back to the TV view between balls. */
  settle() {
    this.camMode = 'tv';
    this.mode = 'idle';
    this.ball.visible = false;
    this.trailPts = [];
    this.trail.geometry.setFromPoints([]);
    (this.marker.material as THREE.MeshBasicMaterial).opacity = 0;
    this.celebrate = [];
    this.swing = null;
    this.resetPositions();
    for (const [id, rig] of this.fielders) {
      this.moveTo(rig, CricketWorld.fieldPos(id), 900, new THREE.Vector3(0, 0, BAT_Z));
      rig.pose = { kind: 'none' };
    }
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
