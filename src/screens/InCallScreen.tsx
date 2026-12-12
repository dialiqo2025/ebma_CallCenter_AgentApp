import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from "react-native";

import { PulseAvatar } from "../components/PulseAvatar";
import { useCallTimer } from "../hooks/useCallTimer";
import { colors } from "../theme/colors";
import { styles } from "../theme/styles";
import type { VoipAudioRoute } from "../types";

const keypadKeys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];

export function InCallScreen(props: {
  leadPanel?: ReactNode;
  agentInitials: string;
  callerName?: string;
  callerNumber?: string;
  mediaConnectionState?: "connecting" | "connected" | "reconnecting";
  initialMuted?: boolean;
  initialHeld?: boolean;
  selectedAudioRoute?: VoipAudioRoute;
  availableAudioRoutes?: VoipAudioRoute[];
  onToggleMute?: (muted: boolean) => void;
  onToggleHold?: (held: boolean) => void;
  onSelectAudioRoute?: (route: VoipAudioRoute) => void;
  onSendDtmf?: (digit: string) => void;
  onTransfer?: (targetNumber: string) => Promise<void>;
  loadTransferExtensions?: () => Promise<Array<{ number: string; name: string }>>;
  onEnd: (durationSeconds: number) => void;
}) {
  const timer = useCallTimer(true);
  const { width } = useWindowDimensions();
  const compactLayout = width < 360;
  const [muted, setMuted] = useState(Boolean(props.initialMuted));
  const [held, setHeld] = useState(Boolean(props.initialHeld));
  const [keypad, setKeypad] = useState(false);
  const [transferMenu, setTransferMenu] = useState(false);
  const [audioMenu, setAudioMenu] = useState(false);
  const [transferNumber, setTransferNumber] = useState("");
  const [selectedAudioRoute, setSelectedAudioRoute] = useState<VoipAudioRoute>(props.selectedAudioRoute ?? "earpiece");
  const availableAudioRoutes = props.availableAudioRoutes ?? ["earpiece", "speaker"];
  const audioRouteLabels: Record<VoipAudioRoute, string> = {
    earpiece: "Earpiece",
    speaker: "Speaker",
    bluetooth: "Bluetooth",
    headset: "Headset",
  };

  useEffect(() => {
    setSelectedAudioRoute(props.selectedAudioRoute ?? "earpiece");
  }, [props.selectedAudioRoute]);

  const [transferMode, setTransferMode] = useState<"agents" | "external">("agents");
  const [extensions, setExtensions] = useState<Array<{ number: string; name: string }>>([]);
  const [transferLoading, setTransferLoading] = useState(false);
  const [transferError, setTransferError] = useState("");
  const [transferRevision, setTransferRevision] = useState(0);
  const [transferBusy, setTransferBusy] = useState(false);
  const transferLock = useRef(false);
  useEffect(() => {
    if (!transferMenu || transferMode !== "agents") return;
    let live = true;
    setTransferLoading(true); setTransferError("");
    props.loadTransferExtensions?.().then(items => { if (live) setExtensions(items); })
      .catch(error => { if (live) setTransferError(error.message || "Unable to load extensions"); })
      .finally(() => { if (live) setTransferLoading(false); });
    return () => { live = false; };
  }, [transferMenu, transferMode, transferRevision]);
  const transfer = async (target: string) => {
    if (!props.onTransfer || transferLock.current) return;
    if (!/^\+?\d{2,15}$/.test(target)) { Alert.alert("Transfer", "Enter a valid extension or phone number."); return; }
    transferLock.current = true; setTransferBusy(true);
    try { await props.onTransfer(target); setTransferMenu(false); setTransferNumber(""); }
    catch (error: any) { Alert.alert("Transfer failed", error.message || "Unable to transfer call"); }
    finally { transferLock.current = false; setTransferBusy(false); }
  };

  const controls = [
    {
      label: "Mute",
      active: muted,
      icon: muted ? "mic-off-outline" : "mic-outline",
      onPress: () => {
        const next = !muted;
        setMuted(next);
        props.onToggleMute?.(next);
      },
    },
    {
      label: "Hold",
      active: held,
      icon: held ? "play-outline" : "pause-outline",
      onPress: () => {
        const next = !held;
        setHeld(next);
        props.onToggleHold?.(next);
      },
    },
    {
      label: "Keypad",
      active: keypad,
      icon: "keypad-outline",
      onPress: () => {
        setKeypad((value) => !value);
        setTransferMenu(false);
      },
    },
    {
      label: "Transfer",
      active: transferMenu,
      icon: "people-outline",
      onPress: () => {
        setTransferMenu((value) => !value);
        setKeypad(false);
      },
    },
    {
      label: "Audio",
      active: audioMenu || selectedAudioRoute !== "earpiece",
      icon: "volume-medium-outline",
      onPress: () => setAudioMenu((value) => !value),
    },
  ] as const;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
    <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.callScreen, compactLayout && styles.callScreenCompact, { flex: undefined, flexGrow: 1, gap: 16 }]}>
      {audioMenu ? <Pressable style={styles.audioMenuBackdrop} onPress={() => setAudioMenu(false)} /> : null}
      <View style={styles.callTop}>
        <Text style={[styles.callStatusText, held && styles.callStatusHold, props.mediaConnectionState !== "connected" && styles.callStatusConnecting]}>
          {held ? "ON HOLD" : props.mediaConnectionState === "reconnecting" ? "RECONNECTING…" : props.mediaConnectionState === "connecting" ? "CONNECTING…" : "Connected"}
        </Text>
        <Text style={styles.callTimer}>{timer.label}</Text>
      </View>

      <View style={styles.callCallerBlock}>
        <PulseAvatar initials={props.agentInitials} size="active" />
        <Text style={styles.activeCallName}>{props.callerName ?? "Unknown caller"}</Text>
        <Text style={styles.activeCallNumber}>{props.callerNumber ?? "Private number"}</Text>
      </View>

      {props.leadPanel}
      {keypad ? (
        <View style={styles.inCallKeypad}>
          {keypadKeys.map((key) => (
            <Pressable key={key} style={styles.inCallKey} onPress={() => props.onSendDtmf?.(key)}>
              <Text style={styles.inCallKeyText}>{key}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {transferMenu ? (
        <View style={styles.transferCard}>
          <Text style={styles.mockSectionLabel}>TRANSFER CALL</Text>
          <View style={styles.transferModeRow}>
            {([['agents', 'Agents / extensions'], ['external', 'External number']] as const).map(([value, label]) => <Pressable key={value} disabled={transferBusy} onPress={() => { setTransferMode(value); setTransferNumber(""); }} style={[styles.transferModeChip, transferMode === value && styles.transferModeSelected]}><Text style={styles.filterChipText}>{label}</Text></Pressable>)}
          </View>
          <TextInput value={transferNumber} editable={!transferBusy} onChangeText={setTransferNumber} placeholder={transferMode === "agents" ? "Search name or extension" : "Enter phone number"} placeholderTextColor={colors.faint} keyboardType={transferMode === "external" ? "phone-pad" : "default"} style={styles.transferInput} />
          {transferMode === "agents" ? transferLoading ? <ActivityIndicator color={colors.brandB} /> : transferError ? <Pressable onPress={() => setTransferRevision(v => v + 1)}><Text style={{ color: colors.text }}>{transferError} · Retry</Text></Pressable> : <View style={{ gap: 10 }}>
            {extensions.filter(item => `${item.name} ${item.number}`.toLowerCase().includes(transferNumber.toLowerCase())).map(item => <Pressable key={item.number} disabled={transferBusy} accessibilityLabel={`Transfer to ${item.name}`} onPress={() => Alert.alert("Transfer call?", `Transfer this call to ${item.name} (${item.number})?`, [{ text: "Cancel", style: "cancel" }, { text: "Transfer", onPress: () => void transfer(item.number) }])} style={styles.transferModeChip}><Text style={{ color: colors.text }}>{item.name} · {item.number}</Text></Pressable>)}
            {!extensions.length ? <Text style={{ color: colors.muted }}>No extensions available.</Text> : null}
          </View> : <Pressable disabled={transferBusy || !transferNumber.trim()} onPress={() => Alert.alert("Transfer call?", `Transfer this call to ${transferNumber.trim()}?`, [{ text: "Cancel", style: "cancel" }, { text: "Transfer", onPress: () => void transfer(transferNumber.trim()) }])} style={[styles.transferModeChip, styles.transferModeSelected]}><Text style={styles.filterChipTextSelected}>{transferBusy ? "Transferring…" : "Transfer"}</Text></Pressable>}
        </View>
      ) : null}

      <View style={styles.callControlsGrid}>
        {controls.map((control) => (
          <View
            key={control.label}
            style={[
              styles.callControlBlock,
              control.label === "Audio" && audioMenu ? styles.audioMenuAnchor : null,
            ]}
          >
            <Pressable style={[styles.callControlButton, compactLayout && styles.callControlButtonCompact, control.active && styles.callControlActive]} onPress={control.onPress}>
              <Ionicons name={control.icon} size={21} color={colors.text} />
            </Pressable>
            <Text style={styles.callControlLabel}>{control.label === "Audio" ? `Audio · ${audioRouteLabels[selectedAudioRoute]}` : control.label}</Text>
            {control.label === "Audio" && audioMenu ? (
              <View style={styles.audioMenu}>
                {([
                  ["earpiece", "call-outline"],
                  ["speaker", "volume-high-outline"],
                  ["bluetooth", "bluetooth-outline"],
                  ["headset", "headset-outline"],
                ] as Array<[VoipAudioRoute, keyof typeof Ionicons.glyphMap]>).map(([route, icon]) => (
                  <Pressable
                    key={route}
                    style={styles.audioMenuRow}
                    disabled={!availableAudioRoutes.includes(route)}
                    onPress={() => {
                      if (!availableAudioRoutes.includes(route)) return;
                      setSelectedAudioRoute(route);
                      props.onSelectAudioRoute?.(route);
                      setAudioMenu(false);
                    }}
                  >
                    <Ionicons name={icon} size={14} color={availableAudioRoutes.includes(route) ? colors.text : colors.muted} />
                    <Text style={styles.audioMenuText}>
                      {audioRouteLabels[route]}{selectedAudioRoute === route ? " (Selected)" : !availableAudioRoutes.includes(route) ? " (Unavailable)" : ""}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        ))}
      </View>

    </ScrollView>
      <View style={{ paddingHorizontal: "7%", paddingVertical: 12 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="End call" style={styles.endCallButton} onPress={() => props.onEnd(timer.seconds)}>
        <Ionicons name="call" size={21} color="#fff" style={styles.hangupIcon} />
        <Text style={styles.endCallText}>End Call</Text>
      </Pressable>
      </View>
    </View>
  );
}
