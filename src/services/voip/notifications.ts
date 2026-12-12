import * as Notifications from "expo-notifications";
import { AppState, Platform } from "react-native";
import Constants from "expo-constants";
import * as Application from "expo-application";

const isAppActive = () => AppState.currentState === "active";

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const type = getNotificationEventType(notification);
    const suppress = isAppActive() && ["incoming_call", "sip_registration_lost"].includes(type);
    return {
      shouldShowBanner: !suppress,
      shouldShowList: !suppress,
      shouldPlaySound: !suppress,
      shouldSetBadge: false,
    };
  },
});

// Use a versioned channel ID because Android does not allow an existing
// channel's sound behavior to be changed after the channel is created.
export const CALL_NOTIFICATION_CHANNEL_ID = "ebma-calls-v2";
export const CALL_NOTIFICATION_CATEGORY_ID = "ebma_call_actions";
export const ACCEPT_CALL_ACTION_ID = "accept-call";
export const DECLINE_CALL_ACTION_ID = "decline-call";

const activeIncomingNotificationIds = new Set<string>();

function getStableDeviceId() {
  if (Platform.OS === "android") {
    try {
      const androidId = String(Application.getAndroidId() ?? "").trim();
      if (androidId) {
        return androidId;
      }
    } catch {
    }
  }

  return String(Constants.deviceId ?? "").trim();
}

export function trackIncomingCallNotification(notification: Notifications.Notification) {
  const identifier = String(notification.request.identifier ?? "").trim();
  if (identifier) {
    activeIncomingNotificationIds.add(identifier);
  }
}

export async function dismissIncomingCallNotifications(notificationId?: string, clearResponse = true) {
  const identifiers = new Set(Array.from(activeIncomingNotificationIds));
  activeIncomingNotificationIds.clear();

  if (notificationId) {
    identifiers.add(notificationId);
  }

  try {
    const presentedNotifications = await Notifications.getPresentedNotificationsAsync();
    presentedNotifications.forEach((notification) => {
      const notificationType = getNotificationEventType(notification);
      if (notificationType === "incoming_call" || notificationType === "sip_registration_lost") {
        const identifier = String(notification.request.identifier ?? "").trim();
        if (identifier) {
          identifiers.add(identifier);
        }
      }
    });
  } catch {
  }

  await Promise.allSettled(
    Array.from(identifiers).flatMap((identifier) => [
      Notifications.dismissNotificationAsync(identifier),
      Notifications.cancelScheduledNotificationAsync(identifier),
    ]),
  );

  try {
    if (clearResponse) Notifications.clearLastNotificationResponse();
  } catch {
  }
}

export async function dismissSipRegistrationLostNotifications(notificationId?: string) {
  const identifiers = new Set<string>();
  if (notificationId) {
    identifiers.add(notificationId);
  }

  try {
    const presentedNotifications = await Notifications.getPresentedNotificationsAsync();
    presentedNotifications.forEach((notification) => {
      if (getNotificationEventType(notification) !== "sip_registration_lost") return;

      const identifier = String(notification.request.identifier ?? "").trim();
      if (identifier) {
        identifiers.add(identifier);
      }
    });
  } catch {
  }

  await Promise.allSettled(
    Array.from(identifiers).flatMap((identifier) => [
      Notifications.dismissNotificationAsync(identifier),
      Notifications.cancelScheduledNotificationAsync(identifier),
    ]),
  );

  try {
    Notifications.clearLastNotificationResponse();
  } catch {
  }
}

export async function registerForIncomingCallNotifications() {
  if (Platform.OS === "web") {
    return null;
  }

  // Android 13 does not show the notification permission prompt until a
  // channel exists. Expo also requires this ordering before obtaining a token.
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CALL_NOTIFICATION_CHANNEL_ID, {
      name: "ebma calls",
      importance: Notifications.AndroidImportance.MAX,
      enableVibrate: true,
      vibrationPattern: [0, 250, 250, 250],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  }

  try {
    await Notifications.setNotificationCategoryAsync(CALL_NOTIFICATION_CATEGORY_ID, [
      {
        identifier: DECLINE_CALL_ACTION_ID,
        buttonTitle: "Decline",
        options: { isDestructive: true, opensAppToForeground: true },
      },
      {
        identifier: ACCEPT_CALL_ACTION_ID,
        buttonTitle: "Accept",
        options: { opensAppToForeground: true },
      },
    ]);
  } catch (error) {
    console.warn("[ebma Push] notification actions could not be registered", error);
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  console.info(`[ebma Push] permission before request: ${existingStatus}`);
  let finalStatus = existingStatus;

  if (existingStatus !== "granted") {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== "granted") {
    console.warn(`[ebma Push] notification permission denied: ${finalStatus}`);
    return null;
  }

  console.info(`[ebma Push] notification permission granted on ${Platform.OS}`);

  return finalStatus;
}

export async function showIncomingCallNotification(call: {
  id: string;
  name?: string;
  number?: string;
}) {
  if (Platform.OS === "web" || isAppActive()) return null;
  const permission = await registerForIncomingCallNotifications();
  if (permission !== "granted" || isAppActive()) return null;

  const callerName = String(call.name || call.number || "Incoming caller").trim();
  const identifier = await Notifications.scheduleNotificationAsync({
    identifier: `ebma-incoming-${call.id}`,
    content: {
      title: "ebma · Incoming Call",
      body: `${callerName} is calling you. Tap to answer or reject.`,
      data: {
        type: "incoming_call",
        caller_id: String(call.number || ""),
        caller_name: callerName,
        call_uuid: String(call.id || ""),
      },
      categoryIdentifier: CALL_NOTIFICATION_CATEGORY_ID,
      sound: true,
      color: "#5B4FE9",
      priority: Notifications.AndroidNotificationPriority.MAX,
      autoDismiss: true,
      sticky: false,
    },
    trigger: Platform.OS === "android" ? { channelId: CALL_NOTIFICATION_CHANNEL_ID } : null,
  });
  activeIncomingNotificationIds.add(identifier);
  return identifier;
}

export async function showSipRegistrationLostNotification() {
  if (Platform.OS === "web" || isAppActive()) return null;
  const permission = await registerForIncomingCallNotifications();
  if (permission !== "granted" || isAppActive()) return null;

  return Notifications.scheduleNotificationAsync({
    content: {
      title: "ebma · Calling connection lost",
      body: "Your calling connection is offline. Tap to reconnect.",
      data: {
        type: "sip_registration_lost",
      },
      sound: true,
      color: "#F1466B",
      priority: Notifications.AndroidNotificationPriority.HIGH,
      autoDismiss: true,
      sticky: false,
    },
    trigger: Platform.OS === "android" ? { channelId: CALL_NOTIFICATION_CHANNEL_ID } : null,
  });
}

export function readIncomingCallNotification(notification: Notifications.Notification) {
  const data = getNotificationData(notification);
  if (getNotificationEventType(notification) !== "incoming_call") {
    return null;
  }

  const callerId = String(data?.caller_id ?? "").trim();
  const callerName = String(
    data?.caller_name ?? notification.request.content.body?.replace(/\s+is calling\s*$/i, "") ?? callerId,
  ).trim();
  const callId = String(data.call_uuid ?? "").trim() || callerId || `push-${Date.now()}`;

  if (!callId || (!callerId && !callerName)) {
    return null;
  }

  return {
    id: callId,
    number: callerId || callerName,
    name: callerName || callerId,
  };
}

export function readSipRegistrationLostNotification(notification: Notifications.Notification) {
  return getNotificationEventType(notification) === "sip_registration_lost";
}

function readRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value !== "string" || !value.trim()) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function getNotificationData(notification: Notifications.Notification) {
  const root = readRecord(notification.request.content.data);
  const nested = { ...readRecord(root.body), ...readRecord(root.payload), ...readRecord(root.data) };
  return { ...nested, ...root };
}

export function getNotificationEventType(notification: Notifications.Notification) {
  const data = getNotificationData(notification);
  const explicitType = String(data.type ?? data.event ?? "").trim().toLowerCase().replace(/[ -]+/g, "_");
  if (["incoming_call", "sip_registration_lost"].includes(explicitType)) return explicitType;
  if (data.caller_id || data.caller_name || data.call_uuid) return "incoming_call";
  return "";
}

export async function getNativePushRegistration() {
  const permission = await registerForIncomingCallNotifications();
  const deviceId = getStableDeviceId();
  console.info(`[ebma Push] registration permission=${permission} deviceId=${deviceId ? "present" : "missing"}`);

  if (permission !== "granted") {
    console.warn("[ebma Push] no native token because permission was not granted");
    return deviceId
      ? { token: "", platform: Platform.OS, deviceId }
      : null;
  }

  try {
    const devicePushToken = await Notifications.getDevicePushTokenAsync();
    const token = String(devicePushToken.data ?? "").trim();
    console.info(`[ebma Push] native token received: ${token ? "present" : "missing"}`);
    if (!token) {
      return null;
    }

    return {
      token,
      platform: Platform.OS,
      deviceId: deviceId || token,
    };
  } catch {
    console.error("[ebma Push] failed to read native device token");
    return null;
  }
}
