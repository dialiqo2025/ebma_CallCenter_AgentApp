import { Ionicons } from "@expo/vector-icons";
import { Text, View } from "react-native";

import { styles } from "../theme/styles";

export function MetricCard(props: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  tint: string;
}) {
  return (
    <View style={styles.metricCard}>
      <Ionicons name={props.icon} size={18} color={props.tint} />
      <Text style={styles.metricLabel}>{props.label}</Text>
      <Text style={styles.metricValue}>{props.value}</Text>
    </View>
  );
}
