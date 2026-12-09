import React, { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import MapView, { Marker } from "react-native-maps";
import { Ionicons } from "@expo/vector-icons";

import LocationPickerModal from "./LocationPickerModal";
import { colors } from "../../constants/colors";
import { radii, shadows, spacing } from "../../constants/spacing";
import { useUserLocation } from "../../context/LocationContext";
import {
  PickedLocation,
  STREET_DELTA,
  distanceInKm,
  getAddressForCoordinates,
} from "../../services/locationService";

export interface LocationFieldProps {
  value: PickedLocation | null;
  onChange: (location: PickedLocation) => void;
  /** Title shown in the picker, e.g. "Where did you lose it?". */
  pickerTitle?: string;
}

/** Form field that shows the chosen spot on a small map and opens the full picker to change it. */
const LocationField: React.FC<LocationFieldProps> = ({ value, onChange, pickerTitle }) => {
  const { userLocation, locateUser } = useUserLocation();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [isUsingCurrent, setIsUsingCurrent] = useState(false);

  const useCurrentLocation = async () => {
    setIsUsingCurrent(true);
    try {
      const coords = await locateUser({ ask: true });
      if (!coords) return;
      const address = await getAddressForCoordinates(coords);
      onChange({ ...coords, address: address ?? "My current location" });
    } finally {
      setIsUsingCurrent(false);
    }
  };

  const isAtUser = Boolean(value && userLocation && distanceInKm(value, userLocation) < 0.03);

  return (
    <>
      {value ? (
        <View style={styles.selectedCard}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change location on the map"
            onPress={() => setPickerOpen(true)}
            style={styles.previewWrap}
          >
            <View pointerEvents="none" style={styles.preview}>
              <MapView
                key={`${value.latitude},${value.longitude}`}
                style={StyleSheet.absoluteFill}
                initialRegion={{ ...value, latitudeDelta: STREET_DELTA, longitudeDelta: STREET_DELTA }}
                scrollEnabled={false}
                zoomEnabled={false}
                pitchEnabled={false}
                rotateEnabled={false}
                toolbarEnabled={false}
              >
                <Marker coordinate={value} tracksViewChanges={false}>
                  <View style={styles.marker}>
                    <Ionicons name="location-sharp" size={16} color={colors.surface} />
                  </View>
                </Marker>
              </MapView>
            </View>
            <View style={styles.adjustChip}>
              <Ionicons name="move" size={13} color={colors.text} />
              <Text style={styles.adjustChipText}>Tap to adjust</Text>
            </View>
          </Pressable>

          <View style={styles.addressRow}>
            <Ionicons name="location" size={18} color={colors.primaryDark} />
            <View style={styles.addressTextWrap}>
              <Text style={styles.addressText} numberOfLines={2}>
                {value.address}
              </Text>
              {isAtUser ? <Text style={styles.addressMeta}>Your current location</Text> : null}
            </View>
            <Pressable onPress={() => setPickerOpen(true)} hitSlop={8}>
              <Text style={styles.changeText}>Change</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.emptyCard}>
          <View style={styles.emptyHeader}>
            <View style={styles.emptyIcon}>
              <Ionicons name="map" size={20} color={colors.primaryDark} />
            </View>
            <View style={styles.emptyTextWrap}>
              <Text style={styles.emptyTitle}>Add the location</Text>
              <Text style={styles.emptySubtitle}>
                The more precise the pin, the easier it is to find a match.
              </Text>
            </View>
          </View>
          <View style={styles.actionsRow}>
            <Pressable
              accessibilityRole="button"
              onPress={useCurrentLocation}
              disabled={isUsingCurrent}
              style={({ pressed }) => [styles.actionPrimary, pressed && styles.pressed]}
            >
              {isUsingCurrent ? (
                <ActivityIndicator size="small" color={colors.surface} />
              ) : (
                <Ionicons name="navigate" size={16} color={colors.surface} />
              )}
              <Text style={styles.actionPrimaryText}>My location</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setPickerOpen(true)}
              style={({ pressed }) => [styles.actionSecondary, pressed && styles.pressed]}
            >
              <Ionicons name="map-outline" size={16} color={colors.primaryDark} />
              <Text style={styles.actionSecondaryText}>Choose on map</Text>
            </Pressable>
          </View>
        </View>
      )}

      <LocationPickerModal
        visible={pickerOpen}
        initialLocation={value}
        title={pickerTitle}
        onClose={() => setPickerOpen(false)}
        onConfirm={(location) => {
          setPickerOpen(false);
          onChange(location);
        }}
      />
    </>
  );
};

const styles = StyleSheet.create({
  selectedCard: {
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    backgroundColor: colors.background,
    overflow: "hidden",
  },
  previewWrap: {
    height: 150,
  },
  preview: {
    flex: 1,
  },
  marker: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    ...shadows.md,
  },
  adjustChip: {
    position: "absolute",
    right: spacing.sm,
    bottom: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radii.full,
    backgroundColor: "rgba(255, 255, 255, 0.92)",
    ...shadows.sm,
  },
  adjustChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.text,
  },
  addressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.surface,
  },
  addressTextWrap: {
    flex: 1,
  },
  addressText: {
    fontSize: 15,
    fontWeight: "600",
    color: colors.text,
  },
  addressMeta: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "600",
    color: colors.primaryDark,
  },
  changeText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.primary,
  },
  emptyCard: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.xl,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: colors.primaryLight,
    backgroundColor: colors.background,
  },
  emptyHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  emptyIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTextWrap: {
    flex: 1,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
  },
  emptySubtitle: {
    marginTop: 2,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
  actionsRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  actionPrimary: {
    flex: 1,
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: radii.lg,
    backgroundColor: colors.primary,
  },
  actionPrimaryText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.surface,
  },
  actionSecondary: {
    flex: 1,
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.primaryLight,
    backgroundColor: colors.surface,
  },
  actionSecondaryText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.primaryDark,
  },
  pressed: {
    opacity: 0.85,
  },
});

export default LocationField;
