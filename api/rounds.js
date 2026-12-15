import { roundsResponse } from '../server/rounds.js';

export default async function handler(request, response) {
  const result = await roundsResponse(request.url, process.env);
  response.status(result.status);
  for (const [name, value] of result.headers) response.setHeader(name, value);
  response.send(await result.text());
}
