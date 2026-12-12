import { useEffect, useMemo, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Modal, Pressable, Text, View } from "react-native";

import { colors } from "../theme/colors";
import { styles } from "../theme/styles";
import type { BreakCode } from "../types";

function parseDuration(value?: string) {
  const raw = String(value ?? "").trim();
  if (!raw) return 0;
  if (raw.includes(":")) {
    const parts = raw.split(":").map((part) => Number(part.trim()));
    if (parts.some((part) => !Number.isFinite(part))) return 0;
    if (parts.length === 3) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
    if (parts.length === 2) {
      return parts[0] * 3600 + parts[1] * 60;
    }
    return parts[0];
  }
  const numeric = Number(raw);
  if (!Number.isFinite(numeric)) return 0;
  return numeric <= 120 ? numeric * 60 : numeric;
}

function formatRemaining(totalSeconds: number) {
  const overtime = totalSeconds < 0;
  const safeSeconds = Math.abs(totalSeconds);
  const totalMinutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${overtime ? "-" : ""}${String(totalMinutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function BreakStatusModal(props: {
  visible: boolean;
  breakCode: BreakCode | null;
  loading?: boolean;
  onBackToWork: () => void;
}) {
  const totalDuration = useMemo(() => parseDuration(props.breakCode?.duration), [props.breakCode?.duration]);
  const [remaining, setRemaining] = useState(totalDuration);

  useEffect(() => {
    setRemaining(totalDuration);
    if (!props.visible || totalDuration <= 0) return;
    const endAt = Date.now() + totalDuration * 1000;
    const timer = setInterval(() => {
      setRemaining(Math.ceil((endAt - Date.now()) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [props.visible, totalDuration]);

  return (
    <Modal visible={props.visible} transparent animationType="fade" onRequestClose={() => undefined}>
      <View style={styles.breakModalBackdrop}>
        <View style={styles.breakModalCard}>
          <View style={styles.breakModalIcon}>
            <Ionicons name="cafe-outline" size={36} color={colors.brandB} />
          </View>
          <Text style={styles.breakModalTitle}>You are on break</Text>
          <Text style={styles.breakModalReason}>{props.breakCode?.label ?? "Break"}</Text>
          <Text style={[styles.breakModalTimer, remaining < 0 && styles.breakModalTimerOvertime]}>
            {totalDuration > 0 ? formatRemaining(remaining) : "No time limit"}
          </Text>
          <Text style={styles.breakModalHint}>Calls are paused until you return to work.</Text>
          <Pressable style={styles.breakModalButton} onPress={props.onBackToWork} disabled={props.loading}>
            {props.loading ? <ActivityIndicator color={colors.text} /> : <Text style={styles.breakModalButtonText}>Back to Work</Text>}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
