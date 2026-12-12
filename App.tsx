import { getAutoAnswerAction } from "./src/lib/autoAnswer";
import { runLogoutCleanup } from "./src/lib/logoutCleanup";
import { resolveLoginConflict, isAlreadyLoggedInPayload } from "./src/lib/loginConflict";
import { LoginSessionModal, type LoginSessionDialog } from "./src/components/LoginSessionModal";
import { CallLeadPanel } from "./src/components/CallLeadPanel";
import { useEffect, useMemo, useRef, useState } from "react";
import { StatusBar } from "expo-status-bar";
import {
  ActivityIndicator,
  Alert,
  AppState,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { BottomTabBar } from "./src/components/BottomTabBar";
import { AppHeader } from "./src/components/AppHeader";
import { BootSplash } from "./src/components/BootSplash";
import { BreakStatusModal } from "./src/components/BreakStatusModal";
import { getDefaultTenantDomain } from "./src/config/env";
import { clearSession, readSession, saveSession } from "./src/lib/session";
import { clearLoginCampaigns, readLoginCampaigns, saveLoginCampaigns } from "./src/lib/loginCampaigns";
import { LeadsScreen } from "./src/screens/LeadsScreen";
import { checked, getWrapUpContinuation, getTransferExtensions, getCallLead, addLeadNote, restoreReservedLead, clearReservedLead, getCampaignConfig, reserveLead, skipLead, leadName, leadNumber, type Lead, type CampaignConfig } from "./src/services/leads";
import { DialerScreen } from "./src/screens/DialerScreen";
import { HistoryScreen } from "./src/screens/HistoryScreen";
import { HomeScreen } from "./src/screens/HomeScreen";
import { IncomingCallScreen } from "./src/screens/IncomingCallScreen";
import { InCallScreen } from "./src/screens/InCallScreen";
import { LoginScreen } from "./src/screens/LoginScreen";
import { MissedCallsScreen } from "./src/screens/MissedCallsScreen";
import { ProfileScreen } from "./src/screens/ProfileScreen";
import { WrapUpScreen } from "./src/screens/WrapUpScreen";
import {
  addAgentEntry,
  addAgentCampaignLoginEntry,
  loginPageLogout,
  loginWithAgentEndpoint,
  registerMobilePushToken,
  readAllowedCampaigns,
  readBreakCodes,
  updateLiveAgentEntry,
} from "./src/services/auth";
import {
  getCallHistory,
  getDispositions,
  getFollowUps,
  goInBreak,
  isInboundCampaign,
  manualDial,
  notifyExtensionIncomingCall,
  pauseCampaign,
  resumeAutomaticCampaignAfterDisposition,
  resumeLeadDial,
  logoutLeadDial,
  resolveCampaignType,
  submitInboundQueueAction,
  submitCallDisposition,
} from "./src/services/calling";
import { getAgentTodayStats, getCallStatistics, getCallWaitingCount } from "./src/services/dashboard";
import { connectAgentSocket, disconnectAgentSocket } from "./src/services/socket";
import { getNativePushRegistration } from "./src/services/voip/notifications";
import {
  startOngoingCallNotification,
  stopOngoingCallNotification,
} from "./src/services/ongoingCall";
import {
  ACCEPT_CALL_ACTION_ID,
  DECLINE_CALL_ACTION_ID,
  dismissIncomingCallNotifications,
  dismissSipRegistrationLostNotifications,
  getNotificationEventType,
  readIncomingCallNotification,
  readSipRegistrationLostNotification,
  showIncomingCallNotification,
  showSipRegistrationLostNotification,
  trackIncomingCallNotification,
} from "./src/services/voip/notifications";
import * as Notifications from "expo-notifications";
import {
  answerVoipCall,
  endVoipCall,
  initializeVoip,
  shutdownVoip,
  setVoipHeld,
  setVoipMuted,
  setVoipAudioRoute,
  getVoipAvailableAudioRoutes,
  getVoipCurrentAudioRoute,
  getVoipActiveCall,
  sendVoipDtmf,
  showVoipIncomingCall,
  startVoipOutgoingCall,
  transferVoipCall,
} from "./src/services/voip";
import { styles } from "./src/theme/styles";
import type { ActiveCall, AgentCampaign, AgentSession, DashboardSnapshot, LoginFormState, TabKey, BreakCode, CallPhase, CallHistoryItem, DispositionOption, FollowUpItem } from "./src/types";
import { extractErrorMessage } from "./src/utils/format";

const defaultDashboard: DashboardSnapshot = {
  waitingCount: null,
  callStatistics: null,
  agentTodayStats: null,
};

const initialForm: LoginFormState = {
  username: "",
  password: "",
  companyCode: "",
  rememberMe: true,
};

function readLeadManagementUuid(value: any): string {
  if (!value) return "";
  if (typeof value === "string") {
    try {
      return readLeadManagementUuid(JSON.parse(value));
    } catch {
      return "";
    }
  }
  if (typeof value !== "object") return "";

  const direct = value.lead_management_uuid ?? value.lead_uuid;
  if (direct) return String(direct).trim();

  for (const key of ["data", "message", "result", "payload"]) {
    const nested = readLeadManagementUuid(value[key]);
    if (nested) return nested;
  }

  return "";
}

function normalizeDialTarget(value: unknown) {
  return String(value ?? "").replace(/[^0-9+]/g, "").replace(/^\+/, "");
}

function isSelfDial(session: AgentSession, dialNumber: string) {
  const target = normalizeDialTarget(dialNumber);
  if (!target) return false;

  const agent = session.user?.agent_detail ?? {};
  const extensionDetails = Array.isArray(agent.extension_details) ? agent.extension_details : [];
  const ownNumbers = [
    session.user?.username,
    agent.username,
    agent.extension,
    agent.extension_number,
    ...extensionDetails.flatMap((extension: any) => [extension?.username, extension?.extension, extension?.number]),
  ]
    .map(normalizeDialTarget)
    .filter(Boolean);

  return ownNumbers.includes(target);
}

function findBreakCodeRows(payload: any): any[] {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];
  for (const key of ["data", "message", "result", "response", "payload", "rows", "items"]) {
    const rows = findBreakCodeRows(payload[key]);
    if (rows.length > 0) return rows;
  }
  return [];
}

function normalizeBreakCodes(payload: any): BreakCode[] {
  const list = findBreakCodeRows(payload);

  const mapped = list
    .map((item: any) => ({
      label: item?.break_code ?? item?.name ?? item?.label ?? "Break",
      value: item?.uuid ?? item?.value ?? item?.id ?? "",
      duration: item?.duration,
    }))
    .filter((item: BreakCode) => item.value);

  return mapped;
}

function normalizeAdminBreakCode(payload: any): BreakCode {
  return {
    label: payload?.break_code ?? payload?.name ?? payload?.label ?? "Administrative break",
    value: payload?.uuid ?? payload?.breakcode_uuid ?? payload?.value ?? "",
    duration: payload?.duration,
  };
}

function getAgentInitials(session: AgentSession) {
  const agent = session.user?.agent_detail ?? {};
  const fullName = agent.full_name ?? agent.name ?? agent.username ?? "Meera Nair";
  return fullName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part: string) => part[0])
    .join("")
    .toUpperCase() || "MN";
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [loadingCampaigns, setLoadingCampaigns] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const loginInProgressRef = useRef(false);
  const [loginDialog, setLoginDialog] = useState<LoginSessionDialog | null>(null);
  const loginConsentRef = useRef<((accepted: boolean) => void) | null>(null);
  const dismissLoginDialog = (accepted: boolean) => {
    const resolve = loginConsentRef.current;
    loginConsentRef.current = null;
    setLoginDialog(null);
    resolve?.(accepted);
  };
  useEffect(() => () => { loginConsentRef.current?.(false); }, []);
  const [refreshing, setRefreshing] = useState(false);
  const [session, setSession] = useState<AgentSession | null>(null);
  const [campaigns, setCampaigns] = useState<AgentCampaign[]>([]);
  const [selectedCampaignUuid, setSelectedCampaignUuid] = useState("");
  const [selectedTab, setSelectedTab] = useState<TabKey>("home");
  const [leadsReturnTab, setLeadsReturnTab] = useState<"home" | "dialer">("home");
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (callPhaseRef.current === "idle" && ["dialer", "leads"].includes(selectedTab)) {
        setSelectedTab(selectedTab === "leads" ? leadsReturnTab : "home");
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [selectedTab, leadsReturnTab]);
  const [dashboard, setDashboard] = useState<DashboardSnapshot>(defaultDashboard);
  const [breakCodes, setBreakCodes] = useState<BreakCode[]>([]);
  const [selectedBreakCode, setSelectedBreakCode] = useState<BreakCode | null>(null);
  const [agentStatus, setAgentStatus] = useState<"ready" | "notready">("ready");
  const [showReasonPanel, setShowReasonPanel] = useState(false);
  const [breakModalVisible, setBreakModalVisible] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [callPhase, setCallPhase] = useState<CallPhase>("idle");
  const [lastCallDurationSeconds, setLastCallDurationSeconds] = useState(0);
  const [dialNumber, setDialNumber] = useState("");
  const [dialMode, setDialMode] = useState<"manual" | "lead">("manual");
  const [campaignConfig, setCampaignConfig] = useState<CampaignConfig | null>(null);
  const [campaignConfigError, setCampaignConfigError] = useState("");
  const [configRevision, setConfigRevision] = useState(0);
  const [reservationReady, setReservationReady] = useState(false);
  const [previewLead, setPreviewLead] = useState<Lead | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [previewEmpty, setPreviewEmpty] = useState(false);
  const initialPreviewRequestRef = useRef("");
  const [campaignRunning, setCampaignRunning] = useState(false);
  const dialingRef = useRef(false);
  const autoAnswerContextRef = useRef({ campaign: campaignConfig, running: campaignRunning });
  autoAnswerContextRef.current = { campaign: campaignConfig, running: campaignRunning };
  const automaticCallRef = useRef("");
  useEffect(() => {
    let live = true;
    setCampaignConfig(null); setCampaignConfigError("");
    if (session) getCampaignConfig(session).then(value => {
      if (!live) return;
      if (session.campaignType !== value.campaignType) {
        const corrected = { ...session, campaignType: value.campaignType };
        setSession(corrected);
        void saveSession(corrected).catch(error => console.warn("Unable to save corrected campaign type", error));
      }
      setCampaignConfig(value);
    }).catch(error => { if (live) setCampaignConfigError(extractErrorMessage(error)); });
    return () => { live = false; };
  }, [session, configRevision]);
  useEffect(() => {
    let live = true;
    initialPreviewRequestRef.current = "";
    setPreviewLoading(false); setPreviewError(""); setPreviewEmpty(false);
    setPreviewLead(null); setReservationReady(false); setCampaignRunning(false); setDialMode("manual");
    if (session) restoreReservedLead(session).then(lead => {
      if (live) { setPreviewLead(lead); setReservationReady(true); if (lead) setDialMode("lead"); }
    }).catch(error => { if (live) setCampaignConfigError(`Unable to restore your pending lead: ${extractErrorMessage(error)}`); });
    return () => { live = false; };
  }, [session?.campaignUuid, session?.accessToken, configRevision]);
  const [currentCall, setCurrentCall] = useState<ActiveCall | null>(null);
  const [callHistory, setCallHistory] = useState<CallHistoryItem[]>([]);
  const [followUps, setFollowUps] = useState<FollowUpItem[]>([]);
  const [missedCallsLoading, setMissedCallsLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [dispositions, setDispositions] = useState<DispositionOption[]>([]);
  const [dispositionsLoading, setDispositionsLoading] = useState(false);
  const [muted, setMuted] = useState(false);
  const [held, setHeld] = useState(false);
  const [audioRoute, setAudioRoute] = useState<import("./src/types").VoipAudioRoute>("earpiece");
  const [availableAudioRoutes, setAvailableAudioRoutes] = useState<import("./src/types").VoipAudioRoute[]>(["earpiece", "speaker"]);
  const [mediaConnectionState, setMediaConnectionState] = useState<"connecting" | "connected" | "reconnecting">("connecting");
  const [sipRegistered, setSipRegistered] = useState(false);
  const [sipReconnecting, setSipReconnecting] = useState(false);
  const [form, setForm] = useState<LoginFormState>(initialForm);
  const callPhaseRef = useRef<CallPhase>("idle");
  const currentCallRef = useRef<ActiveCall | null>(null);
  const mediaConnectionStateRef = useRef<"connecting" | "connected" | "reconnecting">("connecting");
  const sessionRef = useRef<AgentSession | null>(null);
  const agentStatusRef = useRef<"ready" | "notready">("ready");
  const intentionalSipStopRef = useRef(false);
  const sipRegisteredRef = useRef(false);
  const sipLossAlertShownRef = useRef(false);
  const sipLossGraceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sipReconnectInFlightRef = useRef(false);
  const wrapupSaveRef = useRef<{ callId: string; leadId: string; noteSaved: boolean } | null>(null);
  const wrapupSavingRef = useRef(false);
  const callConnectedAtRef = useRef<number | null>(null);
  const wrapupReportCallRef = useRef<string | null>(null);
  const incomingReportCallRef = useRef<string | null>(null);
  const logoutInProgressRef = useRef(false);
  const campaignControlRef = useRef<Promise<void> | null>(null);
  const adminStatusActionRef = useRef<Promise<void>>(Promise.resolve());
  const processedNotificationResponsesRef = useRef(new Set<string>());

  const addNotificationDebugLog = (message: string) => {
    console.info(`[ebma Push UI] ${message}`);
  };

  const presentIncomingCall = (call: ActiveCall) => {
    const previous = currentCallRef.current;
    const nextCall = previous?.direction === "inbound"
      ? {
          ...previous,
          ...call,
          name: call.name !== "Unknown" ? call.name : previous.name,
          number: call.number !== "Unknown" ? call.number : previous.number,
        }
      : call;

    currentCallRef.current = nextCall;
    callPhaseRef.current = "incoming";
    setCurrentCall(nextCall);
    setMuted(false);
    setHeld(false);
    setCallPhase("incoming");
  };

  const handleIncomingSipCall = (call: ActiveCall, sessionOverride?: AgentSession) => {
    const activeSession = sessionOverride ?? sessionRef.current;
    if (!activeSession || logoutInProgressRef.current || incomingReportCallRef.current === call.id) {
      return;
    }

    presentIncomingCall(call);
    incomingReportCallRef.current = call.id;
    const showManualNotification = () => {
      if (currentCallRef.current?.id !== call.id || callPhaseRef.current !== "incoming" || logoutInProgressRef.current) return;
      void showIncomingCallNotification(call).catch(error => {
        addNotificationDebugLog(`local incoming notification failed=${extractErrorMessage(error)}`);
      });
    };
    const context = autoAnswerContextRef.current;
    const action = getAutoAnswerAction({
      enabled: context.campaign?.autoAnswer === true,
      mode: context.campaign?.mode,
      running: context.running,
      autoCallType: call.autoCallType,
      ready: agentStatusRef.current === "ready" && !logoutInProgressRef.current,
    });
    if (action === "manual") {
      showManualNotification();
    } else if (automaticCallRef.current !== call.id) {
      automaticCallRef.current = call.id;
      void (async () => {
        try {
          if (action === "reject") {
            await endVoipCall(call.id);
          } else {
            await answerVoipCall(call.id);
            if (currentCallRef.current?.id === call.id && !logoutInProgressRef.current && getVoipActiveCall()?.id === call.id) {
              callPhaseRef.current = "active";
              setCallPhase("active");
            }
          }
        } catch (error) {
          addNotificationDebugLog(`campaign auto answer ${action} failed=${extractErrorMessage(error)}`);
          showManualNotification();
        }
      })();
    }

    void Promise.allSettled([
      addAgentEntry(activeSession, { login_status: "3" }),
      updateLiveAgentEntry(activeSession, {
        status: "1",
        campaign_uuid: activeSession.campaignUuid,
        type: "Incoming",
        phone_number: call.number,
      }),
    ]).then(([entryResult, liveStatusResult]) => {
      if (entryResult.status === "rejected") {
        console.warn("Unable to report the incoming call entry", entryResult.reason);
      }
      if (liveStatusResult.status === "rejected") {
        console.warn("Unable to update the live agent incoming-call status", liveStatusResult.reason);
      }
    });
  };

  const reconnectSip = async () => {
    if (!session || sipReconnectInFlightRef.current) return false;
    if (getVoipActiveCall() || ["incoming", "active"].includes(callPhaseRef.current)) {
      Alert.alert("Call in progress", "Finish the current call before restarting the calling connection.");
      return false;
    }
    sipReconnectInFlightRef.current = true;
    setSipReconnecting(true);
    intentionalSipStopRef.current = false;
    try {
      await initializeVoip(session);
      setSipRegistered(true);
      sipLossAlertShownRef.current = false;
      void dismissSipRegistrationLostNotifications();
      return true;
    } catch (error) {
      Alert.alert("Reconnect failed", extractErrorMessage(error));
      return false;
    } finally {
      sipReconnectInFlightRef.current = false;
      setSipReconnecting(false);
    }
  };

  const handleSipRegistrationChange = (registered: boolean, sessionOverride?: AgentSession) => {
    sipRegisteredRef.current = registered;
    setSipRegistered(registered);
    if (registered) {
      if (sipLossGraceTimerRef.current) {
        clearTimeout(sipLossGraceTimerRef.current);
        sipLossGraceTimerRef.current = null;
      }
      sipLossAlertShownRef.current = false;
      void dismissSipRegistrationLostNotifications();
      return;
    }
    const activeSession = sessionOverride ?? sessionRef.current;
    if (!activeSession || intentionalSipStopRef.current || agentStatusRef.current !== "ready" || sipLossAlertShownRef.current || sipLossGraceTimerRef.current) return;

    addNotificationDebugLog("SIP registration interrupted; allowing automatic reconnect");
    sipLossGraceTimerRef.current = setTimeout(() => {
      sipLossGraceTimerRef.current = null;
      if (sipRegisteredRef.current || intentionalSipStopRef.current || agentStatusRef.current !== "ready" || sipLossAlertShownRef.current) return;

      sipLossAlertShownRef.current = true;
      addNotificationDebugLog("SIP registration remained offline after reconnect grace period");
      if (AppState.currentState !== "active") {
        void showSipRegistrationLostNotification().catch((error) => {
          addNotificationDebugLog(`registration-loss notification failed=${extractErrorMessage(error)}`);
        });
        return;
      }
      Alert.alert("Calling connection lost", "Your calling connection is offline. Reconnect to continue receiving calls.", [
        { text: "Later", style: "cancel" },
        { text: "Reconnect", onPress: () => { void reconnectSip(); } },
      ]);
    }, 30000);
  };

  const resolvedTenantDomain = useMemo(() => {
    if (form.companyCode.trim()) {
      // return `${form.companyCode.trim().toLowerCase()}.ringingo.com`;
      return `${form.companyCode.trim().toLowerCase()}.dialiqo.com`;
    }
    return getDefaultTenantDomain();
  }, [form.companyCode]);

  useEffect(() => {
    callPhaseRef.current = callPhase;
  }, [callPhase]);

  useEffect(() => {
    currentCallRef.current = currentCall;
  }, [currentCall]);

  useEffect(() => {
    mediaConnectionStateRef.current = mediaConnectionState;
  }, [mediaConnectionState]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    agentStatusRef.current = agentStatus;
  }, [agentStatus]);

  useEffect(() => {
    if (session && selectedTab === "history") {
      void hydrateCallHistory(session);
    }
    if (session && selectedTab === "missedCalls") {
      void hydrateMissedCalls(session);
    }
  }, [selectedTab, session]);

  useEffect(() => {
    if (session && callPhase === "wrapup") {
      void hydrateDispositions(session);
    }
  }, [callPhase, session]);

  useEffect(() => {
    if (!session || selectedTab !== "home") {
      return;
    }

    const refreshDashboard = () => {
      void hydrateDashboard(session, false);
    };
    const interval = setInterval(refreshDashboard, 15000);
    return () => clearInterval(interval);
  }, [selectedTab, session]);

  useEffect(() => {
    if (!session) {
      return;
    }

    let lastSyncedPushToken = "";

    const savePushRegistration = async (registration: {
      token: string;
      platform: string;
      deviceId?: string;
    } | null) => {
      addNotificationDebugLog(
        `permission/token sync token=${registration?.token ? "present" : "missing"}`,
      );
      if (!registration?.token || registration.token === lastSyncedPushToken) return;

      lastSyncedPushToken = registration.token;
      try {
        await registerMobilePushToken(session, registration);
        addNotificationDebugLog("native push token saved on backend");
      } catch (error) {
        lastSyncedPushToken = "";
        throw error;
      }
    };

    const syncPushRegistration = async () => {
      await savePushRegistration(await getNativePushRegistration());
    };

    void syncPushRegistration().catch((error) => {
      addNotificationDebugLog(`native push token sync failed=${extractErrorMessage(error)}`);
    });

    const pushTokenSubscription = Notifications.addPushTokenListener((nextToken) => {
      // Expo explicitly warns against calling getDevicePushTokenAsync here:
      // doing so emits another token event and creates an infinite loop.
      void savePushRegistration({
        token: String(nextToken.data ?? "").trim(),
        platform: nextToken.type,
        deviceId: session.deviceId,
      }).catch((error) => {
        addNotificationDebugLog(`refreshed push token sync failed=${extractErrorMessage(error)}`);
      });
    });

    const receivedSubscription = Notifications.addNotificationReceivedListener((notification) => {
      if (readSipRegistrationLostNotification(notification)) {
        addNotificationDebugLog("received SIP registration-loss notification");
        if (AppState.currentState !== "active") {
          return;
        }
        void dismissIncomingCallNotifications(notification.request.identifier);
        Alert.alert("Calling connection lost", "Your calling connection is offline. Reconnect to continue receiving calls.", [
          { text: "Later", style: "cancel" },
          { text: "Reconnect", onPress: () => { void reconnectSip(); } },
        ]);
        return;
      }
      const incoming = readIncomingCallNotification(notification);
      if (!incoming) {
        addNotificationDebugLog(`received notification ignored: unsupported event=${getNotificationEventType(notification) || "unknown"}`);
        return;
      }
      const liveCall = getVoipActiveCall();
      if (callPhaseRef.current === "active" || callPhaseRef.current === "wrapup" || liveCall?.direction === "outbound") {
        addNotificationDebugLog("incoming call ignored: agent is already on a call");
        void dismissIncomingCallNotifications(notification.request.identifier);
        return;
      }
      addNotificationDebugLog(`received incoming call from ${incoming.name} (${incoming.number})`);
      trackIncomingCallNotification(notification);
      if (AppState.currentState === "active") {
        void dismissIncomingCallNotifications(notification.request.identifier, false);
      }

      const pushCall: ActiveCall = {
        id: incoming.id,
        name: incoming.name,
        number: incoming.number,
        direction: "inbound",
      };
      const call = liveCall ? { ...liveCall, name: incoming.name, number: incoming.number } : pushCall;
      void showVoipIncomingCall(call);
      presentIncomingCall(call);
    });

    const handleNotificationResponse = async (response: Notifications.NotificationResponse) => {
      const responseKey = `${response.notification.request.identifier}:${response.actionIdentifier}`;
      if (processedNotificationResponsesRef.current.has(responseKey)) {
        addNotificationDebugLog(`duplicate notification response ignored=${responseKey}`);
        return;
      }
      processedNotificationResponsesRef.current.add(responseKey);
      if (processedNotificationResponsesRef.current.size > 20) {
        const oldest = processedNotificationResponsesRef.current.values().next().value;
        if (oldest) processedNotificationResponsesRef.current.delete(oldest);
      }

      if (readSipRegistrationLostNotification(response.notification)) {
        addNotificationDebugLog("registration-loss notification tapped");
        await dismissSipRegistrationLostNotifications(response.notification.request.identifier);
        void reconnectSip();
        return;
      }
      const incoming = readIncomingCallNotification(response.notification);
      if (!incoming) {
        addNotificationDebugLog("notification tap ignored: not incoming_call");
        return;
      }
      const liveCall = getVoipActiveCall();
      if (callPhaseRef.current === "active" || callPhaseRef.current === "wrapup" || liveCall?.direction === "outbound") {
        addNotificationDebugLog("incoming call tap ignored: agent is already on a call");
        await dismissIncomingCallNotifications(response.notification.request.identifier);
        return;
      }
      addNotificationDebugLog(`notification tapped for ${incoming.name} (${incoming.number})`);
      trackIncomingCallNotification(response.notification);

      const pushCall: ActiveCall = {
        id: incoming.id,
        name: incoming.name,
        number: incoming.number,
        direction: "inbound",
      };
      const call = liveCall ? { ...liveCall, name: incoming.name, number: incoming.number } : pushCall;

      if (response.actionIdentifier === DECLINE_CALL_ACTION_ID) {
        // Do not render the incoming screen during a notification decline. Keep
        // the refs marked incoming until SIP terminates so its ended callback
        // cannot mistake the rejected invite for a completed connected call.
        currentCallRef.current = call;
        callPhaseRef.current = "incoming";
        void dismissIncomingCallNotifications().then(() => endVoipCall(call.id)).catch((error) => {
          addNotificationDebugLog(`notification decline failed=${extractErrorMessage(error)}`);
        }).finally(() => {
          stopOngoingCallNotification();
          currentCallRef.current = null;
          callPhaseRef.current = "idle";
          setCurrentCall(null);
          setCallPhase("idle");
        });
      } else if (response.actionIdentifier === ACCEPT_CALL_ACTION_ID) {
        presentIncomingCall(call);
        void dismissIncomingCallNotifications().then(() => answerVoipCall(call.id)).then(() => {
          currentCallRef.current = call;
          callPhaseRef.current = "active";
          setCurrentCall(call);
          setCallPhase("active");
        }).catch((error) => {
          stopOngoingCallNotification();
          Alert.alert("Call failed", extractErrorMessage(error));
        });
      } else {
        presentIncomingCall(call);
        await dismissIncomingCallNotifications(response.notification.request.identifier);
      }
    };

    const responseSubscription = Notifications.addNotificationResponseReceivedListener(handleNotificationResponse);
    void Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) {
        addNotificationDebugLog("processing notification that launched the app");
        void handleNotificationResponse(response);
      }
    });

    return () => {
      pushTokenSubscription.remove();
      receivedSubscription.remove();
      responseSubscription.remove();
    };
  }, [session]);

  useEffect(() => {
    const handleAppStateChange = (state: string) => {
      if (state !== "active") return;
      // Remove background call alerts once the in-app call screen is visible.
      // Keep notification responses available for cold-start/tap processing.
      void dismissIncomingCallNotifications(undefined, false);

      if (callPhaseRef.current === "idle") {
        const liveCall = getVoipActiveCall();
        if (liveCall?.direction === "inbound") {
          addNotificationDebugLog(`restoring incoming call screen for ${liveCall.number}`);
          presentIncomingCall(liveCall);
        }
      }

      if (callPhaseRef.current === "active" && currentCallRef.current) {
        startOngoingCallNotification(
          currentCallRef.current.name ?? "ebma call",
          currentCallRef.current.number ?? "",
          mediaConnectionStateRef.current === "connected" ? "connected" : "connecting",
        );
      }

      const activeSession = sessionRef.current;
      if (getVoipActiveCall() || ["incoming", "active"].includes(callPhaseRef.current)) return;
      if (!activeSession || agentStatusRef.current !== "ready" || sipRegisteredRef.current || sipReconnectInFlightRef.current) return;

      sipReconnectInFlightRef.current = true;
      setSipReconnecting(true);
      intentionalSipStopRef.current = false;
      addNotificationDebugLog("app became active; restoring SIP registration");
      void initializeVoip(activeSession).catch((error) => {
        addNotificationDebugLog(`foreground SIP reconnect failed=${extractErrorMessage(error)}`);
      }).finally(() => {
        sipReconnectInFlightRef.current = false;
        setSipReconnecting(false);
      });
    };

    const subscription = AppState.addEventListener("change", handleAppStateChange);
    handleAppStateChange(AppState.currentState);
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (callPhase !== "active" || !currentCall) return;
    let cancelled = false;
    void Promise.all([
      getVoipAvailableAudioRoutes(currentCall.id),
      getVoipCurrentAudioRoute(currentCall.id),
    ]).then(([routes, selected]) => {
      if (cancelled) return;
      setAvailableAudioRoutes(routes.length > 0 ? routes : ["earpiece", "speaker"]);
      setAudioRoute(selected);
    }).catch(() => {
      if (!cancelled) {
        setAvailableAudioRoutes(["earpiece", "speaker"]);
        setAudioRoute("earpiece");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [callPhase, currentCall]);

  useEffect(() => {
    if (callPhase === "active" && currentCall) {
      if (AppState.currentState === "active") {
        startOngoingCallNotification(
          currentCall.name ?? "ebma call",
          currentCall.number ?? "",
          mediaConnectionState === "connected" ? "connected" : "connecting",
        );
      }
    } else {
      stopOngoingCallNotification();
    }
  }, [callPhase, currentCall, mediaConnectionState]);

  useEffect(() => () => {
    stopOngoingCallNotification();
  }, []);

  useEffect(() => {
    if (callPhase === "idle" || callPhase === "incoming") callConnectedAtRef.current = null;
    else if (callPhase === "active" && mediaConnectionState === "connected" && callConnectedAtRef.current === null) callConnectedAtRef.current = Date.now();
  }, [callPhase, mediaConnectionState]);

  const handleVoipCallEnded = (endedCall?: ActiveCall) => {
    void dismissIncomingCallNotifications();
    const activeCall = currentCallRef.current ?? endedCall;
    if (!activeCall) {
      return;
    }

    setMuted(false);
    setHeld(false);
    setAudioRoute("earpiece");
    setAvailableAudioRoutes(["earpiece", "speaker"]);

    if (callPhaseRef.current !== "incoming") {
      setLastCallDurationSeconds(callConnectedAtRef.current === null ? 0 : Math.max(0, Math.floor((Date.now() - callConnectedAtRef.current) / 1000)));
      if (wrapupReportCallRef.current !== activeCall.id && sessionRef.current) {
        wrapupReportCallRef.current = activeCall.id;
        const activeSession = sessionRef.current;
        void Promise.allSettled([
          addAgentEntry(activeSession, { login_status: "5" }),
          updateLiveAgentEntry(activeSession, {
            status: "5",
            campaign_uuid: activeSession.campaignUuid,
            type: "hangup",
            phone_number: activeCall.number,
          }),
        ]).then(([entryResult, liveStatusResult]) => {
          if (entryResult.status === "rejected") {
            console.warn("Unable to report ACW start", entryResult.reason);
          }
          if (liveStatusResult.status === "rejected") {
            console.warn("Unable to update the live agent status after hang-up", liveStatusResult.reason);
          }
        });
      }
      setCurrentCall((previous) => previous ?? activeCall);
      setCallPhase("wrapup");
      incomingReportCallRef.current = null;
      return;
    }

    const activeSession = sessionRef.current;
    if (activeSession && incomingReportCallRef.current) {
      void Promise.allSettled([
        addAgentEntry(activeSession, { login_status: "4" }),
        updateLiveAgentEntry(activeSession, {
          status: "0",
          campaign_uuid: activeSession.campaignUuid,
          type: "incoming-cancelled",
          phone_number: activeCall.number,
        }),
      ]).then(([entryResult, liveStatusResult]) => {
        if (entryResult.status === "rejected") {
          console.warn("Unable to close the incoming call entry", entryResult.reason);
        }
        if (liveStatusResult.status === "rejected") {
          console.warn("Unable to restore the live agent status after an unanswered call", liveStatusResult.reason);
        }
      });
    }
    incomingReportCallRef.current = null;
    setCurrentCall(null);
    setCallPhase("idle");
  };

  useEffect(() => {
    const bootstrap = async () => {
      const bootStartedAt = Date.now();
      let storedSession: AgentSession | null = null;

      try {
        storedSession = await readSession();
      } catch (error) {
        console.warn("Unable to restore the saved agent session", error);
      }

      const remainingBootTime = Math.max(0, 850 - (Date.now() - bootStartedAt));
      if (remainingBootTime > 0) {
        await new Promise((resolve) => setTimeout(resolve, remainingBootTime));
      }

      if (!storedSession) {
        const savedLogin = await readLoginCampaigns();
        if (savedLogin) {
          setForm((previous) => ({
            ...previous,
            username: savedLogin.username,
            companyCode: savedLogin.companyCode,
          }));
          setCampaigns(savedLogin.campaigns);
          setSelectedCampaignUuid(
            savedLogin.campaigns.some((campaign) => campaign.value === savedLogin.selectedCampaignUuid)
              ? savedLogin.selectedCampaignUuid
              : savedLogin.campaigns[0]?.value ?? "",
          );
        }
        setBooting(false);
        return;
      }

      let activeSession = storedSession;
      setSession(activeSession);
      setSelectedCampaignUuid(activeSession.campaignUuid);
      setBooting(false);

      const voipCallbacks = {
          onIncomingCall: (call: ActiveCall) => {
            handleIncomingSipCall(call, activeSession);
          },
          onAnswer: (call: ActiveCall) => {
            currentCallRef.current = call;
            callPhaseRef.current = "active";
            setCurrentCall(call);
            setMediaConnectionState("connecting");
            setCallPhase("active");
          },
          onMediaConnectionChange: setMediaConnectionState,
          onEnd: (call: ActiveCall) => {
            handleVoipCallEnded(call);
          },
          onError: (message: string) => Alert.alert("Call setup", message),
          onRegisteredChange: handleSipRegistrationChange,
      };

      try {
        try {
          const storedAgent = activeSession.user?.agent_detail ?? {};
          const allowedCampaigns = await readAllowedCampaigns({
            username: storedAgent.username ?? activeSession.user?.username ?? "",
            domain: activeSession.tenantDomain,
          });
          setCampaigns(allowedCampaigns);

          const selectedCampaign = allowedCampaigns.find((campaign) => campaign.value === activeSession.campaignUuid);
          if (selectedCampaign) {
            const nextCampaignType = selectedCampaign.campaignType ??
              (selectedCampaign.label.toLowerCase().includes("inbound") ? "1" : undefined);
            const campaignChanged = activeSession.campaignLabel !== selectedCampaign.label ||
              (nextCampaignType !== undefined && activeSession.campaignType !== nextCampaignType);

            if (campaignChanged) {
              activeSession = {
                ...activeSession,
                campaignLabel: selectedCampaign.label,
                ...(nextCampaignType ? { campaignType: nextCampaignType } : {}),
              };
              await saveSession(activeSession);
              setSession(activeSession);
            }
          }
        } catch (error) {
          console.warn("Unable to restore the saved campaigns", error);
        }

        try {
          const resolvedCampaignType = await resolveCampaignType(activeSession);
          if (resolvedCampaignType && resolvedCampaignType !== activeSession.campaignType) {
            activeSession = { ...activeSession, campaignType: resolvedCampaignType };
            await saveSession(activeSession);
            setSession(activeSession);
          }
        } catch (error) {
          console.warn("Unable to resolve the saved campaign type", error);
        }

        connectAgentSocket(activeSession);
        void initializeVoip(activeSession, voipCallbacks).catch((error) => {
          console.warn("Unable to initialize VoIP during app startup", error);
        });
        void Promise.allSettled([
          hydrateDashboard(activeSession, false),
          hydrateBreakCodes(activeSession),
          hydrateDispositions(activeSession),
          hydrateCallHistory(activeSession),
        ]);
      } catch (error) {
        console.warn("Agent startup synchronization failed", error);
      }
    };

    void bootstrap().catch((error) => {
      console.warn("App bootstrap failed", error);
      setBooting(false);
    });

    return () => {
      disconnectAgentSocket();
      void shutdownVoip();
    };
  }, []);

  const hydrateDashboard = async (nextSession: AgentSession, useLoader = true) => {
    try {
      if (useLoader) {
        setRefreshing(true);
      }

      const [callStatistics, agentTodayStats, waitingCount] = await Promise.allSettled([
        getCallStatistics(nextSession),
        getAgentTodayStats(nextSession),
        getCallWaitingCount(nextSession),
      ]);

      setDashboard({
        callStatistics: callStatistics.status === "fulfilled" ? callStatistics.value : null,
        agentTodayStats: agentTodayStats.status === "fulfilled" ? agentTodayStats.value : null,
        waitingCount: waitingCount.status === "fulfilled" ? waitingCount.value : null,
      });
    } finally {
      setRefreshing(false);
    }
  };

  const hydrateBreakCodes = async (nextSession: AgentSession) => {
    try {
      const response = await readBreakCodes(nextSession);
      setBreakCodes(normalizeBreakCodes(response));
    } catch {
      setBreakCodes([]);
    }
  };

  const hydrateDispositions = async (nextSession: AgentSession) => {
    setDispositionsLoading(true);
    try {
      setDispositions(await getDispositions(nextSession));
    } catch {
      setDispositions([]);
    } finally {
      setDispositionsLoading(false);
    }
  };

  const hydrateCallHistory = async (nextSession: AgentSession) => {
    setHistoryLoading(true);
    try {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const history = await getCallHistory(nextSession);
          setCallHistory(history);
          if (history.length > 0 || attempt === 2) return;
        } catch {
          if (attempt === 2) {
            setCallHistory([]);
            return;
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
      }
    } finally {
      setHistoryLoading(false);
    }
  };

  const hydrateMissedCalls = async (nextSession: AgentSession, search = "") => {
    setMissedCallsLoading(true);
    const [followUpResult] = await Promise.allSettled([getFollowUps(nextSession, search)]);
    setFollowUps(followUpResult.status === "fulfilled" ? followUpResult.value : []);
    setMissedCallsLoading(false);
  };

  const loadCampaigns = async () => {
    if (!form.username.trim()) {
      Alert.alert("Missing details", "Enter user name first.");
      return;
    }

    try {
      setLoadingCampaigns(true);
      const nextCampaigns = await readAllowedCampaigns({
        username: form.username.trim(),
        domain: resolvedTenantDomain,
        company_code: form.companyCode.trim().toLowerCase() || undefined,
      });
      setCampaigns(nextCampaigns);
      const nextSelectedCampaignUuid = nextCampaigns[0]?.value ?? "";
      setSelectedCampaignUuid(nextSelectedCampaignUuid);
      void saveLoginCampaigns({
        username: form.username.trim(),
        companyCode: form.companyCode.trim(),
        campaigns: nextCampaigns,
        selectedCampaignUuid: nextSelectedCampaignUuid,
      }).catch((error) => console.warn("[ebma Login] Could not cache campaigns", error));
    } catch (error: any) {
      Alert.alert("Campaign lookup failed", extractErrorMessage(error));
    } finally {
      setLoadingCampaigns(false);
    }
  };

  const handleLoginFormChange = (patch: Partial<LoginFormState>) => {
    const identityChanged =
      (patch.username !== undefined && patch.username !== form.username) ||
      (patch.companyCode !== undefined && patch.companyCode !== form.companyCode);

    setForm((previous) => ({ ...previous, ...patch }));
    if (identityChanged) {
      setCampaigns([]);
      setSelectedCampaignUuid("");
      void clearLoginCampaigns().catch((error) => console.warn("[ebma Login] Could not clear cached campaigns", error));
    }
  };

  const handleSelectCampaign = (campaignUuid: string) => {
    setSelectedCampaignUuid(campaignUuid);
    void saveLoginCampaigns({
      username: form.username.trim(),
      companyCode: form.companyCode.trim(),
      campaigns,
      selectedCampaignUuid: campaignUuid,
    }).catch((error) => console.warn("[ebma Login] Could not cache campaign selection", error));
  };

  const handleLogin = async () => {
    if (loginInProgressRef.current || loginDialog) return;
    if (!form.username.trim() || !form.password.trim() || !resolvedTenantDomain || !selectedCampaignUuid) {
      Alert.alert("Missing details", "Fill user name, password, and campaign.");
      return;
    }

    loginInProgressRef.current = true;
    try {
      setSubmitting(true);

      const username = form.username.trim();
      const companyCode = form.companyCode.trim().toLowerCase() || undefined;
      addNotificationDebugLog("requesting native push token during login");
      const pushRegistration = await getNativePushRegistration();
      addNotificationDebugLog(`token=${pushRegistration?.token ? "present" : "missing"} device=${pushRegistration?.deviceId ? "present" : "missing"}`);
      const loginPagePayload = {
        username,
        domain: resolvedTenantDomain,
        device_id: pushRegistration?.deviceId,
        mobile_type: pushRegistration?.platform ?? Platform.OS,
        login_source: "mobile" as const,
      };

      const attemptLogin = async () => {
        const browserToken = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

        try {
          const loginResponse = await loginWithAgentEndpoint({
            username,
            password: form.password,
            tenant_domain: resolvedTenantDomain,
            browserToken,
            campaign_uuid: selectedCampaignUuid,
            company_code: companyCode,
            device_id: pushRegistration?.deviceId,
            mobile_type: pushRegistration?.platform ?? Platform.OS,
            login_source: "mobile",
            callkit_token: pushRegistration?.platform === "android" ? pushRegistration.token : undefined,
            apns_token: pushRegistration?.platform === "ios" ? pushRegistration.token : undefined,
          });

          return { browserToken, loginResponse };
        } catch (error: any) {
          const responsePayload = error?.response?.data;

          if (isAlreadyLoggedInPayload(responsePayload)) {
            return { browserToken, loginResponse: responsePayload };
          }

          throw error;
        }
      };

      const result = await resolveLoginConflict(attemptLogin, loginPagePayload, () =>
        new Promise<boolean>((resolve) => {
          loginConsentRef.current = resolve;
          setLoginDialog({ kind: "confirm", message: "You are already logged in on another device, browser tab, or session. Would you like to log out from all other sessions and sign in here?" });
        }),
      );
      if (!result) {
        setLoginDialog({ kind: "error", message: "Sign-in cancelled. You have not been signed in on this device. Your existing sessions remain logged in." });
        return;
      }
      const { browserToken, loginResponse } = result;

      if (!loginResponse?.access_token) {
        throw new Error("Login succeeded but access token was missing.");
      }

      const nextSession: AgentSession = {
        accessToken: loginResponse.access_token,
        campaignUuid: selectedCampaignUuid,
        tenantDomain: resolvedTenantDomain,
        rememberMe: form.rememberMe,
        browserToken,
        deviceId: pushRegistration?.deviceId,
        user: loginResponse,
        campaignLabel: campaigns.find((campaign) => campaign.value === selectedCampaignUuid)?.label,
        campaignType: campaigns.find((campaign) => campaign.value === selectedCampaignUuid)?.campaignType ??
          (campaigns.find((campaign) => campaign.value === selectedCampaignUuid)?.label.toLowerCase().includes("inbound") ? "1" : undefined),
      };
      const resolvedCampaignType = await resolveCampaignType(nextSession);
      if (resolvedCampaignType) {
        nextSession.campaignType = resolvedCampaignType;
      }

      await addAgentEntry(nextSession, { login_status: "0" });
      await addAgentCampaignLoginEntry(nextSession);
      await updateLiveAgentEntry(nextSession, {
        status: "4",
        campaign_uuid: nextSession.campaignUuid,
        type: "hangup",
      });
      await saveSession(nextSession);

      setSession(nextSession);
      connectAgentSocket(nextSession);
      intentionalSipStopRef.current = false;
      await initializeVoip(nextSession, {
        onIncomingCall: (call) => {
          handleIncomingSipCall(call, nextSession);
        },
        onAnswer: (call) => {
          currentCallRef.current = call;
          callPhaseRef.current = "active";
          setCurrentCall(call);
          setMediaConnectionState("connecting");
          setCallPhase("active");
        },
        onMediaConnectionChange: setMediaConnectionState,
        onEnd: (call) => {
          handleVoipCallEnded(call);
        },
        onError: (message) => Alert.alert("Call setup", message),
        onRegisteredChange: (registered) => handleSipRegistrationChange(registered, nextSession),
      });
      await Promise.all([hydrateDashboard(nextSession), hydrateBreakCodes(nextSession), hydrateDispositions(nextSession), hydrateCallHistory(nextSession)]);
    } catch (error: any) {
      setLoginDialog({ kind: "error", message: extractErrorMessage(error) });
    } finally {
      loginInProgressRef.current = false;
      setSubmitting(false);
    }
  };

  const [callLeadState, setCallLeadState] = useState<{ callId: string; lead: Lead | null; loading: boolean; error: string }>({ callId: "", lead: null, loading: false, error: "" });
  const [callLeadRevision, setCallLeadRevision] = useState(0);
  const [nextLeadAfterCall, setNextLeadAfterCall] = useState(false);
  const [callNoteDraft, setCallNoteDraft] = useState("");
  const callNoteSavingRef = useRef(false);
  const nextCallLock = useRef(false);
  useEffect(() => {
    setNextLeadAfterCall(false); setCallNoteDraft(""); callNoteSavingRef.current = false;
  }, [currentCall?.id]);
  useEffect(() => {
    if (!session || !currentCall) { setCallLeadState({ callId: "", lead: null, loading: false, error: "" }); return; }
    let live = true;
    const callId = currentCall.id;
    setCallLeadState(old => ({ callId, lead: old.callId === callId ? old.lead : null, loading: true, error: "" }));
    getCallLead(session, currentCall.leadManagementUuid, currentCall.number)
      .then(lead => {
        if (!live) return;
        setCallLeadState({ callId, lead, loading: false, error: "" });
        if (lead && !currentCall.leadManagementUuid) setCurrentCall(old => old?.id === callId ? { ...old, leadManagementUuid: lead.lead_management_uuid } : old);
      })
      .catch(error => { if (live) setCallLeadState({ callId, lead: null, loading: false, error: extractErrorMessage(error) }); });
    return () => { live = false; };
  }, [session, currentCall?.id, currentCall?.leadManagementUuid, callLeadRevision]);

  const handleLogout = async (source: "user" | "admin" = "user") => {
    const activeSession = sessionRef.current ?? session;
    if (!activeSession || logoutInProgressRef.current) {
      return;
    }

    logoutInProgressRef.current = true;
    try {
      setSubmitting(true);
      intentionalSipStopRef.current = true;
      setCampaignRunning(false);
      await runLogoutCleanup({
        remotelyEnded: source === "admin",
        pendingCampaign: campaignControlRef.current,
        leaveQueue: () => logoutLeadDial(activeSession),
        onQueueFailure: () => {
          Alert.alert("Queue logout failed", "The campaign queue could not be notified. Your app session will still be signed out.");
        },
        recordLogout: () => addAgentEntry(activeSession, { login_status: "2" }),
        endSession: () => loginPageLogout(activeSession, {
          username: activeSession.user?.agent_detail?.username ?? form.username.trim(),
          domain: activeSession.tenantDomain,
          device_id: activeSession.deviceId,
          mobile_type: Platform.OS,
          login_source: "mobile",
          full_logout: true,
        }),
        stopVoip: shutdownVoip,
      });
    } catch {
    } finally {
      disconnectAgentSocket();
      await clearSession();
      setSession(null);
      setDashboard(defaultDashboard);
      setAgentStatus("ready");
      setBreakModalVisible(false);
      setSelectedBreakCode(null);
      setShowReasonPanel(false);
      setCallPhase("idle");
      setCurrentCall(null);
      setDialNumber("");
      setCallHistory([]);
      setFollowUps([]);
      setDispositions([]);
      setMuted(false);
      setHeld(false);
      setSelectedTab("home");
      setSubmitting(false);
      logoutInProgressRef.current = false;
      if (source === "admin") {
        Alert.alert("Logged out", "Your session was ended by an administrator.");
      }
    }
  };

  const updateAgentStatus = async (
    nextStatus: "ready" | "notready",
    breakCode?: BreakCode,
    recordLoginStatus = true,
  ) => {
    if (!session) {
      return;
    }

    const previousStatus = agentStatusRef.current;
    const previousBreakCode = selectedBreakCode;
    intentionalSipStopRef.current = nextStatus === "notready";
    setAgentStatus(nextStatus);
    setSelectedBreakCode(nextStatus === "notready" ? breakCode ?? selectedBreakCode : null);
    setShowReasonPanel(false);

    try {
      setStatusUpdating(true);
      const inboundCampaign = isInboundCampaign(session);
      const effectiveBreakCode = breakCode ?? selectedBreakCode;
      if (nextStatus === "notready" && inboundCampaign) {
        await shutdownVoip();
      }
      const loginStatus = nextStatus === "ready" ? "0" : "1";
      if (recordLoginStatus) {
        await addAgentEntry(session, {
          login_status: loginStatus,
          uuid: session.user?.agent_detail?.uuid ?? session.user?.uuid,
          tenant_uuid: session.user?.agent_detail?.tenant_uuid ?? session.user?.tenant_uuid,
          breakcode_uuid: effectiveBreakCode?.value,
        });
      }

      if (logoutInProgressRef.current) return;
      if (nextStatus === "ready") {
        const statusRequests = inboundCampaign
          ? [submitInboundQueueAction(session, "resume")]
          : campaignRunning && dialMode === "lead"
            ? [resumeLeadDial(session)]
            : [pauseCampaign(session)];
        const operation = Promise.all(statusRequests).then(() => undefined);
        campaignControlRef.current = operation;
        try { await operation; }
        finally { if (campaignControlRef.current === operation) campaignControlRef.current = null; }
        if (logoutInProgressRef.current) return;
        if (inboundCampaign) {
          intentionalSipStopRef.current = false;
          await initializeVoip(session);
        }
      } else {
        const statusRequests = inboundCampaign
          ? [goInBreak(session, breakCode), submitInboundQueueAction(session, "hang-up", { pause: true })]
          : [pauseCampaign(session), goInBreak(session, breakCode)];
        await Promise.all(statusRequests);
      }

      await updateLiveAgentEntry(session, {
        status: nextStatus === "ready" ? "0" : "3",
        campaign_uuid: session.campaignUuid,
        type: "hangup",
      });
      if (nextStatus === "notready") setCampaignRunning(false);
      setBreakModalVisible(nextStatus === "notready");
      await hydrateDashboard(session, false);
    } catch (error: any) {
      setAgentStatus(previousStatus);
      setSelectedBreakCode(previousBreakCode);
      intentionalSipStopRef.current = previousStatus === "notready";
      Alert.alert("Status update failed", extractErrorMessage(error));
    } finally {
      setStatusUpdating(false);
    }
  };

  useEffect(() => {
    if (!session) return;

    const agentSocket = connectAgentSocket(session);

    const queueAdminStatusAction = (event: any) => {
      adminStatusActionRef.current = adminStatusActionRef.current
        .catch(() => undefined)
        .then(async () => {
          if (logoutInProgressRef.current || !sessionRef.current) return;

          if (event?.type === "BREAK") {
            console.info("[ebma Admin] BREAK received", event?.payload);
            await updateAgentStatus("notready", normalizeAdminBreakCode(event?.payload));
          } else if (event?.type === "OFF_BREAK") {
            console.info("[ebma Admin] OFF_BREAK received", event?.payload);
            await updateAgentStatus("ready");
          }
        });
    };

    const handleAdminLogout = (payload: any) => {
      console.info("[ebma Admin] logout-admin received", payload);
      void handleLogout("admin");
    };

    agentSocket.on("agent-event", queueAdminStatusAction);
    agentSocket.on("logout-admin", handleAdminLogout);

    return () => {
      agentSocket.off("agent-event", queueAdminStatusAction);
      agentSocket.off("logout-admin", handleAdminLogout);
    };
  }, [session, selectedBreakCode, campaignRunning, dialMode, campaignConfig]);

  const setCampaignDialing = async (running: boolean) => {
    if (!session || logoutInProgressRef.current) return;
    const operation = (async () => {
      if (running) {
        await resumeLeadDial(session);
      } else {
        checked(await pauseCampaign(session));
        if (campaignRunning || isInboundCampaign(session) || ["2", "blended"].includes(String(session.campaignType))) {
          await submitInboundQueueAction(session, "hang-up", { pause: true });
        }
      }
      if (!logoutInProgressRef.current) setCampaignRunning(running);
    })();
    campaignControlRef.current = operation;
    try { await operation; }
    finally { if (campaignControlRef.current === operation) campaignControlRef.current = null; }
  };
  const runDialerAction = async (action: () => Promise<void>) => {
    if (logoutInProgressRef.current || dialingRef.current || callPhaseRef.current !== "idle" || !session || agentStatus !== "ready") return;
    dialingRef.current = true; setSubmitting(true);
    try { await action(); } catch (error) { Alert.alert("Dialer", extractErrorMessage(error)); }
    finally { dialingRef.current = false; setSubmitting(false); }
  };
  const loadNextPreviewLead = async () => {
    if (!session || !campaignConfig) return;
    const activeToken = session.accessToken;
    setPreviewLoading(true); setPreviewError(""); setPreviewEmpty(false);
    try {
      const lead = await reserveLead(session, campaignConfig.mode);
      if (logoutInProgressRef.current || sessionRef.current?.accessToken !== activeToken) return;
      setPreviewLead(lead);
      setPreviewEmpty(!lead);
    } catch (error) {
      if (!logoutInProgressRef.current && sessionRef.current?.accessToken === activeToken) {
        setPreviewError(extractErrorMessage(error));
      }
    } finally {
      if (sessionRef.current?.accessToken === activeToken) setPreviewLoading(false);
    }
  };
  const handleNextLead = () => runDialerAction(async () => {
    if (!session || !campaignConfig || !reservationReady || previewLead) return;
    // Preview reads do not need another queue pause when the campaign is already paused.
    if (campaignRunning) await setCampaignDialing(false);
    if (callPhaseRef.current !== "idle" || logoutInProgressRef.current) return;
    await loadNextPreviewLead();
  });
  const handleSkipLead = () => {
    if (!previewLead) return;
    const leadToSkip = previewLead;
    Alert.alert("Skip this lead?", "This applies your campaign's skip rules and requests another lead.", [{ text: "Cancel", style: "cancel" }, { text: "Skip lead", onPress: () => void runDialerAction(async () => {
      if (!session || !campaignConfig || previewLead !== leadToSkip) return;
      await skipLead(session, leadToSkip);
      if (logoutInProgressRef.current || sessionRef.current?.accessToken !== session.accessToken) return;
      setPreviewLead(null);
      await loadNextPreviewLead();
    }) }]);
  };

  useEffect(() => {
    if (!session || campaignConfig?.mode !== "2" || isInboundCampaign(session) ||
      selectedTab !== "dialer" || dialMode !== "lead" || !reservationReady ||
      previewLead || submitting || dialingRef.current || logoutInProgressRef.current ||
      agentStatus !== "ready" || callPhase !== "idle") return;
    const key = `${session.accessToken}:${session.campaignUuid}`;
    if (initialPreviewRequestRef.current === key) return;
    initialPreviewRequestRef.current = key;
    void handleNextLead();
  }, [session, campaignConfig, selectedTab, dialMode, reservationReady, previewLead, submitting, agentStatus, callPhase]);

  useEffect(() => {
    if (!session || !campaignRunning || dialMode !== "lead" || !["1", "3"].includes(campaignConfig?.mode ?? "")) return;
    let live = true;
    const timer = setInterval(() => {
      if (logoutInProgressRef.current || dialingRef.current || callPhaseRef.current !== "idle" || agentStatusRef.current !== "ready") return;
      dialingRef.current = true;
      setSubmitting(true);
      setCampaignDialing(true).catch(error => {
        if (live) Alert.alert("Campaign connection", extractErrorMessage(error));
      }).finally(() => { dialingRef.current = false; setSubmitting(false); });
    }, 30000);
    return () => { live = false; clearInterval(timer); };
  }, [session, campaignRunning, dialMode, campaignConfig]);

  const handleManualDial = async (lead?: Lead) => {
    const targetNumber = lead ? leadNumber(lead) : dialNumber.trim();
    if (logoutInProgressRef.current || dialingRef.current || callPhaseRef.current !== "idle" || submitting) return;
    if (!session) {
      return;
    }

    if (!/^\+?\d{2,15}$/.test(targetNumber)) {
      Alert.alert("Invalid number", "Enter 2–15 digits, optionally starting with +.");
      return;
    }

    if (isSelfDial(session, targetNumber)) {
      Alert.alert("Call unavailable", "You are not able to call yourself.");
      return;
    }

    if (agentStatus === "notready") {
      Alert.alert("Dialer unavailable", "You are on break. Set your status to Ready before making a call.");
      return;
    }

    if (isInboundCampaign(session)) {
      Alert.alert("Dialer unavailable", "Manual and lead dialing require an outbound or blended campaign.");
      return;
    }
    if (!campaignConfig) { Alert.alert("Campaign unavailable", "Load campaign settings before calling."); return; }
    dialingRef.current = true;
    try {
      setSubmitting(true);
      if (!sipRegistered && !(await reconnectSip())) {
        return;
      }
      await setCampaignDialing(false);
      if (sessionRef.current?.accessToken !== session.accessToken || agentStatusRef.current !== "ready") throw new Error("Your availability changed. Return to Ready before dialing.");
      if (callPhaseRef.current !== "idle" || getVoipActiveCall()) throw new Error("Another call has arrived. Finish it before dialing.");
      const manualDialResponse = lead ? null : checked(await manualDial(session, { dial_number: targetNumber }));
      const manualLeadUuid = lead?.lead_management_uuid || readLeadManagementUuid(manualDialResponse);
      if (!manualLeadUuid) throw new Error("The backend did not return a lead identifier. The call was not started.");
      await Promise.allSettled([
        updateLiveAgentEntry(session, {
          status: "2",
          campaign_uuid: session.campaignUuid,
          type: "manual-dial",
          phone_number: targetNumber,
        }),
      ]);
      const nextCall: ActiveCall = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        name: lead ? leadName(lead) : "Manual Dial",
        number: targetNumber,
        direction: "outbound",
        leadManagementUuid: manualLeadUuid || undefined,
        customPhoneNumber: targetNumber,
        queue:
          campaigns.find((item) => item.value === session.campaignUuid)?.label ??
          session.campaignLabel ??
          session.user?.agent_detail?.campaign_name ??
          "ebma Queue",
      };
      if (sessionRef.current?.accessToken !== session.accessToken || agentStatusRef.current !== "ready") throw new Error("Your availability changed. Return to Ready before dialing.");
      if (callPhaseRef.current !== "idle" || getVoipActiveCall()) throw new Error("Another call has arrived. Finish it before dialing.");
      const startedCall = await startVoipOutgoingCall(nextCall);
      setCurrentCall(startedCall);
      setMuted(false);
      setHeld(false);
      setCallPhase("active");
      addNotificationDebugLog(`requesting push for receiver extension ${targetNumber}`);
      void notifyExtensionIncomingCall(session, {
        receiver_extension: targetNumber,
        caller_id: session.user?.agent_detail?.extension_details?.[0]?.username ?? session.user?.username,
        caller_name: session.user?.agent_detail?.username ?? session.user?.username ?? "ebma agent",
        call_uuid: startedCall.id,
      }).then((response) => {
        addNotificationDebugLog(`backend push response=${response?.statusCode ?? response?.status ?? "received"}`);
      }).catch((error) => {
        addNotificationDebugLog(`backend push failed=${extractErrorMessage(error)}`);
      });
    } catch (error: any) {
      Alert.alert("Manual dial failed", extractErrorMessage(error));
    } finally {
      dialingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleWrapUpFinish = async (payload: { disposition: DispositionOption; notes: string; nextLead?: boolean }) => {
    if (!session || !currentCall || wrapupSavingRef.current || callNoteSavingRef.current) return;
    wrapupSavingRef.current = true;
    try {
      setSubmitting(true);
      if (wrapupSaveRef.current?.callId !== currentCall.id) {
        const result = await submitCallDisposition(session, currentCall, payload.disposition, payload.notes);
        wrapupSaveRef.current = { callId: currentCall.id, leadId: result.leadManagementUuid, noteSaved: false };
      }
      const saved = wrapupSaveRef.current;
      if (payload.notes.trim() && !saved.noteSaved) {
        await addLeadNote(session, { lead_management_uuid: saved.leadId }, payload.notes.trim());
        saved.noteSaved = true;
      }
      await updateLiveAgentEntry(session, {
        status: "0",
        campaign_uuid: session.campaignUuid,
        type: "wrapup",
        phone_number: currentCall.number,
        disposition_uuid: payload.disposition.uuid,
        notes: payload.notes,
      });
      await addAgentEntry(session, { login_status: "6" }).catch((error) => {
        console.warn("Unable to report ACW end", error);
      });
      const nextRequested = !!(payload.nextLead || nextLeadAfterCall);
      const continuation = getWrapUpContinuation({
        inbound: isInboundCampaign(session), mode: campaignConfig?.mode,
        nextRequested, campaignRunning, leadMode: dialMode === "lead",
        ready: agentStatusRef.current === "ready" && !logoutInProgressRef.current,
      });
      const loadNext = continuation === "preview";
      // Propagate queue failures to wrap-up so retry keeps the saved disposition.
      if (
        continuation === "resume" &&
        !isInboundCampaign(session) &&
        ["1", "3"].includes(campaignConfig?.mode ?? "")
      ) {
        const resumeResult = await resumeAutomaticCampaignAfterDisposition(
          session,
          currentCall,
          payload.disposition,
          saved.leadId,
          campaignConfig!.mode,
        );
        setCampaignRunning(true);
        if (resumeResult.waitingForLeads) setPreviewLead(null);
      } else {
        await setCampaignDialing(continuation === "resume");
      }
      if (continuation === "resume" && nextRequested) setDialMode("lead");
      if (previewLead?.lead_management_uuid === currentCall.leadManagementUuid) {
        await clearReservedLead(session);
        setPreviewLead(null);
      }
      await Promise.all([hydrateCallHistory(session), hydrateDashboard(session, false)]);
      if (loadNext && campaignConfig) {
        const next = previewLead && previewLead.lead_management_uuid !== currentCall.leadManagementUuid ? previewLead : await reserveLead(session, campaignConfig.mode);
        setPreviewLead(next); setDialMode("lead");
        if (!next) Alert.alert("No leads available", "There are no more available leads in this campaign.");
      }
      // Resuming can deliver the next incoming call before this request finishes.
      // Never clear that new call while completing the previous call's wrap-up.
      if (currentCallRef.current?.id === currentCall.id) {
        currentCallRef.current = null;
        callPhaseRef.current = "idle";
        setSelectedTab(nextRequested || currentCall.direction === "outbound" ? "dialer" : "home");
        setMuted(false);
        setHeld(false);
        setCurrentCall(null);
        setDialNumber("");
        setCallPhase("idle");
        wrapupReportCallRef.current = null;
      }
    } catch (error: any) {
      Alert.alert("Disposition failed", extractErrorMessage(error));
    } finally {
      wrapupSavingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleAcceptIncomingCall = async () => {
    if (!currentCall) {
      return;
    }
    await dismissIncomingCallNotifications();
    try {
      await answerVoipCall(currentCall.id);
      currentCallRef.current = currentCall;
      callPhaseRef.current = "active";
      setCurrentCall(currentCall);
      setCallPhase("active");
    } catch (error) {
      stopOngoingCallNotification();
      Alert.alert("Call failed", extractErrorMessage(error));
    }
  };

  const handleRejectIncomingCall = async () => {
    const callToReject = currentCall;
    try {
      await dismissIncomingCallNotifications();
      if (callToReject) {
        await endVoipCall(callToReject.id);
      }
    } catch (error) {
      addNotificationDebugLog(`in-app decline failed=${extractErrorMessage(error)}`);
    } finally {
      stopOngoingCallNotification();
      currentCallRef.current = null;
      callPhaseRef.current = "idle";
      setCurrentCall(null);
      setCallPhase("idle");
    }
  };

  if (booting) {
    return <BootSplash />;
  }

  if (!session) {
    return (
      <SafeAreaProvider>
        <SafeAreaView edges={["top", "bottom"]} style={styles.safeArea}>
          <View style={styles.appShell}>
            <StatusBar style="light" />
            <LoginSessionModal dialog={loginDialog} onChoose={dismissLoginDialog} />
            <KeyboardAvoidingView style={styles.flexOne} behavior={Platform.select({ ios: "padding", android: undefined })}>
              <LoginScreen
                form={form}
                campaigns={campaigns}
                selectedCampaignUuid={selectedCampaignUuid}
                loadingCampaigns={loadingCampaigns}
                submitting={submitting}
                onFormChange={handleLoginFormChange}
                onSelectCampaign={handleSelectCampaign}
                onLoadCampaigns={loadCampaigns}
                onLogin={handleLogin}
              />
            </KeyboardAvoidingView>
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  const callLeadPanel = session && currentCall ? <CallLeadPanel key={`${currentCall.id}-${callPhase}`} noteDraft={callNoteDraft} onSavingChange={value => { if (currentCallRef.current?.id === currentCall.id) callNoteSavingRef.current = value; }} onNoteDraftChange={value => { if (currentCallRef.current?.id === currentCall.id) setCallNoteDraft(value); }} session={session} lead={callLeadState.callId === currentCall.id ? callLeadState.lead : null} campaign={campaignConfig} loading={callLeadState.callId !== currentCall.id || callLeadState.loading} error={callLeadState.error} expanded={callPhase === "incoming"} compact={callPhase === "incoming"} onRetry={() => setCallLeadRevision(v => v + 1)} onRefresh={() => setCallLeadRevision(v => v + 1)}
                onNext={callPhase === "active" && campaignConfig && !isInboundCampaign(session) ? () => {
                  Alert.alert("Move to the next lead?", "End this call, then save its disposition before loading the next lead.", [
                    { text: "Cancel", style: "cancel" },
                    { text: "End call & continue", onPress: async () => {
                      if (nextCallLock.current || currentCallRef.current?.id !== currentCall.id) return;
                      nextCallLock.current = true;
                      try {
                        await setCampaignDialing(false);
                        await endVoipCall(currentCall.id);
                        setNextLeadAfterCall(true);
                        setCallPhase("wrapup");
                      } catch (error) { Alert.alert("Unable to continue", extractErrorMessage(error)); }
                      finally { nextCallLock.current = false; }
                    } },
                  ]);
                } : undefined} /> : null;

  return (
    <SafeAreaProvider>
      <SafeAreaView edges={["top", "bottom"]} style={styles.safeArea}>
        <View style={styles.appShell}>
          <StatusBar style="light" />
          {session ? <AppHeader session={session} campaigns={campaigns} sipRegistered={sipRegistered} /> : null}
          <View style={styles.flexOne}>
          {callPhase === "incoming" ? (
            <IncomingCallScreen
              leadPanel={callLeadPanel}
              agentInitials={(callLeadState.callId === currentCall?.id && callLeadState.lead ? leadName(callLeadState.lead) : currentCall?.name || "Caller").split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase()}
              callerName={callLeadState.callId === currentCall?.id && callLeadState.lead ? leadName(callLeadState.lead) : currentCall?.name}
              callerNumber={(campaignConfig?.masked ?? true) && currentCall?.number ? `•••• ••• ${currentCall.number.slice(-4)}` : currentCall?.number}
              queueName={currentCall?.queue}
              priority={currentCall?.priority}
              onAccept={handleAcceptIncomingCall}
              onReject={handleRejectIncomingCall}
            />
          ) : callPhase === "active" ? (
            <InCallScreen
              leadPanel={callLeadPanel}
              agentInitials={(callLeadState.callId === currentCall?.id && callLeadState.lead ? leadName(callLeadState.lead) : currentCall?.name || "Caller").split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase()}
              callerName={callLeadState.callId === currentCall?.id && callLeadState.lead ? leadName(callLeadState.lead) : currentCall?.name}
              callerNumber={(campaignConfig?.masked ?? true) && currentCall?.number ? `•••• ••• ${currentCall.number.slice(-4)}` : currentCall?.number}
              mediaConnectionState={mediaConnectionState}
              initialMuted={muted}
              initialHeld={held}
              selectedAudioRoute={audioRoute}
              availableAudioRoutes={availableAudioRoutes}
              onToggleMute={async (next) => {
                setMuted(next);
                if (currentCall) {
                  await setVoipMuted(currentCall.id, next);
                }
              }}
              onToggleHold={async (next) => {
                setHeld(next);
                if (currentCall) {
                  await setVoipHeld(currentCall.id, next);
                }
              }}
              onSelectAudioRoute={async (next) => {
                if (currentCall) {
                  try {
                    const selected = await setVoipAudioRoute(currentCall.id, next);
                    setAudioRoute(selected);
                    const routes = await getVoipAvailableAudioRoutes(currentCall.id);
                    setAvailableAudioRoutes(routes.length > 0 ? routes : ["earpiece", "speaker"]);
                  } catch (error) {
                    Alert.alert("Audio route", extractErrorMessage(error));
                  }
                }
              }}
              onSendDtmf={async (digit) => {
                if (currentCall) {
                  try {
                    await sendVoipDtmf(currentCall.id, digit);
                  } catch (error) {
                    Alert.alert("Keypad", extractErrorMessage(error));
                  }
                }
              }}
              loadTransferExtensions={() => getTransferExtensions(session)}
              onTransfer={async (targetNumber) => {
                if (currentCall) {
                  try {
                    const transferred = await transferVoipCall(currentCall.id, targetNumber);
                    if (!transferred) throw new Error("This call is no longer available for transfer.");
                    Alert.alert("Transfer", "Call transfer request sent.");
                  } catch (error) {
                    throw new Error(extractErrorMessage(error));
                  }
                }
              }}
              onEnd={(durationSeconds) => {
                setLastCallDurationSeconds(durationSeconds);
                if (currentCall) {
                  void endVoipCall(currentCall.id);
                }
                setMediaConnectionState("connecting");
                setCallPhase("wrapup");
              }}
            />
          ) : callPhase === "wrapup" ? (
            <WrapUpScreen
              leadPanel={callLeadPanel}
              nextLeadRequested={nextLeadAfterCall}
              notesDraft={callNoteDraft}
              onNotesDraftChange={setCallNoteDraft}
              durationSeconds={lastCallDurationSeconds}
              callerName={callLeadState.callId === currentCall?.id && callLeadState.lead ? leadName(callLeadState.lead) : currentCall?.name}
              callerNumber={(campaignConfig?.masked ?? true) && currentCall?.number ? `•••• ••• ${currentCall.number.slice(-4)}` : currentCall?.number}
              dispositions={dispositions}
              dispositionsLoading={dispositionsLoading}
              submitting={submitting || callNoteSavingRef.current}
              dispositionSaved={wrapupSaveRef.current?.callId === currentCall?.id}
              notesSaved={wrapupSaveRef.current?.callId === currentCall?.id && wrapupSaveRef.current?.noteSaved}
              onFinish={handleWrapUpFinish}
            />
          ) : (
            selectedTab === "missedCalls" ? (
              <MissedCallsScreen
                followUps={followUps}
                loading={missedCallsLoading}
                onRefresh={() => hydrateMissedCalls(session)}
                onSearch={(value) => hydrateMissedCalls(session, value)}
                onBack={() => setSelectedTab("home")}
              />
            ) : selectedTab === "profile" ? (
              <ProfileScreen
                session={session}
                submitting={submitting}
                onLogout={handleLogout}
              />
            ) : selectedTab === "leads" ? (
              <LeadsScreen session={session} campaign={campaignConfig} configError={campaignConfigError} onRetryConfig={() => setConfigRevision(v => v + 1)} onCall={handleManualDial} callingDisabled={submitting || agentStatus !== "ready" || isInboundCampaign(session)} />
            ) : selectedTab === "dialer" ? (
              <DialerScreen
                session={session} campaign={campaignConfig} configError={campaignConfigError} onRetryConfig={() => setConfigRevision(v => v + 1)}
                mode={dialMode}
                number={dialNumber} submitting={submitting} onChangeNumber={setDialNumber} onCall={() => void handleManualDial()}
                previewLoading={previewLoading} previewError={previewError} previewEmpty={previewEmpty}
                lead={previewLead} campaignRunning={campaignRunning} onNextLead={handleNextLead} onSkipLead={handleSkipLead}
                onToggleCampaign={() => void runDialerAction(async () => {
                  if (!sipRegistered && !(await reconnectSip())) return;
                  const nextRunning = !campaignRunning;
                  await setCampaignDialing(nextRunning);
                  await Promise.all([
                    addAgentEntry(session, { login_status: nextRunning ? "3" : "4" }),
                    updateLiveAgentEntry(session, { status: nextRunning ? "0" : "4", campaign_uuid: session.campaignUuid, type: "hangup" }),
                  ]);
                })} onCallLead={handleManualDial} onLeads={() => { setLeadsReturnTab("dialer"); setSelectedTab("leads"); }}
                disabled={agentStatus !== "ready" || !reservationReady} inbound={isInboundCampaign(session)}
              />
            ) : (
              <ScrollView contentContainerStyle={styles.appScroll} showsVerticalScrollIndicator={false}>
                {selectedTab === "home" && (
	                <HomeScreen
	                  session={session}
	                  campaigns={campaigns}
                    manualOnly={!campaignConfig || campaignConfig.mode === "0"}
	                  dashboard={dashboard}
	                  breakCodes={breakCodes}
	                  selectedBreakCode={selectedBreakCode}
	                  status={agentStatus}
	                  showReasonPanel={showReasonPanel}
	                  statusUpdating={statusUpdating}
	                  submitting={submitting}
                  onOpenDial={() => {
                    const openManual = () => { setDialMode("manual"); setSelectedTab("dialer"); };
                    if (!campaignRunning) {
                      openManual();
                      return;
                    }
                    Alert.alert(
                      "Pause running campaign?",
                      "Your running campaign will be paused before opening Manual Dial. Tap Cancel to keep the campaign running.",
                      [
                        { text: "Cancel", style: "cancel" },
                        { text: "Okay", onPress: () => void runDialerAction(async () => {
                          await setCampaignDialing(false);
                          openManual();
                        }) },
                      ],
                      { cancelable: true },
                    );
                  }}
                  onOpenLeadCall={() => {
                    if (!campaignConfig || campaignConfig.mode === "0") return;
                    setDialMode("lead"); setSelectedTab("dialer");
                  }}
                  onReady={() => updateAgentStatus("ready")}
                  onNotReadyTab={() => {
                    intentionalSipStopRef.current = true;
                    setAgentStatus("notready");
                    setSelectedBreakCode(null);
                    setShowReasonPanel(true);
	                  }}
                  onNotReady={(breakCode) => updateAgentStatus("notready", breakCode)}
                  onSimulateIncomingCall={() => {
                    setSelectedTab("missedCalls");
                    /*
                    const nextCall: ActiveCall = {
                      id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
                      name: "Rohan Kapoor",
                      number: "+91 98200 44117",
                      direction: "inbound",
                      queue: campaigns.find((item) => item.value === session.campaignUuid)?.label ?? "Billing Support",
                      priority: "High",
                    };
                    void showVoipIncomingCall(nextCall);
                    setCurrentCall(nextCall);
                    setCallPhase("incoming");
                    */
                  }}
                />
              )}
              {selectedTab === "history" && (
                <HistoryScreen
                  history={callHistory}
                  loading={historyLoading}
                  onRefresh={() => hydrateCallHistory(session)}
                />
              )}
                {refreshing ? <ActivityIndicator color="#9B5CF6" style={styles.refreshIndicator} /> : null}
              </ScrollView>
            )
          )}

          {callPhase === "idle" ? <BottomTabBar
            selectedTab={selectedTab}
            onChange={(tab) => { if (tab === "leads") setLeadsReturnTab("home"); setSelectedTab(tab); }}

          /> : null}
          <BreakStatusModal
            visible={breakModalVisible && agentStatus === "notready" && callPhase === "idle"}
            breakCode={selectedBreakCode}
            loading={statusUpdating}
            onBackToWork={() => { void updateAgentStatus("ready"); }}
          />
          </View>
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
