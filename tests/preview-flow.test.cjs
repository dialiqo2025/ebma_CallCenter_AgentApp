const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const app = fs.readFileSync(path.join(__dirname, '../App.tsx'), 'utf8');
const start = app.indexOf('  const loadNextPreviewLead =');
const handlers = app.slice(start, app.indexOf('\n  useEffect(() => {', start));
function harness({ running = false, response = { lead_management_uuid: 'next' }, failure, current = null } = {}) {
  const calls = [], state = {};
  const env = {
    session: { accessToken: 'token' }, campaignConfig: { mode: '2' }, reservationReady: true,
    previewLead: current, campaignRunning: running,
    sessionRef: { current: { accessToken: 'token' } }, logoutInProgressRef: { current: false }, callPhaseRef: { current: 'idle' },
    setPreviewLoading: v => state.loading = v, setPreviewError: v => state.error = v, setPreviewEmpty: v => state.empty = v,
    setPreviewLead: v => state.lead = v, extractErrorMessage: e => e.message,
    reserveLead: async () => { calls.push('reserve'); if (failure) throw Error(failure); return response; },
    skipLead: async () => { calls.push('skip'); },
    setCampaignDialing: async () => { calls.push('pause'); },
    runDialerAction: fn => fn(), Alert: { alert: (...args) => state.confirm = args[2][1].onPress },
  };
  const code = ts.transpileModule(handlers + '\nreturn { handleNextLead, handleSkipLead };', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return { calls, state, env, api: new Function(...Object.keys(env), code)(...Object.values(env)) };
}
test('paused preview fetches directly; running campaign pauses before fetching', async () => {
  for (const running of [false, true]) {
    const h = harness({ running }); await h.api.handleNextLead();
    assert.deepEqual(h.calls, running ? ['pause', 'reserve'] : ['reserve']);
    assert.equal(h.state.lead.lead_management_uuid, 'next');
    assert.equal(h.state.loading, false);
  }
});
test('existing preview is retained without reserving another lead', async () => {
  const h = harness({ current: { lead_management_uuid: 'existing' } });
  await h.api.handleNextLead(); assert.deepEqual(h.calls, []);
});
test('empty queue and failure stop loading and expose different states', async () => {
  const empty = harness({ response: null }); await empty.api.handleNextLead();
  assert.equal(empty.state.empty, true); assert.equal(empty.state.loading, false);
  const failed = harness({ failure: 'Network unavailable' }); await failed.api.handleNextLead();
  assert.equal(failed.state.error, 'Network unavailable'); assert.equal(failed.state.empty, false); assert.equal(failed.state.loading, false);
});
test('skip is confirmed and persisted before requesting the next lead', async () => {
  const h = harness({ current: { lead_management_uuid: 'existing' } });
  h.api.handleSkipLead(); assert.deepEqual(h.calls, []);
  h.state.confirm(); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(h.calls, ['skip', 'reserve']); assert.equal(h.state.lead.lead_management_uuid, 'next');
});
