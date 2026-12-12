import { useEffect, useRef } from "react";
import { Animated, Text } from "react-native";

import { colors } from "../theme/colors";
import { styles } from "../theme/styles";

export function PulseAvatar(props: {
  initials: string;
  size?: "home" | "incoming" | "active";
  status?: "ready" | "notready";
}) {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1200,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ]),
    );

    animation.start();
    return () => animation.stop();
  }, [pulse]);

  const scale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.32],
  });
  const opacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.45, 0],
  });

  const ringStyle =
    props.size === "incoming"
      ? styles.incomingRing
      : props.size === "active"
        ? styles.activeCallRing
        : undefined;
  const textStyle =
    props.size === "incoming"
      ? styles.incomingInitials
      : props.size === "active"
        ? styles.activeCallInitials
        : undefined;
  const pulseColor = props.size === "incoming" || props.size === "active"
    ? colors.brandB
    : props.status === "notready" ? colors.danger : colors.success;
  const homeStatusStyle = props.size === "home"
    ? { borderColor: pulseColor }
    : null;
  const homeTextStyle = props.size === "home"
    ? { color: pulseColor }
    : null;

  return (
    <Animated.View style={[styles.pulseAvatarWrap, ringStyle, homeStatusStyle]}>
      <Animated.View style={[styles.pulseWave, { backgroundColor: pulseColor, opacity, transform: [{ scale }] }]} />
      <Text style={[styles.statusInitials, textStyle, homeTextStyle]}>{props.initials}</Text>
    </Animated.View>
  );
}
