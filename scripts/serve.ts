/**
 * The live demo on your own machine, with Node only:
 *   cp .env.example .env     # your free CoinGecko Demo key + any Solana RPC URL (both optional)
 *   npm run serve            # → http://localhost:3000
 * Serves public/ and the same /api/summary route the hosted demo runs (live/handler.ts).
 */
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle } from '../live/handler.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const publicDir = join(root, 'public');
if (existsSync(join(root, '.env'))) process.loadEnvFile(join(root, '.env'));

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
};

const port = Number(process.env.PORT ?? 3000);

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://localhost:${port}`);
    if (url.pathname === '/api/summary') {
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const method = req.method ?? 'GET';
      const init: RequestInit = { method, headers };
      if (method === 'POST') init.body = Buffer.concat(chunks).toString('utf8');
      const response = await handle(new Request(url, init), process.env);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(await response.text());
      return;
    }
    const path = normalize(join(publicDir, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)));
    if (!path.startsWith(publicDir + sep) || !existsSync(path)) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
    res.end(await readFile(path));
  } catch (e) {
    res.writeHead(500, { 'content-type': 'text/plain' });
    res.end('Server error');
    console.error((e as Error).message);
  }
}).listen(port, () => {
  console.log(`Sua semana live demo → http://localhost:${port}`);
  const cg = process.env.COINGECKO_PRO_API_KEY ? 'Analyst key' : process.env.COINGECKO_DEMO_API_KEY ? 'Demo key' : 'no key (rate-limited)';
  console.log(`CoinGecko: ${cg} · Solana RPC: ${process.env.SOLANA_RPC_URL ? 'your RPC URL' : 'public endpoint (rate-limited)'}`);
});
