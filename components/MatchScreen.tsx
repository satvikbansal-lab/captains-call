'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Stadium from './Stadium';
import StoryScreen from './StoryScreen';
import type { CoachPlan, CoachRequest } from '@/lib/ai/fallbackCoach';
import type { UmpireReply } from '@/lib/ai/umpire';
import { fetchCoachPlan, fetchCommentary, fetchUmpire } from '@/lib/client/api';
import { say, startAudio } from '@/lib/client/audio';
import { DELIVERIES } from '@/lib/engine/deliveries';
import {
  batterName, bowlBall, bowlerById, confirmLbw, createMatch, eligibleBowlers, playHistorySummary,
  reviewLbw, runsNeeded, startOver, type MatchConfig,
} from '@/lib/engine/match';
import { mulberry32 } from '@/lib/engine/rng';
import type { BallRecord, MatchState, ShotInput } from '@/lib/engine/types';
import type { Choice, Meters, StoryCard, StoryFlags } from '@/lib/data/story';
import { PLAYER_TEAM, type RivalTeam } from '@/lib/data/teams';

export interface MatchSummary {
  status: 'won' | 'lost';
  runs: number;
  target: number;
  ballsLeft: number;
  wicketsInHand: number;
  perfects: number;
  superOver: boolean;
  points: number;
}

// overbreak → (mid story card) → ready → bowling → animating → outcome/review → …
type Phase = 'overbreak' | 'mid' | 'ready' | 'bowling' | 'animating' | 'outcome' | 'review' | 'tied';

interface Props {
  config: MatchConfig;
  rival: RivalTeam;
  level: number;
  stage: string;
  meters: Meters;
  flags: StoryFlags;
  pastChoices: string[];
  midCards: StoryCard[];
  momentumAvailable: boolean;
  voice: boolean;
  onMidChoice: (card: StoryCard, c: Choice) => void;
  onFinish: (s: MatchSummary) => void;
}

const BATTING_KIT = { shirt: PLAYER_TEAM.colours.primary, trousers: '#16307a', cap: PLAYER_TEAM.colours.primary };

export default function MatchScreen(props: Props) {
  const { rival } = props;
  const [match, setMatch] = useState<MatchState>(() => createMatch(props.config));
  const [superOver, setSuperOver] = useState(false);
  const [phase, setPhase] = useState<Phase>('overbreak');
  const [plan, setPlan] = useState<CoachPlan | null>(null);
  const [usedPlan, setUsedPlan] = useState<CoachPlan | null>(null);
  const [last, setLast] = useState<BallRecord | null>(null);
  const [umpire, setUmpire] = useState<UmpireReply | null>(null);
  const [comment, setComment] = useState<string | null>(null);
  const [reviewNote, setReviewNote] = useState<string | null>(null);
  const [ballKey, setBallKey] = useState(0);
  const [clock, setClock] = useState(60);
  const [momentumOver, setMomentumOver] = useState<number | null>(null);
  const [midIndex, setMidIndex] = useState(0);
  const [midDone, setMidDone] = useState(props.midCards.length === 0);
  const [superTarget, setSuperTarget] = useState(0);
  const planReq = useRef(0);
  const afterBall = useRef<MatchState | null>(null); // engine state after the ball, shown once the replay ends
  const grudge = props.meters.grudge;
  const fieldingKit = { shirt: rival.colours.primary, trousers: rival.colours.secondary, cap: rival.colours.primary };

  // --- Ask the AI coach for the next ball (and the bowler, at the start of an over) ---
  const requestPlan = useCallback(async (s: MatchState) => {
    const id = ++planReq.current;
    setPlan(null);
    const needBowler = !s.currentBowlerId;
    const req: CoachRequest = {
      rivalId: rival.id,
      level: props.level,
      needBowler,
      eligibleBowlerIds: eligibleBowlers(s).map((b) => b.id),
      currentBowlerId: s.currentBowlerId,
      overNumber: s.overNumber,
      totalOvers: s.totalOvers,
      legalBallsThisOver: s.legalBallsThisOver,
      runsNeeded: runsNeeded(s),
      ballsLeft: s.ballsLeft,
      wicketsInHand: s.wicketsInHand,
      freeHit: s.freeHit,
      bouncersThisOver: s.bouncersThisOver,
      lateFinalOverPenalty: s.lateFinalOverPenalty,
      grudge,
      ballIndex: s.deliveries,
      history: playHistorySummary(s.log),
      wantSledge: s.legalBallsThisOver === 0 || grudge > 0,
    };
    const p = await fetchCoachPlan(req);
    if (id !== planReq.current) return;
    // The over itself starts when the player taps "Play on" (see beginOver).
    const ok = !needBowler || eligibleBowlers(s).some((b) => b.id === p.bowlerId);
    setPlan(ok ? p : { ...p, bowlerId: eligibleBowlers(s)[0].id });
  }, [rival.id, props.level, grudge]);

  useEffect(() => {
    requestPlan(match);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Stop clock between overs (the fielding side has 60 seconds to be ready).
  useEffect(() => {
    if (phase !== 'overbreak') return;
    setClock(60);
    const t = window.setInterval(() => setClock((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(t);
  }, [phase, match.overNumber]);

  const bowler = bowlerById(match, match.currentBowlerId ?? plan?.bowlerId ?? null);
  const shownBowler = last ? bowlerById(match, last.bowlerId) : bowler;
  const isFinalOver = match.overNumber === match.totalOvers;
  const momentum = momentumOver === match.overNumber;
  const replaying = phase === 'animating' || phase === 'outcome' || phase === 'review';

  function beginOver() {
    if (!plan) return;
    if (!match.currentBowlerId) setMatch((m) => (m.currentBowlerId ? m : startOver(m, plan.bowlerId)));
    if (isFinalOver && !midDone && !superOver) {
      setPhase('mid');
      return;
    }
    toReady();
  }

  function toReady() {
    setBallKey((k) => k + 1);
    setLast(null);
    afterBall.current = null;
    setUmpire(null);
    setComment(null);
    setReviewNote(null);
    setPhase('ready');
    if (plan?.sledge) say(plan.sledge, { lang: rival.coach.voiceLang, pitch: 0.9, rate: 1.0 });
  }

  // The batter has played (or left) the ball: the engine decides what happened.
  function onResolve(shot: ShotInput | null) {
    if (!plan) return;
    setUsedPlan(plan);
    const { state, record } = bowlBall(match, { deliveryId: plan.deliveryId, field: plan.field, shot, momentum, grudge });
    afterBall.current = state;
    setLast(record);
    setPhase('animating');
    const r = record.result;
    if (r.ruleRefs.length || r.extraType || r.wicket || r.freeHitSaved) fetchUmpire(r.description, r.ruleRefs).then(setUmpire);
    if (r.runsOffBat >= 4 || r.wicket || state.status !== 'live') {
      fetchCommentary(r.description, `${props.stage}: ${state.runs}/${state.target} target, ${state.ballsLeft} balls left`).then(setComment);
    }
    if (state.status === 'live' && !state.pendingReview) requestPlan(state);
  }

  // The 3D replay has finished: now update the scoreboard.
  function onAnimated() {
    const s = afterBall.current;
    if (!s) return;
    setMatch(s);
    setPhase(s.pendingReview ? 'review' : 'outcome');
  }

  function doReview() {
    const r = reviewLbw(match);
    setMatch(r.state);
    setReviewNote(r.overturned ? `Ball-tracking: ${r.reason} NOT OUT, decision overturned. You keep your review.` : `Ball-tracking: ${r.reason} The decision stands: OUT. Review lost.`);
    fetchUmpire(r.overturned ? 'LBW overturned on review' : 'LBW upheld on review', ['drs', 'lbw']).then(setUmpire);
    setPhase('outcome');
    if (r.state.status === 'live') requestPlan(r.state);
  }

  function walkOff() {
    const s = confirmLbw(match);
    setMatch(s);
    setPhase('outcome');
    if (s.status === 'live') requestPlan(s);
  }

  function next() {
    if (match.status === 'tied' && !superOver) {
      const rng = mulberry32(match.seed + 99);
      setSuperTarget(9 + Math.floor(rng() * 7));
      setPhase('tied');
      return;
    }
    if (match.status !== 'live') return finish(match);
    if (!match.currentBowlerId) setPhase('overbreak');
    else toReady();
  }

  function startSuperOver() {
    const s = createMatch({
      seed: match.seed + 7,
      target: superTarget + 1,
      ballsLeft: 6,
      wicketsInHand: 2,
      startOver: 1,
      totalOvers: 1,
      reviews: match.reviewsLeft,
      bowlers: rival.bowlers.map((b) => ({ ...b, oversLeft: 1 })),
      batters: [match.strikerId, match.nonStrikerId, ...match.battingQueue].map((id) => match.batters.find((b) => b.id === id)!).filter(Boolean),
    });
    setSuperOver(true);
    setMatch(s);
    setLast(null);
    setPlan(null);
    setPhase('overbreak');
    requestPlan(s);
  }

  function finish(s: MatchState) {
    const perfects = s.log.filter((r) => r.result.quality === 'perfect').length;
    const won = s.status === 'won';
    const points = s.runs + perfects * 5 + (won ? s.ballsLeft * 10 + s.wicketsInHand * 20 + 50 : 0);
    props.onFinish({ status: won ? 'won' : 'lost', runs: s.runs, target: s.target, ballsLeft: s.ballsLeft, wicketsInHand: s.wicketsInHand, perfects, superOver, points });
  }

  // --- Mid-match Crossroads card (before the final over) ---
  if (phase === 'mid') {
    const card = props.midCards[midIndex];
    return (
      <StoryScreen
        card={card}
        meters={props.meters}
        flags={props.flags}
        pastChoices={props.pastChoices}
        voice={props.voice}
        onChoose={(c) => {
          props.onMidChoice(card, c);
          if (midIndex + 1 < props.midCards.length) setMidIndex(midIndex + 1);
          else { setMidDone(true); toReady(); }
        }}
      />
    );
  }

  const need = runsNeeded(match);
  const overStr = `${match.overNumber - 1}.${match.legalBallsThisOver}`;
  const wickets = superOver ? 2 - match.wicketsInHand : 10 - match.wicketsInHand;

  return (
    <div className="match">
      <div className="stage">
        <Stadium
          field={replaying && last ? last.field : plan?.field ?? []}
          batting={BATTING_KIT}
          fielding={fieldingKit}
          ballKey={ballKey}
          deliveryId={plan?.deliveryId ?? null}
          bowlerKmh={shownBowler?.kmh ?? 140}
          bowlerName={shownBowler?.name ?? ''}
          rivalVoiceLang={rival.coach.voiceLang}
          active={phase === 'bowling'}
          momentum={momentum}
          record={replaying ? last : null}
          onResolve={onResolve}
          onAnimated={onAnimated}
        />
        {/* TV-style score bug */}
        <div className="bug">
          <div className="bug-main">
            <span className="bug-team">{superOver ? 'SUPER OVER' : 'IND'}</span>
            <span className="bug-score">{match.runs}-{wickets}</span>
            <span className="bug-overs">{overStr}</span>
            <span className="bug-vs">v {rival.short}</span>
          </div>
          <div className="bug-need">
            {match.status === 'live' || match.pendingReview
              ? <>NEED <b>{need}</b> OFF <b>{match.ballsLeft}</b></>
              : match.status === 'won' ? <b>INDIA WIN</b> : match.status === 'tied' ? <b>SCORES LEVEL</b> : <b>{rival.nation.toUpperCase()} WIN</b>}
          </div>
          <div className="bug-sub">
            <span>{batterName(match, match.strikerId)}*</span>
            {shownBowler && <span>{shownBowler.name} · {shownBowler.kmh} kph</span>}
          </div>
        </div>
        <div className="bug-right">
          {match.freeHit && !replaying && <span className="badge free">FREE HIT</span>}
          {momentum && <span className="badge ai">MOMENTUM</span>}
          <span className="badge rules">DRS {match.reviewsLeft}</span>
        </div>
        {phase === 'ready' && plan?.sledge && bowler && (
          <div className="bubble">“{plan.sledge}”<small>{bowler.name}, {rival.nation}</small></div>
        )}
        {phase === 'ready' && plan && (
          <button className="face-btn" onClick={() => { startAudio(); setPhase('bowling'); }}>TAP TO FACE</button>
        )}
      </div>

      <div className={`dock ${phase === 'ready' || phase === 'bowling' || phase === 'animating' ? 'compact' : ''}`}>
        {phase === 'tied' && (
          <div className="card overbreak">
            <h2>It&apos;s a tie!</h2>
            <p className="muted small">Under ICC T20I rules, a tie goes to a Super Over: one over each, two wickets.</p>
            <p style={{ margin: '10px 0' }}>{rival.nation} score <b>{superTarget}</b> in their Super Over. You need <b>{superTarget + 1}</b> off 6 balls.</p>
            <button className="btn" onClick={startSuperOver}>Bat the Super Over</button>
          </div>
        )}

        {phase === 'overbreak' && (
          <div className="card overbreak">
            <div className="ob-row">
              <div>
                <p className="kicker">{superOver ? 'Super Over' : match.overNumber === props.config.startOver ? `${props.stage} · ${rival.nation} to bowl` : 'End of the over'}</p>
                {plan && bowler ? (
                  <p style={{ marginTop: 4 }}>Over {match.overNumber}: <b>{bowler.name}</b><br /><span className="muted small">{bowler.style}, {bowler.kmh} km/h</span></p>
                ) : <p className="muted" style={{ marginTop: 4 }}>{rival.coach.nickname} is setting the field…</p>}
              </div>
              <div className="clock-wrap"><div className="clock">0:{String(clock).padStart(2, '0')}</div><span className="muted tiny">STOP CLOCK</span></div>
            </div>
            {plan && (
              <>
                <p className="coachnote">{rival.coach.name} (“{rival.coach.nickname}”) has set the field. <span className={`badge ${plan.source}`}>{plan.source === 'ai' ? 'AI COACH' : 'RULE COACH'}</span></p>
                <div className="row" style={{ marginTop: 10 }}>
                  {props.momentumAvailable && momentumOver === null && (
                    <button className="btn secondary" onClick={() => setMomentumOver(match.overNumber)}>Crowd Momentum</button>
                  )}
                  <button className="btn" onClick={() => { startAudio(); beginOver(); }}>Play on</button>
                </div>
              </>
            )}
          </div>
        )}

        {(phase === 'ready' || phase === 'bowling') && (
          <p className="hint">Aim on the field pad, then hit <b>GROUND</b> or <b>LOFT</b> as the ball reaches the bat. Do nothing to leave it.</p>
        )}

        {(phase === 'outcome' || phase === 'review') && last && (
          <div className="panel">
            <p className={`outcome ${last.result.runsOffBat >= 4 || last.result.wicket ? 'big' : ''}`}>{last.result.description}</p>
            <p className="muted small">{DELIVERIES[last.deliveryId].label}: {DELIVERIES[last.deliveryId].short.toLowerCase()}.</p>
            {comment && <p className="small">🎙 {comment}</p>}
            {reviewNote && <div className="umpire">{reviewNote}</div>}
            {umpire?.explanation && (
              <div className="umpire">
                <b>Umpire{umpire.source === 'ai' ? ' (AI)' : ''}:</b> {umpire.explanation}
                {umpire.rule?.url && <> · <a href={umpire.rule.url} target="_blank" rel="noreferrer">{umpire.rule.title}</a></>}
              </div>
            )}
            {usedPlan && <CoachNote plan={usedPlan} coach={rival.coach.nickname} />}
            {phase === 'review' ? (
              <div className="row">
                <button className="btn" disabled={match.reviewsLeft <= 0} onClick={doReview}>Review (DRS {match.reviewsLeft})</button>
                <button className="btn secondary" onClick={walkOff}>Walk off</button>
              </div>
            ) : (
              <button className="btn" disabled={match.status === 'live' && !plan} onClick={next}>
                {match.status === 'live' ? (match.currentBowlerId ? (plan ? 'Next ball' : 'Coach is setting the field…') : 'End of over') : 'See result'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Shown after the ball: the coach's reasoning (showing it before would give the delivery away). */
function CoachNote({ plan, coach }: { plan: CoachPlan; coach: string }) {
  return (
    <p className="coachnote">
      <span className={`badge ${plan.source}`}>{plan.source === 'ai' ? 'AI COACH' : 'RULE COACH'}</span> {coach}&apos;s plan: {plan.reason}
      {plan.repaired ? ` (${plan.repaired})` : ''}
      {plan.retrieved.length ? ` · Rules retrieved: ${plan.retrieved.join(', ')}` : ''}
    </p>
  );
}
