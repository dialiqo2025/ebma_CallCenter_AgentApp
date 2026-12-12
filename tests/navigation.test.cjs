const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const element = (type, props) => ({ type, props });
function load(file) {
  const full = path.resolve(__dirname, '..', file);
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(full, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'module', 'exports', code)(name => {
    if (name === 'react/jsx-runtime') return { jsx: element, jsxs: element, Fragment: 'Fragment' };
    if (name === 'react') return { useState: value => [value, () => {}], useEffect() {}, useRef: value => ({ current: value }), useMemo: fn => fn() };
    if (name === 'react-native') return { View: 'View', Text: 'Text', TextInput: 'TextInput', Pressable: 'Pressable', ScrollView: 'ScrollView', ActivityIndicator: 'ActivityIndicator', StyleSheet: { create: value => value }, useWindowDimensions: () => ({ width: 390, height: 844 }) };
    if (name === 'react-native-safe-area-context') return { SafeAreaView: 'SafeAreaView' };
    if (name.endsWith('/hooks/useCallTimer')) return { useCallTimer: () => ({ label: '00:32', seconds: 32 }) };
    if (name === '@expo/vector-icons') return { Ionicons: 'Icon' };
    if (name === 'expo-linear-gradient') return { LinearGradient: 'Gradient' };
    if (name.endsWith('/theme/styles')) return { styles: {} };
    if (name.endsWith('/theme/colors')) return { colors: {} };
    if (name.endsWith('/components/PulseAvatar')) return { PulseAvatar: 'Avatar' };
    if (name.endsWith('/components/LeadDetails') || name.endsWith('/LeadDetails')) return { ls: {}, LeadDetails: 'Details', LeadAction: 'Action' };
    if (name.endsWith('/services/leads')) return { leadName: () => '', displayLeadNumber: () => '' };
    if (name.endsWith('/utils/format')) return { stringifyMetric: value => String(value ?? 0) };
    throw new Error(`Unexpected dependency: ${name}`);
  }, module, module.exports);
  return module.exports;
}
function flatten(node) {
  if (node == null || typeof node === 'boolean') return [];
  if (Array.isArray(node)) return node.flatMap(flatten);
  if (typeof node !== 'object') return [node];
  if (typeof node.type === 'function') return flatten(node.type(node.props));
  return [node, ...flatten(node.props?.children)];
}
test('Manual Dial keeps all twelve keys visible while stale campaign settings fail', () => {
  const { DialerScreen } = load('src/screens/DialerScreen.tsx');
  let entered;
  const tree = flatten(DialerScreen({ mode: 'manual', session: {}, campaign: null, configError: 'Inbound campaign not found', inbound: true, number: '12', onChangeNumber: value => entered = value }));
  for (const key of ['1','2','3','4','5','6','7','8','9','0, hold for plus','*','#']) {
    assert.ok(tree.some(node => node?.props?.accessibilityLabel === key), `Missing keypad key ${key}`);
  }
  tree.find(node => node?.props?.accessibilityLabel === '3').props.onPress();
  assert.equal(entered, '123');
  assert.equal(tree.find(node => node?.props?.accessibilityLabel === 'Call entered number').props.disabled, true);
});
test('Home exposes Manual Dial and Lead Dial after Follow Up with working navigation callbacks', () => {
  const { HomeScreen } = load('src/screens/HomeScreen.tsx');
  let route;
  const tree = flatten(HomeScreen({ session: {}, campaigns: [], dashboard: {}, breakCodes: [], status: 'ready', onOpenDial: () => route = 'dialer', onOpenLeadCall: () => route = 'leadCall' }));
  assert.ok(tree.indexOf('Follow Up') < tree.indexOf('Manual Dial'));
  assert.ok(tree.indexOf('Manual Dial') < tree.indexOf('Lead Dial'));
  tree.find(node => node?.props?.accessibilityLabel === 'Manual Dial').props.onPress(); assert.equal(route, 'dialer');
  tree.find(node => node?.props?.accessibilityLabel === 'Lead Dial').props.onPress(); assert.equal(route, 'leadCall');
});
test('bottom navigation opens Leads and highlights it while dial screens highlight Home', () => {
  const { BottomTabBar } = load('src/components/BottomTabBar.tsx');
  for (const selectedTab of ['dialer', 'leads']) {
    let route;
    const tree = flatten(BottomTabBar({ selectedTab, onChange(tab) { route = tab; } }));
    assert.deepEqual(tree.filter(node => typeof node === 'string'), ['Home', 'Leads', 'History', 'Profile']);
    const tabs = tree.filter(node => node?.props?.accessibilityRole === 'tab');
    assert.equal(tabs.find(node => node.props.accessibilityState.selected).props.accessibilityLabel, selectedTab === 'leads' ? 'Leads' : 'Home');
    tabs.find(node => node.props.accessibilityLabel === 'Leads').props.onPress();
    assert.equal(route, 'leads');
  }
});
test('separate dial screens have no mode tabs and only Manual Dial offers record browsing', () => {
  const { DialerScreen } = load('src/screens/DialerScreen.tsx');
  for (const mode of ['manual', 'lead']) {
    let browsed = false;
    const tree = flatten(DialerScreen({ mode, session: {}, campaign: { mode: '1' }, number: '', onLeads() { browsed = true; } }));
    assert.equal(tree.some(node => node?.props?.accessibilityRole === 'tab'), false);
    assert.ok(tree.includes(mode === 'manual' ? 'Manual Dial' : 'Lead Call'));
    const browse = tree.find(node => node?.props?.onPress && (node.props.onPress.name === 'onLeads'));
    if (mode === "manual") {
      assert.ok(browse);
      browse.props.onPress();
      assert.equal(browsed, true);
    } else {
      assert.equal(browse, undefined);
    }
  }
});

test('incoming, active and wrap-up screens retain linked lead content and call actions', () => {
  const incomingModule = load('src/screens/IncomingCallScreen.tsx');
  const common = { agentInitials: 'PS', callerName: 'Priya', callerNumber: '123456789', leadPanel: 'Linked lead panel' };
  const incoming = flatten(incomingModule.IncomingCallScreen(common));
  assert.ok(incoming.includes('Linked lead panel'));
  assert.ok(incoming.includes('Accept'));
  assert.ok(incoming.includes('Decline'));
  assert.equal(incomingModule.usesCompactIncomingLayout(320, 844), true);
  assert.equal(incomingModule.usesCompactIncomingLayout(390, 844), false);
  assert.equal(incomingModule.usesCompactIncomingLayout(800, 600), true);
  const active = flatten(load('src/screens/InCallScreen.tsx').InCallScreen(common));
  assert.ok(active.includes('Linked lead panel'));
  for (const label of ['Mute', 'Hold', 'Keypad', 'Transfer', 'End Call']) assert.ok(active.includes(label));
  const wrapup = flatten(load('src/screens/WrapUpScreen.tsx').WrapUpScreen({ ...common, durationSeconds: 32, dispositions: [], nextLeadRequested: true }));
  assert.ok(wrapup.includes('Linked lead panel'));
  assert.ok(wrapup.includes('Save & Next Lead'));
  const next = wrapup.find(node => node?.props?.accessibilityRole === 'button');
  assert.equal(next.props.disabled, true, 'Next lead requires a disposition');
});

test('wrap-up has exactly one submission action for normal and next-lead flows', () => {
  const { WrapUpScreen } = load('src/screens/WrapUpScreen.tsx');
  for (const nextLeadRequested of [false, true]) {
    const tree = flatten(WrapUpScreen({ durationSeconds: 0, dispositions: [], nextLeadRequested }));
    const actions = tree.filter(node => ['Submit & Go Ready', 'Save & Next Lead'].includes(node?.props?.accessibilityLabel));
    assert.equal(actions.length, 1);
    assert.equal(actions[0].props.accessibilityLabel, nextLeadRequested ? 'Save & Next Lead' : 'Submit & Go Ready');
    assert.equal(actions[0].props.disabled, true);
  }
});

test('lead panel next action is a full-width accessible footer button', () => {
  const { CallLeadNextFooter, canShowCallLeadNextAction } = load('src/components/CallLeadPanel.tsx');
  let continued = false;
  const tree = flatten(CallLeadNextFooter({ saving: false, onNext() { continued = true; } }));
  const button = tree.find(node => node?.props?.accessibilityLabel === 'Next Lead');
  assert.ok(button);
  assert.equal(button.props.accessibilityRole, 'button');
  assert.equal(button.props.accessibilityState.disabled, false);
  const resolvedStyle = button.props.style({ pressed: false }).flat().filter(Boolean);
  assert.ok(resolvedStyle.some(style => style.width === '100%' && style.minHeight >= 48));
  button.props.onPress();
  assert.equal(continued, true);
  assert.equal(canShowCallLeadNextAction('', false, false), true);
  assert.equal(canShowCallLeadNextAction('note in progress', false, false), false);
  assert.equal(canShowCallLeadNextAction('', true, false), false);
  assert.equal(canShowCallLeadNextAction('', false, true), false);
});

test('native launch window is logo-free while the branded in-app splash remains', () => {
  const nativeStyles = fs.readFileSync(path.join(__dirname, '../android/app/src/main/res/values/styles.xml'), 'utf8');
  const nativeColors = fs.readFileSync(path.join(__dirname, '../android/app/src/main/res/values/colors.xml'), 'utf8');
  const bootSplash = fs.readFileSync(path.join(__dirname, '../src/components/BootSplash.tsx'), 'utf8');

  assert.match(nativeStyles, /Theme\.App\.SplashScreen[\s\S]*android:windowBackground">@color\/splashscreen_background/);
  assert.doesNotMatch(nativeStyles, /android:windowBackground">@drawable\/splashscreen_logo/);
  assert.match(nativeColors, /<color name="splashscreen_background">#0A0D1A<\/color>/);
  assert.match(bootSplash, /assets\/ebma-login-logo\.png/);
});

test('preview card stays compact and keeps skip and call actions', () => {
  const { DialerScreen } = load('src/screens/DialerScreen.tsx');
  let skipped = false, called;
  const lead = { lead_management_uuid: 'lead-1', email: 'lead@example.invalid', address: 'Test address', lead_group_name: 'Sales', lead_status: 'NEW', lead_status_1: 'Interested', lead_status_2: 'Pending', call_count: 0 };
  const tree = flatten(DialerScreen({ session: {}, mode: 'lead', campaign: { mode: '2', name: 'Preview campaign' }, lead, onSkipLead: () => skipped = true, onCallLead: value => called = value }));
  for (const label of ['Email', 'Campaign', 'Lead Group', 'Lead Status 2', 'Lead Status 3', 'Call Count']) assert.equal(tree.includes(label), false, label);
  assert.ok(tree.includes('NEW'));
  assert.ok(tree.includes('Test address'));
  assert.equal(tree.includes('One lead at a time'), false);
  assert.ok(tree.some(node => node?.props?.label === 'View details'));
  tree.find(node => node?.props?.label === 'Skip lead').props.onPress();
  tree.find(node => node?.props?.label === 'Call this lead').props.onPress();
  assert.equal(skipped, true);
  assert.equal(called, lead);
});
test('preview empty queue and request failures offer explicit retry actions', () => {
  const { DialerScreen } = load('src/screens/DialerScreen.tsx');
  for (const [extra, label] of [[{ previewLoading: true }, 'Getting lead…'], [{ previewEmpty: true }, 'Check for leads'], [{ previewError: 'Network unavailable' }, 'Retry loading lead']]) {
    const tree = flatten(DialerScreen({ session: {}, mode: 'lead', campaign: { mode: '2' }, ...extra }));
    assert.ok(tree.some(node => node?.props?.label === label));
    if (extra.previewError) assert.ok(tree.includes(extra.previewError));
  }
});
