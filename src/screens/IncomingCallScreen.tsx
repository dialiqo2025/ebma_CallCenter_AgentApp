import type { ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import { Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";

import { PulseAvatar } from "../components/PulseAvatar";
import { colors } from "../theme/colors";
import { styles } from "../theme/styles";

export function usesCompactIncomingLayout(width: number, height: number) {
  return width < 360 || height < 700;
}

export function IncomingCallScreen(props: {
  leadPanel?: ReactNode;
  agentInitials: string;
  callerName?: string;
  callerNumber?: string;
  queueName?: string;
  priority?: string;
  onAccept: () => void;
  onReject: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const compactLayout = usesCompactIncomingLayout(width, height);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={[styles.incomingScreen, compactLayout && styles.incomingScreenCompact]}
      contentInsetAdjustmentBehavior="automatic"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.incomingTopBlock}>
        <Text numberOfLines={2} style={styles.incomingEyebrow}>INCOMING CALL · {props.queueName ?? "Incoming"}</Text>
        {props.priority ? <View style={styles.priorityChip}>
          <Text style={styles.priorityText}>● {props.priority} Priority</Text>
        </View> : null}
      </View>

      <View style={styles.incomingCallerBlock}>
        <PulseAvatar initials={props.agentInitials} size="incoming" />
        <Text numberOfLines={2} style={[styles.incomingName, compactLayout && styles.incomingNameCompact]}>{props.callerName ?? "Unknown caller"}</Text>
        <Text numberOfLines={1} style={styles.incomingNumber}>{props.callerNumber ?? "Private number"}</Text>
      </View>

      <View style={styles.incomingLeadPanel}>{props.leadPanel}</View>
    </ScrollView>
      <View style={[styles.incomingActions, compactLayout && styles.incomingActionsCompact]}>
        <View style={styles.incomingActionBlock}>
          <Pressable accessibilityRole="button" accessibilityLabel="Decline call" style={[styles.incomingRoundButton, compactLayout && styles.incomingRoundButtonCompact, styles.declineButton]} onPress={props.onReject}>
            <Ionicons name="call" size={26} color="#fff" style={styles.hangupIcon} />
          </Pressable>
          <Text style={styles.incomingActionLabel}>Decline</Text>
        </View>
        <View style={styles.incomingActionBlock}>
          <Pressable accessibilityRole="button" accessibilityLabel="Answer call" style={[styles.incomingRoundButton, compactLayout && styles.incomingRoundButtonCompact, styles.acceptButton]} onPress={props.onAccept}>
            <Ionicons name="call" size={26} color="#fff" />
          </Pressable>
          <Text style={styles.incomingActionLabel}>Accept</Text>
        </View>
      </View>
    </View>
  );
}
