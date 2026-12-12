import { Ionicons } from "@expo/vector-icons";
import { Text, View } from "react-native";

import { colors } from "../theme/colors";
import { styles } from "../theme/styles";
import type { AgentCampaign, AgentSession } from "../types";

export function CampaignsScreen(props: {
  session: AgentSession;
  campaigns: AgentCampaign[];
}) {
  return (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>Allowed campaigns</Text>
      {props.campaigns.length === 0 ? (
        <Text style={styles.helpText}>No campaigns loaded yet in this mobile session.</Text>
      ) : (
        props.campaigns.map((campaign) => (
          <View key={campaign.value} style={styles.listRow}>
            <View style={styles.listRowText}>
              <Text style={styles.listTitle}>{campaign.label}</Text>
              <Text style={styles.listSubtitle}>{campaign.value}</Text>
            </View>
            {campaign.value === props.session.campaignUuid ? (
              <Ionicons name="checkmark-circle" size={22} color={colors.success} />
            ) : null}
          </View>
        ))
      )}
    </View>
  );
}
