import test from 'node:test';
import assert from 'node:assert/strict';
import { createApiClient } from '../src/api/supabaseClient.js';
import { SUPABASE_PROXY_PATH } from '../src/config/apiProxy.js';
import { forwardSupabaseRequest } from '../worker/supabaseProxy.js';

const appOrigin = 'https://bridges.example';
const config = { url: 'https://isolated-project.example', key: 'project-public-key' };
const proxy = appOrigin + SUPABASE_PROXY_PATH;

test('the same-origin client forwards health, sign-in and business calls using the existing roles', async () => {
  const calls = [];
  const upstream = async (url, init) => {
    const body = await new Response(init.body).json();
    calls.push({ url, init, body });
    if (url.pathname.endsWith('/app_system_status')) return Response.json({ updating: false });
    if (url.pathname.endsWith('/token')) return Response.json({ access_token: 'staff-token', expires_in: 3600 });
    return Response.json({ code: 'PT503', message: 'System under update, please wait' }, { status: 503 });
  };
  const client = createApiClient({
    url: SUPABASE_PROXY_PATH,
    storage: null,
    key: 'browser-public-key',
    transport: (url, options) => {
      const headers = new Headers(options.headers);
      headers.set('origin', appOrigin);
      headers.set('cookie', 'unrelated-session=private');
      return forwardSupabaseRequest(new Request(appOrigin + url, { ...options, headers }), config, upstream);
    },
  });

  assert.deepEqual(await client.systemStatus(), { updating: false });
  await client.login('admin', 'test-password');
  const { setSystemUpdating } = await import('../src/features/system/systemAvailability.js');
  try {
    await assert.rejects(client.rpc('app_get_workspace'), { status: 503, code: 'PT503' });
  } finally {
    setSystemUpdating(false);
  }
  assert.deepEqual(calls.map(({ url }) => url.href), [
    config.url + '/rest/v1/rpc/app_system_status',
    config.url + '/auth/v1/token?grant_type=password',
    config.url + '/rest/v1/rpc/app_get_workspace',
  ]);
  assert.equal(calls[1].body.password, 'test-password');
  assert.equal(calls[2].init.headers.get('authorization'), 'Bearer staff-token');
  for (const call of calls) {
    assert.equal(call.init.headers.get('apikey'), config.key);
    assert.equal(call.init.headers.has('cookie'), false);
    assert.equal(call.init.cache, 'no-store');
    assert.equal(call.init.redirect, 'manual');
  }
});

test('the Worker limits access to the app routes and does not relay redirects', async () => {
  const unexpected = () => assert.fail('unexpected upstream request');
  for (const path of ['/rest/v1/staff', '/auth/v1/admin/users', '/auth/v1/token?grant_type=other', '/storage/v1/object/other/orders/test/file.png']) {
    const response = await forwardSupabaseRequest(new Request(proxy + path, { method: 'POST' }), config, unexpected);
    assert.equal(response.status, 404, path);
  }
  const statusUrl = proxy + '/rest/v1/rpc/app_system_status';
  const crossOrigin = new Request(statusUrl, { method: 'POST', headers: { origin: 'https://other.example' } });
  assert.equal((await forwardSupabaseRequest(crossOrigin, config, unexpected)).status, 403);
  const redirect = await forwardSupabaseRequest(new Request(statusUrl, { method: 'POST' }), config,
    () => Response.redirect('https://other.example'));
  assert.equal(redirect.status, 502);
  assert.equal(redirect.headers.has('Location'), false);
  assert.equal(redirect.headers.get('Cache-Control'), 'no-store');
});

test('signed private files use the same origin and allow only supported content types', async () => {
  const path = '/storage/v1/object/sign/manufacturing-files/orders/order-1/photo.png';
  const client = createApiClient({
    url: SUPABASE_PROXY_PATH,
    storage: { getItem: () => JSON.stringify({ access_token: 'staff-token', expires_at: 9_999_999_999 }) },
    transport: async url => {
      assert.equal(url, SUPABASE_PROXY_PATH + path);
      return Response.json({ signedURL: path.replace('/storage/v1', '') + '?token=test' });
    },
  });
  const signedPath = await client.resolveFiles('storage://orders/order-1/photo.png');
  assert.equal(signedPath, SUPABASE_PROXY_PATH + path + '?token=test');
  const request = new Request(appOrigin + signedPath);
  const file = await forwardSupabaseRequest(request, config, (url, init) => {
    assert.equal(url.href, config.url + path + '?token=test');
    assert.equal(init.method, 'GET');
    return new Response('image bytes', { headers: { 'Content-Type': 'image/png', 'Set-Cookie': 'unrelated=one' } });
  });
  assert.equal(file.headers.get('Content-Type'), 'image/png');
  assert.equal(file.headers.get('Cache-Control'), 'no-store');
  assert.equal(file.headers.has('Set-Cookie'), false);
  assert.equal(await file.text(), 'image bytes');
  const invalid = await forwardSupabaseRequest(request, config, () => new Response('<html>page</html>'));
  assert.equal(invalid.status, 415);
});
