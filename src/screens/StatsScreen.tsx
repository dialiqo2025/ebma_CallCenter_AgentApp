import { Text, View } from "react-native";

import { PayloadBlock } from "../components/PayloadBlock";
import { styles } from "../theme/styles";
import type { DashboardSnapshot } from "../types";

export function StatsScreen(props: { dashboard: DashboardSnapshot }) {
  return (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>Raw backend payloads</Text>
      <PayloadBlock title="Call waiting count" payload={props.dashboard.waitingCount} />
      <PayloadBlock title="Call statistics" payload={props.dashboard.callStatistics} />
      <PayloadBlock title="Agent today stats" payload={props.dashboard.agentTodayStats} />
    </View>
  );
}
