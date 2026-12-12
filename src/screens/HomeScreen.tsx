import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, Text, View } from "react-native";

import { PulseAvatar } from "../components/PulseAvatar";
import { colors } from "../theme/colors";
import { styles } from "../theme/styles";
import type { AgentCampaign, AgentSession, DashboardSnapshot, BreakCode } from "../types";
import { stringifyMetric } from "../utils/format";

function firstValue(input: any, keys: string[]) {
  for (const key of keys) {
    const direct = input?.[key];
    if (direct !== undefined && direct !== null && direct !== "") {
      return direct;
    }

    const dataValue = input?.data?.[key];
    if (dataValue !== undefined && dataValue !== null && dataValue !== "") {
      return dataValue;
    }

    const messageValue = input?.message?.[key];
    if (messageValue !== undefined && messageValue !== null && messageValue !== "") {
      return messageValue;
    }
  }

  return undefined;
}

function formatStat(input: any, keys: string[]) {
  return stringifyMetric(firstValue(input, keys));
}

function getWaitingCount(input: any) {
  const callAgentWaiting = input?.agentCallData?.callAgentWaiting ?? input?.data?.agentCallData?.callAgentWaiting ?? input?.message?.agentCallData?.callAgentWaiting;
  if (callAgentWaiting) {
    const inbound = Number(callAgentWaiting.inboundCount);
    const outbound = Number(callAgentWaiting.outboundCount);
    const total = (Number.isFinite(inbound) ? inbound : 0) + (Number.isFinite(outbound) ? outbound : 0);
    return String(total);
  }

  return formatStat(input, ["waitingInbound", "inbound_count", "waiting", "count"]);
}

export function HomeScreen(props: {
  session: AgentSession;
  campaigns: AgentCampaign[];
  manualOnly: boolean;
  dashboard: DashboardSnapshot;
  breakCodes: BreakCode[];
  selectedBreakCode?: BreakCode | null;
  status: "ready" | "notready";
  showReasonPanel: boolean;
  statusUpdating: boolean;
  submitting: boolean;
  onOpenDial: () => void;
  onOpenLeadCall: () => void;
  onReady: () => void;
  onNotReadyTab: () => void;
  onNotReady: (breakCode: BreakCode) => void;
  onSimulateIncomingCall: () => void;
}) {
  const agent = props.session.user?.agent_detail ?? {};
  const fullName = agent.full_name ?? agent.name ?? agent.username ?? "Meera Nair";
  const initials = fullName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part: string) => part[0])
    .join("")
    .toUpperCase() || "MN";
  const campaign =
    props.campaigns.find((item) => item.value === props.session.campaignUuid)?.label ??
    props.session.campaignLabel ??
    agent.campaign_name ??
    "Inbound Support";

  const displayStatus = props.status === "ready" ? "Ready" : "Not Ready";
  const statusColor = props.status === "ready" ? colors.success : colors.danger;
  const callStatistics = props.dashboard.callStatistics;
  const stats: [string, string][] = [
    ["Total Calls", formatStat(callStatistics, ["totalCalls", "total_calls", "total"])],
    ["Waiting", getWaitingCount(props.dashboard.waitingCount)],
    ["Inbound", formatStat(callStatistics, ["inboundCalls", "inbound_calls", "inbound"])],
    ["Outbound", formatStat(callStatistics, ["outboundCalls", "outbound_calls", "outbound"])],
  ];

  return (
    <View style={styles.mockScreen}>
      <View style={styles.statusBlock}>
        <PulseAvatar initials={initials} size="home" status={props.status} />
        <Text style={[styles.readyText, { color: statusColor }]}>{displayStatus}</Text>
        <View style={styles.statusActions}>
          <Pressable style={[styles.statusPill, props.status === "ready" && styles.readyPill]} onPress={props.onReady} disabled={props.statusUpdating}>
            <Text style={styles.readyPillText}>Ready</Text>
          </Pressable>
          <Pressable style={[styles.statusPill, props.status === "notready" && styles.notReadyPill]} onPress={props.onNotReadyTab} disabled={props.statusUpdating}>
            <Text style={[styles.statusPillText, props.status === "notready" && styles.notReadyPillText]}>
              {props.status === "notready" && props.selectedBreakCode?.label ? props.selectedBreakCode.label : "Not Ready"}
            </Text>
          </Pressable>
        </View>
      </View>

      {props.showReasonPanel ? (
        <View style={styles.reasonContainer}>
          <Text style={styles.mockSectionLabel}>SELECT REASON</Text>
          {props.breakCodes.length === 0 ? (
            <Text style={styles.crmSyncText}>No break options are configured for this agent.</Text>
          ) : <View style={styles.reasonList}>
            {props.breakCodes.map((breakCode) => (
              <Pressable
                key={breakCode.value}
                style={[styles.reasonListItem, props.selectedBreakCode?.value === breakCode.value && styles.reasonButtonSelected]}
                onPress={() => props.onNotReady(breakCode)}
                disabled={props.statusUpdating && props.selectedBreakCode?.value === breakCode.value}
              >
                <View style={styles.reasonListIcon}>
                  <Ionicons name={breakCode.label.toLowerCase().includes("training") ? "book-outline" : breakCode.label.toLowerCase().includes("meeting") ? "people-outline" : breakCode.label.toLowerCase().includes("admin") ? "person-add-outline" : "cafe-outline"} size={20} color={colors.brandB} />
                </View>
                <View style={styles.reasonListContent}>
                  <Text style={[styles.reasonButtonText, props.selectedBreakCode?.value === breakCode.value && styles.reasonButtonTextSelected]}>
                    {breakCode.label}
                  </Text>
                  <Text style={styles.reasonListCaption}>Break status</Text>
                </View>
                <View style={styles.reasonListTiming}>
                  <Ionicons name="time-outline" size={15} color={colors.muted} />
                  <Text style={styles.reasonListTimingText}>{breakCode.duration || "No limit"}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.faint} />
              </Pressable>
            ))}
          </View>}
        </View>
      ) : null}

      <Text style={styles.mockSectionLabel}>QUEUE — {campaign.toUpperCase()}</Text>
      <View style={styles.queueGrid}>
        {stats.map(([label, value]) => (
          <View key={label} style={styles.queueCard}>
            <Text style={styles.queueValue}>{value}</Text>
            <Text style={styles.queueLabel}>{label}</Text>
          </View>
        ))}
      </View>

      <Pressable style={styles.simulateButton} onPress={props.onSimulateIncomingCall}>
        <LinearGradient colors={[colors.brandA, colors.brandB]} style={styles.simulateButtonGradient}>
          <Ionicons name="call-outline" size={18} color="#fff" />
          <Text style={styles.primaryButtonText}>Follow Up</Text>
        </LinearGradient>
      </Pressable>
      <View style={{ flexDirection: "row", gap: 12, marginTop: 14 }}>
        {([{ label: "Manual Dial", icon: "keypad-outline", onPress: props.onOpenDial }, { label: "Lead Dial", icon: "people-outline", onPress: props.onOpenLeadCall }] as const)
          .filter(action => !props.manualOnly || action.label === "Manual Dial")
          .map(action => (
          <Pressable key={action.label} accessibilityRole="button" accessibilityLabel={action.label} onPress={action.onPress} style={({ pressed }) => ({ flex: 1, minHeight: 68, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.surface2 : colors.surface, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 10 })}>
            <Ionicons name={action.icon} size={23} color={action.label === "Manual Dial" ? colors.brandB : colors.success} />
            <Text style={{ color: colors.text, fontSize: 16, fontWeight: "600" }}>{action.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
