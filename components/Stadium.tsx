'use client';

import { useEffect, useRef, useState } from 'react';
import { timingWindows } from '@/lib/engine/deliveries';
import { POSITION_BY_ID } from '@/lib/engine/field';
import type { BallRecord, DeliveryId, Field, ShotInput } from '@/lib/engine/types';
import type { CricketWorld, Colours } from '@/lib/three/world';
import { batCrack, padThud, roar, say, startAudio, stumpsHit, VOICES } from '@/lib/client/audio';

// The 3D stadium plus the batting controls, in the style of broadcast cricket
// games: pick a direction on the shot pad, then tap GROUND or LOFT as the ball
// arrives. Not pressing anything leaves the ball.

export interface StadiumProps {
  field: Field;
  batting: Colours;
  fielding: Colours;
  ballKey: number;
  deliveryId: DeliveryId | null;
  bowlerKmh: number;
  bowlerName: string;
  rivalVoiceLang: string;
  active: boolean; // run-up starts when this turns true
  momentum: boolean;
  record: BallRecord | null; // set after the engine resolves the ball
  onResolve: (shot: ShotInput | null) => void;
  onAnimated: () => void;
}

type Banner = { text: string; tone: 'gold' | 'red' | 'white' | 'blue' } | null;

export default function Stadium(p: StadiumProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<CricketWorld | null>(null);
  const [ready, setReady] = useState(false);
  const [angle, setAngle] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'runup' | 'flight' | 'played'>('idle');
  const [chip, setChip] = useState<{ text: string; colour: string; pos: number } | null>(null);
  const [banner, setBanner] = useState<Banner>(null);
  const [shout, setShout] = useState<{ who: string; text: string } | null>(null);
  const timing = useRef({ arrival: 0, release: 0, done: true });
  const cb = useRef({ onResolve: p.onResolve, onAnimated: p.onAnimated });
  cb.current = { onResolve: p.onResolve, onAnimated: p.onAnimated };

  // Create the 3D world once (three.js is loaded only in the browser).
  useEffect(() => {
    let world: CricketWorld | null = null;
    let ro: ResizeObserver | null = null;
    let cancelled = false;
    import('@/lib/three/world').then(({ CricketWorld: CW }) => {
      if (cancelled || !canvasRef.current) return;
      world = new CW(canvasRef.current);
      worldRef.current = world;
      const fit = () => {
        const r = wrapRef.current!.getBoundingClientRect();
        world!.resize(Math.max(1, r.width), Math.max(1, r.height));
      };
      fit();
      ro = new ResizeObserver(fit);
      ro.observe(wrapRef.current!);
      world.loaded.then(() => { if (!cancelled) setReady(true); });
    });
    return () => {
      cancelled = true;
      ro?.disconnect();
      world?.dispose();
      worldRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (ready) worldRef.current?.setKits(p.batting, p.fielding);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, p.batting.shirt, p.fielding.shirt]);

  useEffect(() => {
    if (ready && p.field.length) worldRef.current?.setField(p.field);
  }, [ready, p.field]);

  useEffect(() => {
    if (ready && p.bowlerName) worldRef.current?.setBowler(p.bowlerName);
  }, [ready, p.bowlerName]);

  // New ball: back to the TV view.
  useEffect(() => {
    setPhase('idle');
    setChip(null);
    setBanner(null);
    setShout(null);
    timing.current.done = true;
    worldRef.current?.settle();
  }, [p.ballKey]);

  // Run-up and delivery.
  useEffect(() => {
    if (!p.active || !ready || !p.deliveryId || !worldRef.current) return;
    const w = timingWindows(p.bowlerKmh, p.momentum);
    const t = worldRef.current.startDelivery(p.deliveryId, p.bowlerKmh);
    timing.current = { arrival: t.arrival, release: t.release, done: false };
    setPhase('runup');
    const toFlight = window.setTimeout(() => setPhase((ph) => (ph === 'runup' ? 'flight' : ph)), Math.max(0, t.release - performance.now() - 250));
    const leave = window.setTimeout(() => {
      if (timing.current.done) return;
      timing.current.done = true;
      setPhase('played');
      setChip({ text: 'Left alone', colour: '#cfd8d3', pos: 0.5 });
      cb.current.onResolve(null);
    }, Math.max(0, t.arrival + w.edge + 60 - performance.now()));
    return () => { window.clearTimeout(toFlight); window.clearTimeout(leave); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.active, p.ballKey, ready]);

  // The engine has decided the ball: play it out, then hand back.
  useEffect(() => {
    if (!p.record || !worldRef.current) return;
    setBanner(bannerFor(p.record));
    reactTo(p.record);
    worldRef.current.playOutcome(p.record).then(() => cb.current.onAnimated());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.record]);

  /** Players shout, the umpire calls, the crowd reacts and the commentator speaks. */
  function reactTo(rec: BallRecord) {
    const r = rec.result;
    const delay = Math.max(0, timing.current.arrival - performance.now());
    const rival = { lang: p.rivalVoiceLang, pitch: 0.9, rate: 1.05 };
    const bowler = p.bowlerName.split(' ')[0];
    let line: { who: string; text: string; voice: typeof rival } | null = null;
    if (r.extraType === 'wide') line = { who: 'Umpire', text: 'Wide ball.', voice: VOICES.umpire };
    else if (r.extraType === 'no-ball') line = { who: 'Umpire', text: 'No ball! Free hit.', voice: VOICES.umpire };
    else if (r.lbw) { line = { who: bowler, text: 'Howzat?!', voice: { ...rival, pitch: 1.1, rate: 1.2 } }; window.setTimeout(padThud, delay); }
    else if (r.wicket === 'bowled') { line = { who: bowler, text: 'Yesss! Get out of here!', voice: rival }; window.setTimeout(() => { stumpsHit(); roar(0.9); }, delay + 160); }
    else if (r.wicket) { line = { who: bowler, text: 'Catch it! Catch it! Yesss!', voice: { ...rival, rate: 1.2 } }; window.setTimeout(() => roar(0.9), delay + 900); }
    else if (r.runsOffBat === 6) window.setTimeout(() => roar(1), delay + 600);
    else if (r.runsOffBat === 4) window.setTimeout(() => roar(0.65), delay + 900);
    else if (r.runsOffBat >= 1) line = { who: 'You', text: ['', 'Yes! One!', 'Two! Come on, two!', 'Push! Three!'][Math.min(3, r.runsOffBat)], voice: VOICES.you };
    if (line) {
      const l = line;
      window.setTimeout(() => { setShout({ who: l.who, text: l.text }); say(l.text, l.voice); }, delay + 250);
    }
    // Commentator, after the shout.
    const call = r.description.replace(/\s+/g, ' ');
    window.setTimeout(() => say(call, VOICES.commentator, { queue: true }), delay + (line ? 1300 : 500));
  }

  function play(lofted: boolean) {
    startAudio();
    if (timing.current.done || phase === 'idle' || phase === 'played') return;
    const now = performance.now();
    const shot: ShotInput = { angle, lofted, timingErrMs: now - timing.current.arrival };
    timing.current.done = true;
    setPhase('played');
    worldRef.current?.playShot(shot);
    const w = timingWindows(p.bowlerKmh, p.momentum);
    const a = Math.abs(shot.timingErrMs);
    const label = a <= w.perfect ? 'PERFECT TIMING' : a <= w.good ? (shot.timingErrMs < 0 ? 'GOOD · EARLY' : 'GOOD · LATE') : shot.timingErrMs < 0 ? 'TOO EARLY' : 'TOO LATE';
    const colour = a <= w.perfect ? '#3ddc84' : a <= w.good ? '#ffcf4a' : '#ff5a4f';
    const pos = Math.max(0, Math.min(1, 0.5 + shot.timingErrMs / (2 * w.edge)));
    if (a <= w.edge) batCrack(a <= w.perfect ? 1 : a <= w.good ? 0.7 : 0.35, Math.max(0, -shot.timingErrMs));
    setChip({ text: `${label} ${shot.timingErrMs > 0 ? '+' : ''}${Math.round(shot.timingErrMs)}ms`, colour, pos });
    cb.current.onResolve(shot);
  }

  // Keyboard on desktop: arrows aim, Space = ground, Enter/Shift = loft.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') setAngle((a) => Math.min(150, a + 15)); // off side is on the left
      else if (e.key === 'ArrowRight') setAngle((a) => Math.max(-150, a - 15));
      else if (e.key === ' ') { e.preventDefault(); play(false); }
      else if (e.key === 'Enter' || e.key === 'Shift') play(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const live = phase === 'runup' || phase === 'flight';
  return (
    <div className="stadium" ref={wrapRef}>
      <canvas ref={canvasRef} className="stadium-canvas" />
      {!ready && <div className="stadium-loading">Loading players and stadium…</div>}
      {banner && <div className={`banner ${banner.tone}`}>{banner.text}</div>}
      {shout && <div className="shout"><b>{shout.who}:</b> “{shout.text}”</div>}
      {chip && (
        <div className="timing">
          <div className="timing-label" style={{ color: chip.colour }}>{chip.text}</div>
          <div className="timing-bar"><span className="zone" /><span className="needle" style={{ left: `${chip.pos * 100}%`, background: chip.colour }} /></div>
        </div>
      )}
      <div className={`controls ${live ? 'live' : ''}`}>
        <ShotPad angle={angle} onAngle={setAngle} field={p.field} />
        <div className="shot-buttons">
          <button className="shot-btn ground" onPointerDown={(e) => { e.preventDefault(); play(false); }} disabled={!live}>GROUND</button>
          <button className="shot-btn loft" onPointerDown={(e) => { e.preventDefault(); play(true); }} disabled={!live}>LOFT</button>
        </div>
      </div>
    </div>
  );
}

function bannerFor(r: BallRecord): Banner {
  const res = r.result;
  if (res.extraType === 'wide') return { text: 'WIDE', tone: 'blue' };
  if (res.extraType === 'no-ball') return { text: 'NO BALL · FREE HIT', tone: 'red' };
  if (res.freeHitSaved) return { text: 'FREE HIT · NOT OUT', tone: 'blue' };
  if (res.wicket) return { text: `OUT · ${res.wicket.toUpperCase()}`, tone: 'red' };
  if (res.lbw?.onFieldOut) return { text: 'HOWZAT?! OUT LBW', tone: 'red' };
  if (res.lbw) return { text: 'NOT OUT', tone: 'white' };
  if (res.runsOffBat === 6) return { text: 'SIX!', tone: 'gold' };
  if (res.runsOffBat === 4) return { text: 'FOUR!', tone: 'gold' };
  return null;
}

/**
 * Shot direction pad, drawn the way the TV camera sees the ground (from behind the
 * bowler): straight back down the ground is UP, the off side is on the LEFT.
 */
function ShotPad({ angle, onAngle, field }: { angle: number; onAngle: (a: number) => void; field: Field }) {
  const ref = useRef<SVGSVGElement>(null);
  const C = 60, BX = 60, BY = 60;
  function aim(e: React.PointerEvent) {
    const r = ref.current!.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 120 - BX;
    const y = ((e.clientY - r.top) / r.height) * 120 - BY;
    if (Math.hypot(x, y) < 6) return onAngle(0);
    onAngle(Math.max(-165, Math.min(165, Math.round((Math.atan2(-x, -y) * 180) / Math.PI / 5) * 5)));
  }
  const t = (angle * Math.PI) / 180;
  return (
    <svg
      ref={ref}
      className="shotpad"
      viewBox="0 0 120 120"
      onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); aim(e); }}
      onPointerMove={(e) => { if (e.buttons) aim(e); }}
      aria-label="Shot direction"
    >
      <circle cx={C} cy={C} r={57} fill="rgba(20,70,40,0.85)" stroke="rgba(255,255,255,0.6)" />
      <circle cx={C} cy={C} r={24} fill="none" stroke="rgba(255,255,255,0.35)" strokeDasharray="2 3" />
      <rect x={C - 2} y={C - 16} width="4" height="18" fill="#c9b27c" />
      {field.map((id) => {
        const fp = POSITION_BY_ID[id];
        if (!fp) return null;
        const a = (fp.angle * Math.PI) / 180;
        const rr = fp.deep ? 46 : 24;
        return <circle key={id} cx={BX - rr * Math.sin(a)} cy={BY - rr * Math.cos(a)} r="3.2" fill="#ffffff" opacity="0.9" />;
      })}
      <line x1={BX} y1={BY} x2={BX - 50 * Math.sin(t)} y2={BY - 50 * Math.cos(t)} stroke="#ffcf4a" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx={BX - 50 * Math.sin(t)} cy={BY - 50 * Math.cos(t)} r="5" fill="#ffcf4a" />
      <text x="4" y="64" fontSize="8" fill="#fff" opacity="0.8">OFF</text>
      <text x="116" y="64" fontSize="8" fill="#fff" opacity="0.8" textAnchor="end">LEG</text>
    </svg>
  );
}
