/**
 * Copies only the fields that Nadrah may save. Returns null if one of them is wrong.
 * Everything else that the phone sends is ignored. The goal stays on the phone, because it can show someone's religion.
 * The progress numbers and the blocked apps must stay on the phone: Apple's rules for Family Controls forbid sharing usage data.
 */
export function cleanProfile(body) {
  const { openMinutes, lockMinutes } = body ?? {};
  const right = [10, 20, 30].includes(openMinutes) && [30, 60, 120].includes(lockMinutes);
  return right ? { openMinutes, lockMinutes } : null;
}
