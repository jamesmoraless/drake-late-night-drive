import { describe, expect, it } from 'vitest';
import { parseChallenge, shareText } from '../src/share';

describe('share string', () => {
  it('is a copyable Wordle-style summary', () => {
    const text = shareText('2026-12-10', ['obvious', 'legendary', 'stall', 'rare', 'solid'], 5.42, 'https://example.com/');
    expect(text.split('\n')).toEqual([
      'Drake: Late Night Drive #10',
      '5.42 km → Fort York',
      '⬜🟪🟥🟩🟨',
      '▪️▪️▪️▪️▪️▪️🚗▫️▫️▫️🗼',
      'Think you know Drake better? Beat my 5.42 km:',
      'https://example.com/?beat=5.42&day=10',
    ]);
  });

  it('adds a line for the tower and for the walk of shame', () => {
    expect(shareText('2026-12-10', ['rare', 'rare', 'rare', 'rare', 'rare'], 7.6, 'u').split('\n')[1]).toBe('7.60 km → CN Tower · Views from the top');
    expect(shareText('2026-12-10', ['stall', 'stall', 'stall', 'stall', 'obvious'], 0.3, 'u').split('\n')[1]).toContain('· Walk of shame');
  });

  it('reads a challenge back out of the shared link', () => {
    const url = new URL(shareText('2026-12-10', ['rare'], 5.42, 'https://example.com/').split('\n').at(-1)!);
    expect(parseChallenge(url.search)).toEqual({ km: 5.42, day: 10 });
  });

  it('ignores challenge links that are not plain numbers in range', () => {
    for (const bad of ['', '?beat=9&day=1', '?beat=-1&day=1', '?beat=abc&day=1', '?beat=5', '?beat=5&day=0', '?beat=5&day=<b>', '?beat=1e3&day=2', '?beat=5.123&day=2']) {
      expect(parseChallenge(bad)).toBeNull();
    }
  });

  it('parks the car at the tower for a full run', () => {
    expect(shareText('2026-12-01', ['rare', 'rare', 'rare', 'rare', 'rare'], 8, 'u')).toContain('🚗🗼');
  });
});
