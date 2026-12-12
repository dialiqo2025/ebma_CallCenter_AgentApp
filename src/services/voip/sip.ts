import { Platform } from "react-native";

import { getIceServers, getSipDomain, getWssUrl } from "../../config/env";
import type { ActiveCall, AgentSession } from "../../types";
import { ensureLocalAudioStream, stopLocalAudioStream } from "./webrtc";

type SipModule = typeof import("sip.js");

type SipCallbacks = {
  onIncomingCall?: (call: ActiveCall) => void;
  onCallAnswered?: (call: ActiveCall) => void;
  onMediaConnectionChange?: (state: "connecting" | "connected" | "reconnecting") => void;
  onCallEnded?: (call: ActiveCall) => void;
  onRegisteredChange?: (registered: boolean) => void;
  onError?: (message: string) => void;
};

type SessionLike = InstanceType<SipModule["Inviter"]> | InstanceType<SipModule["Invitation"]>;

type SipCredentialSet = {
  username: string;
  password: string;
  domain: string;
  wssUrl: string;
};

let sipModule: SipModule | null = null;
let activeCredentialsKey = "";
let currentAgentSession: AgentSession | null = null;
let callbacks: SipCallbacks = {};
let userAgent: InstanceType<SipModule["UserAgent"]> | null = null;
let registerer: InstanceType<SipModule["Registerer"]> | null = null;
let currentSession: SessionLike | null = null;
let activeCall: ActiveCall | null = null;
let answerSessionPromise: Promise<boolean> | null = null;
let transportWasConnected = false;

const SIP_CONNECT_TIMEOUT_SECONDS = 30;
const SIP_KEEP_ALIVE_INTERVAL_SECONDS = 20;
const SIP_RECONNECTION_ATTEMPTS = 12;
const SIP_RECONNECTION_DELAY_SECONDS = 5;
const SIP_REGISTRATION_EXPIRES_SECONDS = 600;
const SIP_REGISTRATION_REFRESH_PERCENT = 80;

function watchMediaConnection(session: SessionLike) {
  let peerConnection: any;
  let cleanedUp = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;

  const notifyState = (state: "connecting" | "connected" | "reconnecting") => {
    if (!cleanedUp) {
      callbacks.onMediaConnectionChange?.(state);
    }
  };

  const handleConnectionChange = () => {
    const connectionState = String(peerConnection?.connectionState ?? "").toLowerCase();
    const iceState = String(peerConnection?.iceConnectionState ?? "").toLowerCase();
    if (connectionState === "connected" || iceState === "connected" || iceState === "completed") {
      notifyState("connected");
    } else if (connectionState === "failed" || iceState === "failed" || connectionState === "disconnected" || iceState === "disconnected") {
      notifyState("reconnecting");
    } else {
      notifyState("connecting");
    }
  };

  const attach = () => {
    if (cleanedUp) return;
    peerConnection = (session as any).sessionDescriptionHandler?.peerConnection;
    if (!peerConnection) {
      retryTimer = setTimeout(attach, 100);
      return;
    }

    notifyState("connecting");
    peerConnection.addEventListener?.("connectionstatechange", handleConnectionChange);
    peerConnection.addEventListener?.("iceconnectionstatechange", handleConnectionChange);
    peerConnection.addEventListener?.("track", () => notifyState("connected"));
    handleConnectionChange();
  };

  attach();
  return () => {
    cleanedUp = true;
    if (retryTimer) clearTimeout(retryTimer);
    peerConnection?.removeEventListener?.("connectionstatechange", handleConnectionChange);
    peerConnection?.removeEventListener?.("iceconnectionstatechange", handleConnectionChange);
  };
}

async function loadSip() {
  if (sipModule) {
    return sipModule;
  }

  sipModule = await import("sip.js");
  return sipModule;
}

function getExtensionCredentials(session: AgentSession | null): SipCredentialSet | null {
  if (!session) {
    return null;
  }

  const extension = session.user?.agent_detail?.extension_details?.[0] ?? {};
  const username = String(extension.username ?? "").trim();
  const password = String(extension.password ?? "").trim();
  const domain = String(
    session.user?.agent_detail?.tenant?.[0]?.domain ??
      session.user?.agent_detail?.domain ??
      session.tenantDomain ??
      getSipDomain(),
  ).trim();
  const wssUrl = String(getWssUrl()).trim();

  if (!username || !password || !domain || !wssUrl) {
    return null;
  }

  return { username, password, domain, wssUrl };
}

function getCredentialsKey(credentials: SipCredentialSet | null) {
  if (!credentials) {
    return "";
  }

  return `${credentials.username}|${credentials.domain}|${credentials.wssUrl}`;
}

function getCampaignFlag(session: AgentSession) {
  const agent = session.user?.agent_detail ?? {};
  const value = String(session.campaignType ?? agent.campaign_flag ?? agent.campaign_type ?? "")
    .trim()
    .toLowerCase();

  if (value === "inbound" || value === "inbound_campaign" || value === "inbound-campaign" || value === "1") {
    return "inbound";
  }
  if (value === "blended" || value === "2") {
    return "blended";
  }
  return "outbound";
}

function extractSipUser(value: unknown) {
  const text = String(value ?? "").trim();
  if (!text || ["undefined", "null", "unknown"].includes(text.toLowerCase())) {
    return "";
  }

  const sipUri = text.match(/sips?:([^@;>\s]+)/i)?.[1];
  const candidate = sipUri ?? text.replace(/^.*<|>.*$/g, "").split(/[;@\s]/)[0];
  const normalized = candidate.replace(/["'()\s]/g, "").trim();
  if (!normalized || ["undefined", "null", "unknown"].includes(normalized.toLowerCase())) {
    return "";
  }

  return normalized;
}

function getSessionNumber(session: SessionLike) {
  const identityUser = extractSipUser((session.remoteIdentity as any)?.uri?.user);
  if (identityUser) {
    return identityUser;
  }

  const headerValue = [
    getSipHeader(session, ["P-Asserted-Identity", "P-Preferred-Identity"]),
    getSipHeader(session, ["Remote-Party-ID"]),
    getSipHeader(session, ["X-Custom-Phone-Number", "custom_phone_number"]),
    getSipHeader(session, ["From"]),
  ].map(extractSipUser).find(Boolean);

  return headerValue || "Unknown";
}

function getSessionName(session: SessionLike) {
  const displayName = String((session.remoteIdentity as any)?.displayName ?? "").trim();
  return displayName && !["undefined", "null", "unknown"].includes(displayName.toLowerCase())
    ? displayName
    : getSessionNumber(session);
}

function getSipHeader(session: SessionLike, names: string[]) {
  const request: any = (session as any).request?.message ?? (session as any).request;
  for (const name of names) {
    try {
      const value = request?.getHeader?.(name) ?? request?.headers?.[name]?.[0]?.raw;
      if (value) return String(value).trim();
    } catch {
    }
  }
  return "";
}

function getSessionDescriptionOptions() {
  return {
    constraints: {
      audio: true,
      video: false,
    },
    peerConnectionConfiguration: {
      iceServers: getIceServers(),
    },
  };
}

function createCallFromSession(session: SessionLike, direction: ActiveCall["direction"]): ActiveCall {
  return {
    id: session.id,
    autoCallType: getSipHeader(session, ["X-Autocalltype"]),
    name: getSessionName(session),
    number: getSessionNumber(session),
    direction,
    leadManagementUuid: getSipHeader(session, [
      "X-Lead-Management-UUID",
      "X-Lead-UUID",
      "X-Leaduuid",
      "P-lead_management_uuid",
      "P-lead_uuid",
      "lead_management_uuid",
      "lead_uuid",
    ]),
    customCallId: getSipHeader(session, [
      "X-Custom-Call-ID",
      "X-Call-ID",
      "P-custom_callid",
      "P-custom-callid",
      "custom_callid",
    ]),
    customPhoneNumber: getSipHeader(session, [
      "X-Custom-Phone-Number",
      "P-custom_phone_number",
      "P-custom-phone-number",
      "custom_phone_number",
    ]),
  };
}

function notifyError(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : fallback;
  callbacks.onError?.(message || fallback);
}

function clearActiveSession(session?: SessionLike | null) {
  if (!session || currentSession?.id === session.id) {
    currentSession = null;
  }

  if (!session || activeCall?.id === session.id) {
    activeCall = null;
  }

  if (!session || currentSession?.id === session.id || activeCall?.id === session.id) {
    answerSessionPromise = null;
  }
}

async function bindSessionLifecycle(session: SessionLike, direction: ActiveCall["direction"]) {
  const { SessionState } = await loadSip();
  const call = createCallFromSession(session, direction);

  activeCall = call;
  currentSession = session;
  let stopWatchingMedia: (() => void) | undefined;

  session.stateChange.addListener((state: unknown) => {
    switch (state) {
      case SessionState.Established:
        activeCall = call;
        currentSession = session;
        callbacks.onCallAnswered?.(call);
        stopWatchingMedia?.();
        stopWatchingMedia = watchMediaConnection(session);
        break;
      case SessionState.Terminated:
        stopWatchingMedia?.();
        callbacks.onCallEnded?.(call);
        clearActiveSession(session);
        void stopLocalAudioStream();
        break;
      default:
        break;
    }
  });
}

async function teardownSip() {
  try {
    if (currentSession) {
      const { SessionState } = await loadSip();

      if (currentSession.state === SessionState.Initial && "reject" in currentSession) {
        await currentSession.reject();
      } else if (currentSession.state === SessionState.Establishing && "cancel" in currentSession) {
        await currentSession.cancel();
      } else if (currentSession.state === SessionState.Established) {
        await currentSession.bye();
      }
    }
  } catch {
  }

  try {
    await registerer?.unregister();
  } catch {
  }

  try {
    await userAgent?.stop();
  } catch {
  }

  currentSession = null;
  activeCall = null;
  registerer = null;
  userAgent = null;
  activeCredentialsKey = "";
}

export function getSipRuntimeStatus(session?: AgentSession | null) {
  const credentials = getExtensionCredentials(session ?? currentAgentSession);
  const missing: string[] = [];

  if (!credentials?.username) {
    missing.push("extension username");
  }

  if (!credentials?.password) {
    missing.push("extension password");
  }

  if (!credentials?.domain) {
    missing.push("SIP domain");
  }

  if (!credentials?.wssUrl) {
    missing.push("WSS URL");
  }

  return {
    ready: missing.length === 0,
    missing,
    registered: Boolean(registerer),
    activeCallId: activeCall?.id ?? null,
  };
}

export function getSipActiveCall() {
  return activeCall;
}

export async function initializeSip(session: AgentSession, nextCallbacks?: SipCallbacks) {
  if (Platform.OS === "web") {
    return false;
  }

  callbacks = nextCallbacks ?? callbacks;

  const credentials = getExtensionCredentials(session);
  if (!credentials) {
    callbacks.onError?.("SIP setup is missing extension credentials or WSS details.");
    return false;
  }

  const nextKey = getCredentialsKey(credentials);
  // A registration refresh must never send BYE/reject to a live call.
  // Keep the current dialog and let the existing transport recover in place.
  if (currentSession || activeCall) {
    if (activeCredentialsKey !== nextKey) {
      throw new Error("Finish the current call before changing SIP credentials.");
    }
    return true;
  }
  currentAgentSession = session;
  if (userAgent && registerer && activeCredentialsKey === nextKey) {
    try {
      await registerer.register();
      return true;
    } catch (error) {
      if (currentSession || activeCall) throw error;
    }
  }

  if (currentSession || activeCall) return true;
  await teardownSip();
  await ensureLocalAudioStream();

  const Sip = await loadSip();
  const uri = Sip.UserAgent.makeURI(`sip:${credentials.username}@${credentials.domain}`);

  if (!uri) {
    callbacks.onError?.("Unable to create the SIP URI for this agent.");
    return false;
  }

  userAgent = new Sip.UserAgent({
    uri,
    authorizationUsername: credentials.username,
    authorizationPassword: credentials.password,
    transportOptions: {
      server: credentials.wssUrl,
      connectionTimeout: SIP_CONNECT_TIMEOUT_SECONDS,
      keepAliveInterval: SIP_KEEP_ALIVE_INTERVAL_SECONDS,
      keepAliveDebounce: 10,
      traceSip: true,
    },
    delegate: {
      onInvite: async (invitation: InstanceType<SipModule["Invitation"]>) => {
        try {
          if ((currentSession && currentSession.id !== invitation.id) || (activeCall && activeCall.id !== invitation.id)) {
            await invitation.reject({
              statusCode: 486,
              reasonPhrase: "Busy Here",
            } as any);
            return;
          }

          await bindSessionLifecycle(invitation, "inbound");
          callbacks.onIncomingCall?.(createCallFromSession(invitation, "inbound"));
        } catch (error) {
          notifyError(error, "Incoming call could not be prepared.");
        }
      },
    },
    register: true,
    reconnectionAttempts: SIP_RECONNECTION_ATTEMPTS,
    reconnectionDelay: SIP_RECONNECTION_DELAY_SECONDS,
    noAnswerTimeout: 60,
    userAgentString: "ebma Agent Mobile",
    displayName: credentials.username,
    logBuiltinEnabled: true,
  } as any);

  transportWasConnected = false;
  userAgent.transport.stateChange.addListener((state: any) => {
    const normalizedState = String(state ?? "").trim().toLowerCase();
    if (normalizedState === "connected") {
      const reconnected = transportWasConnected;
      transportWasConnected = true;
      if (reconnected && registerer) {
        void registerer.register().catch((error) => {
          notifyError(error, "SIP registration could not be restored after reconnecting.");
        });
      }
      return;
    }
    if (normalizedState === "disconnected" && transportWasConnected) {
      callbacks.onRegisteredChange?.(false);
    }
  });

  registerer = new Sip.Registerer(userAgent, {
    expires: SIP_REGISTRATION_EXPIRES_SECONDS,
    refreshFrequency: SIP_REGISTRATION_REFRESH_PERCENT,
  });
  registerer.stateChange.addListener((state: any) => {
    const normalizedState = String(state ?? "").trim().toLowerCase();
    const registered = normalizedState.includes("registered") && !normalizedState.includes("unregistered");
    callbacks.onRegisteredChange?.(registered);
  });

  await userAgent.start();
  await registerer.register();
  activeCredentialsKey = nextKey;

  return true;
}

export async function stopSip() {
  await teardownSip();
  await stopLocalAudioStream();
}

export async function startSipOutboundCall(payload: {
  number: string;
  name?: string;
  leadManagementUuid?: string;
  customCallId?: string;
  customPhoneNumber?: string;
}) {
  if (!currentAgentSession) {
    throw new Error("Agent session is missing.");
  }

  const credentials = getExtensionCredentials(currentAgentSession);
  if (!credentials) {
    throw new Error("SIP credentials are missing for this agent.");
  }

  await initializeSip(currentAgentSession);
  await ensureLocalAudioStream();

  if (!userAgent) {
    throw new Error("SIP user agent is not ready.");
  }

  const Sip = await loadSip();
  const target = Sip.UserAgent.makeURI(`sip:${payload.number}@${credentials.domain}`);

  if (!target) {
    throw new Error("The dialed number could not be converted into a SIP URI.");
  }

  const campaignFlag = getCampaignFlag(currentAgentSession);
  const inviter = new Sip.Inviter(userAgent, target, {
    sessionDescriptionHandlerOptions: getSessionDescriptionOptions(),
    extraHeaders: [
      payload.leadManagementUuid ? `X-Leaduuid: ${payload.leadManagementUuid}` : "",
      `X-selectedcampaignuuid: ${currentAgentSession.campaignUuid}`,
      `X-previous_destination_number: ${payload.number}`,
      `X-campaign_flag: ${campaignFlag}`,
      payload.leadManagementUuid ? `P-lead_uuid: ${payload.leadManagementUuid}` : "",
      payload.customCallId ? `P-custom_callid: ${payload.customCallId}` : "",
      payload.customPhoneNumber ? `P-custom_phone_number: ${payload.customPhoneNumber}` : "",
    ].filter(Boolean),
  } as any);

  await bindSessionLifecycle(inviter, "outbound");
  activeCall = {
    id: inviter.id,
    name: payload.name?.trim() || payload.number,
    number: payload.number,
    direction: "outbound",
    leadManagementUuid: payload.leadManagementUuid,
    customCallId: payload.customCallId,
    customPhoneNumber: payload.customPhoneNumber,
  };
  await inviter.invite({
    sessionDescriptionHandlerOptions: getSessionDescriptionOptions(),
  } as any);

  return activeCall;
}

export async function answerSipIncomingCall(callId: string) {
  const Sip = await loadSip();
  const { SessionState } = Sip;

  let incomingSession = currentSession;
  for (let attempt = 0; !incomingSession && attempt < 20; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    incomingSession = currentSession;
  }

  if (!incomingSession || !(incomingSession instanceof Sip.Invitation)) {
    return false;
  }

  currentSession = incomingSession;

  if (answerSessionPromise) {
    return await answerSessionPromise;
  }

  if (currentSession.state === SessionState.Establishing || currentSession.state === SessionState.Established) {
    return true;
  }

  if (currentSession.state !== SessionState.Initial) {
    return false;
  }

  answerSessionPromise = (async () => {
    try {
      await ensureLocalAudioStream();
      await currentSession!.accept({
        sessionDescriptionHandlerOptions: getSessionDescriptionOptions(),
      } as any);
      return true;
    } finally {
      answerSessionPromise = null;
    }
  })();

  return await answerSessionPromise;
}

export async function endSipCall(callId: string) {
  if (!currentSession || currentSession.id !== callId) {
    return false;
  }

  const { SessionState } = await loadSip();

  if (currentSession.state === SessionState.Initial && "reject" in currentSession) {
    await currentSession.reject();
  } else if (currentSession.state === SessionState.Establishing && "cancel" in currentSession) {
    await currentSession.cancel();
  } else if (currentSession.state === SessionState.Established) {
    await currentSession.bye();
  }

  clearActiveSession(currentSession);
  await stopLocalAudioStream();
  return true;
}

export async function setSipHeld(callId: string, held: boolean) {
  if (!currentSession || currentSession.id !== callId) {
    return false;
  }

  if ((await loadSip()).SessionState.Established !== currentSession.state) {
    return false;
  }

  await currentSession.invite({
    sessionDescriptionHandlerOptions: {
      ...getSessionDescriptionOptions(),
      hold: held,
    },
  } as any);

  return true;
}

export async function sendSipDtmf(callId: string, digit: string) {
  if (!currentSession || currentSession.id !== callId) return false;

  const signal = String(digit).trim();
  if (!/^[0-9*#]$/.test(signal)) return false;

  await (currentSession as any).info({
    requestOptions: {
      body: {
        contentDisposition: "render",
        contentType: "application/dtmf-relay",
        content: `Signal=${signal}\r\nDuration=160`,
      },
    },
  });
  return true;
}

export async function transferSipCall(callId: string, targetNumber: string) {
  if (!currentSession || currentSession.id !== callId || !currentAgentSession) return false;

  const number = String(targetNumber).trim();
  const credentials = getExtensionCredentials(currentAgentSession);
  if (!number || !credentials) return false;

  const Sip = await loadSip();
  const target = Sip.UserAgent.makeURI(`sip:${number}@${credentials.domain}`);
  if (!target) return false;

  await (currentSession as any).refer(target);
  return true;
}
