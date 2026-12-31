const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const version = (value) => (/^[\w.() -]{1,40}$/.test(value ?? '') ? String(value) : null);

/** Copies only the fields that are saved. Returns null if the id or the text is missing or wrong. The versions may be missing. */
export function cleanFeedback(body) {
  const { id, text, appVersion, iosVersion } = body ?? {};
  if (typeof id !== 'string' || typeof text !== 'string' || !uuid.test(id)) return null;
  // The database can't hold a zero character or half an emoji.
  const message = text.replaceAll('\0', '').toWellFormed().trim();
  if (message.length === 0 || message.length > 2000) return null;
  return { id: id.toLowerCase(), message, appVersion: version(appVersion), iosVersion: version(iosVersion) };
}
