/**
 * The live demo's server route on Vercel: POST /api/summary. All the work is in live/handler.ts,
 * which the local server (`npm run serve`) shares. The CoinGecko key and the RPC URL are read
 * from the server environment here and never sent to the browser.
 */
import { handle } from '../live/handler.ts';

export function POST(request: Request): Promise<Response> {
  return handle(request, process.env);
}
