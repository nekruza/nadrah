import { unlink } from '../server/apple.js';

// Temporary. Apple answers "invalid_grant" to a false code if our key is right, and "invalid_client" if it is wrong.
// It shows only the shape of the saved text, never the text.
export async function GET() {
  const key = process.env.APPLE_PRIVATE_KEY;
  const error = await unlink('false-code', 'nobody').then(() => null, (e) => e);
  return Response.json({
    found: error?.message.match(/invalid_\w+/)?.[0] ?? error?.name,
    saved: key !== undefined,
    starts: key?.trim().startsWith('-----BEGIN PRIVATE KEY-----'),
    ends: key?.trim().endsWith('-----END PRIVATE KEY-----'),
    lines: key?.trim().split('\n').length,
  });
}
