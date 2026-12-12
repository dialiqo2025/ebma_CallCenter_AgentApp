const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const moduleObject = { exports: {} };
new Function('module', 'exports', ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/lib/autoAnswer.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(moduleObject, moduleObject.exports);
const { getAutoAnswerAction } = moduleObject.exports;
const defaults = { enabled: true, mode: '1', ready: true, running: true, autoCallType: 'auto' };
for (const mode of ['1', '3']) test(`Auto Answer accepts enabled running campaign mode ${mode}`, () => {
  assert.equal(getAutoAnswerAction({ ...defaults, mode }), 'answer');
});
for (const mode of ['0', '2', '', undefined]) test(`mode ${mode} requires manual answer`, () => {
  assert.equal(getAutoAnswerAction({ ...defaults, mode }), 'manual');
});
test('disabled flag and agent on break never auto-answer', () => {
  assert.equal(getAutoAnswerAction({ ...defaults, enabled: false }), 'manual');
  assert.equal(getAutoAnswerAction({ ...defaults, ready: false }), 'manual');
});
test('paused tagged auto calls are rejected, untagged calls follow web answer policy', () => {
  assert.equal(getAutoAnswerAction({ ...defaults, running: false }), 'reject');
  assert.equal(getAutoAnswerAction({ ...defaults, running: false, autoCallType: undefined }), 'answer');
});
const app = fs.readFileSync(path.join(__dirname, '../App.tsx'), 'utf8');
const start = app.indexOf('  const handleIncomingSipCall =');
const handler = app.slice(start, app.indexOf('\n  const reconnectSip', start));
function harness(action, fails = false) {
  const calls = [];
  const session = { accessToken: 'token' };
  const env = {
    presentIncomingCall: () => calls.push('present'),
    sessionRef: { current: session }, incomingReportCallRef: { current: null },
    currentCallRef: { current: { id: 'call' } }, callPhaseRef: { current: 'incoming' },
    logoutInProgressRef: { current: false }, agentStatusRef: { current: 'ready' },
    autoAnswerContextRef: { current: { campaign: { autoAnswer: true, mode: '1' }, running: true } },
    automaticCallRef: { current: '' }, getAutoAnswerAction: () => action,
    showIncomingCallNotification: async () => calls.push('notification'),
    answerVoipCall: async () => { calls.push('answer'); if (fails) throw Error('audio failed'); },
    endVoipCall: async () => calls.push('reject'),
    getVoipActiveCall: () => ({ id: 'call' }), setCallPhase: phase => calls.push(phase),
    addAgentEntry: async () => calls.push('entry'), updateLiveAgentEntry: async () => calls.push('live'),
    addNotificationDebugLog: () => {}, extractErrorMessage: e => e.message,
  };
  const code = ts.transpileModule(handler + '\nreturn handleIncomingSipCall;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return { calls, handle: new Function(...Object.keys(env), code)(...Object.values(env)) };
}
test('automatic answer reuses VoIP and reports the call without an incoming notification', async () => {
  const h = harness('answer'); h.handle({ id: 'call' });
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(h.calls.includes('answer')); assert.ok(h.calls.includes('active'));
  assert.ok(h.calls.includes('entry')); assert.ok(h.calls.includes('live'));
  assert.equal(h.calls.includes('notification'), false);
  h.handle({ id: 'call' }); assert.equal(h.calls.filter(v => v === 'answer').length, 1);
});
test('failed auto answer exposes manual notification without marking call active', async () => {
  const h = harness('answer', true); h.handle({ id: 'call' });
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(h.calls.includes('notification')); assert.equal(h.calls.includes('active'), false);
});
test('manual path retains notification and paused path rejects without answering', async () => {
  for (const action of ['manual', 'reject']) {
    const h = harness(action); h.handle({ id: 'call' });
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(h.calls.includes(action === 'manual' ? 'notification' : 'reject'));
    assert.equal(h.calls.includes('answer'), false);
  }
});
