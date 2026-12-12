import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { useEffect, useState } from "react";

import { colors } from "../theme/colors";
import { styles } from "../theme/styles";
import type { FollowUpItem } from "../types";

export function MissedCallsScreen(props: {
  followUps: FollowUpItem[];
  loading: boolean;
  onRefresh: () => void;
  onSearch: (value: string) => void;
  onBack: () => void;
}) {
  const [search, setSearch] = useState("");

  useEffect(() => {
    const timeout = setTimeout(() => props.onSearch(search.trim()), 350);
    return () => clearTimeout(timeout);
  }, [search]);

  return (
    <View style={styles.missedCallsScreen}>
      <View style={styles.missedCallsHeader}>
        <Pressable style={styles.missedCallsBackButton} onPress={props.onBack} hitSlop={8}>
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </Pressable>
        <View style={styles.missedCallsTitleBlock}>
          <Text style={styles.mockTitle}>Missed Calls</Text>
          <Text style={styles.missedCallsSubtitle}>Follow-ups and recent call activity</Text>
        </View>
        <Pressable style={styles.historyRefreshButton} onPress={props.onRefresh} hitSlop={8}>
          <Ionicons name="refresh-outline" size={19} color={colors.text} />
        </Pressable>
      </View>

      <View style={styles.searchInput}>
        <Ionicons name="search-outline" size={17} color={colors.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search extension or caller"
          placeholderTextColor={colors.faint}
          keyboardType="phone-pad"
          style={styles.searchTextInput}
        />
        {search ? <Pressable onPress={() => setSearch("")}><Ionicons name="close-circle" size={17} color={colors.muted} /></Pressable> : null}
      </View>

      <View style={styles.missedCallsList}>
        {props.loading ? <ActivityIndicator color={colors.brandB} style={styles.missedCallsLoader} /> : null}
        {!props.loading ? props.followUps.map((item) => (
          <View key={item.id} style={styles.missedCallCard}>
            <View style={[styles.missedCallIcon, styles.missedCallIconFollowUp]}>
              <Ionicons name="calendar-outline" size={18} color={colors.acw} />
            </View>
            <View style={styles.missedCallTextBlock}>
              <Text style={styles.historyName}>{item.name}</Text>
              <Text style={styles.historyMeta}>{item.number} · {item.dateTime}</Text>
              <Text style={styles.missedCallComment} numberOfLines={1}>{item.comment}</Text>
            </View>
            <View style={styles.missedCallStatus}>
              <Text style={styles.dispositionText}>{item.status}</Text>
              <Text style={styles.missedCallType}>{item.type}</Text>
            </View>
          </View>
        )) : null}
        {!props.loading && props.followUps.length === 0 ? (
          <Text style={styles.helpText}>No records found for this agent.</Text>
        ) : null}
      </View>
    </View>
  );
}
