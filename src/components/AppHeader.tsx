import { Image, Text, View } from "react-native";

import { colors } from "../theme/colors";
import { styles } from "../theme/styles";
import type { AgentCampaign, AgentSession } from "../types";

export function AppHeader(props: {
  session: AgentSession;
  campaigns: AgentCampaign[];
  sipRegistered: boolean;
}) {
  const agent = props.session.user?.agent_detail ?? {};
  const extension = agent.extension_details?.[0]?.username ?? "Unknown";
  const campaign = props.campaigns.find((item) => item.value === props.session.campaignUuid)?.label ??
    props.session.campaignLabel ??
    agent.campaign_name ??
    "Campaign";

  return (
    <View style={styles.appHeader}>
      <View style={styles.appHeaderIdentity}>
        <Image
          source={require("../../assets/ebma-login-logo.png")}
          style={styles.appHeaderBrandLogo}
          resizeMode="contain"
          accessibilityLabel="ebma"
        />
        <View style={styles.appHeaderBrandDivider} />
        <Text style={styles.appHeaderTitle} numberOfLines={1}>Ext. {extension} · {campaign}</Text>
      </View>
      <View style={styles.connectionStatus}>
        <View style={[styles.connectionDot, { backgroundColor: props.sipRegistered ? colors.success : colors.danger }]} />
        <Text style={[styles.connectionText, { color: props.sipRegistered ? colors.success : colors.danger }]}>
          {props.sipRegistered ? "Online" : "Offline"}
        </Text>
      </View>
    </View>
  );
}
