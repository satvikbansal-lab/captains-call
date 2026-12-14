import type { Kit } from '@/lib/three/human';
import { RIVALS } from './teams';

// Who appears in each story scene, where it happens, and how each character sounds.

export type Env = 'dressing' | 'lobby' | 'pitch' | 'press' | 'meeting' | 'physio' | 'office' | 'hotel' | 'bus' | 'party';

export interface CastMember {
  name: string;
  kit: Kit;
  voice: { lang: string; pitch: number; rate: number };
  manner?: 'shady';
}

export interface SceneSpec {
  env: Env;
  speaker: CastMember;
  extras: CastMember[];
}

const skin = ['#8d5524', '#c68642', '#e0ac69', '#a86b3c', '#f1c27d'];
const india = (n: number, extra: Partial<Kit> = {}): Kit => ({ shirt: '#1f4fd1', trousers: '#16307a', skin: skin[n % skin.length], cap: '#1f4fd1', ...extra });
const rivalKit = (id: keyof typeof RIVALS, n: number): Kit => ({ shirt: RIVALS[id].colours.primary, trousers: RIVALS[id].colours.secondary, skin: skin[n % skin.length], cap: RIVALS[id].colours.primary });

export const YOU: CastMember = { name: 'You', kit: india(1, { cap: undefined }), voice: { lang: 'en-IN', pitch: 1.05, rate: 1.05 } };
export const NARRATOR = { lang: 'en-GB', pitch: 0.95, rate: 1.0 };

const C = {
  kabir: { name: 'Kabir Sethi', kit: india(0), voice: { lang: 'en-IN', pitch: 0.85, rate: 1.05 } },
  raghav: { name: 'Raghav Iyengar', kit: india(3), voice: { lang: 'en-IN', pitch: 0.75, rate: 0.95 } },
  tanmay: { name: 'Tanmay Kulkarni', kit: india(2), voice: { lang: 'en-IN', pitch: 1.0, rate: 1.0 } },
  ishaan: { name: 'Ishaan Bhatia', kit: india(4), voice: { lang: 'en-IN', pitch: 1.2, rate: 1.1 } },
  coach: { name: 'Coach Anand Varma', kit: { shirt: '#0f1f4a', trousers: '#0f1f4a', skin: '#c68642' }, voice: { lang: 'en-IN', pitch: 0.8, rate: 0.95 } },
  stranger: { name: 'A stranger', kit: { shirt: '#151515', trousers: '#151515', skin: '#c68642', cap: '#0b0b0b', shoes: '#0b0b0b' }, voice: { lang: 'en-GB', pitch: 0.7, rate: 0.9 }, manner: 'shady' as const },
  priya: { name: 'Priya Nair', kit: { shirt: '#6b6f78', trousers: '#2a2d33', skin: '#a86b3c', shoes: '#2a2d33' }, voice: { lang: 'en-IN', pitch: 1.25, rate: 1.05 } },
  officer: { name: 'ICC anti-corruption officer', kit: { shirt: '#1b1b1f', trousers: '#1b1b1f', skin: '#e0ac69', shoes: '#111111' }, voice: { lang: 'en-GB', pitch: 0.85, rate: 0.95 } },
  physio: { name: 'Team physio', kit: { shirt: '#e8f4f4', trousers: '#2f4f4f', skin: '#e0ac69' }, voice: { lang: 'en-IN', pitch: 1.1, rate: 1.0 } },
  nkosi: { name: 'Thabo Nkosi', kit: rivalKit('sa', 0), voice: { lang: 'en-ZA', pitch: 0.8, rate: 1.0 } },
  fenwick: { name: 'Ollie Fenwick', kit: rivalKit('eng', 4), voice: { lang: 'en-GB', pitch: 0.95, rate: 1.1 } },
  calder: { name: 'Mitch Calder', kit: rivalKit('aus', 2), voice: { lang: 'en-AU', pitch: 0.85, rate: 1.05 } },
} satisfies Record<string, CastMember>;

export const SCENES: Record<string, SceneSpec> = {
  'batting-order': { env: 'dressing', speaker: C.kabir, extras: [C.raghav, C.tanmay] },
  'sledge-1': { env: 'pitch', speaker: C.nkosi, extras: [] },
  'celebration-1': { env: 'pitch', speaker: C.nkosi, extras: [] },
  approach: { env: 'lobby', speaker: C.ishaan, extras: [C.stranger] },
  tell: { env: 'dressing', speaker: C.coach, extras: [C.ishaan] },
  selection: { env: 'meeting', speaker: C.coach, extras: [C.tanmay] },
  'sledge-2': { env: 'pitch', speaker: C.fenwick, extras: [] },
  'press-2': { env: 'press', speaker: C.priya, extras: [] },
  investigation: { env: 'office', speaker: C.officer, extras: [{ ...C.officer, name: 'Second officer' }] },
  physio: { env: 'physio', speaker: C.physio, extras: [C.ishaan] },
  'sledge-3': { env: 'pitch', speaker: C.calder, extras: [] },
};

export function sceneFor(cardId: string): SceneSpec {
  return SCENES[cardId] ?? { env: 'dressing', speaker: C.coach, extras: [] };
}

/**
 * Splits a situation into lines: quoted words are spoken by the speaker, the rest
 * by the narrator. Keeps the original order.
 */
export function toLines(text: string, speaker: string): { who: string; text: string; speaker: boolean }[] {
  const out: { who: string; text: string; speaker: boolean }[] = [];
  const re = /["“]([^"”]+)["”]/g;
  let last = 0;
  let m: RegExpExecArray | null;
  const pushNarration = (t: string) => {
    for (const sentence of t.split(/(?<=[.!?])\s+/)) {
      const s = sentence.trim();
      if (s.length > 1) out.push({ who: 'Narrator', text: s, speaker: false });
    }
  };
  while ((m = re.exec(text))) {
    pushNarration(text.slice(last, m.index));
    out.push({ who: speaker, text: m[1].trim(), speaker: true });
    last = m.index + m[0].length;
  }
  pushNarration(text.slice(last));
  // No quotes at all: the speaker tells it.
  if (!out.some((l) => l.speaker)) return out.map((l) => ({ ...l, who: speaker, speaker: true }));
  return out;
}
