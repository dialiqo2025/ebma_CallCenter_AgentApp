import { NativeModules, PermissionsAndroid, Platform } from "react-native";

import type { VoipAudioRoute } from "../../types";

type AndroidAudioRouteModule = {
  getAvailableRoutes: () => Promise<string[]>;
  getCurrentRoute: () => Promise<string>;
  setAudioRoute: (route: string) => Promise<string>;
  setMicrophoneMuted: (muted: boolean) => Promise<boolean>;
  startProximityMonitoring: () => Promise<boolean>;
  stopProximityMonitoring: () => Promise<boolean>;
  startDefaultRinger: () => Promise<boolean>;
  stopDefaultRinger: () => Promise<boolean>;
};

const androidAudioRouteModule = NativeModules.TalkifyAudioRoute as AndroidAudioRouteModule | undefined;

function normalizeAudioRoute(route?: string | null): VoipAudioRoute {
  switch (String(route ?? "").trim().toLowerCase()) {
    case "speaker": return "speaker";
    case "bluetooth": return "bluetooth";
    case "headset": return "headset";
    default: return "earpiece";
  }
}

async function ensureBluetoothPermission() {
  if (Platform.OS !== "android" || Number(Platform.Version) < 31) return true;
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT);
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

export async function setMuted(_callId: string, muted: boolean) {
  if (Platform.OS === "android") {
    return Boolean(await androidAudioRouteModule?.setMicrophoneMuted?.(muted));
  }
  return false;
}

export async function setHeld(_callId: string, _held: boolean) {
  return false;
}

export async function toggleSpeaker(_callId: string, enabled: boolean) {
  if (Platform.OS === "android") {
    await androidAudioRouteModule?.setAudioRoute(enabled ? "speaker" : "earpiece");
    return true;
  }

  return false;
}

export async function getAvailableAudioRoutes(_callId: string): Promise<VoipAudioRoute[]> {
  if (Platform.OS === "android") {
    await ensureBluetoothPermission();
    const routes = (await androidAudioRouteModule?.getAvailableRoutes?.()) ?? ["earpiece", "speaker"];
    return Array.from(new Set(routes.map(normalizeAudioRoute)));
  }

  return ["earpiece", "speaker"];
}

export async function getCurrentAudioRoute(_callId: string): Promise<VoipAudioRoute> {
  if (Platform.OS === "android") {
    return normalizeAudioRoute(await androidAudioRouteModule?.getCurrentRoute?.());
  }

  return "earpiece";
}

export async function setPreferredAudioRoute(_callId: string, route: VoipAudioRoute): Promise<VoipAudioRoute> {
  if (Platform.OS === "android") {
    if (route === "bluetooth") await ensureBluetoothPermission();
    return normalizeAudioRoute(await androidAudioRouteModule?.setAudioRoute(route));
  }

  return route;
}

export async function startVoipProximityMonitoring() {
  if (Platform.OS === "android") return Boolean(await androidAudioRouteModule?.startProximityMonitoring?.());
  return false;
}

export async function stopVoipProximityMonitoring() {
  if (Platform.OS === "android") return Boolean(await androidAudioRouteModule?.stopProximityMonitoring?.());
  return false;
}

export async function startVoipRinger() {
  if (Platform.OS === "android") return Boolean(await androidAudioRouteModule?.startDefaultRinger?.());
  return false;
}

export async function stopVoipRinger() {
  if (Platform.OS === "android") return Boolean(await androidAudioRouteModule?.stopDefaultRinger?.());
  return false;
}
