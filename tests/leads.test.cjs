const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const calls = [];
let response;
const storage = new Map();
const api = Object.fromEntries(
  ["get", "post", "put", "patch"].map((method) => [
    method,
    async (...args) => {
      calls.push({ method, args });
      return { data: typeof response === "function" ? response(...args) : response };
    },
  ]),
);
const modules = new Map();
function load(file) {
  const full = path.resolve(__dirname, "..", file);
  if (modules.has(full)) return modules.get(full).exports;
  const module = { exports: {} };
  modules.set(full, module);
  const code = ts.transpileModule(fs.readFileSync(full, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const requireLocal = (name) => {
    if (name === "axios") return { create: () => api };
    if (name.endsWith("/config/env"))
      return { getBaseUrl: () => "https://example.invalid" };
    if (name === "@react-native-async-storage/async-storage")
      return {
        getItem: async (key) => storage.get(key) ?? null,
        setItem: async (key, value) => storage.set(key, value),
        removeItem: async (key) => storage.delete(key),
      };
    if (name.startsWith("."))
      return load(
        path.relative(
          path.resolve(__dirname, ".."),
          path.resolve(path.dirname(full), name + ".ts"),
        ),
      );
    return require(name);
  };
  new Function("require", "module", "exports", code)(
    requireLocal,
    module,
    module.exports,
  );
  return module.exports;
}
const leads = load("src/services/leads.ts");
const calling = load("src/services/calling.ts");
const session = {
  accessToken: "test-token",
  campaignUuid: "campaign",
  campaignType: "0",
  user: {
    agent_detail: {
      uuid: "agent",
      tenant_uuid: "tenant",
      extension_details: [{ username: "101" }],
    },
  },
};
const lead = {
  lead_management_uuid: "lead-1",
  first_name: "Ravi",
  phone_number: "9876543210",
  custom_phone_number: "919876543210",
};
beforeEach(() => {
  calls.length = 0;
  storage.clear();
  response = { statusCode: 200, data: [] };
});
test("agent lead search stays scoped and passes pagination/auth", async () => {
  response = { statusCode: 200, data: [lead], count: 26 };
  assert.equal(
    (await leads.getLeads(session, "987", 2))[0].lead_management_uuid,
    "lead-1",
  );
  assert.deepEqual(calls[0].args[1].params, {
    tenant_uuid: "tenant",
    uuid: "agent",
    role: "agent",
    user_uuid: "agent",
    page: 2,
    limit: 25,
    search: "987",
  });
  assert.equal(calls[0].args[1].headers.Authorization, "Bearer test-token");
});
test("empty list differs from backend failure", async () => {
  response = { statusCode: 404, data: [] };
  assert.equal((await leads.getLeads(session, "", 1)).length, 0);
  response = { statusCode: 500, data: "Database unavailable" };
  await assert.rejects(leads.getLeads(session, "", 1), /Database unavailable/);
});
test("campaign mode and masking use portal flags", async () => {
  response = {
    statusCode: 200,
    data: {
      uuid: "campaign",
      dial_method: "2",
      number_masking: "0",
      lead_group_uuid: "group",
      name: "Preview",
    },
  };
  assert.deepEqual(await leads.getCampaignConfig(session), {
    campaignType: "0",
    mode: "2",
    autoAnswer: false,
    masked: true,
    leadGroupUuid: "group",
    name: "Preview",
  });
  assert.equal(leads.displayLeadNumber(lead, true), "•••• ••• 3210");
});
test("reserving unwraps queue lead and persists its identity without another fetch", async () => {
  response = {
    statusCode: 200,
    data: { uuid: "queue-id", lead_details: [lead] },
  };
  assert.equal(
    (await leads.reserveLead(session, "2")).lead_management_uuid,
    "lead-1",
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].args[1].params.campaign_mode, "2");
  response = { statusCode: 200, data: lead };
  assert.equal(
    (await leads.restoreReservedLead(session)).lead_management_uuid,
    "lead-1",
  );
  assert.equal(calls[1].args[0], "/lead-management/lead-1");
});
test("failed skip retains pending lead; successful skip clears it", async () => {
  response = { statusCode: 200, data: { lead_details: [lead] } };
  await leads.reserveLead(session, "2");
  response = { statusCode: 500, data: "Failed" };
  await assert.rejects(leads.skipLead(session, lead));
  assert.equal(storage.size, 1);
  response = { statusCode: 200, data: "Skipped" };
  await leads.skipLead(session, lead);
  assert.equal(storage.size, 0);
});
test("create and edit use agent routes and omit populated relations", async () => {
  const campaign = { leadGroupUuid: "group" };
  await leads.saveLead(
    session,
    { ...lead, lead_management_uuid: "", disposition: [{ name: "New" }] },
    campaign,
  );
  assert.equal(calls[0].method, "post");
  assert.equal(calls[0].args[0], "/lead-management/agent");
  assert.equal(calls[0].args[1].disposition, undefined);
  assert.equal(calls[0].args[1].phone_code, "");
  await leads.saveLead(session, lead, campaign);
  assert.equal(calls[1].args[0], "/lead-management/agent/lead-1");
  assert.equal(calls[1].method, "put");
});
test("callbacks preserve company wall-clock time and portal type", async () => {
  await leads.scheduleCallback(
    session,
    lead,
    "2026-09-10 14:30",
    "Discuss quote",
  );
  assert.equal(calls[0].args[0], "/follow-up");
  assert.equal(calls[0].args[1].date_time, "2026-09-10 14:30:00");
  assert.equal(calls[0].args[1].type, "Callback");
  assert.equal(calls[0].args[1].comment, "Discuss quote");
  assert.equal(calls[0].args[1].is_reschedule, "1");
});
test("manual dial rejects application failures despite successful HTTP response", async () => {
  response = { statusCode: 400, data: "Campaign not found" };
  await assert.rejects(
    calling.manualDial(session, { dial_number: "1234567" }),
    /Campaign not found/,
  );
});
test("resume uses fetched campaign mode and correct blended campaign flag", async () => {
  await calling.resumeCampaign({ ...session, campaignType: "2" }, "3");
  assert.equal(calls[0].method, "post");
  assert.equal(calls[0].args[1].campaign_mode, "3");
  assert.equal(calls[0].args[1].campaign_flag, "blended");
});
test("pause accepts successful no-op responses and rejects failures", async () => {
  response = { statusCode: 200, data: "Agent is already paused" };
  assert.equal((await calling.pauseCampaign(session)).statusCode, 200);
  response = { statusCode: 403, data: "Forbidden" };
  await assert.rejects(calling.pauseCampaign(session), /Forbidden/);
});

test("deleted pending leads are cleared; temporary restore failures retain them", async () => {
  response = { statusCode: 200, data: { lead_details: [lead] } };
  await leads.reserveLead(session, "2");
  response = { statusCode: 500, data: "Temporarily unavailable" };
  await assert.rejects(leads.restoreReservedLead(session));
  assert.equal(storage.size, 1);
  response = { statusCode: 404, data: "Lead not found" };
  assert.equal(await leads.restoreReservedLead(session), null);
  assert.equal(storage.size, 0);
});
test("wrap-up carries hierarchical disposition IDs and returns the lead ID for notes", async () => {
  const result = await calling.submitCallDisposition(session, { leadManagementUuid: "lead-1", customCallId: "call-1", customPhoneNumber: "919876543210" }, { uuid: "child", path: ["parent", "child"], name: "Interested" }, "Discuss quote");
  assert.equal(result.leadManagementUuid, "lead-1");
  assert.equal(calls[0].args[0], "/agent-call-center/hangup/lead-1");
  assert.equal(calls[0].args[1].lead_status, "parent");
  assert.equal(calls[0].args[1].lead_status_1, "child");
  assert.equal(calls[0].args[1].custom_callid, "call-1");
});
test("notes are associated with the lead using the portal's notes contract", async () => {
  await leads.addLeadNote(session, lead, "Discuss quote");
  assert.equal(calls[0].args[0], "/notes");
  assert.equal(calls[0].args[1].lead_uuid, "lead-1");
  assert.equal(calls[0].args[1].comment, "Discuss quote");
});


test("stale inbound selection resolves blended despite HTTP 200 not-found bodies", async () => {
  response = (url) => url.startsWith("/blended-campaign/")
    ? { statusCode: 200, data: { uuid: "campaign", name: "BL-Camp", dial_method: "1", number_masking: "1" } }
    : { statusCode: 404, data: "Campaign not found" };
  const stale = { ...session, campaignType: "1" };
  assert.equal(await calling.resolveCampaignType(stale), "2");
  assert.equal((await leads.getCampaignConfig(stale)).campaignType, "2");
});
test("campaign detection does not classify invalid records or hide authorization failures", async () => {
  response = { statusCode: 200, data: { uuid: "different-campaign" } };
  await assert.rejects(calling.resolveCampaignType(session), /not found/);
  calls.length = 0;
  response = { statusCode: 403, data: "Forbidden" };
  await assert.rejects(calling.resolveCampaignType(session), /Forbidden/);
  assert.equal(calls.length, 1);
});
test("missing or malformed numbers never display undefined fragments", () => {
  assert.equal(leads.displayLeadNumber({ custom_phone_number: "undefined" }, true), "Number unavailable");
  assert.equal(leads.leadNumber({ custom_phone_number: "undefined", phone_number: "+91 98765 43210" }), "+919876543210");
});

test("Lead Dial Play posts directly to queue resume with the blended session payload", async () => {
  await calling.resumeLeadDial({ ...session, campaignType: "2" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, "post");
  assert.equal(calls[0].args[0], "/inbound-campaign/call-queue/resume");
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].args[1])), {
    extension: "101", campaign_uuid: "campaign", campaign_type: "2", campaign_flag: "blended",
  });
  assert.equal(calls[0].args[2].headers.Authorization, "Bearer test-token");
});
test("queue resume failures are surfaced without another resume request", async () => {
  response = { statusCode: 500, data: "Queue unavailable" };
  await assert.rejects(calling.resumeLeadDial({ ...session, campaignType: "blended" }), /Queue unavailable/);
  assert.equal(calls.length, 1);
});

for (const [campaignType, expectedType] of [["2", "2"], ["blended", "2"], ["0", "0"], ["1", ""]]) {
  test(`queue logout uses authenticated session and portal payload for ${campaignType}`, async () => {
    await calling.logoutLeadDial({ ...session, campaignType });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, "post");
    assert.equal(calls[0].args[0], "/inbound-campaign/call-queue/logout");
    assert.deepEqual(JSON.parse(JSON.stringify(calls[0].args[1])), {
      extension: "101", campaign_uuid: "campaign", campaign_type: expectedType, pause: "true",
    });
    assert.equal(calls[0].args[2].headers.Authorization, "Bearer test-token");
  });
}
test("queue logout surfaces application errors so logout can report failed notification", async () => {
  response = { statusCode: 500, data: "Queue unavailable" };
  await assert.rejects(calling.logoutLeadDial(session), /Queue unavailable/);
  assert.equal(calls.length, 1);
});

test('call lead lookup uses the SIP lead ID without reserving another lead', async () => {
  response = { statusCode: 200, data: lead };
  assert.equal((await leads.getCallLead(session, 'lead-1', '9876543210')).lead_management_uuid, 'lead-1');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].args[0], '/lead-management/lead-1');
});
test('call lead lookup rejects mismatched IDs', async () => {
  response = { statusCode: 200, data: lead };
  await assert.rejects(leads.getCallLead(session, 'another-lead'), /verified/);
});
test('call lead phone lookup requires an exact unique result', async () => {
  response = { statusCode: 200, data: [lead] };
  assert.equal((await leads.getCallLead(session, undefined, '919876543210')).lead_management_uuid, 'lead-1');
  response = { statusCode: 200, data: [lead, { ...lead, lead_management_uuid: 'duplicate' }] };
  assert.equal(await leads.getCallLead(session, undefined, '919876543210'), null);
  response = { statusCode: 200, data: [lead] };
  assert.equal(await leads.getCallLead(session, undefined, '6543210'), null);
});
test('private callers never trigger broad lead search', async () => {
  assert.equal(await leads.getCallLead(session, undefined, 'anonymous'), null);
  assert.equal(calls.length, 0);
});
test('transfer directory excludes the current extension and uses session auth', async () => {
  response = { statusCode: 200, data: [{ username: '101', device_name: 'Self' }, { username: '102', device_name: 'Agent two' }] };
  assert.deepEqual(await leads.getTransferExtensions(session), [{ number: '102', name: 'Agent two' }]);
  assert.equal(calls[0].args[0], '/extension');
  assert.equal(calls[0].args[1].headers.Authorization, 'Bearer test-token');
});

test('automatic next-lead wrap-up resumes the queue instead of reserving preview records', () => {
  for (const mode of ['1', '3']) {
    assert.equal(leads.getWrapUpContinuation({ inbound: false, mode, nextRequested: true, campaignRunning: false, leadMode: true, ready: true }), 'resume');
  }
});
test('preview next-lead wrap-up reserves a record but ordinary manual wrap-up stays paused', () => {
  const state = { inbound: false, mode: '2', nextRequested: true, campaignRunning: false, leadMode: true, ready: true };
  assert.equal(leads.getWrapUpContinuation(state), 'preview');
  assert.equal(leads.getWrapUpContinuation({ ...state, mode: '1', nextRequested: false, leadMode: false }), 'pause');
});
test('ordinary running campaigns resume after disposition; breaks remain paused', () => {
  const state = { inbound: false, mode: '1', nextRequested: false, campaignRunning: true, leadMode: true, ready: true };
  assert.equal(leads.getWrapUpContinuation(state), 'resume');
  assert.equal(leads.getWrapUpContinuation({ ...state, inbound: true, campaignRunning: false }), 'resume');
  assert.equal(leads.getWrapUpContinuation({ ...state, nextRequested: true, ready: false }), 'pause');
});

test('automatic disposition continuation submits to the queue before resuming the campaign', async () => {
  response = { statusCode: 200, data: {} };
  await calling.resumeAutomaticCampaignAfterDisposition(
    { ...session, campaignType: '2' },
    { customCallId: 'call-1', customPhoneNumber: '919876543210' },
    { uuid: 'child', path: ['parent', 'child'], name: 'Interested' },
    'lead-1',
    '3',
  );
  assert.equal(calls.length, 2);
  assert.equal(calls[0].args[0], '/inbound-campaign/call-queue/submit');
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].args[1])), {
    extension: '101', campaign_uuid: 'campaign', campaign_flag: 'blended',
    campaign_type: '2', lead_status: 'parent', lead_status_1: 'child',
    lead_status_2: '', lead_management_uuid: 'lead-1', custom_callid: 'call-1',
    custom_phone_number: '919876543210',
  });
  assert.equal(calls[1].args[0], '/agent-call-center/resume');
  assert.equal(calls[1].args[1].campaign_mode, '3');
  assert.equal(calls[1].args[1].campaign_flag, 'blended');
});

test('automatic disposition continuation does not resume if queue submission fails', async () => {
  response = { statusCode: 500, data: 'Queue unavailable' };
  await assert.rejects(
    calling.resumeAutomaticCampaignAfterDisposition(
      session, {}, { uuid: 'status', path: ['status'], name: 'Status' }, 'lead-1', '1',
    ),
    /Queue unavailable/,
  );
  assert.equal(calls.length, 1);
});

test('automatic disposition continuation remains ready when the campaign currently has no leads', async () => {
  response = (url) => url === '/agent-call-center/resume'
    ? { statusCode: 404, message: 'No more leads found with campaign : campaign' }
    : { statusCode: 200, data: {} };
  const result = await calling.resumeAutomaticCampaignAfterDisposition(
    session, {}, { uuid: 'status', path: ['status'], name: 'Status' }, 'lead-1', '1',
  );
  assert.deepEqual(result, { waitingForLeads: true });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].args[0], '/inbound-campaign/call-queue/submit');
  assert.equal(calls[1].args[0], '/agent-call-center/resume');
});

test('automatic disposition continuation still surfaces real campaign resume failures', async () => {
  response = (url) => url === '/agent-call-center/resume'
    ? { statusCode: 500, data: 'Campaign service unavailable' }
    : { statusCode: 200, data: {} };
  await assert.rejects(
    calling.resumeAutomaticCampaignAfterDisposition(
      session, {}, { uuid: 'status', path: ['status'], name: 'Status' }, 'lead-1', '1',
    ),
    /Campaign service unavailable/,
  );
  assert.equal(calls.length, 2);
});

test('campaign auto answer is enabled only by the explicit admin zero flag', async () => {
  for (const flag of ['0', '1', undefined, '', 0]) {
    response = { statusCode: 200, data: { uuid: 'campaign', dial_method: '1', auto_answer: flag } };
    assert.equal((await leads.getCampaignConfig(session)).autoAnswer, String(flag) === '0');
  }
});
