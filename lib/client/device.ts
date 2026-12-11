'use client';

// Small browser helpers: text-to-speech voices and the saved best score.
// Browser storage can be unavailable (private mode), so every call is guarded.

export function speak(text: string, lang: string, enabled: boolean) {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    const voice = window.speechSynthesis.getVoices().find((v) => v.lang === lang) ?? window.speechSynthesis.getVoices().find((v) => v.lang.startsWith(lang.slice(0, 2)));
    if (voice) u.voice = voice;
    u.rate = 1.02;
    window.speechSynthesis.speak(u);
  } catch {
    /* voice is a nice-to-have */
  }
}

const KEY = 'captains-call-best';

export function loadBest(): number {
  try {
    return Number(window.localStorage.getItem(KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
}

export function saveBest(score: number) {
  try {
    if (score > loadBest()) window.localStorage.setItem(KEY, String(score));
  } catch {
    /* ignore */
  }
}
