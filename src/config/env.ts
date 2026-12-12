import Constants from "expo-constants";
import { Platform } from "react-native";

const expoExtra = Constants.expoConfig?.extra ?? {};
const backendPort = "5000";
const placeholderHost = "YOUR_BACKEND_HOST";

function cleanUrl(value: string) {
  return value.replace(/\/+$/, "");
}

function stripProtocol(value: string) {
  return value.replace(/^[a-z]+:\/\//i, "").replace(/\/+$/, "");
}

function pointsAtLocalhost(value: string) {
  return value.includes("localhost") || value.includes("127.0.0.1");
}

function getDevServerHost() {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    return window.location.hostname;
  }

  const constants = Constants as any;
  const hostUri =
    Constants.expoConfig?.hostUri ??
    constants.manifest?.debuggerHost ??
    constants.manifest2?.extra?.expoGo?.debuggerHost;

  return typeof hostUri === "string" ? hostUri.split(":")[0] : "";
}

function getLocalBackendUrl() {
  const devServerHost = getDevServerHost();

  if (!devServerHost || devServerHost === "localhost" || devServerHost === "127.0.0.1") {
    return Platform.OS === "android" ? `http://10.0.2.2:${backendPort}` : `http://localhost:${backendPort}`;
  }

  return `http://${devServerHost}:${backendPort}`;
}

export function getBaseUrl() {
  const configuredBaseUrl = String(expoExtra.baseUrl ?? "");

  if (configuredBaseUrl && !configuredBaseUrl.includes(placeholderHost)) {
    if (Platform.OS !== "web" && pointsAtLocalhost(configuredBaseUrl)) {
      return getLocalBackendUrl();
    }

    return cleanUrl(configuredBaseUrl);
  }

  return getLocalBackendUrl();
}

export function getSocketUrl() {
  const configuredSocketUrl = String(expoExtra.socketUrl ?? "");

  if (configuredSocketUrl && !configuredSocketUrl.includes(placeholderHost)) {
    if (Platform.OS !== "web" && pointsAtLocalhost(configuredSocketUrl)) {
      return getLocalBackendUrl();
    }

    return cleanUrl(configuredSocketUrl);
  }

  return getBaseUrl();
}

export function getDefaultTenantDomain() {
  const configuredTenantDomain = stripProtocol(String(expoExtra.tenantDomain ?? ""));

  if (configuredTenantDomain) {
    return configuredTenantDomain.toLowerCase();
  }

  const devServerHost = getDevServerHost();

  if (devServerHost.includes("-")) {
    return devServerHost.split("-")[1].toLowerCase();
  }

  return devServerHost.toLowerCase();
}

export function getWssUrl() {
  const raw = String(expoExtra.wssUrl ?? "");

  if (!raw) {
    return "";
  }

  if (/^wss?:\/\//i.test(raw)) {
    return cleanUrl(raw);
  }

  return `wss://${stripProtocol(raw)}`;
}

export function getSipDomain() {
  return stripProtocol(String(expoExtra.sipDomain ?? "")).toLowerCase();
}

export function getIceServers() {
  const stunUrls = Array.isArray(expoExtra.stunUrls) ? expoExtra.stunUrls : [];
  const turnUrl = String(expoExtra.turnUrl ?? "");
  const turnUsername = String(expoExtra.turnUsername ?? "");
  const turnCredential = String(expoExtra.turnCredential ?? "");

  const servers: Array<Record<string, unknown>> = [];

  if (stunUrls.length > 0) {
    servers.push({ urls: stunUrls });
  }

  if (turnUrl) {
    servers.push({
      urls: [turnUrl],
      username: turnUsername,
      credential: turnCredential,
    });
  }

  return servers;
}
