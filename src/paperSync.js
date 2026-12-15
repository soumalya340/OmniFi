// Paper trades sync to the signed-in Privy user. The server checks the access token; no wallet signature is involved.
export async function paperRequest(method, getToken, state) {
  const token = await getToken();
  if (!token) throw new Error('Sign in to sync paper trades.');
  const response = await fetch('/api/paper-trades', {
    method,
    headers: { authorization: `Bearer ${token}`, ...(state ? { 'content-type': 'application/json' } : {}) },
    ...(state ? { body: JSON.stringify({ state }) } : {}),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Paper trade sync failed.');
  return data;
}
