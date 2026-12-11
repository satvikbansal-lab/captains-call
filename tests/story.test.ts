import { describe, expect, it } from 'vitest';
import { ending, nextVisibleCard, STORY, START_METERS } from '@/lib/data/story';

const level2 = STORY.filter((c) => c.level === 2 && c.when === 'pre');

describe('story flow', () => {
  it('shows "The tell" only if the player kept quiet about the approach', () => {
    const afterApproach = level2.findIndex((c) => c.id === 'approach') + 1;
    const quiet = nextVisibleCard(level2, afterApproach, { battingOrder: 'legend-first', reportedApproach: false });
    const reported = nextVisibleCard(level2, afterApproach, { battingOrder: 'legend-first', reportedApproach: true });
    expect(level2[quiet].id).toBe('tell');
    expect(level2[reported].id).toBe('selection');
  });
  it('the investigation only happens if the approach was not reported', () => {
    const l3 = STORY.filter((c) => c.level === 3 && c.when === 'pre');
    expect(l3[nextVisibleCard(l3, 0, { battingOrder: 'legend-first', reportedApproach: true })].id).toBe('physio');
  });
});

describe('endings', () => {
  const m = START_METERS;
  it('winning while hiding the approach is the villain ending', () => {
    expect(ending(true, true, m, { battingOrder: 'legend-first', reportedApproach: false, flaggedTell: false, toldInvestigators: false }).id).toBe('villain');
  });
  it('telling the investigators avoids the villain ending', () => {
    expect(ending(true, true, m, { battingOrder: 'legend-first', reportedApproach: false, toldInvestigators: true }).id).toBe('united');
  });
  it('a broken dressing room spoils the win', () => {
    expect(ending(true, true, { ...m, chemistry: -1 }, { battingOrder: 'legend-first', reportedApproach: true }).id).toBe('broken');
  });
  it('losing the final is the revenge ending', () => {
    expect(ending(false, true, m, { battingOrder: 'legend-first' }).id).toBe('revenge');
  });
});
