const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(response) {
  const calls = [];
  const api = { post: async (...args) => { calls.push(args); return { data: response }; } };
  const module = { exports: {} };
  const code = ts.transpileModule(
    fs.readFileSync(path.join(__dirname, '../src/services/auth.ts'), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  new Function('require', 'module', 'exports', code)(name => {
    if (name.endsWith('/lib/api')) return {
      api,
      checked(payload) {
        if (Number(payload?.statusCode) >= 400) throw new Error(payload.message || payload.data);
        return payload;
      },
    };
    if (name.endsWith('/config/endpoints')) return { MOBILE_REGISTER_DEVICE: '/mobile-notification/register-device' };
    return {};
  }, module, module.exports);
  return { auth: module.exports, calls };
}

const session = { accessToken: 'token' };

test('native token registration sends the platform-specific token with session auth', async () => {
  const env = load({ statusCode: 200, data: 'registered' });
  await env.auth.registerMobilePushToken(session, { token: 'fcm-token', platform: 'android', deviceId: 'device' });
  assert.equal(env.calls[0][0], '/mobile-notification/register-device');
  assert.deepEqual(env.calls[0][1], {
    device_id: 'device', mobile_type: 'android', callkit_token: 'fcm-token', apns_token: undefined,
  });
  assert.equal(env.calls[0][2].headers.Authorization, 'Bearer token');
});

test('native token registration surfaces application-level backend failures', async () => {
  const env = load({ statusCode: 400, message: 'A native mobile push token is required' });
  await assert.rejects(
    env.auth.registerMobilePushToken(session, { token: '', platform: 'ios' }),
    /native mobile push token is required/,
  );
});
