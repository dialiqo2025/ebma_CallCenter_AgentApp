import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors as c } from "../theme/colors";
import {
  addLeadNote,
  getLead,
  getLeadNotes,
  leadName,
  displayLeadNumber,
  saveLead,
  scheduleCallback,
  type CampaignConfig,
  type Lead,
} from "../services/leads";
import type { AgentSession } from "../types";
import { extractErrorMessage } from "../utils/format";

export function LeadAction({
  label,
  onPress,
  disabled,
  secondary,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        ls.button,
        secondary && ls.secondary,
        disabled && { opacity: 0.45 },
      ]}
    >
      <Text style={ls.buttonText}>{label}</Text>
    </Pressable>
  );
}
export function LeadField({
  label,
  value,
  onChange,
  multiline,
  phone,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  multiline?: boolean;
  phone?: boolean;
}) {
  return (
    <View style={{ gap: 7 }}>
      <Text style={ls.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        placeholderTextColor={c.faint}
        keyboardType={phone ? "phone-pad" : "default"}
        multiline={multiline}
        style={[
          ls.input,
          multiline && { minHeight: 90, textAlignVertical: "top" },
        ]}
      />
    </View>
  );
}

const padDatePart = (value: number) => String(value).padStart(2, "0");

export function formatCallbackDateTime(value: Date) {
  return `${value.getFullYear()}-${padDatePart(value.getMonth() + 1)}-${padDatePart(value.getDate())} ${padDatePart(value.getHours())}:${padDatePart(value.getMinutes())}`;
}

export function getDefaultCallbackDateTime(now = new Date()) {
  const value = new Date(now);
  value.setSeconds(0, 0);
  value.setMinutes(Math.ceil((value.getMinutes() + 30) / 5) * 5);
  return formatCallbackDateTime(value);
}

function parseCallbackDateTime(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match.map(Number);
  const result = new Date(year, month - 1, day, hour, minute, 0, 0);
  return result.getFullYear() === year && result.getMonth() === month - 1 && result.getDate() === day && result.getHours() === hour && result.getMinutes() === minute
    ? result
    : null;
}

function CallbackDateTimeSelector(props: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const selected = parseCallbackDateTime(props.value) ?? parseCallbackDateTime(getDefaultCallbackDateTime())!;
  const [open, setOpen] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(() => new Date(selected.getFullYear(), selected.getMonth(), 1));
  const firstWeekday = visibleMonth.getDay();
  const daysInMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0).getDate();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const calendarDays = Array.from({ length: 42 }, (_, index) => {
    const day = index - firstWeekday + 1;
    return day > 0 && day <= daysInMonth ? day : null;
  });
  const update = (next: Date) => props.onChange(formatCallbackDateTime(next));
  const chooseDay = (day: number) => {
    update(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), day, selected.getHours(), selected.getMinutes()));
  };
  const moveTime = (minutes: number) => {
    const next = new Date(selected);
    next.setMinutes(next.getMinutes() + minutes);
    update(next);
    setVisibleMonth(new Date(next.getFullYear(), next.getMonth(), 1));
  };
  const setMeridiem = (pm: boolean) => {
    const next = new Date(selected);
    next.setHours((next.getHours() % 12) + (pm ? 12 : 0));
    update(next);
  };
  const displayValue = selected.toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  return (
    <View style={{ gap: 10 }}>
      <Text style={ls.label}>Callback date and time</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Select callback date and time"
        accessibilityState={{ expanded: open, disabled: !!props.disabled }}
        disabled={props.disabled}
        onPress={() => {
          if (!props.value) props.onChange(formatCallbackDateTime(selected));
          setVisibleMonth(new Date(selected.getFullYear(), selected.getMonth(), 1));
          setOpen((value) => !value);
        }}
        style={[ls.dateTimeTrigger, props.disabled && { opacity: 0.45 }]}
      >
        <View style={ls.dateTimeTriggerIcon}><Ionicons name="calendar-outline" size={20} color={c.brandB} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={ls.dateTimeValue}>{displayValue}</Text>
          <Text style={ls.dateTimeHint}>Company timezone</Text>
        </View>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={20} color={c.muted} />
      </Pressable>

      {open ? (
        <View style={ls.dateTimePicker}>
          <View style={ls.dateTimePickerHeader}>
            <Pressable accessibilityLabel="Previous month" onPress={() => setVisibleMonth((value) => new Date(value.getFullYear(), value.getMonth() - 1, 1))} style={ls.dateTimeIconButton}>
              <Ionicons name="chevron-back" size={20} color={c.text} />
            </Pressable>
            <Text style={ls.dateTimeMonth}>{visibleMonth.toLocaleString(undefined, { month: "long", year: "numeric" })}</Text>
            <Pressable accessibilityLabel="Next month" onPress={() => setVisibleMonth((value) => new Date(value.getFullYear(), value.getMonth() + 1, 1))} style={ls.dateTimeIconButton}>
              <Ionicons name="chevron-forward" size={20} color={c.text} />
            </Pressable>
          </View>
          <View style={ls.calendarGrid}>
            {["S", "M", "T", "W", "T", "F", "S"].map((label, index) => <Text key={`${label}-${index}`} style={ls.calendarWeekday}>{label}</Text>)}
            {calendarDays.map((day, index) => {
              if (!day) return <View key={`empty-${index}`} style={ls.calendarDaySlot} />;
              const date = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), day);
              const disabled = date < today;
              const active = day === selected.getDate() && visibleMonth.getMonth() === selected.getMonth() && visibleMonth.getFullYear() === selected.getFullYear();
              return (
                <View key={day} style={ls.calendarDaySlot}>
                  <Pressable accessibilityLabel={date.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })} accessibilityState={{ selected: active, disabled }} disabled={disabled} onPress={() => chooseDay(day)} style={[ls.calendarDay, active && ls.calendarDaySelected]}>
                    <Text style={[ls.calendarDayText, disabled && ls.calendarDayDisabled, active && ls.calendarDayTextSelected]}>{day}</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
          <View style={ls.timePickerRow}>
            <View style={ls.timeStepper}>
              <Pressable accessibilityLabel="Earlier callback time" onPress={() => moveTime(-5)} style={ls.timeStepButton}><Ionicons name="remove" size={20} color={c.text} /></Pressable>
              <View style={ls.timeValueBlock}>
                <Ionicons name="time-outline" size={18} color={c.brandB} />
                <Text style={ls.timeValue}>{selected.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</Text>
              </View>
              <Pressable accessibilityLabel="Later callback time" onPress={() => moveTime(5)} style={ls.timeStepButton}><Ionicons name="add" size={20} color={c.text} /></Pressable>
            </View>
            <View style={ls.meridiemRow}>
              {[false, true].map((pm) => {
                const active = (selected.getHours() >= 12) === pm;
                return <Pressable key={String(pm)} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => setMeridiem(pm)} style={[ls.meridiemButton, active && ls.meridiemButtonSelected]}><Text style={[ls.meridiemText, active && ls.meridiemTextSelected]}>{pm ? "PM" : "AM"}</Text></Pressable>;
              })}
            </View>
          </View>
          <LeadAction label="Done" onPress={() => setOpen(false)} />
        </View>
      ) : null}
    </View>
  );
}
export function LeadDetails(props: {
  session: AgentSession;
  lead: Lead;
  campaign: CampaignConfig;
  onClose: () => void;
  onSaved: (lead: Lead) => void;
  onCall: (lead: Lead) => void;
  callingDisabled?: boolean;
  embedded?: boolean;
}) {
  const isNew = !props.lead.lead_management_uuid;
  const [lead, setLead] = useState(props.lead);
  const [editing, setEditing] = useState(isNew);
  const [loading, setLoading] = useState(!isNew);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<any[]>([]);
  const [comment, setComment] = useState("");
  const [callback, setCallback] = useState(false);
  const [dateTime, setDateTime] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const successTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (successTimer.current) clearTimeout(successTimer.current);
  }, []);
  useEffect(() => {
    if (isNew) return;
    let live = true;
    setLoading(true);
    setError("");
    Promise.all([
      getLead(props.session, props.lead.lead_management_uuid),
      getLeadNotes(props.session, props.lead),
    ])
      .then(([record, entries]) => {
        if (live) {
          setLead({ ...props.lead, ...record });
          setNotes(entries);
        }
      })
      .catch((err) => {
        if (live) setError(extractErrorMessage(err));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [props.session, props.lead.lead_management_uuid, revision]);
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (err) {
      Alert.alert("Unable to save", extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    run(async () => {
      if (
        !lead.first_name?.trim() ||
        !/^\+?\d{2,15}$/.test(lead.phone_number ?? "")
      )
        throw new Error(
          "Enter a first name and a valid phone number (2–15 digits).",
        );
      if (lead.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email))
        throw new Error("Enter a valid email address.");
      await saveLead(props.session, lead, props.campaign);
      props.onSaved(lead);
      if (isNew) props.onClose();
      else {
        setEditing(false);
        setRevision((v) => v + 1);
      }
    });
  const saveComment = () =>
    run(async () => {
      if (!comment.trim())
        throw new Error(
          callback ? "Add a reason for the callback." : "Write a note first.",
        );
      if (callback) {
        // Backend interprets this wall-clock value in the tenant's configured timezone.
        const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(
          dateTime,
        );
        if (!match)
          throw new Error(
            "Enter the callback time as YYYY-MM-DD HH:mm in your company timezone.",
          );
        const [, y, m, d, h, min] = match.map(Number);
        const date = new Date(y, m - 1, d, h, min);
        if (
          date.getFullYear() !== y ||
          date.getMonth() !== m - 1 ||
          date.getDate() !== d ||
          h > 23 ||
          min > 59
        )
          throw new Error("Enter a valid callback date and time.");
        await scheduleCallback(props.session, lead, dateTime, comment.trim());
        Keyboard.dismiss();
        setCallback(false);
        setDateTime("");
        setSuccessMessage("Callback scheduled. It is now available in Follow Ups.");
        successTimer.current = setTimeout(() => {
          successTimer.current = null;
          props.onClose();
        }, 1200);
      } else {
        await addLeadNote(props.session, lead, comment.trim());
        setNotes(await getLeadNotes(props.session, lead));
      }
      setComment("");
      props.onSaved(lead);
    });
  const content = (
      <SafeAreaView style={ls.screen}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View style={ls.header}>
            <Text style={ls.title}>
              {isNew ? "New lead" : editing ? "Edit lead" : "Lead details"}
            </Text>
            <Pressable
              accessibilityLabel="Close lead details"
              disabled={busy}
              onPress={props.onClose}
              style={ls.icon}
            >
              <Ionicons name="close" size={24} color={c.text} />
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={ls.content}
          >
            {successMessage ? (
              <View accessibilityRole="alert" style={ls.successBanner}>
                <View style={ls.successBannerIcon}>
                  <Ionicons name="checkmark" size={20} color="#FFFFFF" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={ls.successBannerTitle}>Callback scheduled</Text>
                  <Text style={ls.successBannerText}>It is now available in Follow Ups.</Text>
                </View>
              </View>
            ) : null}
            {loading ? (
              <ActivityIndicator color={c.brandB} />
            ) : error ? (
              <View style={ls.card}>
                <Text style={ls.body}>{error}</Text>
                <LeadAction
                  label="Retry"
                  onPress={() => setRevision((v) => v + 1)}
                />
              </View>
            ) : editing ? (
              <>
                {(
                  [
                    ["first_name", "First name *"],
                    ["last_name", "Last name"],
                    ...(props.campaign.masked && !isNew
                      ? []
                      : [
                          ["phone_code", "Country code"],
                          ["phone_number", "Phone number *"],
                        ]),
                    ["email", "Email"],
                    ["address", "Address"],
                    ["city", "City"],
                    ["description", "Description"],
                  ] as string[][]
                ).map(([key, label]) => (
                  <LeadField
                    key={key}
                    label={label}
                    value={String(lead[key] ?? "")}
                    onChange={(value) =>
                      setLead((old) => ({ ...old, [key]: value }))
                    }
                    phone={key.startsWith("phone_")}
                    multiline={key === "description"}
                  />
                ))}
                <LeadAction
                  label={busy ? "Saving…" : "Save lead"}
                  onPress={save}
                  disabled={busy}
                />
              </>
            ) : (
              <>
                <View style={ls.card}>
                  <Text style={ls.title}>{leadName(lead)}</Text>
                  <Text style={ls.number}>
                    {displayLeadNumber(lead, props.campaign.masked)}
                  </Text>
                  <Text style={ls.body}>
                    {lead.disposition?.[0]?.name ||
                      lead.pbx_lead_status?.[0]?.name ||
                      lead.lead_status_name || lead.lead_status ||
                      "No disposition yet"}
                  </Text>
                  <View style={ls.row}>
                    <LeadAction
                      label="Call lead"
                      onPress={() => props.onCall(lead)}
                      disabled={props.callingDisabled || busy}
                    />
                    <LeadAction
                      label="Edit"
                      onPress={() => setEditing(true)}
                      secondary
                      disabled={busy}
                    />
                  </View>
                </View>
                <View style={ls.card}>
                  {[
                    ["Email", lead.email],
                    ["Campaign", lead.campaign_name || props.campaign.name || props.session.campaignLabel],
                    ["Lead Group", lead.lead_group?.[0]?.name || lead.lead_group_name],
                    ["Lead Status 1", lead.disposition?.[0]?.name || lead.pbx_lead_status?.[0]?.name || lead.lead_status_name || lead.lead_status],
                    ["Lead Status 2", lead.lead_status_1],
                    ["Lead Status 3", lead.lead_status_2],
                    ["Call Count", lead.call_count],
                    ["Source", lead.source],
                    ["Interest", lead.interest],
                    ["Budget", lead.budget],
                    ["Assigned To", lead.assigned_agent_name || lead.assigned_to_name],
                    [
                      "Location",
                      [lead.address || lead.address_line_1 || lead.address_line_2, lead.city, lead.state || lead.province].filter(Boolean).join(", "),
                    ],
                    ["Description", lead.description],
                  ].map(([label, value]) => (
                    <View key={label} style={{ gap: 4 }}>
                      <Text style={ls.label}>{label}</Text>
                      <Text selectable style={ls.body}>
                        {value === undefined || value === null || value === "" ? "Not provided" : String(value)}
                      </Text>
                    </View>
                  ))}
                  {Object.entries(lead.custom_fields ?? {}).map(
                    ([key, value]) => (
                      <View key={key}>
                        <Text style={ls.label}>{key.replace(/_/g, " ")}</Text>
                        <Text style={ls.body}>
                          {props.campaign.masked &&
                          /phone|mobile|number/i.test(key)
                            ? "Hidden"
                            : typeof value === "object"
                              ? JSON.stringify(value)
                              : String(value ?? "—")}
                        </Text>
                      </View>
                    ),
                  )}
                </View>
                <View style={ls.row}>
                  <LeadAction
                    label="Add note"
                    secondary={!callback}
                    onPress={() => setCallback(false)}
                    disabled={busy}
                  />
                  <LeadAction
                    label="Callback"
                    secondary={callback}
                    onPress={() => {
                      setSuccessMessage("");
                      setCallback(true);
                      if (!dateTime) setDateTime(getDefaultCallbackDateTime());
                    }}
                    disabled={busy}
                  />
                </View>
                {callback && (
                  <>
                    <Text style={ls.body}>
                      Choose when the agent should follow up. The time is saved in your company timezone.
                    </Text>
                    <CallbackDateTimeSelector
                      value={dateTime}
                      onChange={setDateTime}
                      disabled={busy}
                    />
                  </>
                )}
                <LeadField
                  label={callback ? "Callback reason *" : "Note"}
                  value={comment}
                  onChange={setComment}
                  multiline
                />
                <LeadAction
                  label={
                    busy
                      ? "Saving…"
                      : callback
                        ? "Schedule callback"
                        : "Save note"
                  }
                  onPress={saveComment}
                  disabled={busy || !comment.trim()}
                />
                <Text style={ls.heading}>Notes · {notes.length}</Text>
                {notes.length ? (
                  notes.map((note, i) => (
                    <View key={note.uuid ?? i} style={ls.card}>
                      <Text style={ls.body}>{note.comment}</Text>
                      <Text style={ls.label}>
                        {note.createdAt
                          ? new Date(note.createdAt).toLocaleString()
                          : ""}
                      </Text>
                    </View>
                  ))
                ) : (
                  <Text style={ls.body}>No notes yet.</Text>
                )}
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
  );
  return props.embedded ? content : (
    <Modal visible animationType="slide" onRequestClose={() => !busy && props.onClose()}>
      {content}
    </Modal>
  );
}
export const ls = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  content: { padding: 20, gap: 18, paddingBottom: 40 },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: { color: c.text, fontSize: 23, fontWeight: "700", flexShrink: 1 },
  heading: { color: c.text, fontSize: 18, fontWeight: "600" },
  body: { color: c.muted, fontSize: 14, lineHeight: 22 },
  label: { color: c.muted, fontSize: 12, fontWeight: "600" },
  number: { color: c.success, fontSize: 21, fontWeight: "600" },
  card: {
    backgroundColor: c.surface,
    padding: 18,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.border,
    gap: 14,
  },
  successBanner: {
    minHeight: 68,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(52,211,153,0.38)",
    backgroundColor: "rgba(52,211,153,0.12)",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  successBannerIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: c.success,
    alignItems: "center",
    justifyContent: "center",
  },
  successBannerTitle: { color: c.text, fontSize: 15, fontWeight: "800" },
  successBannerText: { color: c.muted, fontSize: 12, lineHeight: 18, marginTop: 2 },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    alignItems: "center",
  },
  button: {
    backgroundColor: c.brandA,
    borderRadius: 14,
    minHeight: 48,
    paddingHorizontal: 20,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  secondary: {
    backgroundColor: c.surface2,
    borderWidth: 1,
    borderColor: c.border,
  },
  buttonText: { color: c.text, fontWeight: "600", fontSize: 14 },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    padding: 14,
    minHeight: 50,
    backgroundColor: c.surface,
    color: c.text,
    fontSize: 16,
  },
  dateTimeTrigger: {
    minHeight: 64,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface2,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  dateTimeTriggerIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(155,92,246,0.14)",
  },
  dateTimeValue: { color: c.text, fontSize: 15, fontWeight: "700" },
  dateTimeHint: { color: c.muted, fontSize: 11, marginTop: 3 },
  dateTimePicker: {
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    gap: 14,
  },
  dateTimePickerHeader: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  dateTimeIconButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: c.surface2,
  },
  dateTimeMonth: { color: c.text, fontSize: 16, fontWeight: "700" },
  calendarGrid: { flexDirection: "row", flexWrap: "wrap" },
  calendarWeekday: {
    width: "14.285%",
    paddingVertical: 7,
    color: c.muted,
    fontSize: 11,
    fontWeight: "700",
    textAlign: "center",
  },
  calendarDaySlot: { width: "14.285%", aspectRatio: 1, padding: 2 },
  calendarDay: {
    flex: 1,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  calendarDaySelected: { backgroundColor: c.brandA },
  calendarDayText: { color: c.text, fontSize: 13, fontWeight: "600" },
  calendarDayDisabled: { color: c.faint, opacity: 0.45 },
  calendarDayTextSelected: { color: "#FFFFFF", fontWeight: "800" },
  timePickerRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 10,
  },
  timeStepper: {
    flex: 1,
    minWidth: 190,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface2,
  },
  timeStepButton: {
    width: 46,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
  },
  timeValueBlock: { flexDirection: "row", alignItems: "center", gap: 7 },
  timeValue: { color: c.text, fontSize: 15, fontWeight: "700" },
  meridiemRow: {
    minHeight: 48,
    flexDirection: "row",
    padding: 3,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface2,
  },
  meridiemButton: {
    minWidth: 48,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
  },
  meridiemButtonSelected: { backgroundColor: c.brandA },
  meridiemText: { color: c.muted, fontSize: 12, fontWeight: "800" },
  meridiemTextSelected: { color: "#FFFFFF" },
  icon: { padding: 12 },
});
