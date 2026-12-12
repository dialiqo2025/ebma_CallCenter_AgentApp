import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, KeyboardAvoidingView, Platform, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { LeadAction, LeadDetails, ls } from "./LeadDetails";
import { addLeadNote, getLeadNotes, leadName, displayLeadNumber, type Lead, type CampaignConfig } from "../services/leads";
import { colors as c } from "../theme/colors";
import type { AgentSession } from "../types";
import { extractErrorMessage } from "../utils/format";

export function CallLeadNextFooter(props: { saving: boolean; onNext: () => void }) {
  return (
    <View style={sheetStyles.footer}>
      <Text style={sheetStyles.footerHint}>
        End this call, save its disposition, then continue to the next lead.
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Next Lead"
        accessibilityHint="Ends this call and opens disposition before loading another lead"
        accessibilityState={{ disabled: props.saving, busy: props.saving }}
        disabled={props.saving}
        onPress={props.onNext}
        style={({ pressed }) => [
          sheetStyles.nextButton,
          pressed && !props.saving && sheetStyles.nextButtonPressed,
          props.saving && sheetStyles.nextButtonDisabled,
        ]}
      >
        {props.saving ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <>
            <Text style={sheetStyles.nextButtonText}>Next Lead</Text>
            <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
          </>
        )}
      </Pressable>
    </View>
  );
}

export function canShowCallLeadNextAction(noteDraft: string, noteFocused: boolean, saving: boolean) {
  return !noteFocused && !saving && !noteDraft.trim();
}

export function CallLeadPanel(props: {
  session: AgentSession; lead: Lead | null; campaign: CampaignConfig | null;
  loading: boolean; error: string; onRetry: () => void; onRefresh: () => void;
  expanded?: boolean; compact?: boolean; onNext?: () => void;
  onSavingChange: (value: boolean) => void;
  noteDraft: string; onNoteDraftChange: (value: string) => void;
}) {
  const { height } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState(false);
  const [expanded, setExpanded] = useState(!!props.expanded);
  const [notes, setNotes] = useState<any[]>([]);
  const [notesError, setNotesError] = useState("");
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [revision, setRevision] = useState(0);
  const [saving, setSavingState] = useState(false);
  const [noteFocused, setNoteFocused] = useState(false);
  const comment = props.noteDraft;
  const setComment = props.onNoteDraftChange;
  const setSaving = (value: boolean) => {
    setSavingState(value);
    props.onSavingChange(value);
  };
  const saveLock = useRef(false);
  const input = useRef<TextInput>(null);
  const [editedLead, setEditedLead] = useState<Lead | null>(props.lead);
  useEffect(() => {
    setEditedLead(props.lead);
  }, [props.lead]);
  const lead = editedLead;
  useEffect(() => {
    if (!open || !lead) return;
    let live = true;
    setLoadingNotes(true); setNotesError("");
    getLeadNotes(props.session, lead).then(value => { if (live) setNotes(value); })
      .catch(err => { if (live) setNotesError(extractErrorMessage(err)); })
      .finally(() => { if (live) setLoadingNotes(false); });
    return () => { live = false; };
  }, [open, lead?.lead_management_uuid, props.session, revision]);
  const masked = props.campaign?.masked ?? true;
  const status = lead?.disposition?.[0]?.name || lead?.pbx_lead_status?.[0]?.name;
  const location = [lead?.city, lead?.state].filter(value => typeof value === "string" && value.trim()).join(", ");
  const details = lead ? [
    ["Location", location || lead.address],
    ["Assigned to", lead.assigned_agent_uuid && lead.assigned_agent_uuid === (props.session.user?.agent_detail?.uuid ?? props.session.user?.uuid) ? "You" : undefined],
    ["Email", lead.email],
    ["Source", typeof lead.source === "string" ? lead.source : undefined],
    ["Interest", typeof lead.interest === "string" ? lead.interest : undefined],
    ["Budget", typeof lead.budget === "string" || typeof lead.budget === "number" ? lead.budget : undefined],
    ["Description", lead.description],
    ...Object.entries(lead.custom_fields ?? {}).filter(([key]) => !masked || !/phone|mobile|number/i.test(key)).map(([key, value]) => [key.replace(/_/g, " "), typeof value === "object" ? JSON.stringify(value) : value]),
  ].filter(([, value]) => value !== undefined && value !== null && value !== "") : [];
  const fields = (
    <View>
      {details.map(([label, value], index) => (
        <View key={`${label}-${index}`} style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 10, borderTopWidth: index ? 1 : 0, borderTopColor: c.border }}>
          <Text style={[ls.label, { flex: 2, lineHeight: 22 }]}>{String(label)}</Text>
          <Text selectable style={[ls.body, { flex: 3, color: c.text }]}>{String(value)}</Text>
        </View>
      ))}
    </View>
  );
  if (props.loading && !lead) return <View style={ls.card}><ActivityIndicator color={c.brandB} /><Text style={ls.body}>Loading lead information…</Text></View>;
  if (!lead) return <View style={ls.card}><Text style={ls.body}>{props.error || "No lead is linked to this call."}</Text>{props.error ? <LeadAction label="Retry lead information" onPress={props.onRetry} secondary /> : null}</View>;
  return <>
    <View style={[ls.card, { padding: props.compact ? 10 : 14, gap: props.compact ? 5 : 8, borderRadius: props.compact ? 16 : 20 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Open call lead details" onPress={() => setOpen(true)} style={{ flexDirection: "row", alignItems: "center", gap: props.compact ? 10 : 12 }}>
        <Ionicons name="person-circle" size={props.compact ? 31 : 36} color={c.success} />
        <View style={{ flex: 1 }}><Text style={[ls.heading, props.compact && { fontSize: 16 }]}>{leadName(lead)}</Text><Text style={[ls.body, props.compact && { fontSize: 12, lineHeight: 18 }]}>{displayLeadNumber(lead, masked)}</Text>{status ? <Text style={{ color: c.success, fontSize: props.compact ? 11 : 14 }}>{status}</Text> : null}{location ? <Text style={[ls.label, props.compact && { fontSize: 10 }]}>{location}</Text> : null}</View>
        <Ionicons name="chevron-forward" size={props.compact ? 18 : 20} color={c.muted} />
      </Pressable>
      {props.expanded && details.length > 0 ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Lead details"
            accessibilityState={{ expanded }}
            accessibilityHint={expanded ? "Collapse lead information" : "Expand lead information"}
            onPress={() => setExpanded(value => !value)}
            style={{ minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: c.border, marginTop: 4 }}
          >
            <Text style={[ls.label, { color: c.text, fontSize: 14 }]}>Lead details</Text>
            <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={20} color={c.muted} />
          </Pressable>
          {expanded ? fields : null}
        </>
      ) : null}
    </View>
    <Modal visible={open} transparent animationType="slide" presentationStyle="overFullScreen" hardwareAccelerated onRequestClose={() => { if (!saving) { if (full) setFull(false); else setOpen(false); } }}>
      <View style={{ flex: 1, backgroundColor: "#0008", justifyContent: "flex-end" }}>
        {full && props.campaign ? <LeadDetails embedded session={props.session} lead={lead} campaign={props.campaign} onClose={() => setFull(false)} onSaved={setEditedLead} onCall={() => {}} callingDisabled /> : (
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={[sheetStyles.sheetFrame, { maxHeight: Math.min(height * 0.9, 760) }]}
        >
          <SafeAreaView edges={["bottom"]} style={sheetStyles.sheet}>
            <View style={ls.header}><Text style={ls.heading}>Lead details</Text><Pressable accessibilityLabel="Close call lead panel" disabled={saving} onPress={() => setOpen(false)} style={ls.icon}><Ionicons name="close" size={24} color={c.text} /></Pressable></View>
            <ScrollView
              style={sheetStyles.scroll}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={[ls.content, sheetStyles.scrollContent]}
            >
              <Text style={ls.title}>{leadName(lead)}</Text><Text style={ls.body}>{displayLeadNumber(lead, masked)}</Text>{fields}
              <Text style={ls.heading}>Lead notes</Text>
              {loadingNotes ? <ActivityIndicator color={c.brandB} /> : notesError ? <><Text style={ls.body}>{notesError}</Text><LeadAction label="Retry notes" secondary onPress={() => setRevision(v => v + 1)} /></> : notes.length ? notes.map((note, i) => <View style={ls.card} key={note.uuid ?? i}><Text style={ls.body}>{note.comment}</Text>{note.createdAt ? <Text style={ls.label}>{new Date(note.createdAt).toLocaleString()}</Text> : null}</View>) : <Text style={ls.body}>No notes yet.</Text>}
              <View style={ls.row}><LeadAction label="View full details" secondary disabled={!props.campaign || saving} onPress={() => setFull(true)} /><LeadAction label="Add note" onPress={() => input.current?.focus()} /></View>
              <TextInput ref={input} accessibilityLabel="Call lead note" multiline placeholder="Add a note about this lead" placeholderTextColor={c.muted} value={comment} onChangeText={setComment} onFocus={() => setNoteFocused(true)} onBlur={() => setNoteFocused(false)} editable={!saving} maxLength={2000} style={[ls.input, { minHeight: 100, textAlignVertical: "top" }]} />
              <LeadAction label={saving ? "Saving…" : "Save note"} disabled={saving || !comment.trim()} onPress={async () => {
                if (saveLock.current || saving) return;
                saveLock.current = true; setSaving(true);
                try { await addLeadNote(props.session, lead, comment.trim()); setComment(""); setRevision(v => v + 1); }
                catch (error) { Alert.alert("Unable to save note", extractErrorMessage(error)); }
                finally { saveLock.current = false; setSaving(false); }
              }} />
            </ScrollView>
            {props.onNext && canShowCallLeadNextAction(comment, noteFocused, saving) ? (
              <CallLeadNextFooter
                saving={saving}
                onNext={() => {
                  if (!canShowCallLeadNextAction(comment, noteFocused, saving)) return;
                  setOpen(false);
                  props.onNext?.();
                }}
              />
            ) : null}
          </SafeAreaView>
        </KeyboardAvoidingView>
        )}
      </View>
    </Modal>

  </>;
}

const sheetStyles = StyleSheet.create({
  sheetFrame: {
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
  },
  sheet: {
    flexShrink: 1,
    backgroundColor: c.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: c.border,
    overflow: "hidden",
  },
  scroll: {
    flexShrink: 1,
  },
  scrollContent: {
    paddingBottom: 24,
  },
  footer: {
    flexShrink: 0,
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 12,
    backgroundColor: c.bg,
    borderTopWidth: 1,
    borderTopColor: c.border,
  },
  footerHint: {
    color: c.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  nextButton: {
    minHeight: 54,
    width: "100%",
    borderRadius: 16,
    paddingHorizontal: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: c.brandA,
  },
  nextButtonPressed: {
    opacity: 0.86,
    transform: [{ scale: 0.99 }],
  },
  nextButtonDisabled: {
    opacity: 0.5,
  },
  nextButtonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
});
