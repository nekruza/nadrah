import { unlink } from '../server/apple.js';

// Temporary. Apple answers "invalid_grant" to a false code if our key is right, and "invalid_client" if it is wrong.
export async function GET() {
  const found = await unlink('false-code', 'nobody').then(() => 'unexpected', (e) => e.message.match(/invalid_\w+/)?.[0] ?? 'key_not_readable');
  return Response.json({ found });
}
