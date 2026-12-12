import AsyncStorage from "@react-native-async-storage/async-storage";

import type { AgentCampaign } from "../types";

const LOGIN_CAMPAIGNS_KEY = "ebma_login_campaigns";

export type SavedLoginCampaigns = {
  username: string;
  companyCode: string;
  campaigns: AgentCampaign[];
  selectedCampaignUuid: string;
};

export async function saveLoginCampaigns(value: SavedLoginCampaigns) {
  await AsyncStorage.setItem(LOGIN_CAMPAIGNS_KEY, JSON.stringify(value));
}

export async function clearLoginCampaigns() {
  await AsyncStorage.removeItem(LOGIN_CAMPAIGNS_KEY);
}

export async function readLoginCampaigns(): Promise<SavedLoginCampaigns | null> {
  const raw = await AsyncStorage.getItem(LOGIN_CAMPAIGNS_KEY);
  if (!raw) return null;

  try {
    const value = JSON.parse(raw) as SavedLoginCampaigns;
    if (!Array.isArray(value.campaigns)) return null;
    return value;
  } catch {
    return null;
  }
}
