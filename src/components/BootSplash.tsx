import { useEffect, useRef } from "react";
import { Animated, Image, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

import { styles } from "../theme/styles";

export function BootSplash() {
  const entrance = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(entrance, {
      toValue: 1,
      duration: 760,
      useNativeDriver: true,
    }).start();
  }, [entrance]);

  const logoTransform = entrance.interpolate({
    inputRange: [0, 1],
    outputRange: [0.72, 1],
  });
  const logoOpacity = entrance.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
  });
  return (
    <View style={styles.bootContainer}>
      <Animated.View style={{ opacity: logoOpacity, transform: [{ scale: logoTransform }] }}>
        <Image
          source={require("../../assets/ebma-login-logo.png")}
          style={styles.bootBrandLogo}
          resizeMode="contain"
        />
      </Animated.View>
      <Animated.View style={[styles.bootLoadingTrack, { opacity: logoOpacity }]}>
        <LinearGradient colors={["#5B4FE9", "#9B5CF6"]} style={styles.bootLoadingProgress} />
      </Animated.View>
    </View>
  );
}
