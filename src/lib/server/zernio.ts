import packageJson from '../../../package.json';

const BASE = (process.env.ZERNIO_API_URL || 'https://api.zernio.com/v2').replace(/\/$/, '');
const V1_BASE = (process.env.ZERNIO_V1_API_URL || 'https://zernio.com/api/v1').replace(/\/$/, '');
const USER_AGENT = `unified-inbox/${packageJson.version}`;

const FORWARDED_HEADERS = [
  'content-type',
  'x-ratelimit-limit',
  'x-ratelimit-remaining',
  'x-ratelimit-reset',
  'retry-after',
];

export function hasApiKey(): boolean {
  return Boolean(process.env.ZERNIO_API_KEY);
}

export function missingKeyResponse(): Response {
  return Response.json(
    {
      error: 'ZERNIO_API_KEY is not set. Add it to your environment and restart.',
      code: 'missing_api_key',
    },
    { status: 500 },
  );
}

function authorizedFetch(url: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${process.env.ZERNIO_API_KEY}`);
  headers.set('User-Agent', USER_AGENT);
  return fetch(url, { ...init, headers, cache: 'no-store' });
}

export function zernioFetch(path: string, init?: RequestInit): Promise<Response> {
  return authorizedFetch(`${BASE}${path}`, init);
}

export function zernioV1Fetch(path: string, init?: RequestInit): Promise<Response> {
  return authorizedFetch(`${V1_BASE}${path}`, init);
}

export function sendJson(opts: {
  path: string;
  body: unknown;
  method?: 'POST' | 'PATCH' | 'DELETE';
  idempotent?: boolean;
}): Promise<Response> {
  const headers = new Headers({ 'content-type': 'application/json' });
  if (opts.idempotent) headers.set('idempotency-key', crypto.randomUUID());
  return zernioFetch(opts.path, {
    method: opts.method ?? 'POST',
    headers,
    body: JSON.stringify(opts.body),
  });
}

function pickForwardHeaders(from: Headers): Headers {
  const headers = new Headers();
  for (const name of FORWARDED_HEADERS) {
    const value = from.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}

/** Forward an upstream response unchanged: body stream, status, and rate-limit headers. */
export function passthrough(upstream: Response): Response {
  return new Response(upstream.body, {
    status: upstream.status,
    headers: pickForwardHeaders(upstream.headers),
  });
}

/** JSON response that still carries the upstream status + rate-limit headers (for post-filtered bodies). */
export function jsonWithUpstreamHeaders(body: unknown, upstream: Response): Response {
  const headers = pickForwardHeaders(upstream.headers);
  headers.set('content-type', 'application/json');
  return new Response(JSON.stringify(body), { status: upstream.status, headers });
}

export function forwardQuery(req: Request, allowed: string[]): string {
  const incoming = new URL(req.url).searchParams;
  const out = new URLSearchParams();
  for (const key of allowed) {
    const value = incoming.get(key);
    if (value !== null) out.set(key, value);
  }
  const qs = out.toString();
  return qs ? `?${qs}` : '';
}

export async function readJsonObject(req: Request): Promise<Record<string, unknown> | null> {
  const body: unknown = await req.json().catch(() => null);
  return typeof body === 'object' && body !== null && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : null;
}

export function invalidJsonResponse(): Response {
  return Response.json(
    { error: 'Invalid JSON body', code: 'invalid_field_value' },
    { status: 400 },
  );
}

export function pickFields(
  body: Record<string, unknown>,
  fields: string[],
): Record<string, unknown> {
  return Object.fromEntries(fields.filter((f) => body[f] !== undefined).map((f) => [f, body[f]]));
}

/** One-shot proxy: forward allowed query params and (optionally) the JSON body, return passthrough. */
export async function proxy(opts: {
  req: Request;
  path: string;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  query?: string[];
  bodyFields?: string[];
}): Promise<Response> {
  const { req, path, method = 'GET', query = [], bodyFields } = opts;
  const init: RequestInit = { method };
  if (bodyFields) {
    const body = await readJsonObject(req);
    if (!body) return invalidJsonResponse();
    init.body = JSON.stringify(pickFields(body, bodyFields));
    init.headers = { 'content-type': 'application/json' };
  }
  const upstream = await zernioFetch(`${path}${forwardQuery(req, query)}`, init);
  return passthrough(upstream);
}

export async function fetchAllPages<T>(path: string): Promise<{ data: T[] } | Response> {
  const data: T[] = [];
  let cursor: string | null = null;
  do {
    const params = new URLSearchParams({ limit: '100' });
    if (cursor) params.set('cursor', cursor);
    const res = await zernioFetch(`${path}${path.includes('?') ? '&' : '?'}${params}`);
    if (!res.ok) return passthrough(res);
    const body = (await res.json()) as {
      data?: T[];
      pagination?: { nextCursor?: string | null; hasMore?: boolean };
    };
    data.push(...(body.data ?? []));
    cursor = body.pagination?.hasMore ? (body.pagination.nextCursor ?? null) : null;
  } while (cursor);
  return { data };
}
