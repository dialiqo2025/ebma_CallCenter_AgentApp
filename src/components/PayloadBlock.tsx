import { Text, View } from "react-native";

import { styles } from "../theme/styles";

export function PayloadBlock(props: { title: string; payload: unknown }) {
  return (
    <View style={styles.payloadBlock}>
      <Text style={styles.payloadTitle}>{props.title}</Text>
      <Text style={styles.payloadText}>{JSON.stringify(props.payload, null, 2)}</Text>
    </View>
  );
}
