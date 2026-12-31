const GOALS = ['quran', 'family', 'sleep', 'work'];

/**
 * Copies only the fields that Nadrah may save. Returns null if one of them is wrong.
 * The progress numbers and the blocked apps must stay on the phone: Apple's rules for Family Controls forbid sharing usage data.
 */
export function cleanProfile(body) {
  const { openMinutes, lockMinutes, verseOn, goal, goalConsent } = body ?? {};
  const right = [10, 20, 30].includes(openMinutes) && [30, 60, 120].includes(lockMinutes) && typeof verseOn === 'boolean'
    // The goal can show someone's religion, so it is only accepted together with their yes.
    && (goal === undefined || (GOALS.includes(goal) && goalConsent === true));
  return right ? { openMinutes, lockMinutes, verseOn, ...(goal && { goal }) } : null;
}
