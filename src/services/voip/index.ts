import { getIceServers, getSipDomain, getWssUrl } from "../../config/env";
import type { ActiveCall, AgentSession, VoipAudioRoute, VoipSupport } from "../../types";
import {
  getAvailableAudioRoutes,
  getCurrentAudioRoute,
  setPreferredAudioRoute,
  setHeld,
  setMuted,
  toggleSpeaker,
  startVoipProximityMonitoring,
  stopVoipProximityMonitoring,
  startVoipRinger,
  stopVoipRinger,
} from "./callkeep";
import { dismissIncomingCallNotifications, registerForIncomingCallNotifications } from "./notifications";
import {
  answerSipIncomingCall,
  endSipCall,
  getSipRuntimeStatus,
  getSipActiveCall,
  initializeSip,
  setSipHeld,
  sendSipDtmf,
  startSipOutboundCall,
  stopSip,
  transferSipCall,
} from "./sip";
import { ensureLocalAudioStream, setMicrophoneEnabled, stopLocalAudioStream } from "./webrtc";

type VoipCallbacks = {
  onIncomingCall?: (call: ActiveCall) => void;
  onAnswer?: (call: ActiveCall) => void;
  onMediaConnectionChange?: (state: "connecting" | "connected" | "reconnecting") => void;
  onEnd?: (call: ActiveCall) => void;
  onError?: (message: string) => void;
  onRegisteredChange?: (registered: boolean) => void;
};

let callbacks: VoipCallbacks = {};

export function getVoipSupport(): VoipSupport {
  return {
    nativeCalling: true,
    pushNotifications: true,
    devBuildRequired: true,
  };
}

export function getVoipRuntimeConfig() {
  return {
    wssUrl: getWssUrl(),
    sipDomain: getSipDomain(),
    iceServers: getIceServers(),
    sipStatus: getSipRuntimeStatus(),
  };
}

export function getVoipActiveCall() {
  return getSipActiveCall();
}

export async function initializeVoip(session: AgentSession, nextCallbacks?: VoipCallbacks) {
  callbacks = nextCallbacks ?? callbacks;
  await registerForIncomingCallNotifications();
  await ensureLocalAudioStream();
  await initializeSip(session, {
    onIncomingCall: async (call) => {
      await startVoipRinger();
      callbacks.onIncomingCall?.(call);
    },
    onCallAnswered: (call) => {
      callbacks.onAnswer?.(call);
    },
    onMediaConnectionChange: (state) => {
      callbacks.onMediaConnectionChange?.(state);
    },
    onCallEnded: (call) => {
      void stopVoipRinger();
      void stopVoipProximityMonitoring();
      void dismissIncomingCallNotifications();
      callbacks.onEnd?.(call);
    },
    onError: (message) => {
      callbacks.onError?.(message);
    },
    onRegisteredChange: (registered) => {
      callbacks.onRegisteredChange?.(registered);
    },
  });

}

export async function startVoipOutgoingCall(call: ActiveCall) {
  const sipCall = await startSipOutboundCall({
    number: call.number,
    name: call.name,
    leadManagementUuid: call.leadManagementUuid,
    customCallId: call.customCallId,
    customPhoneNumber: call.customPhoneNumber,
  });
  await ensureLocalAudioStream();
  await setMuted(sipCall.id, false);
  await setMicrophoneEnabled(true);
  await setPreferredAudioRoute(sipCall.id, "earpiece");
  await startVoipProximityMonitoring();
  return {
    ...call,
    id: sipCall.id,
  };
}

export async function showVoipIncomingCall(call: ActiveCall) {
  await startVoipRinger();
  return call;
}

export async function answerVoipCall(callId: string) {
  await stopVoipRinger();
  await setMuted(callId, false);
  await setMicrophoneEnabled(true);
  await setPreferredAudioRoute(callId, "earpiece");
  await startVoipProximityMonitoring();
  await dismissIncomingCallNotifications();
  try {
    await ensureLocalAudioStream();
    const answered = await answerSipIncomingCall(callId);
    if (!answered) {
      throw new Error("The incoming SIP call is no longer available. Please try again.");
    }
    return answered;
  } finally {
    await dismissIncomingCallNotifications();
  }
}

export async function endVoipCall(callId: string) {
  await stopVoipRinger();
  await stopVoipProximityMonitoring();
  await setMuted(callId, false);
  await setPreferredAudioRoute(callId, "earpiece");
  await dismissIncomingCallNotifications();
  try {
    await endSipCall(callId);
    await stopLocalAudioStream();
  } finally {
    await dismissIncomingCallNotifications();
  }
}

export async function setVoipMuted(callId: string, muted: boolean) {
  await setMuted(callId, muted);
  await setMicrophoneEnabled(!muted);
}

export async function setVoipHeld(callId: string, held: boolean) {
  await setHeld(callId, held);
  await setSipHeld(callId, held);
}

export async function setVoipSpeaker(callId: string, enabled: boolean) {
  await toggleSpeaker(callId, enabled);
}

export async function sendVoipDtmf(callId: string, digit: string) {
  return await sendSipDtmf(callId, digit);
}

export async function transferVoipCall(callId: string, targetNumber: string) {
  return await transferSipCall(callId, targetNumber);
}

export async function getVoipAvailableAudioRoutes(callId: string): Promise<VoipAudioRoute[]> {
  return await getAvailableAudioRoutes(callId);
}

export async function getVoipCurrentAudioRoute(callId: string): Promise<VoipAudioRoute> {
  return await getCurrentAudioRoute(callId);
}

export async function setVoipAudioRoute(callId: string, route: VoipAudioRoute): Promise<VoipAudioRoute> {
  if (route === "earpiece") {
    await startVoipProximityMonitoring();
  } else {
    await stopVoipProximityMonitoring();
  }
  return await setPreferredAudioRoute(callId, route);
}

export async function shutdownVoip() {
  await stopSip();
  await stopLocalAudioStream();
  callbacks.onRegisteredChange?.(false);
}
