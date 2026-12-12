const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function setup({ flag = '0', consent = true, logout = { statusCode: 200 }, responses, roleError } = {}) {
  const calls = [];
  const conflict = { statusCode: 403, message: 'Current user is already logged in into another device' };
  const queue = responses ?? [conflict, { access_token: 'new-session' }];
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname, '../src/lib/loginConflict.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  new Function('require', 'module', 'exports', code)(name => name === './api' ? {
    checked(p) { if (Number(p?.statusCode) >= 400) throw new Error(p.message || p.data); return p; },
  } : {
    async readForceLoginRole() { calls.push('role'); if (roleError) throw roleError; return { statusCode: 200, message: { force_login: flag } }; },
    async forceLogoutFromLoginPage(payload) { calls.push(['logout', payload]); return logout; },
  }, module, module.exports);
  return { calls, run: () => module.exports.resolveLoginConflict(
    async () => { calls.push('login'); return { loginResponse: queue.shift(), browserToken: 'token' }; },
    { username: 'agent', domain: 'tenant', login_source: 'mobile' },
    async () => { calls.push('consent'); return consent; },
  ) };
}

test('successful login does not ask for takeover', async () => {
  const env = setup({ responses: [{ access_token: 'ok' }] });
  assert.equal((await env.run()).loginResponse.access_token, 'ok');
  assert.deepEqual(env.calls, ['login']);
});
test('consent precedes full logout and automatic login retry', async () => {
  const env = setup();
  assert.equal((await env.run()).loginResponse.access_token, 'new-session');
  assert.deepEqual(env.calls, ['login', 'role', 'consent', ['logout', { username: 'agent', domain: 'tenant', login_source: 'mobile', full_logout: true }], 'login']);
});
test('cancel leaves other sessions untouched and does not retry login', async () => {
  const env = setup({ consent: false });
  assert.equal(await env.run(), null);
  assert.deepEqual(env.calls, ['login', 'role', 'consent']);
});
for (const flag of ['1', null, '', false, 'unexpected']) test(`denies takeover for flag ${flag}`, async () => {
  const env = setup({ flag });
  await assert.rejects(env.run(), /force logout is disabled/);
  assert.deepEqual(env.calls, ['login', 'role']);
});
test('permission lookup failure never logs out another session', async () => {
  const env = setup({ roleError: new Error('offline') });
  await assert.rejects(env.run(), /offline/);
  assert.deepEqual(env.calls, ['login', 'role']);
});
test('failed logout never retries login', async () => {
  const env = setup({ logout: { statusCode: 500, message: 'logout failed' } });
  await assert.rejects(env.run(), /logout failed/);
  assert.equal(env.calls.filter(c => c === 'login').length, 1);
});
test('a conflicting retry does not perform another takeover', async () => {
  const env = setup({ responses: [{ statusCode: 403, data: 'already logged in' }, { statusCode: 403, data: 'already logged in' }] });
  await assert.rejects(env.run(), /already logged in/);
  assert.equal(env.calls.filter(c => Array.isArray(c)).length, 1);
});
