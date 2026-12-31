import * as apple from './apple.js';
import * as accounts from './accounts.js';
import { cleanFeedback } from './feedback.js';
import { cleanProfile } from './profile.js';
import { decrypt, encrypt, hash, newSecret } from './secrets.js';
import { readTip as readAppleTip } from './tips.js';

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
export function handlers({ keys, sql, tokenFor = apple.tokenFor, unlink = apple.unlink, readTip = readAppleTip } = {}) {
  const secretOf = (request) => request.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];

  /** Runs the work only for someone who is signed in. `body` is null if it is missing, broken or far too long. */
  const signedIn = (work) => (request) => run(async () => {
    const secret = secretOf(request);
    const person = secret && await accounts.personWith(hash(secret), sql);
    if (!person) return answer(401, { error: 'not_signed_in' });
    const text = request.method === 'GET' ? '' : await request.text();
    let body = null;
    try { if (text.length <= 20_000) body = JSON.parse(text); } catch { /* stays null */ }
    return work(person, body);
  });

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
      const secret = secretOf(request);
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

    readProfile: signedIn(async (person) => answer(200, await accounts.readProfile(person, sql))),

    saveProfile: signedIn(async (person, body) => {
      const profile = cleanProfile(body);
      if (!profile) return answer(400, { error: 'bad_request' });
      await accounts.saveProfile(person, profile, sql);
      return answer(200, { ok: true });
    }),

    addTip: signedIn(async (person, body) => {
      const tip = typeof body?.signedTransaction === 'string' ? await readTip(body.signedTransaction) : null;
      if (!tip) return answer(400, { error: 'not_a_tip' });
      return await accounts.saveTip(person, tip, sql) ? answer(200, { ok: true }) : answer(409, { error: 'other_account' });
    }),

    addFeedback: signedIn(async (person, body) => {
      const feedback = cleanFeedback(body);
      if (!feedback) return answer(400, { error: 'bad_request' });
      return await accounts.saveFeedback(person, feedback, sql) ? answer(200, { ok: true }) : answer(429, { error: 'too_many' });
    }),
  };
}
