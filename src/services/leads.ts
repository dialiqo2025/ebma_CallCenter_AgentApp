import AsyncStorage from "@react-native-async-storage/async-storage";
import { api, checked } from "../lib/api";
import type { AgentSession } from "../types";
import { getResolvedCampaign } from "./calling";

export type Lead = {
  lead_management_uuid: string;
  first_name?: string;
  last_name?: string;
  phone_number?: string;
  custom_phone_number?: string;
  phone_code?: string;
  email?: string;
  address?: string;
  city?: string;
  description?: string;
  lead_group_uuid?: string;
  lead_status?: string;
  [key: string]: any;
};
export type CampaignConfig = {
  campaignType: string;
  mode: string;
  autoAnswer: boolean;
  name: string;
  leadGroupUuid: string;
  masked: boolean;
};
export const leadName = (lead: Lead) =>
  [lead.first_name, lead.last_name].filter(Boolean).join(" ").trim() ||
  "Unnamed lead";
export const leadNumber = (lead: Lead) => {
  for (const candidate of [lead.custom_phone_number, lead.phone_number]) {
    const value = String(candidate ?? "").trim();
    if (/^\+?[\d\s()-]+$/.test(value)) return value.replace(/[\s()-]/g, "");
  }
  return "";
};
export const displayLeadNumber = (lead: Lead, masked = false) => {
  const number = leadNumber(lead);
  return !number ? "Number unavailable" : masked ? `•••• ••• ${number.slice(-4)}` : number;
};
export { checked } from "../lib/api";
export function unwrap(payload: any): any {
  if (Array.isArray(payload) || !payload || typeof payload !== "object")
    return payload;
  if (payload.data !== undefined) return unwrap(payload.data);
  if (payload.message !== undefined && typeof payload.message === "object")
    return unwrap(payload.message);
  return payload;
}
function rows(payload: any): any[] {
  const value = unwrap(payload);
  return Array.isArray(value) ? value : (value?.rows ?? value?.items ?? []);
}
function context(session: AgentSession) {
  const agent = session.user?.agent_detail ?? {};
  return {
    tenant_uuid: agent.tenant_uuid ?? session.user?.tenant_uuid,
    uuid: agent.uuid ?? session.user?.uuid,
    role: "agent",
  };
}
const config = (session: AgentSession) => ({
  headers: { Authorization: `Bearer ${session.accessToken}` },
});
export async function getCampaignConfig(
  session: AgentSession,
): Promise<CampaignConfig> {
  const { campaign, campaignType } = await getResolvedCampaign(session);
  return {
    campaignType,
    autoAnswer: String(campaign.auto_answer ?? "1") === "0",
    mode: String(
      campaign.dial_method ?? session.user?.agent_detail?.campaign_mode ?? "1",
    ),
    name: campaign.name ?? session.campaignLabel ?? "Campaign",
    leadGroupUuid: campaign.lead_group_uuid ?? "",
    masked: String(campaign.number_masking) === "0",
  };
}
export async function getLeads(
  session: AgentSession,
  search: string,
  page: number,
) {
  const identity = context(session);
  const response = await api.get("/lead-management", {
    ...config(session),
    params: {
      ...identity,
      user_uuid: identity.uuid,
      page,
      limit: 25,
      search: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    },
  });
  if (Number(response.data?.statusCode) === 404) return [];
  return rows(checked(response.data)) as Lead[];
}
export async function getLead(
  session: AgentSession,
  id: string,
): Promise<Lead> {
  const response = await api.get(`/lead-management/${id}`, config(session));
  const value = unwrap(checked(response.data));
  return Array.isArray(value) ? value[0] : value;
}
// This GET reserves a lead. Only invoke for an explicit next-lead action.
export async function reserveLead(
  session: AgentSession,
  mode: string,
): Promise<Lead | null> {
  const response = await api.get("/agent-call-center/all-leads", {
    ...config(session),
    params: { campaign_uuid: session.campaignUuid, campaign_mode: mode },
  });
  if (Number(response.data?.statusCode) === 404) return null;
  const queue = unwrap(checked(response.data));
  const item = Array.isArray(queue) ? queue[0] : queue;
  const lead = item?.lead_details?.[0];
  if (!lead?.lead_management_uuid)
    throw new Error(
      "The campaign returned an incomplete lead. Please contact your supervisor.",
    );
  await AsyncStorage.setItem(
    reservedLeadKey(session),
    lead.lead_management_uuid,
  );
  return lead;
}
export async function skipLead(session: AgentSession, lead: Lead) {
  checked(
    (
      await api.patch(
        `/agent-call-center/skip/${lead.lead_management_uuid}`,
        { campaign_uuid: session.campaignUuid },
        config(session),
      )
    ).data,
  );
  await clearReservedLead(session);
}
export async function saveLead(
  session: AgentSession,
  lead: Lead,
  campaign: CampaignConfig,
) {
  const payload = {
    lead_group_uuid: campaign.leadGroupUuid,
    last_name: "",
    phone_code: "",
    postal_code: "",
    alternate_phone_number: "",
    email: "",
    country_uuid: "",
    gender: "",
    ...lead,
    ...context(session),
  };
  // Only send writable fields; populated relations must not be persisted.
  const fields = [
    "lead_group_uuid",
    "first_name",
    "last_name",
    "phone_number",
    "phone_code",
    "postal_code",
    "alternate_phone_number",
    "email",
    "country_uuid",
    "gender",
    "address",
    "city",
    "description",
    "lead_status",
    "lead_status_1",
    "lead_status_2",
    "custom_fields",
    "tenant_uuid",
    "uuid",
    "role",
  ];
  const body = Object.fromEntries(
    fields
      .filter((key) => (payload as any)[key] !== undefined)
      .map((key) => [key, (payload as any)[key]]),
  );
  const id = lead.lead_management_uuid;
  const response = id
    ? await api.put(`/lead-management/agent/${id}`, body, config(session))
    : await api.post("/lead-management/agent", body, config(session));
  checked(response.data);
}
export async function getLeadNotes(session: AgentSession, lead: Lead) {
  return rows(
    checked(
      (
        await api.get(`/notes/${lead.lead_management_uuid}`, {
          ...config(session),
          params: context(session),
        })
      ).data,
    ),
  );
}
export async function addLeadNote(
  session: AgentSession,
  lead: Lead,
  comment: string,
) {
  return checked(
    (
      await api.post(
        "/notes",
        { ...context(session), lead_uuid: lead.lead_management_uuid, comment },
        config(session),
      )
    ).data,
  );
}
export async function scheduleCallback(
  session: AgentSession,
  lead: Lead,
  dateTime: string,
  comment: string,
) {
  return checked(
    (
      await api.post(
        "/follow-up",
        {
          ...context(session),
          lead_management_uuid: lead.lead_management_uuid,
          type: "Callback",
          date_time: `${dateTime}:00`,
          comment,
          is_reschedule: "1",
        },
        config(session),
      )
    ).data,
  );
}

function reservedLeadKey(session: AgentSession) {
  const identity = context(session);
  return `talkify.preview-lead.${identity.tenant_uuid}.${identity.uuid}.${session.campaignUuid}`;
}
export async function restoreReservedLead(
  session: AgentSession,
): Promise<Lead | null> {
  const id = await AsyncStorage.getItem(reservedLeadKey(session));
  if (!id) return null;
  try {
    return await getLead(session, id);
  } catch (error: any) {
    if (error?.response?.status === 404 || /^Lead not found/i.test(error?.message ?? "")) {
      await clearReservedLead(session);
      return null;
    }
    throw error;
  }
}
export async function clearReservedLead(session: AgentSession) {
  await AsyncStorage.removeItem(reservedLeadKey(session));
}

/** Prefer the SIP-linked lead; phone lookup must be exact and unambiguous. */
export async function getCallLead(session: AgentSession, id?: string, number?: string): Promise<Lead | null> {
  if (id) {
    const lead = await getLead(session, id);
    if (!lead || lead.lead_management_uuid !== id) throw new Error("The call's lead information could not be verified.");
    return lead;
  }
  const normalized = leadNumber({ lead_management_uuid: "", phone_number: number });
  if (!normalized) return null;
  const candidates = await getLeads(session, normalized.replace(/^\+/, ""), 1);
  const exact = candidates.filter(lead => [leadNumber(lead), `${lead.phone_code ?? ""}${lead.phone_number ?? ""}`].some(value => String(value).replace(/[^0-9]/g, "") === normalized.replace(/[^0-9]/g, "")));
  // A full page can hide another exact match; don't guess the caller's identity.
  return exact.length === 1 && candidates.length < 25 ? exact[0] : null;
}

export async function getTransferExtensions(session: AgentSession): Promise<Array<{ number: string; name: string }>> {
  const extension = session.user?.agent_detail?.extension_details?.[0];
  const response = await api.get('/extension', { ...config(session), params: { list: 'all', extension_uuid: extension?.uuid } });
  return rows(checked(response.data)).filter(item => item.username && String(item.username) !== String(extension?.username)).map(item => ({ number: String(item.username), name: String(item.device_name || item.username) }));
}

/** Automatic campaigns receive calls from the queue; only preview/manual flows reserve records. */
export function getWrapUpContinuation(options: {
  inbound: boolean; mode?: string; nextRequested: boolean;
  campaignRunning: boolean; leadMode: boolean; ready: boolean;
}): "resume" | "preview" | "pause" {
  if (!options.ready) return "pause";
  if (options.inbound) return "resume";
  if (options.nextRequested) return ["1", "3"].includes(options.mode ?? "") ? "resume" : options.mode ? "preview" : "pause";
  return options.campaignRunning && options.leadMode ? "resume" : "pause";
}
