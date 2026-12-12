import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from "react-native";
import { useState } from "react";
import { Ionicons } from "@expo/vector-icons";

import { LabeledInput } from "../components/LabeledInput";
import { styles } from "../theme/styles";
import type { AgentCampaign, LoginFormState } from "../types";

export function LoginScreen(props: {
  form: LoginFormState;
  campaigns: AgentCampaign[];
  selectedCampaignUuid: string;
  loadingCampaigns: boolean;
  submitting: boolean;
  onFormChange: (patch: Partial<LoginFormState>) => void;
  onSelectCampaign: (campaignUuid: string) => void;
  onLoadCampaigns: () => void;
  onLogin: () => void;
}) {
  const [passwordVisible, setPasswordVisible] = useState(false);

  return (
    <ScrollView contentContainerStyle={styles.loginScroll}>
      <Image
        source={require("../../assets/ebma-login-logo.png")}
        style={styles.loginBrandLogo}
        resizeMode="contain"
      />
      <Text style={styles.subtitle}>Your omnichannel workspace for customer conversations.</Text>

      <View style={styles.card}>
        <LabeledInput
          label="Company Code"
          placeholder="Enter company code (optional)"
          value={props.form.companyCode}
          onChangeText={(value) => props.onFormChange({ companyCode: value })}
          autoCapitalize="none"
        />
        <LabeledInput
          label="User Name"
          placeholder="Enter your user name"
          value={props.form.username}
          onChangeText={(value) => props.onFormChange({ username: value })}
          autoCapitalize="none"
        />
        <LabeledInput
          label="Password"
          placeholder="••••••••"
          value={props.form.password}
          onChangeText={(value) => props.onFormChange({ password: value })}
          secureTextEntry
          showPasswordToggle
          secureTextVisible={passwordVisible}
          onToggleSecureTextVisibility={() => setPasswordVisible((visible) => !visible)}
        />

        <Pressable
          style={styles.rememberRow}
          onPress={() => props.onFormChange({ rememberMe: !props.form.rememberMe })}
        >
          <View style={[styles.checkbox, props.form.rememberMe && styles.checkboxChecked]}>
            {props.form.rememberMe ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
          </View>
          <Text style={styles.rememberText}>Remember Me</Text>
        </Pressable>

        <Pressable style={styles.secondaryButton} onPress={props.onLoadCampaigns} disabled={props.loadingCampaigns}>
          {props.loadingCampaigns ? (
            <ActivityIndicator color="#F2F3FB" />
          ) : (
            <Text style={styles.secondaryButtonText}>Load Campaigns</Text>
          )}
        </Pressable>

        <View style={styles.sectionGap}>
          <Text style={styles.fieldLabel}>Campaign</Text>
          {props.campaigns.length === 0 ? (
            <Text style={styles.helpText}>Load campaigns before signing in.</Text>
          ) : (
            <View style={styles.chipsWrap}>
              {props.campaigns.map((campaign) => {
                const selected = props.selectedCampaignUuid === campaign.value;
                return (
                  <Pressable key={campaign.value} onPress={() => props.onSelectCampaign(campaign.value)} style={[styles.chip, selected && styles.chipSelected]}>
                    <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{campaign.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        <Pressable style={styles.primaryButton} onPress={props.onLogin} disabled={props.submitting}>
          {props.submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Sign In</Text>}
        </Pressable>
      </View>
    </ScrollView>
  );
}
