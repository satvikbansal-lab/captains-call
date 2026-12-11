import * as THREE from 'three';

// Procedural textures drawn on canvases, so the game ships with no image assets.

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, repeat?: [number, number]): THREE.CanvasTexture {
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

/** Outfield with mowing stripes, seen from above. */
export function grassTexture(): THREE.CanvasTexture {
  return canvasTexture(1024, 1024, (g) => {
    const stripes = 16;
    for (let i = 0; i < stripes; i++) {
      g.fillStyle = i % 2 ? '#2f7d3a' : '#378c43';
      g.fillRect(0, (i * 1024) / stripes, 1024, 1024 / stripes);
    }
    // subtle noise
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = `rgba(0,0,0,${Math.random() * 0.06})`;
      g.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2);
    }
  });
}

/** The 22-yard strip with creases, worn patches and footmarks. */
export function pitchTexture(): THREE.CanvasTexture {
  return canvasTexture(128, 1024, (g) => {
    const grd = g.createLinearGradient(0, 0, 128, 0);
    grd.addColorStop(0, '#b89a62');
    grd.addColorStop(0.5, '#d4bd8a');
    grd.addColorStop(1, '#b89a62');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 1024);
    for (let i = 0; i < 2500; i++) {
      g.fillStyle = `rgba(90,60,20,${Math.random() * 0.12})`;
      g.fillRect(Math.random() * 128, Math.random() * 1024, 2, 2);
    }
    // worn areas at both ends
    for (const y of [120, 904]) {
      const r = g.createRadialGradient(64, y, 4, 64, y, 70);
      r.addColorStop(0, 'rgba(120,85,40,0.35)');
      r.addColorStop(1, 'rgba(120,85,40,0)');
      g.fillStyle = r;
      g.fillRect(0, y - 80, 128, 160);
    }
    g.strokeStyle = 'rgba(255,255,255,0.95)';
    g.lineWidth = 3;
    // popping and bowling creases at both ends (pitch is 20.12 m; texture 1024 px)
    const pxPerM = 1024 / 22;
    const ends = [1 * pxPerM, 1024 - 1 * pxPerM];
    for (const e of ends) {
      const dir = e < 512 ? 1 : -1;
      g.beginPath(); g.moveTo(0, e); g.lineTo(128, e); g.stroke(); // bowling crease (stumps)
      g.beginPath(); g.moveTo(0, e + dir * 1.22 * pxPerM); g.lineTo(128, e + dir * 1.22 * pxPerM); g.stroke(); // popping crease
      g.beginPath(); g.moveTo(22, e - dir * 6); g.lineTo(22, e + dir * 1.22 * pxPerM); g.stroke(); // return creases
      g.beginPath(); g.moveTo(106, e - dir * 6); g.lineTo(106, e + dir * 1.22 * pxPerM); g.stroke();
    }
  });
}

/** Packed crowd for the stands: rows of coloured shirts and faces. */
export function crowdTexture(): THREE.CanvasTexture {
  const shirts = ['#1f4fd1', '#ff9933', '#ffffff', '#1f4fd1', '#ffcf4a', '#e84c3d', '#1f4fd1', '#2ecc71', '#ff9933', '#9b59b6'];
  return canvasTexture(1024, 256, (g) => {
    g.fillStyle = '#1a1d24';
    g.fillRect(0, 0, 1024, 256);
    for (let row = 0; row < 16; row++) {
      for (let col = 0; col < 128; col++) {
        const x = col * 8 + (row % 2) * 4 + Math.random() * 2;
        const y = row * 16 + Math.random() * 2;
        g.fillStyle = shirts[Math.floor(Math.random() * shirts.length)];
        g.fillRect(x, y + 6, 6, 8);
        g.fillStyle = ['#e0ac69', '#c68642', '#8d5524', '#f1c27d'][Math.floor(Math.random() * 4)];
        g.beginPath();
        g.arc(x + 3, y + 4, 2.6, 0, Math.PI * 2);
        g.fill();
      }
    }
  }, [6, 3]);
}

/** Advertising boards around the rope (fictional sponsors). */
export function boardTexture(): THREE.CanvasTexture {
  const ads = [
    ['CAPTAIN\'S CALL', '#0b2d6b', '#ffcf4a'],
    ['PLAY FAIR · REPORT ANY APPROACH', '#7a0d1a', '#ffffff'],
    ['MESA CRICKET CLUB', '#0f5132', '#ffffff'],
    ['SIX MACHINE ENERGY', '#111111', '#ff9933'],
  ];
  return canvasTexture(2048, 64, (g) => {
    const w = 2048 / ads.length;
    ads.forEach(([text, bg, fg], i) => {
      g.fillStyle = bg;
      g.fillRect(i * w, 0, w, 64);
      g.fillStyle = fg;
      g.font = 'bold 34px Arial Narrow, Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, i * w + w / 2, 33);
    });
  }, [6, 1]);
}

/** Night sky gradient for the background. */
export function skyTexture(): THREE.CanvasTexture {
  return canvasTexture(16, 256, (g) => {
    const grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, '#050a18');
    grd.addColorStop(0.6, '#0e1a33');
    grd.addColorStop(1, '#25324d');
    g.fillStyle = grd;
    g.fillRect(0, 0, 16, 256);
  });
}

/** Soft round glow used for floodlights and the ball trail. */
export function glowTexture(color = '255,250,220'): THREE.CanvasTexture {
  return canvasTexture(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, `rgba(${color},1)`);
    r.addColorStop(0.25, `rgba(${color},0.5)`);
    r.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  });
}

/** Fine noise used as a bump map so the grass catches the light. */
export function grassBumpTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (g) => {
    const img = g.createImageData(256, 256);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 110 + Math.random() * 120;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, [60, 60]);
}
