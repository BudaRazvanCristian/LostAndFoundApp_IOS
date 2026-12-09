import React, { useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "../constants/colors";
import { radii, shadows, spacing } from "../constants/spacing";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Formats a date the way posts store it, e.g. "May 24, 2026" (search and matching rely on it). */
export const formatPostDate = (date: Date) =>
  `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;

/** Reads a stored post date ("May 24, 2026", "May 24 2026" or ISO). Returns null if it can't. */
export const parsePostDate = (value: string): Date | null => {
  const text = value.trim();
  if (!text) return null;

  const match = text.match(/^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/);
  if (match) {
    const monthIndex = MONTHS.findIndex((month) =>
      month.toLowerCase().startsWith(match[1].toLowerCase().slice(0, 3)),
    );
    if (monthIndex >= 0) {
      return new Date(Number(match[3]), monthIndex, Number(match[2]));
    }
  }

  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const startOfToday = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
};

const daysAgo = (days: number) => {
  const date = startOfToday();
  date.setDate(date.getDate() - days);
  return date;
};

const QUICK_PICKS = [
  { label: "Today", days: 0 },
  { label: "Yesterday", days: 1 },
  { label: "2 days ago", days: 2 },
];

export interface DateFieldProps {
  /** Stored date text, e.g. "May 24, 2026"; empty when nothing is chosen yet. */
  value: string;
  onChange: (value: string) => void;
  /** Heading of the calendar sheet, e.g. "When did you lose it?". */
  title?: string;
}

/** Date input that opens the native calendar instead of asking the user to type a date. */
const DateField: React.FC<DateFieldProps> = ({ value, onChange, title = "Choose a date" }) => {
  const insets = useSafeAreaInsets();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<Date>(startOfToday());

  const selected = parsePostDate(value);
  const maximumDate = new Date();

  const openPicker = () => {
    const initial = selected ?? startOfToday();
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value: initial,
        mode: "date",
        maximumDate,
        onChange: (event, date) => {
          if (event.type === "set" && date) onChange(formatPostDate(date));
        },
      });
      return;
    }
    setDraft(initial);
    setSheetOpen(true);
  };

  const confirm = () => {
    onChange(formatPostDate(draft));
    setSheetOpen(false);
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={value ? `Date, ${value}. Tap to change` : "Choose a date"}
        onPress={openPicker}
        style={({ pressed }) => [styles.field, pressed && styles.fieldPressed]}
      >
        <View style={styles.iconWrap}>
          <Ionicons name="calendar-outline" size={18} color={colors.primaryDark} />
        </View>
        <Text style={[styles.value, !value && styles.placeholder]} numberOfLines={1}>
          {value || "Select a date"}
        </Text>
        <Ionicons name="chevron-down" size={18} color={colors.textSubtle} />
      </Pressable>

      <View style={styles.quickRow}>
        {QUICK_PICKS.map((pick) => {
          const label = formatPostDate(daysAgo(pick.days));
          const active = value === label;
          return (
            <Pressable
              key={pick.label}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => onChange(label)}
              style={[styles.quickChip, active && styles.quickChipActive]}
            >
              <Text style={[styles.quickChipText, active && styles.quickChipTextActive]}>
                {pick.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {Platform.OS === "ios" ? (
        <Modal
          visible={sheetOpen}
          transparent
          animationType="slide"
          onRequestClose={() => setSheetOpen(false)}
        >
          <View style={styles.backdrop}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setSheetOpen(false)} />
            <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
              <View style={styles.handle} />
              <View style={styles.sheetHeader}>
                <Pressable hitSlop={10} onPress={() => setSheetOpen(false)}>
                  <Text style={styles.cancelText}>Cancel</Text>
                </Pressable>
                <Text style={styles.sheetTitle}>{title}</Text>
                <Pressable hitSlop={10} onPress={confirm}>
                  <Text style={styles.doneText}>Done</Text>
                </Pressable>
              </View>
              <DateTimePicker
                value={draft}
                mode="date"
                display="inline"
                maximumDate={maximumDate}
                accentColor={colors.primary}
                themeVariant="light"
                onChange={(_, date) => {
                  if (date) setDraft(date);
                }}
                style={styles.calendar}
              />
              <Text style={styles.sheetSummary}>{formatPostDate(draft)}</Text>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
};

const styles = StyleSheet.create({
  field: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    borderRadius: 16,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.background,
  },
  fieldPressed: {
    borderColor: colors.primaryLight,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primarySoft,
  },
  value: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    fontWeight: "600",
  },
  placeholder: {
    color: colors.textSubtle,
    fontWeight: "400",
  },
  quickRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  quickChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  quickChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  quickChipText: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  quickChipTextActive: {
    color: colors.primaryDark,
  },
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: colors.overlay,
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xxl,
    borderTopRightRadius: radii.xxl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    ...shadows.lg,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 5,
    borderRadius: radii.full,
    backgroundColor: colors.border,
    marginBottom: spacing.md,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
  },
  cancelText: {
    fontSize: 15,
    color: colors.textMuted,
  },
  doneText: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.primaryDark,
  },
  calendar: {
    alignSelf: "stretch",
  },
  sheetSummary: {
    textAlign: "center",
    fontSize: 13,
    color: colors.textMuted,
    marginTop: spacing.xs,
  },
});

export default DateField;
