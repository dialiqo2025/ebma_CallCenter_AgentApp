import { api } from "../lib/api";
import { AGENT_TODAY_STATS, CALL_STATISTIC, CALL_WAITING_COUNT } from "../config/endpoints";
import type { AgentSession } from "../types";

function authHeaders(session: AgentSession) {
  return {
    Authorization: `Bearer ${session.accessToken}`,
  };
}

function getAgentDetail(session: AgentSession) {
  return session.user?.agent_detail ?? {};
}

function getTenantUuid(session: AgentSession) {
  return getAgentDetail(session).tenant_uuid ?? session.user?.tenant_uuid;
}

function getAgentUuid(session: AgentSession) {
  return getAgentDetail(session).uuid ?? session.user?.uuid;
}

export async function getCallStatistics(session: AgentSession) {
  const response = await api.get(CALL_STATISTIC, {
    headers: authHeaders(session),
    params: {
      uuid: getAgentUuid(session),
      tenant_uuid: getTenantUuid(session),
      role: "agent",
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
  });
  return response.data;
}

export async function getAgentTodayStats(session: AgentSession) {
  const response = await api.get(AGENT_TODAY_STATS, {
    headers: authHeaders(session),
    params: {
      uuid: getAgentUuid(session),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
  });
  return response.data;
}

export async function getCallWaitingCount(session: AgentSession) {
  const response = await api.get(CALL_WAITING_COUNT, {
    headers: authHeaders(session),
    params: {
      tenant_uuid: getTenantUuid(session),
    },
  });
  return response.data;
}
