import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";

import { colors } from "../constants/colors";
import { radii, shadows, spacing } from "../constants/spacing";

/** Grey placeholder with the same shape as ItemCard, pulsing while posts load. */
const ItemCardSkeleton: React.FC = () => {
  const pulse = useRef(new Animated.Value(0.55)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 700,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.55,
          duration: 700,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View
      accessibilityLabel="Loading"
      style={[styles.card, { opacity: pulse }]}
    >
      <View style={styles.image} />
      <View style={styles.content}>
        <View style={[styles.line, styles.badge]} />
        <View style={[styles.line, styles.title]} />
        <View style={[styles.line, styles.subtitle]} />
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  card: {
    width: 160,
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    overflow: "hidden",
    ...shadows.md,
  },
  image: {
    height: 120,
    backgroundColor: colors.backgroundDark,
  },
  content: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  line: {
    height: 10,
    borderRadius: radii.full,
    backgroundColor: colors.backgroundDark,
  },
  badge: {
    width: 44,
    height: 18,
  },
  title: {
    width: "85%",
  },
  subtitle: {
    width: "45%",
  },
});

export default ItemCardSkeleton;
