import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { useMemo, useState } from "react";

import { colors } from "../theme/colors";
import { styles } from "../theme/styles";
import type { CallHistoryItem } from "../types";

export function HistoryScreen(props: {
  history: CallHistoryItem[];
  loading?: boolean;
  onRefresh: () => void;
}) {
  const [activeFilter, setActiveFilter] = useState<"recent" | "inbound" | "outbound">("recent");
  const [search, setSearch] = useState("");
  const filteredHistory = useMemo(() => {
    const query = search.trim().toLowerCase();
    return props.history.filter((call) => {
      const matchesFilter = activeFilter === "recent" || call.dir === activeFilter;
      const matchesSearch = !query || call.number.toLowerCase().includes(query);
      return matchesFilter && matchesSearch;
    });
  }, [activeFilter, props.history, search]);

  return (
    <View style={styles.mockScreen}>
      <View style={styles.historyHeaderRow}>
        <Text style={styles.mockTitle}>Call History</Text>
        <Pressable style={styles.historyRefreshButton} onPress={props.onRefresh} hitSlop={8}>
          <Ionicons name="refresh-outline" size={19} color={colors.text} />
        </Pressable>
      </View>
      <View style={styles.historyTabRow}>
        {(["recent", "inbound", "outbound"] as const).map((filter) => (
          <Pressable
            key={filter}
            style={[styles.historyTab, activeFilter === filter && styles.historyTabSelected]}
            onPress={() => setActiveFilter(filter)}
          >
            <Text style={[styles.historyTabText, activeFilter === filter && styles.historyTabTextSelected]}>
              {filter === "recent" ? "Recent" : filter === "inbound" ? "Incoming" : "Outgoing"}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.searchInput}>
        <Ionicons name="search-outline" size={17} color={colors.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search extension"
          placeholderTextColor={colors.faint}
          keyboardType="phone-pad"
          style={styles.searchTextInput}
        />
      </View>

      <View style={styles.historyList}>
        {props.loading ? <ActivityIndicator color={colors.brandB} /> : null}
        {filteredHistory.map((call) => {
          const inbound = call.dir === "inbound";

          return (
            <View key={call.id} style={styles.historyCard}>
              <View style={[styles.historyIcon, inbound ? styles.historyIconInbound : styles.historyIconOutbound]}>
                <Ionicons name="call-outline" size={16} color={inbound ? colors.success : colors.acw} style={!inbound && styles.outboundIcon} />
              </View>
              <View style={styles.historyTextBlock}>
                <Text style={styles.historyName}>{call.name}</Text>
                <Text style={styles.historyMeta}>
                  {call.number} · {call.time} · {call.duration}
                </Text>
              </View>
              <View style={styles.dispositionChip}>
                <Text style={styles.dispositionText}>{call.disposition}</Text>
              </View>
            </View>
          );
        })}
        {!props.loading && filteredHistory.length === 0 ? (
          <Text style={styles.helpText}>
            {props.history.length === 0 ? "No call history found for this agent yet." : "No calls match this filter."}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
