/**
 * Answer checking used by the server when a team collects an object.
 *
 * Accepts, after lowercasing and stripping everything except letters/digits:
 *  - an exact match ("Open Air Theatre" == "open-air theatre")
 *  - either side of an arrow answer ("LOOT → TOOL" accepts "loot" or "tool")
 *  - the answer embedded in a longer reply ("it's an echo" for "Echo")
 * A fragment of the answer ("ech" for "Echo") is NOT accepted.
 */
const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export function isAnswerCorrect(expected: string, given: string): boolean {
  const user = clean(given || '');
  const target = clean(expected || '');
  if (!target) return true; // object has no question
  if (!user) return false;
  if (user === target) return true;

  if (expected.includes('→')) {
    const parts = expected.split('→').map(clean).filter(Boolean);
    if (parts.some((p) => user === p || (p.length >= 3 && user.includes(p)))) return true;
  }

  return target.length >= 3 && user.includes(target);
}
