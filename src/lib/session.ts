import AsyncStorage from "@react-native-async-storage/async-storage";

import type { AgentSession } from "../types";

const SESSION_KEY = "talkify_agent_mobile_session";

export async function saveSession(session: AgentSession) {
  await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export async function readSession() {
  const raw = await AsyncStorage.getItem(SESSION_KEY);
  if (!raw) {
    return null;
  }
  return JSON.parse(raw) as AgentSession;
}

export async function clearSession() {
  await AsyncStorage.removeItem(SESSION_KEY);
}
