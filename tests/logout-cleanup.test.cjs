const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const compiled = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/lib/logoutCleanup.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const loaded = { exports: {} };
new Function('module', 'exports', compiled)(loaded, loaded.exports);
const { runLogoutCleanup } = loaded.exports;
const deferred = () => { let resolve; const promise = new Promise(r => resolve = r); return { promise, resolve }; };
const flush = () => new Promise(resolve => setImmediate(resolve));
function setup(overrides = {}) {
  const calls = [];
  return { calls, actions: {
    remotelyEnded: false, pendingCampaign: null,
    leaveQueue: async () => { calls.push('queue'); },
    onQueueFailure: () => { calls.push('queue-error'); },
    recordLogout: async () => { calls.push('entry'); },
    endSession: async () => { calls.push('session'); },
    stopVoip: async () => { calls.push('sip'); }, ...overrides,
  } };
}
test('SIP starts while campaign request is pending; queue finishes before logout endpoints', async () => {
  const pending = deferred(), queue = deferred(), sip = deferred();
  const env = setup({ pendingCampaign: pending.promise });
  env.actions.leaveQueue = () => { env.calls.push('queue'); return queue.promise; };
  env.actions.stopVoip = () => { env.calls.push('sip'); return sip.promise; };
  let done = false;
  const work = runLogoutCleanup(env.actions).then(() => done = true);
  await flush();
  assert.deepEqual(env.calls, ['sip']);
  pending.resolve(); await flush();
  assert.deepEqual(env.calls, ['sip', 'queue']);
  queue.resolve(); await flush();
  assert.deepEqual(env.calls, ['sip', 'queue', 'entry', 'session']);
  assert.equal(done, false);
  sip.resolve(); await work;
  assert.equal(done, true);
});
test('SIP failure cannot skip backend cleanup; completion still waits for backend', async () => {
  const backend = deferred();
  const env = setup({ stopVoip: async () => { throw Error('sip'); }, endSession: () => backend.promise });
  let done = false;
  const work = runLogoutCleanup(env.actions).then(() => done = true);
  await flush(); assert.equal(done, false);
  assert.deepEqual(env.calls, ['queue', 'entry']);
  backend.resolve(); await work;
});
test('failed pending campaign and queue still attempt both logout endpoints', async () => {
  const env = setup({ pendingCampaign: Promise.reject(Error('resume')), leaveQueue: async () => { throw Error('queue'); } });
  await runLogoutCleanup(env.actions);
  assert.ok(env.calls.includes('queue-error'));
  assert.ok(env.calls.includes('entry'));
  assert.ok(env.calls.includes('session'));
  assert.ok(env.calls.includes('sip'));
});
test('one logout endpoint failure cannot skip the other or SIP shutdown', async () => {
  const env = setup({ recordLogout: async () => { throw Error('entry'); } });
  await runLogoutCleanup(env.actions);
  assert.ok(env.calls.includes('session'));
  assert.ok(env.calls.includes('sip'));
});
test('remote logout only shuts down SIP without touching the replacement session', async () => {
  const env = setup({ remotelyEnded: true });
  await runLogoutCleanup(env.actions);
  assert.deepEqual(env.calls, ['sip']);
});
