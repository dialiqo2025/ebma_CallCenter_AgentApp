import { Pressable, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { colors } from "../theme/colors";
import { styles } from "../theme/styles";

export function LabeledInput(props: {
  label: string;
  value: string;
  placeholder: string;
  onChangeText: (value: string) => void;
  secureTextEntry?: boolean;
  showPasswordToggle?: boolean;
  secureTextVisible?: boolean;
  onToggleSecureTextVisibility?: () => void;
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
}) {
  return (
    <View style={styles.inputGroup}>
      <Text style={styles.fieldLabel}>{props.label}</Text>
      <View style={props.showPasswordToggle ? styles.inputWithAction : undefined}>
        <TextInput
          value={props.value}
          placeholder={props.placeholder}
          placeholderTextColor={colors.faint}
          onChangeText={props.onChangeText}
          secureTextEntry={props.secureTextEntry && !props.secureTextVisible}
          autoCapitalize={props.autoCapitalize}
          style={props.showPasswordToggle ? styles.inputFieldWithAction : styles.input}
        />
        {props.showPasswordToggle ? (
          <Pressable
            accessibilityRole="button"
            onPress={props.onToggleSecureTextVisibility}
            accessibilityLabel={props.secureTextVisible ? "Hide password" : "Show password"}
            hitSlop={8}
            style={styles.passwordToggle}
          >
            <Ionicons
              name={props.secureTextVisible ? "eye-off-outline" : "eye-outline"}
              size={21}
              color={colors.muted}
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
