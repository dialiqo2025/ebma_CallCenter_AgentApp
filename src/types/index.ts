export type TabKey = "home" | "leads" | "dialer" | "history" | "profile" | "missedCalls";
export type CallPhase = "idle" | "incoming" | "active" | "wrapup";
export type CallDirection = "inbound" | "outbound";

export type AgentCampaign = {
  label: string;
  value: string;
  campaignType?: string;
};

export type BreakCode = {
  label: string;
  value: string;
  duration?: string;
};

export type LoginFormState = {
  username: string;
  password: string;
  companyCode: string;
  rememberMe: boolean;
};

export type AgentSession = {
  accessToken: string;
  campaignUuid: string;
  tenantDomain: string;
  rememberMe: boolean;
  browserToken: string;
  deviceId?: string;
  user: any;
  campaignType?: string;
  campaignLabel?: string;
};

export type DashboardSnapshot = {
  waitingCount: any;
  callStatistics: any;
  agentTodayStats: any;
};

export type ActiveCall = {
  id: string;
  name: string;
  number: string;
  direction: CallDirection;
  queue?: string;
  priority?: string;
  leadManagementUuid?: string;
  customCallId?: string;
  customPhoneNumber?: string;
  autoCallType?: string;
};

export type DispositionOption = {
  uuid: string;
  name: string;
  code?: string;
  path: string[];
  breadcrumb?: string[];
  level?: number;
};

export type VoipAudioRoute = "earpiece" | "speaker" | "bluetooth" | "headset";

export type VoipSupport = {
  nativeCalling: boolean;
  pushNotifications: boolean;
  devBuildRequired: boolean;
};

export type CallHistoryItem = {
  id: string;
  name: string;
  number: string;
  time: string;
  duration: string;
  dir: CallDirection;
  disposition: string;
  leadManagementUuid?: string;
  customCallId?: string;
};

export type FollowUpItem = {
  id: string;
  name: string;
  number: string;
  type: string;
  status: string;
  dateTime: string;
  comment: string;
};
