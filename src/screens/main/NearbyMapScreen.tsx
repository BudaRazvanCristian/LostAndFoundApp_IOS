import React, { useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MapView, { Marker } from "react-native-maps";
import { Ionicons } from "@expo/vector-icons";
import { NativeStackScreenProps } from "@react-navigation/native-stack";

import { colors } from "../../constants/colors";
import { radii, shadows, spacing } from "../../constants/spacing";
import { useItems } from "../../context/ItemsContext";
import { useUserLocation } from "../../context/LocationContext";
import type { MainStackParamList } from "../../navigation/MainNavigator";
import {
  Coordinates,
  FALLBACK_REGION,
  distanceLabelFor,
  hasCoordinates,
} from "../../services/locationService";
import { Item, ItemStatus } from "../../types/item";

type NearbyMapScreenProps = NativeStackScreenProps<MainStackParamList, "NearbyMap">;
type Filter = "All" | ItemStatus;
type MappedItem = Item & Coordinates;

const FILTERS: Filter[] = ["All", "Lost", "Found"];
const NEARBY_DELTA = 0.05;

const markerColor = (status: ItemStatus) => (status === "Lost" ? colors.accent : colors.primary);

/** Map of every active Lost / Found post, centred on the user when their location is known. */
const NearbyMapScreen: React.FC<NearbyMapScreenProps> = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const { lostItems, foundItems } = useItems();
  const { userLocation, isLocating, locateUser } = useUserLocation();
  const mapRef = useRef<MapView>(null);
  const [filter, setFilter] = useState<Filter>("All");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const items = useMemo<MappedItem[]>(() => {
    const source = filter === "Lost" ? lostItems : filter === "Found" ? foundItems : [...lostItems, ...foundItems];
    return source.filter((item): item is MappedItem => hasCoordinates(item));
  }, [filter, foundItems, lostItems]);

  const selected = items.find((item) => item.id === selectedId) ?? null;

  const initialRegion = userLocation
    ? { ...userLocation, latitudeDelta: NEARBY_DELTA, longitudeDelta: NEARBY_DELTA }
    : FALLBACK_REGION;

  const fitToItems = () => {
    if (items.length === 0) return;
    mapRef.current?.fitToCoordinates(
      items.map(({ latitude, longitude }) => ({ latitude, longitude })),
      { edgePadding: { top: 160, right: 60, bottom: 240, left: 60 }, animated: true },
    );
  };

  const handleMapReady = () => {
    // Without the user's position, show all posts instead of the whole country.
    if (!userLocation) fitToItems();
  };

  const goToMyLocation = async () => {
    const coords = await locateUser({ ask: true });
    if (coords) {
      mapRef.current?.animateToRegion(
        { ...coords, latitudeDelta: NEARBY_DELTA, longitudeDelta: NEARBY_DELTA },
        450,
      );
    }
  };

  const selectItem = (item: MappedItem) => {
    setSelectedId(item.id);
    mapRef.current?.animateCamera({ center: { latitude: item.latitude, longitude: item.longitude } }, { duration: 350 });
  };

  return (
    <View style={styles.screen}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={initialRegion}
        showsUserLocation
        showsMyLocationButton={false}
        showsCompass={false}
        toolbarEnabled={false}
        onMapReady={handleMapReady}
        onPress={(event) => {
          // On iOS a marker tap also reaches the map; only a tap on empty map clears the selection.
          if (event.nativeEvent.action !== "marker-press") setSelectedId(null);
        }}
      >
        {items.map((item) => {
          const isSelected = item.id === selectedId;
          return (
            <Marker
              key={`${item.id}-${isSelected ? "on" : "off"}`}
              coordinate={{ latitude: item.latitude, longitude: item.longitude }}
              onPress={() => selectItem(item)}
              tracksViewChanges={false}
              zIndex={isSelected ? 2 : 1}
            >
              <View
                style={[
                  styles.marker,
                  { backgroundColor: markerColor(item.status) },
                  isSelected && styles.markerSelected,
                ]}
              >
                <Ionicons
                  name={item.status === "Lost" ? "help" : "checkmark"}
                  size={isSelected ? 18 : 14}
                  color={colors.surface}
                />
              </View>
            </Marker>
          );
        })}
      </MapView>

      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <View style={styles.headerRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => navigation.goBack()}
            style={styles.roundButton}
          >
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </Pressable>
          <View style={styles.titlePill}>
            <Text style={styles.title}>Explore nearby</Text>
            <Text style={styles.subtitle}>
              {items.length} {items.length === 1 ? "post" : "posts"} on the map
            </Text>
          </View>
        </View>
        <View style={styles.filters}>
          {FILTERS.map((option) => {
            const active = option === filter;
            return (
              <Pressable
                key={option}
                onPress={() => {
                  setFilter(option);
                  setSelectedId(null);
                }}
                style={[styles.filterChip, active && styles.filterChipActive]}
              >
                {option !== "All" ? (
                  <View style={[styles.filterDot, { backgroundColor: markerColor(option) }]} />
                ) : null}
                <Text style={[styles.filterText, active && styles.filterTextActive]}>{option}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Floating controls + selected post */}
      <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing.lg }]}>
        <View style={styles.controls}>
          <Pressable accessibilityLabel="Show all posts" onPress={fitToItems} style={styles.roundButton}>
            <Ionicons name="scan-outline" size={20} color={colors.text} />
          </Pressable>
          <Pressable accessibilityLabel="Go to my location" onPress={goToMyLocation} style={styles.roundButton}>
            {isLocating ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Ionicons name="navigate" size={20} color={colors.primary} />
            )}
          </Pressable>
        </View>

        {selected ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate("Details", { item: selected })}
            style={({ pressed }) => [styles.previewCard, pressed && styles.previewPressed]}
          >
            <Image source={{ uri: selected.imageUri }} style={styles.previewImage} />
            <View style={styles.previewBody}>
              <View style={[styles.statusPill, { backgroundColor: markerColor(selected.status) }]}>
                <Text style={styles.statusPillText}>{selected.status}</Text>
              </View>
              <Text style={styles.previewTitle} numberOfLines={1}>
                {selected.title}
              </Text>
              <Text style={styles.previewMeta} numberOfLines={1}>
                {[distanceLabelFor(userLocation, selected), selected.location].filter(Boolean).join(" · ")}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.textSubtle} />
          </Pressable>
        ) : items.length === 0 ? (
          <View style={styles.previewCard}>
            <Text style={styles.emptyText}>No posts with a map location yet.</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.backgroundDark,
  },
  marker: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    ...shadows.md,
  },
  markerSelected: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 3,
  },
  header: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  roundButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    ...shadows.md,
  },
  titlePill: {
    flex: 1,
    height: 46,
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    ...shadows.md,
  },
  title: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
  },
  subtitle: {
    fontSize: 12,
    color: colors.textMuted,
  },
  filters: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    ...shadows.sm,
  },
  filterChipActive: {
    backgroundColor: colors.text,
  },
  filterDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  filterText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.text,
  },
  filterTextActive: {
    color: colors.surface,
  },
  bottom: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  controls: {
    alignSelf: "flex-end",
    gap: spacing.sm,
  },
  previewCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    ...shadows.xl,
  },
  previewPressed: {
    opacity: 0.92,
  },
  previewImage: {
    width: 64,
    height: 64,
    borderRadius: radii.md,
    backgroundColor: colors.backgroundDark,
  },
  previewBody: {
    flex: 1,
    gap: 3,
  },
  statusPill: {
    alignSelf: "flex-start",
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.surface,
  },
  previewTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
  },
  previewMeta: {
    fontSize: 13,
    color: colors.textMuted,
  },
  emptyText: {
    flex: 1,
    textAlign: "center",
    color: colors.textMuted,
    fontSize: 14,
  },
});

export default NearbyMapScreen;
