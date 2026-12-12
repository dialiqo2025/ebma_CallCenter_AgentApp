import { PermissionsAndroid, Platform } from "react-native";

type WebRTCModule = typeof import("react-native-webrtc");

let webrtcModule: WebRTCModule | null = null;
let localAudioStream: import("react-native-webrtc").MediaStream | null = null;

async function loadWebRtc() {
  if (Platform.OS === "web") {
    return null;
  }

  if (webrtcModule) {
    return webrtcModule;
  }

  try {
    const loaded = await import("react-native-webrtc");
    loaded.registerGlobals();
    webrtcModule = loaded;
    return webrtcModule;
  } catch {
    return null;
  }
}

export async function ensureLocalAudioStream() {
  const WebRTC = await loadWebRtc();
  if (!WebRTC) {
    return null;
  }

  if (Platform.OS === "android") {
    const permission = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
      title: "Microphone permission",
      message: "ebma needs microphone access to connect calls.",
      buttonPositive: "Allow",
      buttonNegative: "Deny",
    });
    if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
      throw new Error("Microphone permission is required to connect the call.");
    }
  }

  if (localAudioStream) {
    return localAudioStream;
  }

  localAudioStream = await WebRTC.mediaDevices.getUserMedia({
    audio: true,
    video: false,
  });

  return localAudioStream;
}

export async function setMicrophoneEnabled(enabled: boolean) {
  const stream = await ensureLocalAudioStream();
  stream?.getAudioTracks().forEach((track) => {
    track.enabled = enabled;
  });
}

export async function stopLocalAudioStream() {
  localAudioStream?.getTracks().forEach((track) => track.stop());
  localAudioStream = null;
}
