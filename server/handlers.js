import * as apple from './apple.js';
import * as accounts from './accounts.js';
import { decrypt, encrypt, hash, newSecret } from './secrets.js';

const answer = (status, body) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

// Only the short message: the whole error could hold a person's Apple code.
const log = (error) => console.error(error?.message);

const badToken = (error) => error?.code?.startsWith('ERR_J') && error.code !== 'ERR_JWKS_TIMEOUT';

async function run(work) {
  try {
    return await work();
  } catch (error) {
    if (badToken(error)) return answer(401, { error: 'not_signed_in' });
    log(error);
    return answer(503, { error: 'try_again' });
  }
}

/** The tests put in their own Apple keys, Apple answers and database. */
export function handlers({ keys, sql, tokenFor = apple.tokenFor, unlink = apple.unlink } = {}) {
  return {
    signIn: (request) => run(async () => {
      const { identityToken, authorizationCode } = (await request.json().catch(() => null)) ?? {};
      if (typeof identityToken !== 'string' || typeof authorizationCode !== 'string') return answer(400, { error: 'bad_request' });
      const person = await apple.personFrom(identityToken, keys);
      const appleToken = await tokenFor(authorizationCode, person);
      const secret = newSecret();
      await accounts.signIn(person, encrypt(appleToken), hash(secret), sql);
      return answer(200, { session: secret });
    }),

    remove: (request) => run(async () => {
      const secret = request.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];
      // The account goes first: a problem at Apple must never keep someone's account here.
      const account = secret && await accounts.deleteAccount(hash(secret), sql);
      if (!account) return answer(401, { error: 'not_signed_in' });
      let unlinked = true;
      try {
        await unlink(decrypt(account.apple_token));
      } catch (error) {
        log(error);
        unlinked = false;
      }
      return answer(200, { ok: true, unlinked });
    }),
  };
}
