import * as apple from './apple.js';
import * as accounts from './accounts.js';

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

/** The tests put in their own Apple keys and database. */
export function handlers({ keys, sql, unlink = apple.unlink } = {}) {
  const read = async (request) => {
    const body = await request.json().catch(() => null);
    return typeof body?.identityToken === 'string' ? body : null;
  };

  return {
    signIn: (request) => run(async () => {
      const body = await read(request);
      if (!body) return answer(400, { error: 'bad_request' });
      await accounts.addAccount(await apple.personFrom(body.identityToken, keys), sql);
      return answer(200, { ok: true });
    }),

    remove: (request) => run(async () => {
      const body = await read(request);
      if (!body || typeof body.authorizationCode !== 'string') return answer(400, { error: 'bad_request' });
      const person = await apple.personFrom(body.identityToken, keys);
      // The account goes first: a problem at Apple must never keep someone's account here.
      await accounts.deleteAccount(person, sql);
      let unlinked = true;
      try {
        await unlink(body.authorizationCode, person);
      } catch (error) {
        log(error);
        unlinked = false;
      }
      return answer(200, { ok: true, unlinked });
    }),

    notice: (request) => run(async () => {
      const { payload } = (await request.json().catch(() => null)) ?? {};
      if (typeof payload !== 'string') return answer(400, { error: 'bad_request' });
      const event = await apple.readNotice(payload, keys);
      if (['consent-revoked', 'account-delete', 'account-deleted'].includes(event?.type)) {
        // Apple's guide shows this time in seconds, but real messages have been seen with milliseconds.
        const time = Number(event.event_time);
        await accounts.deleteAccountMadeBefore(event.sub, new Date(time < 1e11 ? time * 1000 : time), sql);
      }
      return answer(200, { ok: true });
    }),
  };
}
