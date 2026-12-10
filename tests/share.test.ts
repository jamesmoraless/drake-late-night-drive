import { describe, expect, it } from 'vitest';
import { shareText } from '../src/share';

describe('share string', () => {
  it('is a copyable Wordle-style summary', () => {
    const text = shareText('2026-12-10', ['obvious', 'legendary', 'stall', 'rare', 'solid'], 5.42, 'https://example.com/');
    expect(text.split('\n')).toEqual([
      'Drake: Late Night Drive #10',
      '5.42 km → Fort York',
      '⬜🟪🟥🟩🟨',
      '▪️▪️▪️▪️▪️▪️🚗▫️▫️▫️🗼',
      'https://example.com/',
    ]);
  });

  it('parks the car at the tower for a full run', () => {
    expect(shareText('2026-12-01', ['rare', 'rare', 'rare', 'rare', 'rare'], 8, 'u')).toContain('🚗🗼');
  });
});
