import React, { useMemo, useState } from "react";
import { StatusBar } from "expo-status-bar";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

const colors = {
  bg: "#0B1020",
  panel: "#121A2B",
  panelSoft: "#182338",
  panelStrong: "#1C2940",
  border: "#24324A",
  primary: "#8B5CF6",
  primarySoft: "#A78BFA",
  success: "#10B981",
  danger: "#EF4444",
  warning: "#F59E0B",
  text: "#F8FAFC",
  muted: "#94A3B8",
  faint: "#64748B",
  white: "#FFFFFF",
};

const defaultForm = {
  username: "",
  password: "",
  companyCode: "",
  rememberMe: true,
};

const mockCampaigns = [
  { label: "Sales Campaign", value: "sales-campaign" },
  { label: "Support Queue", value: "support-queue" },
  { label: "Renewals Desk", value: "renewals-desk" },
];

const mockBreakCodes = [
  { label: "Break", value: "break" },
  { label: "Meeting", value: "meeting" },
  { label: "Training", value: "training" },
  { label: "Admin Work", value: "admin-work" },
];

const mockHistory = [
  { id: "1", name: "Rohan Kapoor", number: "+91 98200 44117", time: "10:32 AM", duration: "06:14", dir: "inbound", disposition: "Connected" },
  { id: "2", name: "Priya Shah", number: "+91 98765 00011", time: "09:10 AM", duration: "03:41", dir: "outbound", disposition: "Follow-up" },
  { id: "3", name: "Amit Joshi", number: "+91 90123 45678", time: "Yesterday", duration: "00:52", dir: "inbound", disposition: "Missed" },
];

function Field({ label, secureTextEntry, value, onChangeText, placeholder }) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.faint}
        secureTextEntry={secureTextEntry}
        style={styles.input}
      />
    </View>
  );
}

function Card({ title, value, accent }) {
  return (
    <View style={styles.metricCard}>
      <Text style={styles.metricTitle}>{title}</Text>
      <Text style={[styles.metricValue, accent ? { color: accent } : null]}>{value}</Text>
    </View>
  );
}

function SectionTitle({ title, subtitle }) {
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
    </View>
  );
}

function ActionButton({ label, onPress, type = "primary", disabled }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.button,
        type === "primary" && styles.buttonPrimary,
        type === "secondary" && styles.buttonSecondary,
        type === "danger" && styles.buttonDanger,
        disabled && styles.buttonDisabled,
      ]}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

function BottomTabs({ selected, onChange }) {
  const tabs = [
    { key: "home", label: "Home" },
    { key: "dialer", label: "Dialer" },
    { key: "history", label: "History" },
  ];

  return (
    <View style={styles.tabBar}>
      {tabs.map((tab) => (
        <Pressable key={tab.key} style={styles.tabItem} onPress={() => onChange(tab.key)}>
          <Text style={[styles.tabText, selected === tab.key && styles.tabTextActive]}>{tab.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export default function TalkifyAgentMobileUIScreen() {
  const [booting, setBooting] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const [form, setForm] = useState(defaultForm);
  const [campaigns, setCampaigns] = useState([]);
  const [selectedCampaign, setSelectedCampaign] = useState("");
  const [selectedTab, setSelectedTab] = useState("home");
  const [status, setStatus] = useState("ready");
  const [selectedBreakCode, setSelectedBreakCode] = useState(null);
  const [callPhase, setCallPhase] = useState("idle");
  const [dialNumber, setDialNumber] = useState("");
  const [currentCall, setCurrentCall] = useState(null);
  const [callHistory, setCallHistory] = useState(mockHistory);
  const [muted, setMuted] = useState(false);
  const [held, setHeld] = useState(false);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const dashboard = useMemo(
    () => ({
      waitingCount: 3,
      inboundToday: 28,
      outboundToday: 17,
      avgHandleTime: "05:42",
    }),
    [],
  );

  const agentInitials = useMemo(() => {
    const fullName = form.username || "Talkify Agent";
    return fullName
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase();
  }, [form.username]);

  const login = () => {
    setSubmitting(true);
    setTimeout(() => {
      setCampaigns(mockCampaigns);
      setSelectedCampaign(mockCampaigns[0].value);
      setLoggedIn(true);
      setSubmitting(false);
    }, 500);
  };

  const loadCampaigns = () => {
    setCampaigns(mockCampaigns);
    if (!selectedCampaign) {
      setSelectedCampaign(mockCampaigns[0].value);
    }
  };

  const logout = () => {
    setLoggedIn(false);
    setSelectedTab("home");
    setCallPhase("idle");
    setCurrentCall(null);
    setDialNumber("");
    setNotes("");
  };

  const startManualCall = () => {
    if (!dialNumber.trim()) {
      return;
    }
    setCurrentCall({
      id: String(Date.now()),
      name: "Manual Dial",
      number: dialNumber.trim(),
      queue: campaigns.find((item) => item.value === selectedCampaign)?.label ?? "Talkify Queue",
      direction: "outbound",
    });
    setMuted(false);
    setHeld(false);
    setCallPhase("active");
  };

  const simulateIncoming = () => {
    setCurrentCall({
      id: String(Date.now()),
      name: "Rohan Kapoor",
      number: "+91 98200 44117",
      queue: "Billing Support",
      priority: "High",
      direction: "inbound",
    });
    setCallPhase("incoming");
  };

  const endCall = () => {
    setCallPhase("wrapup");
  };

  const finishWrapup = () => {
    if (currentCall) {
      setCallHistory((prev) => [
        {
          id: currentCall.id,
          name: currentCall.name,
          number: currentCall.number,
          time: "Just now",
          duration: "04:28",
          dir: currentCall.direction,
          disposition: notes.trim() ? "Notes Added" : "Completed",
        },
        ...prev,
      ]);
    }
    setNotes("");
    setCurrentCall(null);
    setCallPhase("idle");
    setSelectedTab("home");
  };

  if (booting) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} size="large" />
          <Text style={styles.bootText}>Loading Talkify Agent UI…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!loggedIn) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="light" />
        <KeyboardAvoidingView style={styles.flexOne} behavior={Platform.select({ ios: "padding", android: undefined })}>
          <ScrollView contentContainerStyle={styles.authWrap}>
            <Text style={styles.heroBadge}>Talkify Agent Mobile</Text>
            <Text style={styles.heroTitle}>Lightweight Agent UI</Text>
            <Text style={styles.heroSubtitle}>Single-file React Native screen flow for demo and handoff.</Text>

            <View style={styles.panel}>
              <Field label="Username" value={form.username} onChangeText={(value) => setForm((prev) => ({ ...prev, username: value }))} placeholder="agent name" />
              <Field label="Password" secureTextEntry value={form.password} onChangeText={(value) => setForm((prev) => ({ ...prev, password: value }))} placeholder="••••••••" />
              <Field label="Company Code" value={form.companyCode} onChangeText={(value) => setForm((prev) => ({ ...prev, companyCode: value }))} placeholder="company code" />

              <View style={styles.rememberRow}>
                <Text style={styles.rememberLabel}>Remember me</Text>
                <Switch
                  value={form.rememberMe}
                  onValueChange={(value) => setForm((prev) => ({ ...prev, rememberMe: value }))}
                  trackColor={{ false: colors.border, true: colors.primary }}
                  thumbColor={colors.white}
                />
              </View>

              <ActionButton label="Load Campaigns" type="secondary" onPress={loadCampaigns} />

              {campaigns.length > 0 ? (
                <View style={styles.fieldWrap}>
                  <Text style={styles.fieldLabel}>Campaign</Text>
                  <View style={styles.optionList}>
                    {campaigns.map((item) => (
                      <Pressable
                        key={item.value}
                        onPress={() => setSelectedCampaign(item.value)}
                        style={[styles.optionChip, selectedCampaign === item.value && styles.optionChipActive]}
                      >
                        <Text style={[styles.optionChipText, selectedCampaign === item.value && styles.optionChipTextActive]}>{item.label}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}

              <ActionButton label={submitting ? "Signing In..." : "Login"} onPress={login} disabled={submitting} />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <View style={styles.flexOne}>
        {callPhase === "incoming" ? (
          <View style={styles.callScreen}>
            <Text style={styles.callLabel}>Incoming Call</Text>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{agentInitials || "TA"}</Text>
            </View>
            <Text style={styles.callName}>{currentCall?.name}</Text>
            <Text style={styles.callNumber}>{currentCall?.number}</Text>
            <Text style={styles.callMeta}>{currentCall?.queue} · {currentCall?.priority || "Priority"}</Text>
            <View style={styles.callActions}>
              <ActionButton label="Reject" type="danger" onPress={() => setCallPhase("idle")} />
              <ActionButton label="Accept" onPress={() => setCallPhase("active")} />
            </View>
          </View>
        ) : callPhase === "active" ? (
          <View style={styles.callScreen}>
            <Text style={styles.callLabel}>Live Call</Text>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{agentInitials || "TA"}</Text>
            </View>
            <Text style={styles.callName}>{currentCall?.name}</Text>
            <Text style={styles.callNumber}>{currentCall?.number}</Text>
            <Text style={styles.timer}>00:04:28</Text>

            <View style={styles.liveControls}>
              <Pressable style={[styles.control, muted && styles.controlActive]} onPress={() => setMuted((prev) => !prev)}>
                <Text style={styles.controlText}>{muted ? "Unmute" : "Mute"}</Text>
              </Pressable>
              <Pressable style={[styles.control, held && styles.controlActive]} onPress={() => setHeld((prev) => !prev)}>
                <Text style={styles.controlText}>{held ? "Resume" : "Hold"}</Text>
              </Pressable>
              <Pressable style={styles.control}>
                <Text style={styles.controlText}>Speaker</Text>
              </Pressable>
            </View>

            <ActionButton label="End Call" type="danger" onPress={endCall} />
          </View>
        ) : callPhase === "wrapup" ? (
          <ScrollView contentContainerStyle={styles.wrapupWrap}>
            <SectionTitle title="Wrap-up" subtitle="Add notes or disposition before closing the call." />
            <View style={styles.panel}>
              <Text style={styles.wrapupMeta}>{currentCall?.name} · {currentCall?.number}</Text>
              <TextInput
                multiline
                value={notes}
                onChangeText={setNotes}
                placeholder="Write notes here..."
                placeholderTextColor={colors.faint}
                style={styles.notesInput}
              />
              <View style={styles.optionList}>
                {["Connected", "Follow-up", "No Answer", "Callback"].map((item) => (
                  <View key={item} style={styles.optionChip}>
                    <Text style={styles.optionChipText}>{item}</Text>
                  </View>
                ))}
              </View>
              <ActionButton label="Finish Wrap-up" onPress={finishWrapup} />
            </View>
          </ScrollView>
        ) : (
          <>
            <ScrollView contentContainerStyle={styles.screenWrap} showsVerticalScrollIndicator={false}>
              {selectedTab === "home" ? (
                <>
                  <SectionTitle title="Agent Dashboard" subtitle="Manage status, monitor activity, and simulate call states." />
                  <View style={styles.profileCard}>
                    <View style={styles.avatarSmall}>
                      <Text style={styles.avatarText}>{agentInitials || "TA"}</Text>
                    </View>
                    <View style={styles.profileInfo}>
                      <Text style={styles.profileName}>{form.username || "Talkify Agent"}</Text>
                      <Text style={styles.profileMeta}>{campaigns.find((item) => item.value === selectedCampaign)?.label || "Support Queue"}</Text>
                    </View>
                    <Pressable onPress={logout}>
                      <Text style={styles.logoutText}>Logout</Text>
                    </Pressable>
                  </View>

                  <View style={styles.metricsGrid}>
                    <Card title="Waiting" value={dashboard.waitingCount} accent={colors.warning} />
                    <Card title="Inbound" value={dashboard.inboundToday} accent={colors.success} />
                    <Card title="Outbound" value={dashboard.outboundToday} accent={colors.primarySoft} />
                    <Card title="AHT" value={dashboard.avgHandleTime} />
                  </View>

                  <View style={styles.panel}>
                    <SectionTitle title="Agent Status" subtitle="Switch between ready and not ready." />
                    <View style={styles.statusRow}>
                      <ActionButton label="Ready" onPress={() => setStatus("ready")} />
                      <ActionButton label="Not Ready" type="secondary" onPress={() => setStatus("notready")} />
                    </View>
                    <Text style={styles.statusText}>Current status: {status}</Text>
                    {status === "notready" ? (
                      <View style={styles.optionList}>
                        {mockBreakCodes.map((item) => (
                          <Pressable
                            key={item.value}
                            style={[styles.optionChip, selectedBreakCode?.value === item.value && styles.optionChipActive]}
                            onPress={() => setSelectedBreakCode(item)}
                          >
                            <Text style={[styles.optionChipText, selectedBreakCode?.value === item.value && styles.optionChipTextActive]}>{item.label}</Text>
                          </Pressable>
                        ))}
                      </View>
                    ) : null}
                  </View>

                  <View style={styles.panel}>
                    <SectionTitle title="Quick Actions" subtitle="UI-only demo controls." />
                    <View style={styles.statusRow}>
                      <ActionButton label="Simulate Incoming" onPress={simulateIncoming} />
                      <ActionButton label="Refresh History" type="secondary" onPress={() => setCallHistory([...mockHistory])} />
                    </View>
                    <View style={styles.runtimeCard}>
                      <Text style={styles.runtimeTitle}>Runtime Snapshot</Text>
                      <Text style={styles.runtimeText}>{JSON.stringify(getVoipRuntimeConfig?.() ?? { mode: "ui-only" }, null, 2)}</Text>
                    </View>
                  </View>
                </>
              ) : null}

              {selectedTab === "dialer" ? (
                <>
                  <SectionTitle title="Manual Dial" subtitle="UI-only dial pad flow." />
                  <View style={styles.panel}>
                    <Field label="Phone Number" value={dialNumber} onChangeText={setDialNumber} placeholder="+91 90000 00000" />
                    <View style={styles.dialPad}>
                      {["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"].map((key) => (
                        <Pressable key={key} style={styles.dialKey} onPress={() => setDialNumber((prev) => prev + key)}>
                          <Text style={styles.dialKeyText}>{key}</Text>
                        </Pressable>
                      ))}
                    </View>
                    <ActionButton label="Start Call" onPress={startManualCall} />
                  </View>
                </>
              ) : null}

              {selectedTab === "history" ? (
                <>
                  <SectionTitle title="Call History" subtitle="Recent inbound and outbound activity." />
                  {callHistory.map((item) => (
                    <View key={item.id} style={styles.historyCard}>
                      <View>
                        <Text style={styles.historyName}>{item.name}</Text>
                        <Text style={styles.historySub}>{item.number} · {item.time}</Text>
                      </View>
                      <View style={styles.historyRight}>
                        <Text style={styles.historyDir}>{item.dir}</Text>
                        <Text style={styles.historySub}>{item.duration}</Text>
                        <Text style={styles.historyDisposition}>{item.disposition}</Text>
                      </View>
                    </View>
                  ))}
                </>
              ) : null}
            </ScrollView>

            <BottomTabs selected={selectedTab} onChange={setSelectedTab} />
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  flexOne: {
    flex: 1,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  bootText: {
    color: colors.text,
    fontSize: 16,
  },
  authWrap: {
    padding: 20,
    paddingBottom: 40,
    gap: 16,
  },
  heroBadge: {
    alignSelf: "flex-start",
    backgroundColor: "#20153E",
    color: colors.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    fontSize: 12,
    fontWeight: "700",
  },
  heroTitle: {
    color: colors.text,
    fontSize: 28,
    fontWeight: "800",
  },
  heroSubtitle: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 22,
  },
  panel: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    padding: 16,
    gap: 14,
  },
  fieldWrap: {
    gap: 8,
  },
  fieldLabel: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: "600",
  },
  input: {
    backgroundColor: colors.panelSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 14,
    color: colors.text,
    fontSize: 15,
  },
  rememberRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  rememberLabel: {
    color: colors.text,
    fontSize: 14,
  },
  button: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonPrimary: {
    backgroundColor: colors.primary,
  },
  buttonSecondary: {
    backgroundColor: colors.panelStrong,
    borderWidth: 1,
    borderColor: colors.border,
  },
  buttonDanger: {
    backgroundColor: colors.danger,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: colors.white,
    fontWeight: "700",
    fontSize: 15,
  },
  optionList: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  optionChip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panelSoft,
  },
  optionChipActive: {
    backgroundColor: "#221A44",
    borderColor: colors.primary,
  },
  optionChipText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: "700",
  },
  optionChipTextActive: {
    color: colors.primarySoft,
  },
  screenWrap: {
    padding: 16,
    paddingBottom: 110,
    gap: 16,
  },
  sectionHead: {
    gap: 4,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 22,
    fontWeight: "800",
  },
  sectionSubtitle: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
  },
  profileCard: {
    backgroundColor: colors.panel,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatarSmall: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  profileInfo: {
    flex: 1,
    gap: 4,
  },
  profileName: {
    color: colors.text,
    fontSize: 17,
    fontWeight: "800",
  },
  profileMeta: {
    color: colors.muted,
    fontSize: 13,
  },
  logoutText: {
    color: colors.danger,
    fontWeight: "700",
  },
  metricsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  metricCard: {
    width: "47%",
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 16,
    gap: 10,
  },
  metricTitle: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: "600",
  },
  metricValue: {
    color: colors.text,
    fontSize: 24,
    fontWeight: "800",
  },
  statusRow: {
    flexDirection: "row",
    gap: 10,
  },
  statusText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700",
  },
  runtimeCard: {
    backgroundColor: colors.panelSoft,
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  runtimeTitle: {
    color: colors.primarySoft,
    fontWeight: "700",
  },
  runtimeText: {
    color: colors.muted,
    fontSize: 12,
  },
  dialPad: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  dialKey: {
    width: "29%",
    aspectRatio: 1,
    borderRadius: 18,
    backgroundColor: colors.panelSoft,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },
  dialKeyText: {
    color: colors.text,
    fontSize: 24,
    fontWeight: "800",
  },
  historyCard: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
  },
  historyName: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "800",
  },
  historySub: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 4,
  },
  historyRight: {
    alignItems: "flex-end",
  },
  historyDir: {
    color: colors.primarySoft,
    fontSize: 12,
    fontWeight: "700",
    textTransform: "capitalize",
  },
  historyDisposition: {
    color: colors.success,
    fontSize: 12,
    fontWeight: "700",
    marginTop: 4,
  },
  tabBar: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 16,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    flexDirection: "row",
    paddingVertical: 10,
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  tabText: {
    color: colors.faint,
    fontSize: 13,
    fontWeight: "700",
  },
  tabTextActive: {
    color: colors.primarySoft,
  },
  callScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 14,
  },
  callLabel: {
    color: colors.primarySoft,
    fontSize: 14,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  avatar: {
    width: 108,
    height: 108,
    borderRadius: 54,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    color: colors.white,
    fontSize: 30,
    fontWeight: "800",
  },
  callName: {
    color: colors.text,
    fontSize: 30,
    fontWeight: "800",
    textAlign: "center",
  },
  callNumber: {
    color: colors.muted,
    fontSize: 17,
  },
  callMeta: {
    color: colors.faint,
    fontSize: 14,
  },
  callActions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 8,
  },
  timer: {
    color: colors.primarySoft,
    fontSize: 32,
    fontWeight: "800",
  },
  liveControls: {
    flexDirection: "row",
    gap: 10,
    marginVertical: 8,
  },
  control: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 14,
  },
  controlActive: {
    borderColor: colors.primary,
    backgroundColor: "#221A44",
  },
  controlText: {
    color: colors.text,
    fontWeight: "700",
  },
  wrapupWrap: {
    padding: 16,
    gap: 16,
  },
  wrapupMeta: {
    color: colors.text,
    fontWeight: "700",
  },
  notesInput: {
    minHeight: 140,
    textAlignVertical: "top",
    backgroundColor: colors.panelSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 14,
    color: colors.text,
  },
});
