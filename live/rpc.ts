/**
 * Live demo: a plain Solana JSON-RPC client over `fetch` (no Solana library).
 *
 * A few requests at a time, a timeout per request, and a retry with backoff when the node says
 * "too many requests" or fails for a moment. Anything else throws: the caller fails closed, so a
 * summary never runs on a partial history.
 */

export class RpcError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = 'RpcError';
    this.status = status;
  }
}

export interface RpcClient {
  call<T>(method: string, params: unknown[]): Promise<T>;
  /** How many requests were sent (retries included). For the counts-only log. */
  readonly sent: () => number;
}

export interface RpcOptions {
  /** Requests in flight at once. */
  concurrency?: number;
  timeoutMs?: number;
  /** Attempts per request, the first included. */
  attempts?: number;
  fetchImpl?: typeof fetch;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function rpcClient(url: string, opts: RpcOptions = {}): RpcClient {
  const concurrency = opts.concurrency ?? 6;
  const timeoutMs = opts.timeoutMs ?? 15_000;
  const attempts = opts.attempts ?? 5;
  const doFetch = opts.fetchImpl ?? fetch;
  let active = 0;
  let sent = 0;
  let nextId = 1;
  const waiting: (() => void)[] = [];

  const acquire = async () => {
    if (active < concurrency) {
      active++;
      return;
    }
    await new Promise<void>((r) => waiting.push(r));
    active++;
  };
  const release = () => {
    active--;
    waiting.shift()?.();
  };

  async function once<T>(method: string, params: unknown[]): Promise<{ ok: true; value: T } | { ok: false; retry: boolean; error: RpcError }> {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    sent++;
    try {
      const res = await doFetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method, params }),
        signal: ctl.signal,
      });
      if (res.status === 429 || res.status >= 500) {
        return { ok: false, retry: true, error: new RpcError(`${method}: HTTP ${res.status}`, res.status) };
      }
      if (!res.ok) return { ok: false, retry: false, error: new RpcError(`${method}: HTTP ${res.status}`, res.status) };
      const body = (await res.json()) as { result?: T; error?: { code?: number; message?: string } };
      if (body.error) {
        // -32005 / -32429: node busy or rate limited; worth another try.
        const busy = body.error.code === -32005 || body.error.code === -32429;
        return { ok: false, retry: busy, error: new RpcError(`${method}: ${body.error.message ?? 'error'}`) };
      }
      return { ok: true, value: body.result as T };
    } catch (e) {
      return { ok: false, retry: true, error: new RpcError(`${method}: ${ctl.signal.aborted ? 'timeout' : (e as Error).message}`) };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    sent: () => sent,
    async call<T>(method: string, params: unknown[]): Promise<T> {
      await acquire();
      try {
        let last: RpcError | null = null;
        for (let i = 0; i < attempts; i++) {
          if (i > 0) await sleep(400 * 2 ** (i - 1) + Math.random() * 200);
          const r = await once<T>(method, params);
          if (r.ok) return r.value;
          last = r.error;
          if (!r.retry) break;
        }
        throw last ?? new RpcError(`${method}: failed`);
      } finally {
        release();
      }
    },
  };
}
