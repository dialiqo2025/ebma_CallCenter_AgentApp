import { Pressable, Text, View } from "react-native";

import { Ionicons } from "@expo/vector-icons";
import * as Application from "expo-application";
import { Row } from "../components/Row";
import { colors } from "../theme/colors";
import { styles } from "../theme/styles";
import type { AgentSession } from "../types";

export function ProfileScreen(props: {
  session: AgentSession;
  submitting: boolean;
  onLogout: () => void;
}) {
  const agent = props.session.user?.agent_detail ?? {};
  const name = agent.full_name ?? agent.name ?? agent.username ?? "Agent";
  const extension = agent.extension_details?.[0]?.username ?? "Unknown";
  const version = Application.nativeApplicationVersion ?? "1.0.0";
  const buildNumber = Application.nativeBuildVersion;

  return (
    <View style={styles.profileScreen}>
      <View style={[styles.card, styles.profileCard]}>
      <View style={styles.profileHeading}>
        <View style={styles.profileAvatar}>
          <Ionicons name="person" size={24} color={colors.text} />
        </View>
        <View style={styles.profileHeadingText}>
          <Text style={styles.sectionTitle}>{name}</Text>
          <Text style={styles.profileSubtitle}>Signed in agent</Text>
        </View>
      </View>
      <Row label="Username" value={agent.username} />
      <Row label="Extension" value={extension} />
      <Row label="Email" value={agent.email} />
      <Row label="Domain" value={agent.tenant?.[0]?.domain ?? props.session.tenantDomain} />
      <View style={styles.profileVersion}>
        <Ionicons name="information-circle-outline" size={16} color={colors.muted} />
        <Text style={styles.profileVersionText}>
          Version {version}{buildNumber ? ` (${buildNumber})` : ""}
        </Text>
      </View>
      <Pressable style={[styles.dangerButton, styles.profileLogoutButton]} onPress={props.onLogout} disabled={props.submitting}>
        <Text style={styles.primaryButtonText}>{props.submitting ? "Logging out…" : "Logout"}</Text>
        <Ionicons name="log-out-outline" size={20} color="#fff" />
      </Pressable>
      </View>
    </View>
  );
}
