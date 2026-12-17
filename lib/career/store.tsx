'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from 'react';
import { TOPICS } from './characters';
import { addActivity, afterMatch, applyEffects, newCareer, resolveEvent, type NewPlayer } from './progression';
import type { Session } from './session';
import type { CareerState, CharId, Effects, MatchRecord, Settings } from './types';

// One store for the whole career (React context + reducer), saved to the browser
// after every change. A match in progress is saved too, so a refresh mid-over
// resumes exactly where you were.

const DEFAULT_KEY = 'captains-call-career-v1';

type Action =
  | { type: 'load'; state: CareerState | null }
  | { type: 'new'; player: NewPlayer }
  | { type: 'resolve'; eventId: string; choiceId: string }
  | { type: 'talk'; charId: CharId; topicId: string; effects?: Effects }
  | { type: 'match-done'; record: MatchRecord }
  | { type: 'exhibition-done'; record: MatchRecord }
  | { type: 'settings'; settings: Partial<Settings> }
  | { type: 'flags'; flags: Record<string, string | number | boolean>; effects?: Effects }
  | { type: 'rest' }
  | { type: 'read'; id: string }
  | { type: 'reset' };

function reducer(s: CareerState | null, a: Action): CareerState | null {
  switch (a.type) {
    case 'load': return a.state;
    case 'new': return newCareer(a.player);
    case 'reset': return null;
  }
  if (!s) return s;
  switch (a.type) {
    case 'resolve': return resolveEvent(s, a.eventId, a.choiceId);
    case 'talk': {
      const once = `${a.charId}:${a.topicId}`;
      const next = a.effects ? applyEffects(s, a.effects) : s;
      return { ...next, talkedToday: [...next.talkedToday, once] };
    }
    case 'match-done': return afterMatch(s, a.record);
    case 'exhibition-done': {
      const t = applyEffects(s, { confidence: a.record.result === 'won' ? 2 : 0 });
      return addActivity(t, [{ kind: 'info', title: `Exhibition at ${a.record.venue}`, detail: `${a.record.result === 'won' ? 'Won' : a.record.result === 'tied' ? 'Tied' : 'Lost'} ${a.record.margin}. Exhibition matches do not count towards your career stats.` }]);
    }
    case 'settings': return { ...s, settings: { ...s.settings, ...a.settings } };
    case 'flags': return applyEffects({ ...s, flags: { ...s.flags, ...a.flags } }, a.effects ?? {});
    case 'rest': return addActivity({ ...applyEffects(s, { fatigue: -30, confidence: 2 }), day: s.day + 1, talkedToday: [] }, [{ kind: 'info', title: 'Rest day', detail: 'You slept in, did a recovery session and feel fresher.' }]);
    case 'read': return { ...s, activity: s.activity.map((x) => (x.id === a.id ? { ...x, done: true } : x)) };
  }
  return s;
}

interface Store {
  career: CareerState | null;
  loaded: boolean;
  dispatch: (a: Action) => void;
  saveMatch: (m: SavedMatch | null) => void;
  savedMatch: SavedMatch | null;
}

export interface SavedMatch {
  session: Session;
  kind: 'career' | 'exhibition' | 'quick' | 'versus';
  spec?: import('./matchSetup').MatchSpec;
  savedAt: number;
}

const Ctx = createContext<Store | null>(null);

function read<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function write(key: string, v: unknown) {
  try {
    if (v === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage can be full or blocked: the game still runs, it just won't persist */
  }
}

export function CareerProvider({ children, storageKey = DEFAULT_KEY }: { children: ReactNode; storageKey?: string }) {
  const KEY = storageKey;
  const MATCH_KEY = storageKey.replace('career', 'match');
  const [career, dispatch] = useReducer(reducer, null);
  const [loaded, setLoaded] = useState(false);
  const [savedMatch, setSavedMatch] = useState<SavedMatch | null>(null);

  useEffect(() => {
    const s = read<CareerState>(KEY);
    dispatch({ type: 'load', state: s && s.version === 1 ? s : null });
    setSavedMatch(read<SavedMatch>(MATCH_KEY));
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) write(KEY, career);
  }, [career, loaded, KEY]);

  const saveMatch = useCallback((m: SavedMatch | null) => {
    setSavedMatch(m);
    write(MATCH_KEY, m);
  }, [MATCH_KEY]);

  const value = useMemo(() => ({ career, loaded, dispatch, saveMatch, savedMatch }), [career, loaded, saveMatch, savedMatch]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCareer(): Store {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCareer must be used inside CareerProvider');
  return v;
}

export function topicsFor(s: CareerState, id: CharId) {
  return (TOPICS[id] ?? []).filter((t) => !t.available || t.available(s)).map((t) => ({ ...t, used: s.talkedToday.includes(`${id}:${t.id}`) }));
}
