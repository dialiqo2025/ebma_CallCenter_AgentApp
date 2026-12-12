const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function setup(state = 'active') {
  const appState = { currentState: state };
  const scheduled = [];
  const dismissed = [];
  let handler;
  const categories = [];
  let permissionHook = () => {};
  const notifications = {
    setNotificationHandler(value) { handler = value; },
    AndroidImportance: { MAX: 5 }, AndroidNotificationVisibility: { PUBLIC: 1 }, AndroidNotificationPriority: { MAX: 2, HIGH: 1 },
    setNotificationChannelAsync: async () => {},
    setNotificationCategoryAsync: async (identifier, actions) => { categories.push({ identifier, actions }); },
    getPermissionsAsync: async () => { permissionHook(); return { status: 'granted' }; },
    scheduleNotificationAsync: async value => { scheduled.push(value); return 'notice'; },
    getPresentedNotificationsAsync: async () => [{ request: { identifier: 'call', content: { data: { type: 'incoming_call' } } } }],
    dismissNotificationAsync: async id => dismissed.push(id), cancelScheduledNotificationAsync: async () => {},
    clearLastNotificationResponse: () => { throw new Error('Must preserve notification tap'); },
  };
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/services/voip/notifications.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  new Function('require', 'module', 'exports', code)(name => {
    if (name === 'expo-notifications') return notifications;
    if (name === 'react-native') return { AppState: appState, Platform: { OS: 'android' } };
    if (name === 'expo-constants' || name === 'expo-application') return {};
    throw new Error(name);
  }, module, module.exports);
  return { api: module.exports, appState, scheduled, dismissed, categories, handler, setPermissionHook(fn) { permissionHook = fn; } };
}
test('foreground incoming push is silent and hidden, background push is displayed', async () => {
  const env = setup();
  const notification = { request: { content: { data: { type: 'incoming_call' } } } };
  assert.deepEqual(await env.handler.handleNotification(notification), { shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false });
  const legacy = { request: { content: { data: { body: JSON.stringify({ caller_id: '101' }) } } } };
  assert.equal((await env.handler.handleNotification(legacy)).shouldShowBanner, false);
  env.appState.currentState = 'background';
  assert.equal((await env.handler.handleNotification(notification)).shouldShowBanner, true);
});
test('foreground call notifications are not scheduled, background calls still notify', async () => {
  const env = setup();
  await env.api.showIncomingCallNotification({ id: 'one' });
  await env.api.showSipRegistrationLostNotification();
  assert.equal(env.scheduled.length, 0);
  env.appState.currentState = 'background';
  await env.api.showIncomingCallNotification({ id: 'two' });
  assert.equal(env.scheduled.length, 1);
  assert.equal(env.scheduled[0].content.categoryIdentifier, 'ebma_call_actions');
  assert.equal(env.scheduled[0].content.autoDismiss, true);
  assert.equal(env.scheduled[0].content.sticky, false);
});
test('returning to foreground during permission check prevents a late popup', async () => {
  const env = setup('background');
  env.setPermissionHook(() => { env.appState.currentState = 'active'; });
  await env.api.showIncomingCallNotification({ id: 'one' });
  assert.equal(env.scheduled.length, 0);
});
test('foreground cleanup dismisses existing incoming notifications', async () => {
  const env = setup();
  await env.api.dismissIncomingCallNotifications(undefined, false);
  assert.deepEqual(env.dismissed, ['call']);
});

test('registration installs actionable incoming-call controls', async () => {
  const env = setup();
  await env.api.registerForIncomingCallNotifications();
  assert.equal(env.categories.length, 1);
  assert.equal(env.categories[0].identifier, 'ebma_call_actions');
  assert.deepEqual(env.categories[0].actions.map(action => action.identifier), ['decline-call', 'accept-call']);
});

test('incoming parser accepts current and legacy backend payloads and creates a fallback call id', () => {
  const env = setup();
  const current = { request: { content: { data: { type: 'incoming_call', caller_id: '101', caller_name: 'Agent', call_uuid: '' } } } };
  assert.deepEqual(env.api.readIncomingCallNotification(current), { id: '101', number: '101', name: 'Agent' });
  const legacy = { request: { content: { data: { title: 'Call notification', body: JSON.stringify({ caller_id: '102', caller_name: 'Legacy caller', call_uuid: 'call-2' }) } } } };
  assert.deepEqual(env.api.readIncomingCallNotification(legacy), { id: 'call-2', number: '102', name: 'Legacy caller' });
});
