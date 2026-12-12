import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { colors } from "../theme/colors";
import { styles } from "../theme/styles";

import type { DispositionOption } from "../types";

function formatDuration(seconds: number) {
  const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
  const displaySeconds = String(seconds % 60).padStart(2, "0");
  return `${minutes}:${displaySeconds}`;
}

type DispositionTreeNode = {
  label: string;
  children: DispositionTreeNode[];
  option?: DispositionOption;
};

function buildDispositionTree(items: DispositionOption[]) {
  const roots: DispositionTreeNode[] = [];

  for (const item of items) {
    const labels = item.breadcrumb?.length ? item.breadcrumb : [item.name];
    let level = roots;
    let parent: DispositionTreeNode | undefined;

    labels.forEach((label, index) => {
      let node = level.find((candidate) => candidate.label === label);
      if (!node) {
        node = { label, children: [] };
        level.push(node);
      }
      if (index === labels.length - 1) node.option = item;
      parent = node;
      level = node.children;
    });
  }

  return roots;
}

function filterDispositionTree(nodes: DispositionTreeNode[], query: string): DispositionTreeNode[] {
  if (!query) return nodes;

  return nodes.flatMap((node) => {
    const matches = node.label.toLowerCase().includes(query);
    const children = filterDispositionTree(node.children, query);
    if (!matches && children.length === 0) return [];
    return [{ ...node, children: matches ? node.children : children }];
  });
}

export function WrapUpScreen(props: {
  leadPanel?: ReactNode;
  durationSeconds: number;
  callerName?: string;
  callerNumber?: string;
  dispositions: DispositionOption[];
  dispositionsLoading?: boolean;
  submitting?: boolean;
  dispositionSaved?: boolean;
  notesSaved?: boolean;
  notesDraft?: string;
  onNotesDraftChange?: (value: string) => void;
  nextLeadRequested?: boolean;
  onFinish: (payload: { disposition: DispositionOption; notes: string; nextLead?: boolean }) => void;
}) {
  const [disposition, setDisposition] = useState<DispositionOption | null>(null);
  const [localNotes, setLocalNotes] = useState("");
  const notes = props.notesDraft ?? localNotes;
  const setNotes = props.onNotesDraftChange ?? setLocalNotes;
  const [search, setSearch] = useState("");
  const [expandedDispositions, setExpandedDispositions] = useState<Set<string>>(new Set());
  const dispositionTree = useMemo(() => buildDispositionTree(props.dispositions), [props.dispositions]);
  const visibleDispositionTree = useMemo(
    () => filterDispositionTree(dispositionTree, search.trim().toLowerCase()),
    [dispositionTree, search],
  );

  const renderDispositionTree = (nodes: DispositionTreeNode[], parentPath = "", depth = 0): React.ReactNode => nodes.map((node) => {
    const nodePath = parentPath ? `${parentPath}/${node.label}` : node.label;
    const hasChildren = node.children.length > 0;
    const isExpanded = expandedDispositions.has(nodePath);
    const option = node.option;

    if (!hasChildren && option) {
      return (
        <Pressable
          key={nodePath}
          style={[styles.dispositionListRow, { marginLeft: depth * 12 }, disposition?.uuid === option.uuid && styles.filterChipSelected]}
          disabled={props.submitting || props.dispositionSaved}
          onPress={() => setDisposition(option)}
        >
          <Ionicons name="ellipse" size={7} color={colors.muted} />
          <Text style={[styles.filterChipText, disposition?.uuid === option.uuid && styles.filterChipTextSelected]}>
            {node.label}
          </Text>
        </Pressable>
      );
    }

    return (
      <View key={nodePath}>
        <Pressable
          style={[styles.dispositionListRow, { marginLeft: depth * 12 }]}
          onPress={() => setExpandedDispositions((current) => {
            const next = new Set(current);
            if (next.has(nodePath)) next.delete(nodePath); else next.add(nodePath);
            return next;
          })}
        >
          <Ionicons name={isExpanded ? "chevron-down" : "chevron-forward"} size={16} color={colors.muted} />
          <Text style={[styles.filterChipText, styles.dispositionParentText]}>{node.label}</Text>
        </Pressable>
        {isExpanded ? renderDispositionTree(node.children, nodePath, depth + 1) : null}
      </View>
    );
  });

  return (
    <ScrollView contentContainerStyle={styles.wrapUpScreen} showsVerticalScrollIndicator={false}>
      <View style={styles.wrapUpHeader}>
        <Text style={styles.wrapUpEyebrow}>AFTER CALL WORK</Text>
        <Text style={styles.wrapUpTitle}>Wrap Up: {props.callerName ?? "Caller"}</Text>
        <Text style={styles.wrapUpMeta}>Call duration {formatDuration(props.durationSeconds)} · {props.callerNumber ?? "Number unavailable"}</Text>
      </View>

      <View style={styles.wrapUpSection}>
        {props.leadPanel}
        <Text style={styles.mockSectionLabel}>{props.dispositionSaved ? "DISPOSITION SAVED" : "DISPOSITION"}</Text>
        <View style={styles.searchInput}>
          <Ionicons name="search-outline" size={17} color={colors.muted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search disposition..."
            placeholderTextColor={colors.faint}
            style={styles.searchTextInput}
          />
          {search ? <Pressable onPress={() => setSearch("")} hitSlop={8}><Ionicons name="close-circle" size={17} color={colors.muted} /></Pressable> : null}
        </View>
        <View style={styles.dispositionList}>
          {props.dispositionsLoading ? <ActivityIndicator color={colors.brandA} /> : props.dispositions.length === 0 ? (
            <Text style={styles.crmSyncText}>No dispositions are configured for this campaign.</Text>
          ) : visibleDispositionTree.length === 0 ? (
            <Text style={styles.crmSyncText}>No dispositions match your search.</Text>
          ) : renderDispositionTree(visibleDispositionTree)}
        </View>
      </View>

      <View style={styles.wrapUpSection}>
        <Text style={styles.mockSectionLabel}>NOTES</Text>
        <TextInput
          editable={!props.submitting && !props.notesSaved}
          value={notes}
          onChangeText={setNotes}
          placeholder="Add call notes for the ticket…"
          placeholderTextColor={colors.faint}
          multiline
          textAlignVertical="top"
          style={styles.notesInput}
        />
      </View>

      <View style={styles.crmSyncCard}>
        <Ionicons name="accessibility-outline" size={17} color={colors.muted} />
        <Text style={styles.crmSyncText}>Disposition and notes will be saved on submit.</Text>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={props.nextLeadRequested ? "Save & Next Lead" : "Submit & Go Ready"}
        accessibilityState={{ disabled: !disposition || !!props.submitting, busy: !!props.submitting }}
        style={[styles.submitWrapButton, (!disposition || props.submitting) && styles.submitWrapButtonDisabled]}
        disabled={!disposition || props.submitting}
        onPress={() => disposition && props.onFinish({ disposition, notes, nextLead: props.nextLeadRequested })}
      >
        {props.submitting ? <ActivityIndicator color="#fff" /> : <><Ionicons name="checkmark" size={18} color="#fff" /><Text style={styles.endCallText}>{props.nextLeadRequested ? "Save & Next Lead" : "Submit & Go Ready"}</Text></>}
      </Pressable>
    </ScrollView>
  );
}
