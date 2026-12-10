export const MAX_ANSWER_LENGTH = 80;

/** Trim, collapse whitespace and strip control characters from a raw answer. */
export function cleanAnswer(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_ANSWER_LENGTH);
}

/**
 * Cache/count key for an answer: lowercase, accents and punctuation removed.
 * "God's Plan", "gods plan" and "GODS  PLAN!" all map to "gods plan".
 */
export function answerKey(text: string): string {
  return cleanAnswer(text)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9$]+/g, ' ')
    .trim();
}
