import { createRemoteJWKSet, decodeJwt, importPKCS8, jwtVerify, SignJWT } from 'jose';

const APPLE = 'https://appleid.apple.com';
// An iPhone app signs in with its bundle ID, so no Services ID is needed.
export const APP_ID = 'app.nadrah.ios';
// These two only name the team and the key. The secret key itself is in Vercel's settings.
const TEAM_ID = 'VUKPT4976J';
const KEY_ID = 'PK876T4D4K';

const appleKeys = createRemoteJWKSet(new URL(`${APPLE}/auth/keys`));

/** Checks that Apple made this token for Nadrah just now, and returns Apple's code for the person. Throws if not. */
export async function personFrom(identityToken, keys = appleKeys) {
  const { payload } = await jwtVerify(identityToken, keys, {
    issuer: APPLE, audience: APP_ID, algorithms: ['RS256'], maxTokenAge: '10m', clockTolerance: 30, requiredClaims: ['sub', 'exp'],
  });
  return payload.sub;
}

/** The key works in Vercel with or without its first and last lines ("BEGIN" and "END"). */
export function wholeKey(text) {
  const middle = text.replaceAll('\\n', '').replace(/-----[A-Z ]+-----/g, '').replace(/\s/g, '');
  return `-----BEGIN PRIVATE KEY-----\n${middle}\n-----END PRIVATE KEY-----`;
}

async function clientSecret() {
  const key = await importPKCS8(wholeKey(process.env.APPLE_PRIVATE_KEY), 'ES256');
  return new SignJWT()
    .setProtectedHeader({ alg: 'ES256', kid: KEY_ID })
    .setIssuer(TEAM_ID)
    .setSubject(APP_ID)
    .setAudience(APPLE)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(key);
}

async function askApple(path, fields) {
  const answer = await fetch(APPLE + path, {
    method: 'POST',
    body: new URLSearchParams({ client_id: APP_ID, client_secret: await clientSecret(), ...fields }),
    signal: AbortSignal.timeout(8000),
  });
  if (!answer.ok) throw new Error(`Apple answered ${answer.status} to ${path}: ${(await answer.text()).slice(0, 200)}`);
  return answer;
}

/** Ends the link between this person's Apple account and Nadrah. */
export async function unlink(authorizationCode, person) {
  const tokens = await (await askApple('/auth/token', { grant_type: 'authorization_code', code: authorizationCode })).json();
  // This token comes straight from Apple over HTTPS, so its signature needs no second check.
  if (decodeJwt(tokens.id_token).sub !== person) throw new Error('The code belongs to another person');
  await askApple('/auth/revoke', { token: tokens.refresh_token, token_type_hint: 'refresh_token' });
}
