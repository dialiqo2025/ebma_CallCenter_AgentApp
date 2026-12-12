const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const session = { tenantDomain: 'example.invalid', user: { agent_detail: { extension_details: [{ username: '101', password: 'test' }] } } };
function harness() {
  const source = fs.readFileSync(path.join(__dirname, '../src/services/voip/sip.ts'), 'utf8') + `
    export function primeTestState(agent: any, dialog: any, registration: any, transport: any) {
      currentAgentSession = agent;
      activeCredentialsKey = getCredentialsKey(getExtensionCredentials(agent));
      currentSession = dialog;
      activeCall = dialog ? { id: dialog.id } as any : null;
      registerer = registration; userAgent = transport;
    }
  `;
  const module = { exports: {} };
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'module', 'exports', code)(name => {
    if (name === 'react-native') return { Platform: { OS: 'android' } };
    if (name === 'sip.js') return { SessionState: { Initial: 'Initial', Establishing: 'Establishing', Established: 'Established' } };
    if (name.endsWith('config/env')) return { getWssUrl: () => 'wss://example.invalid', getSipDomain: () => 'example.invalid' };
    if (name === './webrtc') return { ensureLocalAudioStream: async () => {}, stopLocalAudioStream: async () => {} };
    throw new Error(`Unexpected SIP load/teardown dependency: ${name}`);
  }, module, module.exports);
  return module.exports;
}
for (const state of ['Initial', 'Established']) {
  test(`reinitialization preserves ${state} calls without registering or stopping transport`, async () => {
    const api = harness();
    const unexpected = () => { throw new Error('Call must not be interrupted'); };
    api.primeTestState(session, { id: 'call-1', state, bye: unexpected, reject: unexpected }, { register: unexpected, unregister: unexpected }, { stop: unexpected });
    assert.equal(await api.initializeSip(session), true);
    assert.equal(api.getSipActiveCall().id, 'call-1');
  });
}
test('a call arriving while registration fails is preserved', async () => {
  const api = harness();
  const transport = { stop() { throw new Error('Must not stop'); } };
  const registration = { register: async () => {
    api.primeTestState(session, { id: 'incoming' }, registration, transport);
    throw new Error('Registration interrupted');
  } };
  api.primeTestState(session, null, registration, transport);
  await assert.rejects(api.initializeSip(session), /Registration interrupted/);
  assert.equal(api.getSipActiveCall().id, 'incoming');
});
test('changing SIP identity cannot tear down an existing call', async () => {
  const api = harness();
  api.primeTestState(session, { id: 'call-1' }, {}, {});
  await assert.rejects(api.initializeSip({ ...session, tenantDomain: 'different.invalid' }), /Finish the current call/);
  assert.equal(api.getSipActiveCall().id, 'call-1');
});
test('notification rejection only ends the matching incoming SIP call', async () => {
  const api = harness();
  let rejected = 0;
  api.primeTestState(session, { id: 'incoming-1', state: 'Initial', reject: async () => { rejected += 1; } }, {}, {});

  assert.equal(await api.endSipCall('stale-notification'), false);
  assert.equal(rejected, 0);
  assert.equal(api.getSipActiveCall().id, 'incoming-1');

  assert.equal(await api.endSipCall('incoming-1'), true);
  assert.equal(rejected, 1);
  assert.equal(api.getSipActiveCall(), null);
});
