import { NativeModules, Platform } from "react-native";

type OngoingCallModule = {
  start?: (caller: string, number: string, state: CallNotificationState) => void;
  stop?: () => void;
};

export type CallNotificationState = "connecting" | "connected";

const ongoingCallModule = NativeModules.TalkifyOngoingCall as OngoingCallModule | undefined;

export function startOngoingCallNotification(
  caller: string,
  number: string,
  state: CallNotificationState = "connected",
) {
  if (Platform.OS !== "android") return;
  if (!ongoingCallModule?.start) {
    console.warn("[ebma Ongoing Call] native module is unavailable; rebuild the Android app");
    return;
  }
  console.info(`[ebma Ongoing Call] state=${state} caller=${caller} number=${number}`);
  ongoingCallModule.start(caller, number, state);
}

export function stopOngoingCallNotification() {
  if (Platform.OS !== "android" || !ongoingCallModule?.stop) return;
  console.info("[ebma Ongoing Call] stopping");
  ongoingCallModule.stop();
}
