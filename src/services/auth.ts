import { api, checked } from "../lib/api";
import {
  ADD_AGENT_ENTRY,
  AGENT_CAMPAIGN_LOGIN_ENTRY,
  AGENT_LOGIN,
  ALLOWED_CAMPAIGNS,
  BREAK_CODES,
  FORCE_LOGIN,
  LOGIN_PAGE_LOGOUT,
  UPDATE_LIVE_AGENT_ENTRY,
  MOBILE_REGISTER_DEVICE,
} from "../config/endpoints";
import type { AgentCampaign, AgentSession } from "../types";

type LoginPayload = {
  username: string;
  password: string;
  tenant_domain: string;
  browserToken: string;
  campaign_uuid: string;
  company_code?: string;
  device_id?: string;
  callkit_token?: string;
  apns_token?: string;
  mobile_type?: string;
  login_source: "mobile";
};

type CampaignQuery = {
  username: string;
  domain: string;
  company_code?: string;
};

type LoginPagePayload = {
  username: string;
  domain: string;
  device_id?: string;
  mobile_type?: string;
  login_source: "mobile";
  full_logout?: boolean;
};

export async function loginWithAgentEndpoint(payload: LoginPayload) {
  const response = await api.post(AGENT_LOGIN, payload);
  return response.data;
}

export async function registerMobilePushToken(
  session: AgentSession,
  registration: { token: string; platform: string; deviceId?: string },
) {
  const response = await api.post(MOBILE_REGISTER_DEVICE, {
    device_id: registration.deviceId,
    mobile_type: registration.platform,
    callkit_token: registration.platform === "android" ? registration.token : undefined,
    apns_token: registration.platform === "ios" ? registration.token : undefined,
  }, {
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
    },
  });
  return checked(response.data);
}

export async function readAllowedCampaigns(query: CampaignQuery): Promise<AgentCampaign[]> {
  const response = await api.get(ALLOWED_CAMPAIGNS, {
    params: query,
  });
  const payload = response.data;

  if (Array.isArray(payload)) {
    return payload.map((campaign: any) => ({
      label: campaign.label ?? campaign.campaign_name ?? campaign.name ?? "Campaign",
      value: campaign.value ?? campaign.uuid ?? campaign.id ?? "",
      campaignType: campaign.campaign_type ?? campaign.campaign_flag ?? campaign.type,
    }));
  }

  if (Array.isArray(payload?.data)) {
    return payload.data.map((campaign: any) => ({
      label: campaign.label ?? campaign.campaign_name ?? campaign.name ?? "Campaign",
      value: campaign.value ?? campaign.uuid ?? campaign.id ?? "",
      campaignType: campaign.campaign_type ?? campaign.campaign_flag ?? campaign.type,
    }));
  }

  return [];
}

export async function addAgentEntry(session: AgentSession, payload: Record<string, unknown>) {
  const response = await api.post(ADD_AGENT_ENTRY, {
    uuid: session.user?.agent_detail?.uuid ?? session.user?.uuid,
    tenant_uuid: session.user?.agent_detail?.tenant_uuid ?? session.user?.tenant_uuid,
    ...payload,
  }, {
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
    },
  });
  return response.data;
}

export async function addAgentCampaignLoginEntry(session: AgentSession) {
  const response = await api.post(AGENT_CAMPAIGN_LOGIN_ENTRY, {
    campaigns_details: [{
      login_status: "0",
      campaign_uuid: session.campaignUuid,
    }],
  }, {
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
    },
  });
  return response.data;
}

export async function readBreakCodes(session: AgentSession) {
  const response = await api.get(BREAK_CODES, {
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
    },
  });
  return response.data;
}

export async function updateLiveAgentEntry(session: AgentSession, payload: Record<string, unknown>) {
  const campaignUuid = String(payload.campaign_uuid ?? session.campaignUuid);
  const agent = session.user?.agent_detail ?? {};
  const extension = agent.extension_details?.[0] ?? {};
  const campaignType = String(session.campaignType ?? agent.campaign_type ?? agent.campaign_flag ?? "")
    .trim()
    .toLowerCase();
  const normalizedCampaignType = campaignType === "inbound" ? "1" : campaignType === "blended" ? "2" : campaignType || "0";
  const status = String(payload.status ?? "0");
  const response = await api.patch(`${UPDATE_LIVE_AGENT_ENTRY}/${campaignUuid}`, {
    campaign_name: session.campaignLabel ?? agent.campaign_name,
    campaign_type: normalizedCampaignType,
    browserToken: session.browserToken,
    agent_status: status === "3" ? "1" : "0",
    agent_name: agent.username ?? extension.username ?? session.user?.username,
    extension_uuid: extension.uuid,
    extension_name: extension.username,
    ...payload,
    campaign_uuid: campaignUuid,
  }, {
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
    },
  });
  return response.data;
}

export async function readForceLoginRole(payload: LoginPagePayload) {
  const response = await api.post(FORCE_LOGIN, payload);
  return response.data;
}

export async function forceLogoutFromLoginPage(payload: LoginPagePayload) {
  const response = await api.post(LOGIN_PAGE_LOGOUT, payload);
  return response.data;
}

export async function loginPageLogout(
  session: AgentSession,
  payload: LoginPagePayload,
) {
  const response = await api.post(LOGIN_PAGE_LOGOUT, payload, {
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
    },
  });
  return response.data;
}
