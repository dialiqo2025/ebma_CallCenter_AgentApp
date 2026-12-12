import { Text, View } from "react-native";

import { styles } from "../theme/styles";
import { stringifyMetric } from "../utils/format";

export function Row(props: { label: string; value: unknown; mono?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{props.label}</Text>
      <Text style={[styles.rowValue, props.mono && styles.rowValueMono]}>{stringifyMetric(props.value)}</Text>
    </View>
  );
}
