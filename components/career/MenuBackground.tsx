'use client';

import { useEffect, useRef, useState } from 'react';
import type { CricketWorld } from '@/lib/three/world';

// The 3D stadium behind the menus: a slow broadcast orbit around the ground.
// Falls back to a dark gradient if WebGL is not available.

export default function MenuBackground({ time = 'night', dim = false, theme = 'stadium' }: { time?: 'day' | 'dusk' | 'night'; dim?: boolean; theme?: 'stadium' | 'beach' }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<CricketWorld | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let world: CricketWorld | null = null;
    let ro: ResizeObserver | null = null;
    let dead = false;
    import('@/lib/three/world')
      .then(({ CricketWorld: CW }) => {
        if (dead || !canvasRef.current) return;
        try {
          world = new CW(canvasRef.current, { theme });
        } catch {
          setFailed(true);
          return;
        }
        worldRef.current = world;
        world.setMenu(true, theme === 'beach' ? 'sea' : 'orbit');
        world.setTimeOfDay(time);
        const fit = () => {
          const r = wrapRef.current?.getBoundingClientRect();
          if (r) world?.resize(Math.max(1, r.width), Math.max(1, r.height));
        };
        fit();
        ro = new ResizeObserver(fit);
        if (wrapRef.current) ro.observe(wrapRef.current);
      })
      .catch(() => setFailed(true));
    return () => {
      dead = true;
      ro?.disconnect();
      world?.dispose();
      worldRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    worldRef.current?.setTimeOfDay(time);
  }, [time]);

  return (
    <div className={`cc-bg ${dim ? 'dim' : ''}`} ref={wrapRef} style={failed ? { background: 'radial-gradient(120% 80% at 50% 0%, #12301f, #07090b)' } : undefined}>
      {!failed && <canvas ref={canvasRef} aria-hidden />}
    </div>
  );
}
