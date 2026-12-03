import { SUPABASE_PROXY_PATH } from '../src/config/apiProxy.js';

const RPC = /^\/rest\/v1\/rpc\/app_[a-z0-9_]+$/;
const SIGNED_FILE = /^\/storage\/v1\/object\/sign\/manufacturing-files\/orders\/[\w.-]+\/[\w.-]+$/;
const FILE_UPLOAD = /^\/storage\/v1\/object\/manufacturing-files\/orders\/[\w.-]+\/[\w.-]+$/;
const POST_ENDPOINTS = new Set([
  '/auth/v1/logout', '/functions/v1/shop-floor-login', '/functions/v1/admin-users',
]);
const FILE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);
const RESPONSE_HEADERS = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "sandbox; default-src 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

function failure(status, message) {
  return Response.json({ message }, { status, headers: RESPONSE_HEADERS });
}

export async function forwardSupabaseRequest(request, configuration, transport = fetch) {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return failure(403, 'This request must come from Bridges Manufacturing.');

  const path = url.pathname.slice(SUPABASE_PROXY_PATH.length);
  const download = ['GET', 'HEAD'].includes(request.method) && SIGNED_FILE.test(path)
    && Boolean(url.searchParams.get('token'));
  const tokenExchange = path === '/auth/v1/token'
    && ['?grant_type=password', '?grant_type=refresh_token'].includes(url.search);
  const post = request.method === 'POST' && (tokenExchange || (!url.search && (
    RPC.test(path) || POST_ENDPOINTS.has(path) || SIGNED_FILE.test(path) || FILE_UPLOAD.test(path)
  )));
  if (!download && !post) return failure(404, 'API endpoint not found.');

  const upstream = new URL(configuration.url);
  upstream.pathname = path;
  upstream.search = url.search;
  const headers = new Headers({ apikey: configuration.key });
  for (const name of ['authorization', 'content-type', 'accept', 'range']) {
    if (request.headers.has(name)) headers.set(name, request.headers.get(name));
  }

  let response;
  try {
    response = await transport(upstream, {
      method: request.method,
      headers,
      body: request.body,
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return failure(502, 'Bridges could not reach its backend. Please try again.');
  }
  if (response.status >= 300 && response.status < 400) {
    return failure(502, 'Bridges received an unexpected backend redirect.');
  }

  const type = response.headers.get('Content-Type')?.split(';', 1)[0].toLowerCase();
  if (download && response.ok && !FILE_TYPES.has(type)) {
    return failure(415, 'This file type cannot be displayed.');
  }
  const safeHeaders = new Headers(RESPONSE_HEADERS);
  safeHeaders.set('Content-Type', download && response.ok ? type : 'application/json; charset=utf-8');
  for (const name of ['content-range', 'retry-after']) {
    if (response.headers.has(name)) safeHeaders.set(name, response.headers.get(name));
  }
  return new Response(response.body, { status: response.status, headers: safeHeaders });
}
