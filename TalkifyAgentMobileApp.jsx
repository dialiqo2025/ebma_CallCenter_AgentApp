import { useEffect, useMemo, useRef, useState } from "react";
import { StatusBar } from "expo-status-bar";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  ScrollView,
  Text,
  View,
} from "react-native";

import { BottomTabBar } from "./src/components/BottomTabBar";
import { getDefaultTenantDomain } from "./src/config/env";
import { clearSession, readSession, saveSession } from "./src/lib/session";
import { DialerScreen } from "./src/screens/DialerScreen";
import { HistoryScreen } from "./src/screens/HistoryScreen";
import { HomeScreen } from "./src/screens/HomeScreen";
import { IncomingCallScreen } from "./src/screens/IncomingCallScreen";
import { InCallScreen } from "./src/screens/InCallScreen";
import { LoginScreen } from "./src/screens/LoginScreen";
import { WrapUpScreen } from "./src/screens/WrapUpScreen";
import {
  addAgentEntry,
  forceLogoutFromLoginPage,
  loginPageLogout,
  loginWithAgentEndpoint,
  readAllowedCampaigns,
  readBreakCodes,
  readForceLoginRole,
  updateLiveAgentEntry,
} from "./src/services/auth";
import {
  getCallHistory,
  goInBreak,
  manualDial,
  pauseCampaign,
  resumeCampaign,
  submitInboundQueueAction,
  updateAgentAvailability,
} from "./src/services/calling";
import { getAgentTodayStats, getCallStatistics, getCallWaitingCount } from "./src/services/dashboard";
import { connectAgentSocket, disconnectAgentSocket } from "./src/services/socket";
import {
  answerVoipCall,
  endVoipCall,
  getVoipRuntimeConfig,
  initializeVoip,
  shutdownVoip,
  setVoipHeld,
  setVoipMuted,
  setVoipSpeaker,
  showVoipIncomingCall,
  startVoipOutgoingCall,
} from "./src/services/voip";
import { styles } from "./src/theme/styles";
import { extractErrorMessage } from "./src/utils/format";

const defaultDashboard = {
  waitingCount: null,
  callStatistics: null,
  agentTodayStats: null,
};

const initialForm = {
  username: "",
  password: "",
  companyCode: "",
  rememberMe: true,
};

const fallbackBreakCodes = [
  { label: "Break", value: "break" },
  { label: "Training", value: "training" },
  { label: "Meeting", value: "meeting" },
  { label: "Admin Work", value: "admin-work" },
];

function getAlreadyLoggedInMessage(payload) {
  const message = payload?.data ?? payload?.message ?? "";
  return typeof message === "string" ? message : "";
}

function isAlreadyLoggedInPayload(payload) {
  return payload?.statusCode === 403 && getAlreadyLoggedInMessage(payload).toLowerCase().includes("already logged in");
}

function getForceLoginFlag(payload) {
  return payload?.message?.force_login ?? payload?.data?.force_login;
}

function normalizeBreakCodes(payload) {
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload?.message)
        ? payload.message
        : Array.isArray(payload?.data?.data)
          ? payload.data.data
          : [];

  const mapped = list
    .map((item) => ({
      label: item?.name ?? item?.label ?? item?.break_code ?? "Break",
      value: item?.uuid ?? item?.value ?? item?.id ?? "",
      duration: item?.duration,
    }))
    .filter((item) => item.value);

  return mapped.length > 0 ? mapped.slice(0, 4) : fallbackBreakCodes;
}

function getAgentInitials(session) {
  const agent = session.user?.agent_detail ?? {};
  const fullName = agent.full_name ?? agent.name ?? agent.username ?? "Meera Nair";
  return fullName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase() || "MN";
}

export default function TalkifyAgentMobileApp() {
  const [booting, setBooting] = useState(true);
  const [loadingCampaigns, setLoadingCampaigns] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [session, setSession] = useState(null);
  const [campaigns, setCampaigns] = useState([]);
  const [selectedCampaignUuid, setSelectedCampaignUuid] = useState("");
  const [selectedTab, setSelectedTab] = useState("home");
  const [dashboard, setDashboard] = useState(defaultDashboard);
  const [breakCodes, setBreakCodes] = useState(fallbackBreakCodes);
  const [selectedBreakCode, setSelectedBreakCode] = useState(null);
  const [agentStatus, setAgentStatus] = useState("ready");
  const [showReasonPanel, setShowReasonPanel] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [callPhase, setCallPhase] = useState("idle");
  const [lastCallDurationSeconds, setLastCallDurationSeconds] = useState(272);
  const [dialNumber, setDialNumber] = useState("");
  const [currentCall, setCurrentCall] = useState(null);
  const [callHistory, setCallHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [muted, setMuted] = useState(false);
  const [held, setHeld] = useState(false);
  const [form, setForm] = useState(initialForm);
  const callPhaseRef = useRef("idle");
  const currentCallRef = useRef(null);

  const resolvedTenantDomain = useMemo(() => {
    if (form.companyCode.trim()) {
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
    const bootstrap = async () => {
      const storedSession = await readSession();
      if (storedSession) {
        setSession(storedSession);
        setSelectedCampaignUuid(storedSession.campaignUuid);
        connectAgentSocket(storedSession);
        await initializeVoip(storedSession, {
          onIncomingCall: (call) => {
            setCurrentCall((prev) => prev ?? call);
            setMuted(false);
            setHeld(false);
            setCallPhase("incoming");
          },
          onAnswer: (call) => {
            setCurrentCall(call);
            setCallPhase("active");
          },
          onEnd: (call) => {
            if (currentCallRef.current?.id !== call.id) {
              return;
            }

            setMuted(false);
            setHeld(false);

            if (callPhaseRef.current === "active") {
              setCallPhase("wrapup");
              return;
            }

            setCurrentCall(null);
            setCallPhase("idle");
          },
          onError: (message) => Alert.alert("Call setup", message),
        });
        await hydrateDashboard(storedSession, false);
        await hydrateBreakCodes(storedSession);
        await hydrateCallHistory(storedSession);
      }
      setBooting(false);
    };

    bootstrap();

    return () => {
      disconnectAgentSocket();
      void shutdownVoip();
    };
  }, []);

  const hydrateDashboard = async (nextSession, useLoader = true) => {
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

  const hydrateBreakCodes = async (nextSession) => {
    try {
      const response = await readBreakCodes(nextSession);
      setBreakCodes(normalizeBreakCodes(response));
    } catch {
      setBreakCodes(fallbackBreakCodes);
    }
  };

  const hydrateCallHistory = async (nextSession) => {
    try {
      setHistoryLoading(true);
      const history = await getCallHistory(nextSession);
      setCallHistory(history);
    } catch {
      setCallHistory([]);
    } finally {
      setHistoryLoading(false);
    }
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
      if (nextCampaigns.length > 0) {
        setSelectedCampaignUuid(nextCampaigns[0].value);
      }
    } catch (error) {
      Alert.alert("Campaign lookup failed", extractErrorMessage(error));
    } finally {
      setLoadingCampaigns(false);
    }
  };

  const handleLogin = async () => {
    if (!form.username.trim() || !form.password.trim() || !resolvedTenantDomain || !selectedCampaignUuid) {
      Alert.alert("Missing details", "Fill user name, password, and campaign.");
      return;
    }

    try {
      setSubmitting(true);

      const username = form.username.trim();
      const companyCode = form.companyCode.trim().toLowerCase() || undefined;
      const loginPagePayload = {
        username,
        domain: resolvedTenantDomain,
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
          });

          return { browserToken, loginResponse };
        } catch (error) {
          const responsePayload = error?.response?.data;

          if (isAlreadyLoggedInPayload(responsePayload)) {
            return { browserToken, loginResponse: responsePayload };
          }

          throw error;
        }
      };

      let { browserToken, loginResponse } = await attemptLogin();

      if (isAlreadyLoggedInPayload(loginResponse)) {
        const forceLoginRole = await readForceLoginRole(loginPagePayload);
        const forceLoginFlag = getForceLoginFlag(forceLoginRole);

        if (forceLoginRole?.statusCode && forceLoginRole.statusCode >= 400) {
          throw new Error(forceLoginRole?.data ?? forceLoginRole?.message ?? "Force login check failed.");
        }

        if (forceLoginFlag && forceLoginFlag !== "0") {
          throw new Error(getAlreadyLoggedInMessage(loginResponse));
        }

        const logoutResponse = await forceLogoutFromLoginPage(loginPagePayload);

        if (logoutResponse?.statusCode && logoutResponse.statusCode >= 400) {
          throw new Error(logoutResponse?.data ?? logoutResponse?.message ?? "Force logout failed.");
        }

        ({ browserToken, loginResponse } = await attemptLogin());
      }

      if (isAlreadyLoggedInPayload(loginResponse)) {
        throw new Error(getAlreadyLoggedInMessage(loginResponse));
      }

      if (!loginResponse?.access_token) {
        throw new Error("Login succeeded but access token was missing.");
      }

      const nextSession = {
        accessToken: loginResponse.access_token,
        campaignUuid: selectedCampaignUuid,
        tenantDomain: resolvedTenantDomain,
        rememberMe: form.rememberMe,
        browserToken,
        user: loginResponse,
      };

      await addAgentEntry(nextSession, { login_status: "0" });
      await saveSession(nextSession);

      setSession(nextSession);
      connectAgentSocket(nextSession);
      await initializeVoip(nextSession, {
        onIncomingCall: (call) => {
          setCurrentCall((prev) => prev ?? call);
          setMuted(false);
          setHeld(false);
          setCallPhase("incoming");
        },
        onAnswer: (call) => {
          setCurrentCall(call);
          setCallPhase("active");
        },
        onEnd: (call) => {
          if (currentCallRef.current?.id !== call.id) {
            return;
          }

          setMuted(false);
          setHeld(false);

          if (callPhaseRef.current === "active") {
            setCallPhase("wrapup");
            return;
          }

          setCurrentCall(null);
          setCallPhase("idle");
        },
        onError: (message) => Alert.alert("Call setup", message),
      });
      await Promise.all([hydrateDashboard(nextSession), hydrateBreakCodes(nextSession), hydrateCallHistory(nextSession)]);
    } catch (error) {
      Alert.alert("Login failed", extractErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (!session) {
      return;
    }

    try {
      setSubmitting(true);
      await loginPageLogout(session, {
        username: session.user?.agent_detail?.username ?? form.username.trim(),
        domain: session.tenantDomain,
      });
    } catch {
    } finally {
      disconnectAgentSocket();
      await shutdownVoip();
      await clearSession();
      setSession(null);
      setDashboard(defaultDashboard);
      setAgentStatus("ready");
      setSelectedBreakCode(null);
      setShowReasonPanel(false);
      setCallPhase("idle");
      setCurrentCall(null);
      setDialNumber("");
      setCallHistory([]);
      setMuted(false);
      setHeld(false);
      setSelectedTab("home");
      setSubmitting(false);
    }
  };

  const updateAgentStatus = async (nextStatus, breakCode) => {
    if (!session) {
      return;
    }

    setAgentStatus(nextStatus);
    setSelectedBreakCode(nextStatus === "notready" ? breakCode ?? selectedBreakCode : null);
    setShowReasonPanel(false);

    try {
      setStatusUpdating(true);
      const loginStatus = nextStatus === "ready" ? "0" : "1";
      await addAgentEntry(session, {
        login_status: loginStatus,
        breakcode_uuid: nextStatus === "notready" ? breakCode?.value : undefined,
      });

      if (nextStatus === "ready") {
        await Promise.allSettled([
          resumeCampaign(session),
          updateAgentAvailability(session, ""),
          submitInboundQueueAction(session, "resume"),
        ]);
      } else {
        await Promise.allSettled([
          pauseCampaign(session),
          goInBreak(session, breakCode),
          submitInboundQueueAction(session, "hang-up", { pause: true }),
        ]);
      }

      await updateLiveAgentEntry(session, {
        status: nextStatus === "ready" ? "0" : "3",
        campaign_uuid: session.campaignUuid,
        type: nextStatus === "ready" ? "resume" : "break",
      });
      await hydrateDashboard(session, false);
    } catch (error) {
      Alert.alert("Status update failed", extractErrorMessage(error));
    } finally {
      setStatusUpdating(false);
    }
  };

  const handleManualDial = async () => {
    if (!session) {
      return;
    }

    if (!dialNumber.trim()) {
      Alert.alert("Missing number", "Enter a phone number to dial.");
      return;
    }

    try {
      setSubmitting(true);
      await manualDial(session, { dial_number: dialNumber.trim() });
      await Promise.allSettled([
        updateAgentAvailability(session, ""),
        updateLiveAgentEntry(session, {
          status: "2",
          campaign_uuid: session.campaignUuid,
          type: "manual-dial",
          phone_number: dialNumber.trim(),
        }),
      ]);
      const nextCall = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        name: "Manual Dial",
        number: dialNumber.trim(),
        direction: "outbound",
        queue:
          campaigns.find((item) => item.value === session.campaignUuid)?.label ??
          session.user?.agent_detail?.campaign_name ??
          "Talkify Queue",
      };
      const startedCall = await startVoipOutgoingCall(nextCall);
      setCurrentCall(startedCall);
      setMuted(false);
      setHeld(false);
      setCallPhase("active");
    } catch (error) {
      Alert.alert("Manual dial failed", extractErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const handleWrapUpFinish = async () => {
    if (session) {
      await Promise.allSettled([
        updateLiveAgentEntry(session, {
          status: "0",
          campaign_uuid: session.campaignUuid,
          type: "wrapup",
          phone_number: currentCall?.number,
        }),
        hydrateCallHistory(session),
        hydrateDashboard(session, false),
      ]);
    }

    setAgentStatus("ready");
    setSelectedTab("home");
    setMuted(false);
    setHeld(false);
    setCurrentCall(null);
    setDialNumber("");
    setCallPhase("idle");
  };

  const handleAcceptIncomingCall = async () => {
    if (!currentCall) {
      return;
    }
    await answerVoipCall(currentCall.id);
    setCurrentCall(currentCall);
    setCallPhase("active");
  };

  const handleRejectIncomingCall = async () => {
    if (currentCall) {
      await endVoipCall(currentCall.id);
    }
    setCurrentCall(null);
    setCallPhase("idle");
  };

  if (booting) {
    return (
      <SafeAreaView style={styles.bootContainer}>
        <ActivityIndicator color="#9B5CF6" size="large" />
        <Text style={styles.bootText}>Loading Talkify Agent Mobile…</Text>
      </SafeAreaView>
    );
  }

  if (!session) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.appShell}>
          <StatusBar style="light" />
          <KeyboardAvoidingView style={styles.flexOne} behavior={Platform.select({ ios: "padding", android: undefined })}>
            <LoginScreen
              form={form}
              campaigns={campaigns}
              selectedCampaignUuid={selectedCampaignUuid}
              loadingCampaigns={loadingCampaigns}
              submitting={submitting}
              onFormChange={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
              onSelectCampaign={setSelectedCampaignUuid}
              onLoadCampaigns={loadCampaigns}
              onLogin={handleLogin}
            />
          </KeyboardAvoidingView>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.appShell}>
        <StatusBar style="light" />
        <View style={styles.flexOne}>
          {callPhase === "incoming" ? (
            <IncomingCallScreen
              agentInitials={getAgentInitials(session)}
              callerName={currentCall?.name}
              callerNumber={currentCall?.number}
              queueName={currentCall?.queue}
              priority={currentCall?.priority}
              onAccept={handleAcceptIncomingCall}
              onReject={handleRejectIncomingCall}
            />
          ) : callPhase === "active" ? (
            <InCallScreen
              agentInitials={getAgentInitials(session)}
              callerName={currentCall?.name}
              callerNumber={currentCall?.number}
              initialMuted={muted}
              initialHeld={held}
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
              onToggleSpeaker={async (next) => {
                if (currentCall) {
                  await setVoipSpeaker(currentCall.id, next);
                }
              }}
              onEnd={(durationSeconds) => {
                setLastCallDurationSeconds(durationSeconds);
                if (currentCall) {
                  void endVoipCall(currentCall.id);
                }
                setCallPhase("wrapup");
              }}
            />
          ) : callPhase === "wrapup" ? (
            <WrapUpScreen
              durationSeconds={lastCallDurationSeconds}
              callerName={currentCall?.name}
              callerNumber={currentCall?.number}
              onFinish={handleWrapUpFinish}
            />
          ) : (
            <ScrollView contentContainerStyle={styles.appScroll} showsVerticalScrollIndicator={false}>
              {selectedTab === "home" && (
                <HomeScreen
                  session={session}
                  campaigns={campaigns}
                  dashboard={dashboard}
                  breakCodes={breakCodes}
                  selectedBreakCode={selectedBreakCode}
                  status={agentStatus}
                  showReasonPanel={showReasonPanel}
                  statusUpdating={statusUpdating}
                  submitting={submitting}
                  onLogout={handleLogout}
                  onReady={() => updateAgentStatus("ready")}
                  onNotReadyTab={() => {
                    setAgentStatus("notready");
                    setSelectedBreakCode((current) => current ?? breakCodes[0] ?? null);
                    setShowReasonPanel(true);
                  }}
                  onNotReady={(breakCode) => updateAgentStatus("notready", breakCode)}
                  onSimulateIncomingCall={() => {
                    const nextCall = {
                      id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
                      name: "Rohan Kapoor",
                      number: "+91 98200 44117",
                      direction: "inbound",
                      queue:
                        campaigns.find((item) => item.value === session.campaignUuid)?.label ??
                        session.user?.agent_detail?.campaign_name ??
                        "Billing Support",
                      priority: "High",
                    };
                    void showVoipIncomingCall(nextCall);
                    setCurrentCall(nextCall);
                    setCallPhase("incoming");
                  }}
                />
              )}
              {selectedTab === "dialer" && (
                <DialerScreen
                  number={dialNumber}
                  submitting={submitting}
                  onChangeNumber={setDialNumber}
                  onCall={handleManualDial}
                />
              )}
              {selectedTab === "history" && (
                <HistoryScreen
                  history={callHistory}
                  loading={historyLoading}
                  onRefresh={() => hydrateCallHistory(session)}
                />
              )}
              <View style={styles.noteCard}>
                <Text style={styles.noteTitle}>VoIP Runtime</Text>
                <Text style={styles.noteText}>{JSON.stringify(getVoipRuntimeConfig())}</Text>
              </View>
              {refreshing ? <ActivityIndicator color="#9B5CF6" style={styles.refreshIndicator} /> : null}
            </ScrollView>
          )}

          {callPhase === "idle" ? <BottomTabBar selectedTab={selectedTab} onChange={setSelectedTab} /> : null}
        </View>
      </View>
    </SafeAreaView>
  );
}
