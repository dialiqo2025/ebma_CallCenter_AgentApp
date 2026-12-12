import { Ionicons } from "@expo/vector-icons";
import { Pressable, Text, View } from "react-native";

import { colors } from "../theme/colors";
import { styles } from "../theme/styles";
import type { TabKey } from "../types";

function TabButton(props: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="tab" accessibilityLabel={props.label} accessibilityState={{ selected: props.selected }} onPress={props.onPress} style={[styles.tabButton, props.selected && styles.tabButtonSelected, props.disabled && styles.tabButtonDisabled]}>
      <Ionicons name={props.icon} size={18} color={props.disabled ? colors.faint : props.selected ? colors.brandB : colors.muted} />
      <Text style={[styles.tabLabel, props.selected && styles.tabLabelSelected, props.disabled && styles.tabLabelDisabled]}>{props.label}</Text>
    </Pressable>
  );
}

export function BottomTabBar(props: {
  selectedTab: TabKey;
  onChange: (tab: TabKey) => void;
}) {
  const highlightedTab = ["missedCalls", "dialer"].includes(props.selectedTab) ? "home" : props.selectedTab;

  return (
    <View style={styles.tabBar}>
      <TabButton icon="person-outline" label="Home" selected={highlightedTab === "home"} onPress={() => props.onChange("home")} />
      <TabButton icon="people-outline" label="Leads" selected={highlightedTab === "leads"} onPress={() => props.onChange("leads")} />
      <TabButton icon="time-outline" label="History" selected={highlightedTab === "history"} onPress={() => props.onChange("history")} />
      <TabButton icon="person-circle-outline" label="Profile" selected={highlightedTab === "profile"} onPress={() => props.onChange("profile")} />
    </View>
  );
}
