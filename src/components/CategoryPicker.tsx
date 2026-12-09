import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { CATEGORIES } from "../constants/categories";
import { colors } from "../constants/colors";
import { radii, spacing } from "../constants/spacing";

export interface CategoryPickerProps {
  value: string;
  onChange: (value: string) => void;
}

/** Category chips with icons. A category outside the list (from older posts) is kept as its own chip. */
const CategoryPicker: React.FC<CategoryPickerProps> = ({ value, onChange }) => {
  const trimmed = value.trim();
  const isCustom =
    trimmed.length > 0 &&
    !CATEGORIES.some((option) => option.label.toLowerCase() === trimmed.toLowerCase());

  const options = isCustom
    ? [{ label: trimmed, icon: "pricetag-outline" as const }, ...CATEGORIES]
    : CATEGORIES;

  return (
    <View style={styles.wrap}>
      {options.map((option) => {
        const selected = option.label.toLowerCase() === trimmed.toLowerCase();
        return (
          <Pressable
            key={option.label}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.label)}
            style={({ pressed }) => [
              styles.chip,
              selected && styles.chipSelected,
              pressed && styles.chipPressed,
            ]}
          >
            <Ionicons
              name={option.icon}
              size={16}
              color={selected ? colors.primaryDark : colors.textMuted}
            />
            <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  chipPressed: {
    transform: [{ scale: 0.97 }],
  },
  chipText: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  chipTextSelected: {
    color: colors.primaryDark,
  },
});

export default CategoryPicker;
