import { paperTradesHttp } from '../server/paperTrades.js';

export default async function handler(request, response) {
  const result = await paperTradesHttp(request.method, request.headers, request.body, process.env);
  response.status(result.status);
  for (const [name, value] of result.headers) response.setHeader(name, value);
  response.send(await result.text());
}
