import { Modal, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { styles } from "../theme/styles";
import { colors } from "../theme/colors";

export type LoginSessionDialog = { kind: "confirm" | "error"; message: string };

export function LoginSessionModal({ dialog, onChoose }: {
  dialog: LoginSessionDialog | null;
  onChoose: (accepted: boolean) => void;
}) {
  return (
    <Modal visible={Boolean(dialog)} transparent animationType="fade" onRequestClose={() => onChoose(false)}>
      <View style={styles.breakModalBackdrop}>
        <View style={styles.breakModalCard} accessibilityViewIsModal>
          <View style={styles.breakModalIcon}>
            <Ionicons name={dialog?.kind === "confirm" ? "log-out-outline" : "alert-circle-outline"} size={36} color={colors.brandB} />
          </View>
          <Text style={styles.breakModalTitle}>{dialog?.kind === "confirm" ? "Already Logged In" : "Unable to Sign In"}</Text>
          <Text style={styles.breakModalHint}>{dialog?.message}</Text>
          {dialog?.kind === "confirm" ? (
            <>
              <Pressable accessibilityRole="button" style={styles.breakModalButton} onPress={() => onChoose(true)}>
                <Text style={styles.breakModalButtonText}>Force Logout & Sign In</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={styles.breakModalButton} onPress={() => onChoose(false)}>
                <Text style={styles.breakModalButtonText}>Cancel</Text>
              </Pressable>
            </>
          ) : (
            <Pressable accessibilityRole="button" style={styles.breakModalButton} onPress={() => onChoose(false)}>
              <Text style={styles.breakModalButtonText}>OK</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}
