import { useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { colors as c } from "../theme/colors";
import { LeadAction, LeadDetails, ls } from "../components/LeadDetails";
import {
  displayLeadNumber,
  leadName,
  type CampaignConfig,
  type Lead,
} from "../services/leads";
import type { AgentSession } from "../types";

const keys = [
  ["1", ""],
  ["2", "ABC"],
  ["3", "DEF"],
  ["4", "GHI"],
  ["5", "JKL"],
  ["6", "MNO"],
  ["7", "PQRS"],
  ["8", "TUV"],
  ["9", "WXYZ"],
  ["*", ""],
  ["0", "+"],
  ["#", ""],
];
export function DialerScreen(props: {
  session: AgentSession;
  campaign: CampaignConfig | null;
  configError: string;
  onRetryConfig: () => void;
  mode: "manual" | "lead";
  number: string;
  submitting?: boolean;
  onChangeNumber: (value: string) => void;
  onCall: () => void;
  lead: Lead | null;
  previewLoading?: boolean;
  previewError?: string;
  previewEmpty?: boolean;
  campaignRunning: boolean;
  onToggleCampaign: () => void;
  onNextLead: () => void;
  onSkipLead: () => void;
  onCallLead: (lead: Lead) => void;
  onLeads: () => void;
  disabled: boolean;
  inbound: boolean;
}) {
  const { height } = useWindowDimensions();
  const [details, setDetails] = useState(false);
  const manual = props.mode === "manual";
  const preview = props.campaign?.mode === "2" || !!props.lead;
  const manualCampaign = props.campaign?.mode === "0";
  const busy = props.submitting || props.disabled || !props.campaign;
  const unavailable = props.inbound;
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={s.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <Text accessibilityRole="header" style={{ color: c.text, fontSize: 24, fontWeight: "700" }}>
        {manual ? "Manual Dial" : "Lead Call"}
      </Text>
      {(!manual ? !props.lead : height >= 850) && (
        <LinearGradient
          colors={manual ? ["#302B81", "#5944BA"] : ["#064E49", "#087E6C"]}
          start={{ x: 0, y: 1 }}
          end={{ x: 1, y: 0 }}
          style={s.hero}
        >
          <View style={{ flex: 1, gap: 8 }}>
            <Text style={ls.title}>
              {manual ? "Make the connection" : "One lead at a time"}
            </Text>
            <Text style={{ color: "#D5D8EE", lineHeight: 21 }}>
              {manual
                ? "Enter a number and start a conversation."
                : preview
                  ? "Review your next lead before you call."
                  : "Resume your campaign to receive lead calls."}
            </Text>
          </View>
          <Ionicons
            name={manual ? "call-outline" : "people-outline"}
            size={46}
            color="#C1DCD9"
          />
        </LinearGradient>
      )}
      {!!props.configError && (
        <View style={ls.card}>
          <Text style={ls.body}>{props.configError}</Text>
          <LeadAction
            label="Retry campaign settings"
            onPress={props.onRetryConfig}
          />
        </View>
      )}
      {!props.campaign && !props.configError && (
        <ActivityIndicator color={c.brandB} />
      )}
      {manual ? (
        <>
          {props.campaign && unavailable && <Text style={ls.body}>Calling is unavailable for inbound-only campaigns.</Text>}
          <View style={s.numberBox}>
            <TextInput
              accessibilityLabel="Phone number to dial"
                showSoftInputOnFocus={false}
              value={props.number}
              onChangeText={(value) =>
                props.onChangeNumber(
                  value.replace(/[^\d+*#]/g, "").slice(0, 20),
                )
              }
              placeholder="Enter phone number"
              placeholderTextColor={c.faint}
              keyboardType="phone-pad"
              style={s.number}
            />
            <Pressable
              accessibilityLabel="Clear number"
              disabled={!!props.submitting}
              onPress={() => props.onChangeNumber("")}
              style={ls.icon}
            >
              <Ionicons name="close-circle" size={25} color={c.muted} />
            </Pressable>
          </View>
          <View style={s.keypad}>
            {keys.map(([key, sub]) => (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={key === "0" ? "0, hold for plus" : key}
                disabled={!!props.submitting}
                onPress={() =>
                  props.onChangeNumber((props.number + key).slice(0, 20))
                }
                onLongPress={
                  key === "0"
                    ? () =>
                        props.onChangeNumber(props.number ? props.number : "+")
                    : undefined
                }
                style={({ pressed }) => [
                  s.key,
                  pressed && { backgroundColor: c.surface2 },
                ]}
              >
                <Text style={s.keyText}>{key}</Text>
                <Text style={s.keySub}>{sub || " "}</Text>
              </Pressable>
            ))}
          </View>
          <View style={s.actions}>
            <Pressable
              accessibilityLabel="Open my leads"
              onPress={props.onLeads}
              style={s.sideAction}
            >
              <Ionicons name="people-outline" size={24} color={c.muted} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Call entered number"
              disabled={!!busy || unavailable || !props.number}
              onPress={props.onCall}
              style={[s.call, (!!busy || unavailable || !props.number) && { opacity: 0.4 }]}
            >
              {props.submitting ? (
                <ActivityIndicator color="white" />
              ) : (
                <Ionicons name="call" size={30} color="white" />
              )}
            </Pressable>
            <Pressable
              accessibilityLabel="Delete last digit, hold to clear"
              disabled={!!props.submitting}
              onPress={() => props.onChangeNumber(props.number.slice(0, -1))}
              onLongPress={() => props.onChangeNumber("")}
              style={s.sideAction}
            >
              <Ionicons name="backspace-outline" size={26} color={c.muted} />
            </Pressable>
          </View>
        </>
      ) : unavailable ? (

        <View style={ls.card}>
          <Text style={ls.heading}>Inbound campaign</Text>
          <Text style={ls.body}>
            This campaign receives incoming calls. Choose an outbound or blended
            campaign to dial leads or numbers.
          </Text>
        </View>

      ) : (
        <>
          {manualCampaign ? (
            <View style={ls.card}>
              <Text style={ls.heading}>Manual campaign</Text>
              <Text style={ls.body}>
                Choose a contact from My Leads to call, or enter a number in
                Manual Dial.
              </Text>
            </View>
          ) : preview ? (
            props.lead ? (
              <View style={ls.card}>
                <View style={s.top}>
                  <Text style={ls.label}>YOUR NEXT CONVERSATION</Text>
                  <Text style={{ color: c.success, fontSize: 12 }}>
                    Ready to call
                  </Text>
                </View>
                <Text style={ls.title}>{leadName(props.lead)}</Text>
                <Text style={ls.number}>
                  {displayLeadNumber(
                    props.lead,
                    props.campaign?.masked ?? true,
                  )}
                </Text>
                <Text style={{ color: c.success, fontSize: 13 }}>
                  {props.lead.disposition?.[0]?.name || props.lead.lead_status_name || props.lead.lead_status || "New lead"}
                </Text>
                <Text numberOfLines={2} style={ls.body}>
                  {[props.lead.city, props.lead.state || props.lead.province].filter(Boolean).join(", ") || props.lead.address || "Location not provided"}
                </Text>
                {[
                  ["Source", props.lead.source || props.lead.custom_fields?.source],
                  ["Interest", props.lead.interest || props.lead.custom_fields?.interest],
                  ["Budget", props.lead.budget ?? props.lead.custom_fields?.budget],
                  ["Assigned To", props.lead.assigned_agent_name || props.lead.assigned_to_name],
                ].filter(([, value]) => value !== undefined && value !== null && value !== "").map(([label, value]) => (
                  <View key={label} style={{ flexDirection: "row", gap: 12 }}>
                    <Text style={[ls.label, { width: 90 }]}>{label}</Text>
                    <Text numberOfLines={1} style={[ls.body, { flex: 1 }]}>{String(value)}</Text>
                  </View>
                ))}
                <View style={ls.row}>
                  <LeadAction
                    label="View details"
                    secondary
                    onPress={() => setDetails(true)}
                    disabled={!!busy}
                  />
                  <LeadAction
                    label="Skip lead"
                    secondary
                    onPress={props.onSkipLead}
                    disabled={!!busy}
                  />
                </View>
                <LeadAction
                  label={props.submitting ? "Connecting…" : "Call this lead"}
                  onPress={() => props.lead && props.onCallLead(props.lead)}
                  disabled={!!busy}
                />
              </View>
            ) : (
              <View style={ls.card}>
                <Ionicons name="people-outline" size={40} color={c.success} />
                <Text style={ls.heading}>Your next conversation</Text>
                <Text style={ls.body}>
                  {props.previewError || (props.previewEmpty
                    ? "No more leads are available in this campaign. You can check again later."
                    : "Your next lead loads here. Review its details, then call or skip it.")}
                </Text>
                <LeadAction
                  label={props.previewLoading ? "Getting lead…" : props.previewError ? "Retry loading lead" : props.previewEmpty ? "Check for leads" : "Get next lead"}
                  onPress={props.onNextLead}
                  disabled={!!busy}
                />
              </View>
            )
          ) : (
            <View
              style={[ls.card, { alignItems: "center", paddingVertical: 30 }]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={props.campaignRunning ? "Pause lead dialing" : "Play lead dialing"}
                disabled={!!busy}
                onPress={props.onToggleCampaign}
                style={[s.call, { backgroundColor: "#087E6C", opacity: busy ? 0.45 : 1 }]}
              >
                <Ionicons
                  name={props.campaignRunning ? "pause" : "play"}
                  size={32}
                  color="white"
                />
              </Pressable>
              <Text style={ls.heading}>
                {props.campaignRunning
                  ? "Campaign is running"
                  : "Campaign is paused"}
              </Text>
              <Text style={[ls.body, { textAlign: "center" }]}>
                {props.campaignRunning
                  ? "Waiting for the next campaign call. You can pause between calls."
                  : "Resume to start receiving calls from your campaign."}
              </Text>
              <LeadAction
                label={
                  props.submitting
                    ? "Updating…"
                    : props.campaignRunning
                      ? "Pause lead dialing"
                      : "Resume lead dialing"
                }
                disabled={!!busy}
                onPress={props.onToggleCampaign}
              />
            </View>
          )}
        </>
      )}
      {props.disabled && (
        <Text style={ls.body}>Set your status to Ready to start a call.</Text>
      )}
      {details && props.lead && props.campaign && (
        <LeadDetails
          session={props.session}
          lead={props.lead}
          campaign={props.campaign}
          onClose={() => setDetails(false)}
          onSaved={() => {}}
          onCall={props.onCallLead}
          callingDisabled={!!busy}
        />
      )}
    </ScrollView>
  );
}
const s = StyleSheet.create({
  content: { padding: 20, gap: 20, paddingBottom: 110 },
  top: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  tabs: {
    flexDirection: "row",
    padding: 4,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 18,
    backgroundColor: c.surface,
  },
  tab: {
    flex: 1,
    paddingVertical: 15,
    borderRadius: 14,
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    alignItems: "center",
  },
  hero: {
    padding: 22,
    borderRadius: 22,
    flexDirection: "row",
    gap: 16,
    alignItems: "center",
  },
  numberBox: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 18,
    backgroundColor: c.surface,
  },
  number: { flex: 1, color: c.text, fontSize: 24, padding: 16, minWidth: 0 },
  keypad: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-around",
    rowGap: 12,
  },
  key: {
    width: "29%",
    minHeight: 66,
    borderRadius: 32,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: c.surface,
  },
  keyText: { fontSize: 29, color: c.text, fontWeight: "500" },
  keySub: { color: c.muted, fontSize: 10, letterSpacing: 2 },
  actions: {
    flexDirection: "row",
    justifyContent: "space-evenly",
    alignItems: "center",
  },
  call: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: c.brandA,
    justifyContent: "center",
    alignItems: "center",
  },
  sideAction: {
    width: 58,
    height: 58,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 18,
    backgroundColor: c.surface,
  },
});
