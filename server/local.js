// Runs the server addresses on this computer, for testing only. Vercel runs the files in api/ by itself.
import { createServer } from 'node:http';
import * as account from '../api/account.js';
import * as feedback from '../api/feedback.js';
import * as profile from '../api/profile.js';
import * as tips from '../api/tips.js';

const routes = { '/api/account': account, '/api/profile': profile, '/api/tips': tips, '/api/feedback': feedback };

createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const work = routes[req.url]?.[req.method];
  const body = Buffer.concat(chunks);
  const answer = work ? await work(new Request(`http://localhost${req.url}`, { method: req.method, headers: req.headers, ...(body.length && { body }) })) : new Response('', { status: 404 });
  res.writeHead(answer.status, Object.fromEntries(answer.headers)).end(await answer.text());
}).listen(3000, '127.0.0.1', () => console.log('http://localhost:3000'));
