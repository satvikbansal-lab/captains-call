import * as THREE from 'three';

// The beach ground: sand, the sea behind the batter, palm trees, umbrellas,
// beach huts and people watching from their towels. Everything is procedural
// (no image files) and cheap to draw on phones.

function tex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

export function sandTexture(repeat = 10) {
  return tex(512, 512, (g) => {
    g.fillStyle = '#e9d2a0';
    g.fillRect(0, 0, 512, 512);
    // wind ripples
    for (let y = 0; y < 512; y += 9) {
      g.strokeStyle = `rgba(160,120,60,${0.05 + Math.random() * 0.05})`;
      g.lineWidth = 2;
      g.beginPath();
      for (let x = 0; x <= 512; x += 16) g.lineTo(x, y + Math.sin(x / 40 + y) * 3);
      g.stroke();
    }
    for (let i = 0; i < 14000; i++) {
      const v = Math.random();
      g.fillStyle = v < 0.5 ? `rgba(120,90,40,${Math.random() * 0.18})` : `rgba(255,250,235,${Math.random() * 0.25})`;
      g.fillRect(Math.random() * 512, Math.random() * 512, 1.5, 1.5);
    }
  }, [repeat, repeat]);
}

/** Hard, damp sand strip with chalk creases. */
export function wetPitchTexture() {
  return tex(128, 1024, (g) => {
    const grd = g.createLinearGradient(0, 0, 128, 0);
    grd.addColorStop(0, '#b8955c');
    grd.addColorStop(0.5, '#c9a66c');
    grd.addColorStop(1, '#b8955c');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 1024);
    for (let i = 0; i < 4000; i++) {
      g.fillStyle = `rgba(80,55,25,${Math.random() * 0.15})`;
      g.fillRect(Math.random() * 128, Math.random() * 1024, 2, 2);
    }
    // footmarks
    for (let i = 0; i < 40; i++) {
      g.fillStyle = 'rgba(90,60,30,0.18)';
      g.beginPath();
      g.ellipse(30 + Math.random() * 68, Math.random() < 0.5 ? 60 + Math.random() * 120 : 840 + Math.random() * 120, 5, 9, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 3;
    const pxPerM = 1024 / 22;
    for (const end of [-1, 1]) {
      const cy = 512 + end * 10.06 * pxPerM;
      g.beginPath(); g.moveTo(0, cy); g.lineTo(128, cy); g.stroke();
      const py = cy - end * 1.22 * pxPerM;
      g.beginPath(); g.moveTo(0, py); g.lineTo(128, py); g.stroke();
    }
  });
}

function seaTexture() {
  return tex(256, 256, (g) => {
    const grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, '#0f6e9e');
    grd.addColorStop(1, '#2bb3c9');
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 260; i++) {
      g.strokeStyle = `rgba(255,255,255,${0.08 + Math.random() * 0.18})`;
      g.lineWidth = 1 + Math.random() * 1.5;
      const x = Math.random() * 256, y = Math.random() * 256, l = 6 + Math.random() * 18;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 2, x + l, y); g.stroke();
    }
  }, [12, 6]);
}

export function beachSkyTexture() {
  return tex(4, 256, (g) => {
    const grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, '#2f86d6');
    grd.addColorStop(0.5, '#7cc3f0');
    grd.addColorStop(0.82, '#d7f0fb');
    grd.addColorStop(1, '#fff4d6');
    g.fillStyle = grd;
    g.fillRect(0, 0, 4, 256);
  });
}

/** Patchy seaside grass, a bit dry and sandy in places. */
export function beachGrassTexture(repeat = 6) {
  return tex(512, 512, (g) => {
    g.fillStyle = '#7fa646';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 260; i++) {
      const x = Math.random() * 512, y = Math.random() * 512, r = 10 + Math.random() * 40;
      const grd = g.createRadialGradient(x, y, 1, x, y, r);
      const c = Math.random() < 0.5 ? '96,140,52' : Math.random() < 0.5 ? '160,150,80' : '120,160,60';
      grd.addColorStop(0, `rgba(${c},0.55)`);
      grd.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = grd;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 16000; i++) {
      g.fillStyle = Math.random() < 0.5 ? `rgba(40,70,20,${Math.random() * 0.25})` : `rgba(200,210,120,${Math.random() * 0.2})`;
      g.fillRect(Math.random() * 512, Math.random() * 512, 1.5, 2.5);
    }
  }, [repeat, repeat]);
}

/** The worn, sandy square around the pitch. */
export function wornSquareTexture() {
  return tex(256, 512, (g) => {
    g.fillStyle = '#b39a6a';
    g.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = Math.random() < 0.6 ? `rgba(90,70,40,${Math.random() * 0.25})` : `rgba(140,150,80,${Math.random() * 0.3})`;
      g.fillRect(Math.random() * 256, Math.random() * 512, 2, 2);
    }
    // soften the edges into the grass
    const e = g.createLinearGradient(0, 0, 256, 0);
    e.addColorStop(0, 'rgba(127,166,70,0.9)'); e.addColorStop(0.12, 'rgba(127,166,70,0)');
    e.addColorStop(0.88, 'rgba(127,166,70,0)'); e.addColorStop(1, 'rgba(127,166,70,0.9)');
    g.fillStyle = e; g.fillRect(0, 0, 256, 512);
  });
}

const std = (color: number | string, rough = 0.85) => new THREE.MeshStandardMaterial({ color, roughness: rough });

function palm(height: number, lean: number): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = std(0x8a6a43, 1);
  const segs = 7;
  let x = 0;
  for (let i = 0; i < segs; i++) {
    const h = height / segs;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.28 - i * 0.02, 0.34 - i * 0.02, h * 1.05, 7), trunkMat);
    x += lean * (i / segs) * 0.5;
    seg.position.set(x, h * i + h / 2, 0);
    seg.rotation.z = -lean * 0.12;
    g.add(seg);
  }
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f8a3a, roughness: 0.8, side: THREE.DoubleSide });
  for (let i = 0; i < 8; i++) {
    const leaf = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 4.2, 1, 4), leafMat);
    const pos = leaf.geometry.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v);
      pos.setZ(v, -((y + 2.1) ** 2) * 0.09); // droop
      pos.setX(v, pos.getX(v) * (1 - Math.abs(y) / 2.6));
    }
    leaf.geometry.computeVertexNormals();
    leaf.geometry.translate(0, 2.1, 0);
    const holder = new THREE.Group();
    holder.position.set(x, height, 0);
    holder.rotation.y = (i / 8) * Math.PI * 2;
    leaf.rotation.x = Math.PI / 2 - 0.5;
    holder.add(leaf);
    g.add(holder);
  }
  for (let i = 0; i < 3; i++) {
    const coconut = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), std(0x5a3d1e));
    coconut.position.set(x + Math.cos(i * 2) * 0.3, height - 0.25, Math.sin(i * 2) * 0.3);
    g.add(coconut);
  }
  return g;
}

function umbrella(colorA: number, colorB: number): THREE.Group {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6), std(0xeeeeee));
  pole.position.y = 1.2;
  pole.rotation.z = 0.12;
  g.add(pole);
  for (let i = 0; i < 8; i++) {
    const wedge = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.5, 1, 1, true, (i / 8) * Math.PI * 2, Math.PI / 4), new THREE.MeshStandardMaterial({ color: i % 2 ? colorA : colorB, side: THREE.DoubleSide, roughness: 0.7 }));
    wedge.position.set(0.14, 2.45, 0);
    g.add(wedge);
  }
  const towel = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.8), std(colorA, 1));
  towel.rotation.x = -Math.PI / 2;
  towel.position.set(0.9, 0.02, 0.3);
  g.add(towel);
  return g;
}

/** A simple person sitting or standing to watch the game. */
function spectator(shirt: number, skin: number, sitting: boolean): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, sitting ? 0.35 : 0.6, 3, 8), std(shirt, 0.9));
  body.position.y = sitting ? 0.45 : 1.0;
  g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), std(skin, 0.7));
  head.position.y = sitting ? 0.95 : 1.65;
  g.add(head);
  if (sitting) {
    const legs = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.5, 3, 6), std(skin, 0.7));
    legs.rotation.x = Math.PI / 2;
    legs.position.set(0, 0.15, 0.35);
    g.add(legs);
  } else {
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.6, 3, 6), std(0x2b3a55));
      leg.position.set(s * 0.1, 0.4, 0);
      g.add(leg);
    }
  }
  return g;
}

function hut(color: number): THREE.Group {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(3, 2.4, 2.4), std(color, 0.9));
  box.position.y = 1.2;
  g.add(box);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.4, 1.4, 4), std(0xc9a06a, 1));
  roof.position.y = 3.1;
  roof.rotation.y = Math.PI / 4;
  g.add(roof);
  for (let i = 0; i < 6; i++) {
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 2.2), std(0xffffff, 0.9));
    stripe.position.set(-1.25 + i * 0.5, 1.2, 1.21);
    g.add(stripe);
  }
  return g;
}

export interface Beach {
  update(t: number): void;
}

/** Builds everything outside the playing area. `boundary` is the rope radius. */
export function buildBeach(scene: THREE.Scene, boundary: number): Beach {
  // Huge sand plane under everything.
  const sand = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), new THREE.MeshStandardMaterial({ map: sandTexture(60), roughness: 1 }));
  sand.rotation.x = -Math.PI / 2;
  sand.position.y = -0.02;
  sand.receiveShadow = true;
  scene.add(sand);

  // The sea, beyond the batter's end, out to the horizon.
  const seaTex = seaTexture();
  const shore = boundary + 18;
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(900, 500), new THREE.MeshStandardMaterial({ map: seaTex, roughness: 0.25, metalness: 0.15, transparent: true, opacity: 0.97 }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, 0.03, shore + 250);
  scene.add(sea);
  // Wet sand and foam along the shoreline.
  const wet = new THREE.Mesh(new THREE.PlaneGeometry(900, 10), new THREE.MeshStandardMaterial({ color: 0xc4a06a, roughness: 0.4 }));
  wet.rotation.x = -Math.PI / 2;
  wet.position.set(0, 0.0, shore - 4);
  scene.add(wet);
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(900, 1.6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 }));
  foam.rotation.x = -Math.PI / 2;
  foam.position.set(0, 0.05, shore);
  scene.add(foam);
  // Distant headland and a little boat.
  const hill = new THREE.Mesh(new THREE.SphereGeometry(60, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(0x3f7a4a, 1));
  hill.scale.set(2.2, 0.5, 1);
  hill.position.set(-260, -2, shore + 330);
  scene.add(hill);
  const hill2 = new THREE.Mesh(new THREE.SphereGeometry(70, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(0x6b7a52, 1));
  hill2.scale.set(1.4, 0.7, 1);
  hill2.position.set(-170, -4, -40);
  scene.add(hill2);
  const boat = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(6, 1.2, 2), std(0xd9452b));
  boat.add(hull);
  const sail = new THREE.Mesh(new THREE.ConeGeometry(2, 6, 3), std(0xffffff));
  sail.position.y = 3.5;
  boat.add(sail);
  boat.position.set(60, 0.6, shore + 160);
  scene.add(boat);

  // Boundary: a white line, with tall yellow and black flags around it.
  const line = new THREE.Mesh(new THREE.RingGeometry(boundary - 0.12, boundary + 0.12, 160), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  line.rotation.x = -Math.PI / 2;
  line.position.y = 0.03;
  scene.add(line);
  const flagMats = [0xffd400, 0x1a1a1a].map((c) => new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 0.8 }));
  const flags: THREE.Mesh[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + 0.2;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 4.5, 6), std(0xdddddd));
    pole.position.set(Math.sin(a) * (boundary + 3), 2.25, Math.cos(a) * (boundary + 3));
    scene.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0, 6, 1), flagMats[i % 2]);
    flag.position.set(pole.position.x + 0.8, 3.9, pole.position.z);
    flag.rotation.y = a + Math.PI / 2;
    scene.add(flag);
    flags.push(flag);
  }
  // A lighthouse on the rocks.
  const lh = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(2.2 - i * 0.2, 2.4 - i * 0.2, 4, 12), std(i % 2 ? 0xffffff : 0xd7263d, 0.6));
    seg.position.y = 2 + i * 4;
    lh.add(seg);
  }
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 2.5, 10), new THREE.MeshStandardMaterial({ color: 0xfff2b0, emissive: 0xffe08a, emissiveIntensity: 0.6 }));
  lamp.position.y = 25.5;
  lh.add(lamp);
  const rocks = new THREE.Mesh(new THREE.DodecahedronGeometry(7, 0), std(0x55524c, 1));
  rocks.scale.set(1.6, 0.6, 1.2);
  lh.add(rocks);
  lh.position.set(150, 0, shore + 40);
  scene.add(lh);

  // Palms, umbrellas, huts and people around the ground (not on the sea side).
  const rand = (() => { let x = 12345; return () => ((x = (x * 16807) % 2147483647) / 2147483647); })();
  const shirts = [0xff6b6b, 0xffd166, 0x06d6a0, 0x118ab2, 0xffffff, 0xf78c6b, 0x9b5de5, 0x222222];
  const skins = [0x8d5524, 0xc68642, 0xe0ac69, 0xf1c27d, 0x6b4423];
  const people: THREE.Group[] = [];
  for (let i = 0; i < 26; i++) {
    const a = -Math.PI * 0.62 + (i / 25) * Math.PI * 1.24 + Math.PI; // the half of the ring away from the sea
    const r = boundary + 10 + rand() * 30;
    const p = palm(8 + rand() * 6, (rand() - 0.5) * 2);
    p.position.set(Math.sin(a) * r, 0, Math.cos(a) * r);
    p.rotation.y = rand() * Math.PI * 2;
    scene.add(p);
  }
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + 0.1;
    const r = boundary + 4 + rand() * 6;
    const z = Math.cos(a) * r;
    if (z > shore - 6) continue;
    const u = umbrella(shirts[i % shirts.length], 0xffffff);
    u.position.set(Math.sin(a) * r, 0, z);
    u.rotation.y = -a;
    scene.add(u);
  }
  for (let i = 0; i < 70; i++) {
    const a = rand() * Math.PI * 2;
    const r = boundary + 2.5 + rand() * 7;
    const z = Math.cos(a) * r;
    if (z > shore - 5) continue;
    const s = spectator(shirts[Math.floor(rand() * shirts.length)], skins[Math.floor(rand() * skins.length)], rand() < 0.6);
    s.position.set(Math.sin(a) * r, 0, z);
    s.lookAt(0, 0, 0);
    scene.add(s);
    people.push(s);
  }
  for (const [x, z, c] of [[-70, -40, 0x2bb3c9], [-62, -52, 0xff6b6b], [70, -45, 0xffd166], [80, -20, 0x06d6a0]] as [number, number, number][]) {
    const h = hut(c);
    h.position.set(x, 0, z);
    h.lookAt(0, 0, 0);
    scene.add(h);
  }

  return {
    update(t: number) {
      seaTex.offset.x = t * 0.004;
      seaTex.offset.y = Math.sin(t * 0.3) * 0.02;
      foam.position.z = shore + Math.sin(t * 0.9) * 1.6;
      (foam.material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.25 * Math.sin(t * 0.9 + 1);
      boat.position.y = 0.6 + Math.sin(t * 1.3) * 0.15;
      for (let i = 0; i < flags.length; i++) flags[i].rotation.x = Math.sin(t * 4 + i) * 0.12;
      boat.rotation.z = Math.sin(t * 1.1) * 0.05;
      // People cheer a little.
      for (let i = 0; i < people.length; i += 3) people[i].position.y = Math.max(0, Math.sin(t * 3 + i) * 0.05);
    },
  };
}
