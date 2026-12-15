import { PrivyClient } from '@privy-io/node';

const clients = new Map();
function client(env) {
  const key = `${env.PRIVY_APP_ID}:${env.PRIVY_APP_SECRET}`;
  if (!clients.has(key)) clients.set(key, new PrivyClient({ appId: env.PRIVY_APP_ID, appSecret: env.PRIVY_APP_SECRET }));
  return clients.get(key);
}

// A Privy app id is a short public id (about 25 characters); the secret is much longer. Refuse a swapped or malformed pair.
export const identityConfigured = env => !!(env.PRIVY_APP_SECRET && /^[a-z0-9]{20,32}$/i.test(env.PRIVY_APP_ID || ''));

// Returns the Privy user id for a valid "Authorization: Bearer <access token>" header, or null.
// The app secret stays on the server; `verify` is injectable for tests.
export async function verifyPrivyUser(headers, env = process.env, verify) {
  const token = /^Bearer (.+)$/i.exec(headers.get('authorization') || '')?.[1];
  if (!token || !identityConfigured(env)) return null;
  try {
    const claims = await (verify || (value => client(env).utils().auth().verifyAccessToken(value)))(token);
    return typeof claims?.user_id === 'string' && claims.user_id ? claims.user_id : null;
  } catch { return null; }
}
