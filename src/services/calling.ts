import { api, checked } from "../lib/api";
import {
  AGENT_STATUS,
  CDRS,
  CDRS_DASHBOARD,
  FOLLOW_UP,
  DISPOSITION,
  OUTBOUND_CAMPAIGN_DISPOSITIONS,
  BLENDED_CAMPAIGN_DISPOSITIONS,
  INBOUND_CAMPAIGN,
  OUTBOUND_CAMPAIGN,
  BLENDED_CAMPAIGN,
  LEAD_HANGUP,
  INBOUND_CALL_QUEUE,
  IN_BREAK,
  MANUAL_DIAL,
  MOBILE_INCOMING_CALL_FOR_EXTENSION,
  MOBILE_SIP_REGISTRATION_LOST,
  PAUSE_CAMPAIGN,
  RESUME_CAMPAIGN,
} from "../config/endpoints";
import type { AgentSession, BreakCode, CallHistoryItem, DispositionOption, FollowUpItem } from "../types";

function authHeaders(session: AgentSession) {
  return {
    Authorization: `Bearer ${session.accessToken}`,
  };
}

function getAgentDetail(session: AgentSession) {
  return session.user?.agent_detail ?? {};
}

function getTenantUuid(session: AgentSession) {
  return getAgentDetail(session).tenant_uuid ?? session.user?.tenant_uuid ?? "";
}

function getAgentUuid(session: AgentSession) {
  return getAgentDetail(session).uuid ?? session.user?.uuid ?? "";
}

function getExtension(session: AgentSession) {
  return firstHistoryValue(
    getAgentDetail(session).extension_details?.[0]?.username,
    getAgentDetail(session).username,
    session.user?.username,
    session.user?.extension,
  );
}

function getExtensionUuid(session: AgentSession) {
  return firstHistoryValue(getAgentDetail(session).extension_details?.[0]?.uuid);
}

function getSipDomain(session: AgentSession) {
  return getAgentDetail(session).tenant?.[0]?.domain ?? session.tenantDomain;
}

function getCampaignFlag(session: AgentSession) {
  const value = String(session.campaignType ?? getAgentDetail(session).campaign_flag ?? getAgentDetail(session).campaign_type ?? "")
    .trim()
    .toLowerCase();

  if (value === "inbound" || value === "inbound_campaign" || value === "inbound-campaign" || value === "1") return "";
  if (value === "blended" || value === "2") return "blended";
  if (!value && String(getAgentDetail(session).campaign_name ?? "").toLowerCase().includes("inbound")) return "";
  return "outbound";
}

export function isInboundCampaign(session: AgentSession) {
  return getCampaignFlag(session) === "";
}

export async function getResolvedCampaign(session: AgentSession): Promise<{ campaignType: string; campaign: any }> {
  const candidates = [
    { endpoint: INBOUND_CAMPAIGN, campaignType: "1" },
    { endpoint: OUTBOUND_CAMPAIGN, campaignType: "0" },
    { endpoint: BLENDED_CAMPAIGN, campaignType: "2" },
  ];
  const preferred = isInboundCampaign(session) ? "1" : getCampaignFlag(session) === "blended" ? "2" : "0";
  candidates.sort((a, b) => Number(b.campaignType === preferred) - Number(a.campaignType === preferred));
  for (const candidate of candidates) {
    let payload: any;
    try {
      const response = await api.get(`${candidate.endpoint}/${session.campaignUuid}`, { headers: authHeaders(session) });
      payload = response.data;
    } catch (error: any) {
      if (error?.response?.status === 404) continue;
      throw error;
    }
    if (Number(payload?.statusCode) === 404) continue;
    checked(payload);
    let record = payload;
    while (record && !Array.isArray(record) && typeof record === "object" && !record.uuid) {
      const nested = record.data ?? record.message;
      if (!nested || typeof nested !== "object") break;
      checked(nested);
      record = nested;
    }
    if (Array.isArray(record)) record = record.find(item => item?.uuid === session.campaignUuid);
    if (record?.uuid === session.campaignUuid) return { campaignType: candidate.campaignType, campaign: record };
  }
  throw new Error("Campaign settings were not found. Refresh your campaigns or contact your supervisor.");
}

export async function resolveCampaignType(session: AgentSession): Promise<string> {
  return (await getResolvedCampaign(session)).campaignType;
}

function getInboundQueueCampaignType(session: AgentSession) {
  const campaignFlag = getCampaignFlag(session);
  if (campaignFlag === "") return "";
  return campaignFlag === "outbound" ? "0" : "2";
}

function normalizeCampaignType(value: string | undefined) {
  const normalized = String(value ?? "").trim().toLowerCase();
  switch (normalized) {
    case "0":
    case "outbound":
      return "0";
    case "1":
    case "inbound":
      return "1";
    case "2":
    case "blended":
      return "2";
    default:
      return normalized || "0";
  }
}

function getCampaignMode(session: AgentSession) {
  return getAgentDetail(session).campaign_mode ?? session.user?.permission?.campaign_mode ?? "1";
}

function formatDateTime(input: string) {
  if (input === undefined || input === null || !String(input).trim() || ["undefined", "null"].includes(String(input).trim().toLowerCase())) {
    return "Date unavailable";
  }

  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) {
    return input;
  }

  return parsed.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatDuration(value: any) {
  if (value === undefined || value === null || ["", "undefined", "null"].includes(String(value).trim().toLowerCase())) {
    return "00:00";
  }

  const totalSeconds = Number(value);
  if (!Number.isFinite(totalSeconds)) {
    return typeof value === "string" && value ? value : "00:00";
  }

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);

  if (hours > 0) {
    return [hours, minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":");
  }

  return [minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":");
}

function normalizeDirection(item: any, extension: string): "inbound" | "outbound" {
  const normalizedExtension = String(extension ?? "").trim();
  const callerNumber = firstHistoryValue(item?.caller_id_number, item?.caller_number, item?.source_number)
    .replace(/_open$/i, "");
  const destinationNumber = firstHistoryValue(item?.destination_number, item?.dialed_number, item?.phone_number)
    .replace(/_open$/i, "");

  const directionValues = [item?.direction, item?.call_direction, item?.call_type, item?.type]
    .map((value) => String(value ?? "").trim().toLowerCase());
  const explicitDirection = directionValues.find((value) => value.includes("inbound") || value.includes("outbound") || value === "in" || value === "out");

  if (explicitDirection?.includes("out") || explicitDirection === "out") return "outbound";
  if (explicitDirection?.includes("in") || explicitDirection === "in") return "inbound";

  if (normalizedExtension && destinationNumber === normalizedExtension && callerNumber !== normalizedExtension) return "inbound";
  if (normalizedExtension && callerNumber === normalizedExtension && destinationNumber !== normalizedExtension) return "outbound";

  if (normalizedExtension && destinationNumber === normalizedExtension) return "inbound";
  if (normalizedExtension && callerNumber === normalizedExtension) return "outbound";
  return "inbound";
}

function normalizeDisposition(value: any) {
  const normalized = value?.toString?.().trim?.() ?? "";
  return normalized && !["undefined", "null"].includes(normalized.toLowerCase()) ? normalized : "Not specified";
}

function normalizeHistoryText(value: any, fallback: string) {
  const normalized = value?.toString?.().trim?.() ?? "";
  return normalized && !["undefined", "null"].includes(normalized.toLowerCase()) ? normalized : fallback;
}

function firstHistoryValue(...values: any[]) {
  for (const value of values) {
    const normalized = value?.toString?.().trim?.() ?? "";
    if (normalized && !["undefined", "null"].includes(normalized.toLowerCase())) {
      return normalized;
    }
  }
  return "";
}

function extractLeadManagementUuid(value: any): string {
  if (!value) return "";
  if (typeof value === "string") {
    try {
      return extractLeadManagementUuid(JSON.parse(value));
    } catch {
      return "";
    }
  }
  if (typeof value !== "object") return "";

  const direct = value.lead_management_uuid ?? value.lead_uuid;
  if (direct) return String(direct).trim();

  for (const key of ["data", "message", "result", "payload"]) {
    const nested = extractLeadManagementUuid(value[key]);
    if (nested) return nested;
  }

  return "";
}

export async function manualDial(session: AgentSession, payload: { dial_number: string; campaign_type?: string; campaign_uuid?: string }) {
  const response = await api.post(MANUAL_DIAL, {
    campaign_uuid: payload.campaign_uuid ?? session.campaignUuid,
    dial_number: payload.dial_number,
    campaign_type: normalizeCampaignType(payload.campaign_type ?? getCampaignFlag(session)),
    tenant_uuid: getTenantUuid(session),
  }, {
    headers: authHeaders(session),
  });
  return checked(response.data);
}

export async function notifyExtensionIncomingCall(session: AgentSession, payload: {
  receiver_extension: string;
  caller_id?: string;
  caller_name?: string;
  call_uuid?: string;
}) {
  const response = await api.post(MOBILE_INCOMING_CALL_FOR_EXTENSION, {
    ...payload,
    notify_call_type: "outbound",
  }, {
    headers: authHeaders(session),
  });
  return checked(response.data);
}

export async function notifySipRegistrationLost(session: AgentSession) {
  const response = await api.post(MOBILE_SIP_REGISTRATION_LOST, {
    receiver_extension: getExtension(session),
  }, {
    headers: authHeaders(session),
  });
  return checked(response.data);
}

export async function pauseCampaign(session: AgentSession) {
  const response = await api.patch(PAUSE_CAMPAIGN, {
    campaign_uuid: session.campaignUuid,
    agent_uuid: getAgentUuid(session),
    uuid: getAgentUuid(session),
    tenant_uuid: getTenantUuid(session),
  }, {
    headers: authHeaders(session),
  });
  return checked(response.data);
}

export async function resumeCampaign(session: AgentSession, mode?: string) {
  const username = getExtension(session);
  const domain = getSipDomain(session);
  const response = await api.post(RESUME_CAMPAIGN, {
    campaign_uuid: session.campaignUuid,
    sip_uri: `sip:${username}@${domain}`,
    campaign_mode: mode ?? getCampaignMode(session),
    agent_uuid: getAgentUuid(session),
    uuid: getAgentUuid(session),
    tenant_uuid: getTenantUuid(session),
    username,
    domain,
    campaign_flag: getCampaignFlag(session),
  }, {
    headers: authHeaders(session),
  });
  return checked(response.data);
}

export async function updateAgentAvailability(session: AgentSession, agentStatus = "") {
  const response = await api.patch(AGENT_STATUS, {
    agent_status: agentStatus,
    campaign_uuid: session.campaignUuid,
    agent_uuid: getAgentUuid(session),
    uuid: getAgentUuid(session),
    tenant_uuid: getTenantUuid(session),
  }, {
    headers: authHeaders(session),
  });
  return checked(response.data);
}

export async function goInBreak(session: AgentSession, breakCode?: BreakCode | null) {
  const response = await api.post(IN_BREAK, {
    login_status: "1",
    breakcode_uuid: breakCode?.value,
    campaign_uuid: session.campaignUuid,
    uuid: getAgentUuid(session),
    agent_uuid: getAgentUuid(session),
    tenant_uuid: getTenantUuid(session),
  }, {
    headers: authHeaders(session),
  });
  return checked(response.data);
}

export async function submitInboundQueueAction(
  session: AgentSession,
  feature: "submit" | "resume" | "hang-up" | "logout",
  options?: {
    pause?: boolean;
    lead_status?: string;
    lead_management_uuid?: string;
    lead_status_1?: string;
    lead_status_2?: string;
    custom_callid?: string;
    custom_phone_number?: string;
    wrap_up_time?: string;
    wrap_up_time_duration?: string;
    campaign_type?: string;
  },
) {
  const response = await api.post(`${INBOUND_CALL_QUEUE}/${feature}`, {
    extension: getExtension(session),
    campaign_uuid: session.campaignUuid,
    ...(feature !== "logout" && getCampaignFlag(session) ? { campaign_flag: getCampaignFlag(session) } : {}),
    campaign_type: options?.campaign_type ?? getInboundQueueCampaignType(session),
    pause: options?.pause ? "true" : undefined,
    lead_status: options?.lead_status,
    lead_status_1: options?.lead_status_1,
    lead_status_2: options?.lead_status_2,
    lead_management_uuid: options?.lead_management_uuid,
    custom_callid: options?.custom_callid,
    custom_phone_number: options?.custom_phone_number,
    wrap_up_time: options?.wrap_up_time,
    wrap_up_time_duration: options?.wrap_up_time_duration,
  }, {
    headers: authHeaders(session),
  });
  return checked(response.data);
}

/** Lead Dial Play uses the same queue-resume route as the agent portal. */
export async function resumeLeadDial(session: AgentSession) {
  return submitInboundQueueAction(session, "resume");
}

/** Leave the campaign queue before invalidating the authenticated session. */
export async function logoutLeadDial(session: AgentSession) {
  return submitInboundQueueAction(session, "logout", { pause: true });
}

function normalizeCallHistoryRows(rows: any[], extension = ""): CallHistoryItem[] {
  return rows.map((item: any, index: number) => {
    const direction = normalizeDirection(item, extension);
    const callerNumber = firstHistoryValue(item?.caller_id_number, item?.caller_number, item?.source_number, item?.sip_user);
    const destinationNumber = firstHistoryValue(item?.destination_number, item?.dialed_number, item?.phone_number);
    const number = direction === "outbound" ? destinationNumber || callerNumber : callerNumber || destinationNumber;
    const lead = item?.lead_details?.[0] ?? {};
    const leadName = firstHistoryValue(
      `${lead?.first_name ?? ""} ${lead?.last_name ?? ""}`,
      item?.first_name,
      item?.customer_name,
      item?.caller_id_name,
      item?.caller_name,
      item?.user?.username,
      item?.extension?.username,
      number,
    );

    return {
      id: normalizeHistoryText(item?.uuid ?? item?.custom_callid, `${item?.callstart ?? "call"}-${index}`),
      name: leadName || number || "Private number",
      number: number || "Private number",
      time: formatDateTime(item?.callstart ?? item?.converted_date ?? item?.createdAt),
      duration: formatDuration(item?.billsecond ?? item?.duration ?? item?.total_duration),
      dir: direction,
      disposition: normalizeDisposition(item?.disposition ?? item?.hangup_cause ?? item?.call_state),
      leadManagementUuid: extractLeadManagementUuid(item),
      customCallId: normalizeHistoryText(item?.custom_callid, ""),
    };
  });
}

export async function getCallHistory(session: AgentSession, search = ""): Promise<CallHistoryItem[]> {
  const rows: any[] = [];
  const pageSize = 50;

  try {
    const dashboardResponse = await api.get(CDRS_DASHBOARD, {
      headers: authHeaders(session),
      params: {
        uuid: getAgentUuid(session),
        tenant_uuid: getTenantUuid(session),
        role: "agent",
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
    });
    const dashboardPayload = dashboardResponse.data?.data ?? dashboardResponse.data;
    if (Array.isArray(dashboardPayload?.top10Records)) {
      rows.push(...dashboardPayload.top10Records);
    }
  } catch {
  }

  for (let page = 1; page <= 10; page += 1) {
    const response = await api.get(CDRS, {
      headers: authHeaders(session),
      params: {
        page,
        limit: pageSize,
        search,
        role: "agent",
        uuid: getAgentUuid(session),
        user_uuid: getAgentUuid(session),
        extension_uuid: getExtensionUuid(session),
        tenant_uuid: getTenantUuid(session),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
    });
    const pageRows = unwrapRows(response.data);
    rows.push(...pageRows);
    if (pageRows.length < pageSize) break;
  }

  const uniqueRows = Array.from(new Map(rows.map((item, index) => [
    firstHistoryValue(item?.uuid, item?.custom_callid, `${item?.callstart ?? "call"}-${item?.caller_id_number ?? ""}-${index}`),
    item,
  ])).values());
  return normalizeCallHistoryRows(uniqueRows, getExtension(session));
}

export async function getFollowUps(session: AgentSession, search = ""): Promise<FollowUpItem[]> {
  const response = await api.get(FOLLOW_UP, {
    headers: authHeaders(session),
    params: { page: 1, limit: 50, search, today: false },
  });
  const rows = unwrapRows(response.data);

  return rows.map((item: any, index: number) => {
    const lead = item?.lead_details?.[0] ?? {};
    const firstName = String(lead?.first_name ?? "").trim();
    const lastName = String(lead?.last_name ?? "").trim();
    const number = normalizeHistoryText(lead?.custom_phone_number ?? lead?.phone_number ?? item?.phone_number, "Private number");
    return {
      id: normalizeHistoryText(item?.follow_up_uuid ?? item?.uuid, `follow-up-${index}`),
      name: normalizeHistoryText(`${firstName} ${lastName}`.trim(), number),
      number,
      type: normalizeHistoryText(item?.type, "Follow up"),
      status: normalizeFollowUpStatus(item?.is_readed),
      dateTime: formatDateTime(item?.date_time ?? item?.reminder_date_time ?? item?.createdAt),
      comment: normalizeHistoryText(item?.comment, "No comment added"),
    };
  });
}

function normalizeFollowUpStatus(value: any) {
  switch (String(value ?? "")) {
    case "0": return "Upcoming";
    case "1": return "Past due";
    case "2": return "Completed";
    default: return "Not specified";
  }
}

function unwrapRows(payload: any): any[] {
  if (typeof payload === "string") {
    try {
      return unwrapRows(JSON.parse(payload));
    } catch {
      return [];
    }
  }
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.message)) return payload.message;
  if (Array.isArray(payload?.data?.data)) return payload.data.data;
  if (Array.isArray(payload?.data?.rows)) return payload.data.rows;
  if (Array.isArray(payload?.data?.items)) return payload.data.items;
  if (Array.isArray(payload?.data?.dispositions)) return payload.data.dispositions;
  if (Array.isArray(payload?.message?.data)) return payload.message.data;
  if (Array.isArray(payload?.message?.data?.data)) return payload.message.data.data;
  if (Array.isArray(payload?.dispositions)) return payload.dispositions;
  if (Array.isArray(payload?.rows)) return payload.rows;
  if (Array.isArray(payload?.items)) return payload.items;
  for (const key of ["data", "message", "result", "response", "payload"]) {
    if (payload?.[key] && typeof payload[key] === "object") {
      const nestedRows = unwrapRows(payload[key]);
      if (nestedRows.length > 0) return nestedRows;
    }
  }
  if (
    payload?.disposition_uuid ||
    payload?.outbound_campaign_disposition_uuid ||
    payload?.blended_campaign_disposition_uuid ||
    payload?.uuid
  ) {
    return [payload];
  }
  return [];
}

function flattenDispositionRows(rows: any[], parentPath: string[] = [], parentBreadcrumb: string[] = []): DispositionOption[] {
  return rows.flatMap((item) => {
    const nestedDisposition = Array.isArray(item?.disposition) ? item.disposition[0] : item?.disposition;
    const nestedOutboundDisposition = Array.isArray(item?.outbound_campaign_disposition)
      ? item.outbound_campaign_disposition[0]
      : item?.outbound_campaign_disposition;
    const nestedBlendedDisposition = Array.isArray(item?.blended_campaign_disposition)
      ? item.blended_campaign_disposition[0]
      : item?.blended_campaign_disposition;
    const uuid = String(
      item?.disposition_uuid ??
        item?.outbound_campaign_disposition_uuid ??
        item?.blended_campaign_disposition_uuid ??
        item?.uuid ??
        item?.id ??
        nestedDisposition?.disposition_uuid ??
        nestedDisposition?.uuid ??
        nestedOutboundDisposition?.outbound_campaign_disposition_uuid ??
        nestedBlendedDisposition?.blended_campaign_disposition_uuid ??
        "",
    ).trim();
    const name = String(
      item?.name ??
        nestedDisposition?.name ??
        nestedOutboundDisposition?.name ??
        nestedBlendedDisposition?.name ??
        "",
    ).trim();
    const currentName = name || (uuid ? uuid : "");
    const breadcrumb = currentName ? [...parentBreadcrumb, currentName] : parentBreadcrumb;
    const childRows = [
      item?.children,
      item?.sub_dispositions,
      item?.subDispositions,
      item?.dispositions,
      Array.isArray(item?.data) ? item.data : null,
    ].find(Array.isArray) ?? [];
    const path = uuid ? [...parentPath, uuid] : parentPath;
    const children = flattenDispositionRows(childRows, path, breadcrumb);
    if (children.length > 0) return children;
    if (!uuid) return [];
    return [{
      uuid,
      name: currentName,
      code: item?.code,
      path,
      breadcrumb,
      level: Math.max(0, breadcrumb.length - 1),
    }];
  });
}

export async function getDispositions(session: AgentSession): Promise<DispositionOption[]> {
  const campaignFlag = getCampaignFlag(session);
  const tenantUuid = getTenantUuid(session);
  const campaignRequests = [
    campaignFlag === "outbound" || campaignFlag === "blended"
      ? campaignFlag === "outbound"
        ? { endpoint: `${OUTBOUND_CAMPAIGN_DISPOSITIONS}/${session.campaignUuid}`, params: { tenant_uuid: tenantUuid } }
        : { endpoint: `${BLENDED_CAMPAIGN_DISPOSITIONS}/${session.campaignUuid}`, params: { tenant_uuid: tenantUuid } }
      : null,
    { endpoint: `${OUTBOUND_CAMPAIGN_DISPOSITIONS}/${session.campaignUuid}`, params: { tenant_uuid: tenantUuid } },
    { endpoint: `${BLENDED_CAMPAIGN_DISPOSITIONS}/${session.campaignUuid}`, params: { tenant_uuid: tenantUuid } },
  ].filter(Boolean) as Array<{ endpoint: string; params: Record<string, string> }>;
  const requests = [
    ...campaignRequests,
    { endpoint: DISPOSITION, params: { tenant_uuid: tenantUuid, role: "tenant", list: "all" } },
  ];

  for (const request of requests) {
    try {
      const response = await api.get(request.endpoint, {
        headers: authHeaders(session),
        params: request.params,
      });
      const dispositions = flattenDispositionRows(unwrapRows(response.data));
      if (dispositions.length > 0) {
        return dispositions;
      }
    } catch {
    }
  }

  return [];
}

export async function submitCallDisposition(
  session: AgentSession,
  call: { leadManagementUuid?: string; customCallId?: string; customPhoneNumber?: string; number?: string; direction?: "inbound" | "outbound" },
  disposition: DispositionOption,
  notes?: string,
) {
  const payload = {
    lead_status: disposition.path[0] ?? disposition.uuid,
    lead_status_1: disposition.path[1] ?? "",
    lead_status_2: disposition.path[2] ?? "",
    campaign_uuid: session.campaignUuid,
    campaign_flag: getCampaignFlag(session),
    custom_callid: call.customCallId,
    custom_phone_number: call.customPhoneNumber,
    code: disposition.code,
    notes,
  };

  let leadManagementUuid = call.leadManagementUuid;
  if (!leadManagementUuid) {
    try {
      const recentCalls = await getCallHistory(session);
      const matchingCall = recentCalls.find((item) =>
        (call.customCallId && item.customCallId === call.customCallId) ||
        ((call.customPhoneNumber || call.number) &&
          (item.number === call.customPhoneNumber || item.number === call.number) &&
          (!call.direction || item.dir === call.direction)),
      );
      leadManagementUuid = matchingCall?.leadManagementUuid;
    } catch {
    }
  }

  if (isInboundCampaign(session)) {
    if (!leadManagementUuid) {
      throw new Error("The call lead identifier was not received, so the disposition could not be stored.");
    }
    const result = await submitInboundQueueAction(session, "submit", {
      lead_management_uuid: leadManagementUuid,
      lead_status: payload.lead_status,
      lead_status_1: payload.lead_status_1,
      lead_status_2: payload.lead_status_2,
      custom_callid: payload.custom_callid,
      custom_phone_number: payload.custom_phone_number,
      campaign_type: "",
    });
    return { ...result, leadManagementUuid };
  }

  if (!leadManagementUuid) {
    throw new Error("The call lead identifier was not received, so the disposition could not be stored.");
  }

  const response = await api.patch(`${LEAD_HANGUP}/${leadManagementUuid}`, payload, {
    headers: authHeaders(session),
  });
  return { ...checked(response.data), leadManagementUuid };
}

/**
 * Automatic outbound/blended campaigns need both queue submission and the
 * campaign originate request after ACW. This mirrors the agent portal flow.
 */
export async function resumeAutomaticCampaignAfterDisposition(
  session: AgentSession,
  call: { customCallId?: string; customPhoneNumber?: string },
  disposition: DispositionOption,
  leadManagementUuid: string,
  campaignMode: string,
) {
  await submitInboundQueueAction(session, "submit", {
    lead_management_uuid: leadManagementUuid,
    lead_status: disposition.path[0] ?? disposition.uuid,
    lead_status_1: disposition.path[1] ?? "",
    lead_status_2: disposition.path[2] ?? "",
    custom_callid: call.customCallId,
    custom_phone_number: call.customPhoneNumber,
  });
  try {
    await resumeCampaign(session, campaignMode);
    return { waitingForLeads: false };
  } catch (error: any) {
    const message = String(error?.message ?? error?.response?.data?.message ?? "");
    if (/no more leads found with campaign/i.test(message)) {
      return { waitingForLeads: true };
    }
    throw error;
  }
}
