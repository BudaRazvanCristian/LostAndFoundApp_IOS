import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Keyboard,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MapView, { Region } from "react-native-maps";
import { Ionicons } from "@expo/vector-icons";

import AppButton from "../AppButton";
import { colors } from "../../constants/colors";
import { radii, shadows, spacing } from "../../constants/spacing";
import { useUserLocation } from "../../context/LocationContext";
import {
  Coordinates,
  FALLBACK_REGION,
  PickedLocation,
  PlaceResult,
  STREET_DELTA,
  distanceInKm,
  formatDistance,
  getAddressForCoordinates,
  searchPlaces,
} from "../../services/locationService";

export interface LocationPickerModalProps {
  visible: boolean;
  initialLocation?: PickedLocation | null;
  /** Small label above the address, e.g. "Where did you lose it?". */
  title?: string;
  onClose: () => void;
  onConfirm: (location: PickedLocation) => void;
}

const streetRegion = (coords: Coordinates): Region => ({
  ...coords,
  latitudeDelta: STREET_DELTA,
  longitudeDelta: STREET_DELTA,
});

/** Points closer than ~25 m are treated as the same spot. */
const isSameSpot = (a: Coordinates, b: Coordinates) => distanceInKm(a, b) < 0.025;

const fallbackAddress = (coords: Coordinates) =>
  `Pinned location (${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)})`;

/**
 * Full-screen location picker: the user moves the map under a fixed centre pin (like ride-hailing
 * apps), searches for an address, or jumps to their current position. The address under the pin is
 * filled in automatically.
 */
const LocationPickerModal: React.FC<LocationPickerModalProps> = ({
  visible,
  initialLocation,
  title = "Item location",
  onClose,
  onConfirm,
}) => {
  const insets = useSafeAreaInsets();
  const { userLocation, isLocating, locateUser } = useUserLocation();

  const mapRef = useRef<MapView>(null);
  const searchInputRef = useRef<TextInput>(null);
  const [startRegion, setStartRegion] = useState<Region>(FALLBACK_REGION);
  const [mapKey, setMapKey] = useState(0);
  const [center, setCenter] = useState<Coordinates | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [isResolving, setIsResolving] = useState(false);
  const [isMoving, setIsMoving] = useState(false);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);

  // When we move the map to a point whose address we already know, skip reverse geocoding it.
  const knownAddressRef = useRef<PickedLocation | null>(null);
  const geocodeRequestRef = useRef(0);
  const isMovingRef = useRef(false);
  const pinLift = useRef(new Animated.Value(0)).current;

  const moveTo = useCallback((coords: Coordinates, knownAddress?: string) => {
    knownAddressRef.current = knownAddress ? { ...coords, address: knownAddress } : null;
    mapRef.current?.animateToRegion(streetRegion(coords), 450);
  }, []);

  // Reset every time the picker opens.
  useEffect(() => {
    if (!visible) return;

    setQuery("");
    setResults([]);
    setIsMoving(false);
    isMovingRef.current = false;
    pinLift.setValue(0);

    if (initialLocation) {
      knownAddressRef.current = initialLocation;
      setStartRegion(streetRegion(initialLocation));
      setCenter(initialLocation);
      setAddress(initialLocation.address);
    } else if (userLocation) {
      knownAddressRef.current = null;
      setStartRegion(streetRegion(userLocation));
      setCenter(userLocation);
      setAddress(null);
    } else {
      knownAddressRef.current = null;
      setStartRegion(FALLBACK_REGION);
      setCenter(null);
      setAddress(null);
      // Nothing to start from: ask for the user's position (this may show the permission prompt).
      locateUser({ ask: true })
        .then((coords) => coords && moveTo(coords))
        .catch(() => undefined);
    }
    setMapKey((key) => key + 1);
    // Only when the modal opens; later changes of the user's position must not move the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const animatePin = (lifted: boolean) => {
    Animated.spring(pinLift, {
      toValue: lifted ? 1 : 0,
      useNativeDriver: true,
      speed: 20,
      bounciness: lifted ? 0 : 10,
    }).start();
  };

  const handleRegionChange = () => {
    if (isMovingRef.current) return;
    isMovingRef.current = true;
    setIsMoving(true);
    animatePin(true);
  };

  const handleRegionChangeComplete = async (region: Region) => {
    isMovingRef.current = false;
    setIsMoving(false);
    animatePin(false);

    const coords = { latitude: region.latitude, longitude: region.longitude };
    // The fallback view of the whole country is not a real choice yet.
    if (region.latitudeDelta > 1) return;
    setCenter(coords);

    const known = knownAddressRef.current;
    if (known && isSameSpot(known, coords)) {
      setAddress(known.address);
      setIsResolving(false);
      return;
    }
    knownAddressRef.current = null;

    const requestId = ++geocodeRequestRef.current;
    setIsResolving(true);
    const resolved = await getAddressForCoordinates(coords);
    if (requestId !== geocodeRequestRef.current) return;
    setAddress(resolved);
    setIsResolving(false);
  };

  // Debounced place search.
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      setResults([]);
      setIsSearching(false);
      return;
    }

    let active = true;
    setIsSearching(true);
    const timeout = setTimeout(async () => {
      try {
        const found = await searchPlaces(trimmed, center ?? userLocation);
        if (active) setResults(found);
      } catch {
        if (active) setResults([]);
      } finally {
        if (active) setIsSearching(false);
      }
    }, 450);

    return () => {
      active = false;
      clearTimeout(timeout);
    };
    // The search should not re-run just because the map moved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const selectResult = (result: PlaceResult) => {
    Keyboard.dismiss();
    // Clear the native field too: on iOS the blur can otherwise restore the typed text.
    searchInputRef.current?.clear();
    setQuery("");
    setResults([]);
    setAddress(result.address);
    setCenter(result);
    moveTo(result, result.address);
  };

  const goToMyLocation = async () => {
    const coords = await locateUser({ ask: true });
    if (coords) moveTo(coords);
  };

  const confirm = () => {
    if (!center) return;
    onConfirm({ ...center, address: address ?? fallbackAddress(center) });
  };

  const showResults = searchFocused && query.trim().length >= 3;
  const pinTranslate = pinLift.interpolate({ inputRange: [0, 1], outputRange: [0, -14] });
  const shadowScale = pinLift.interpolate({ inputRange: [0, 1], outputRange: [1, 0.6] });

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <View style={styles.screen}>
        <MapView
          key={mapKey}
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          initialRegion={startRegion}
          showsUserLocation
          showsMyLocationButton={false}
          showsCompass={false}
          toolbarEnabled={false}
          onRegionChange={handleRegionChange}
          onRegionChangeComplete={handleRegionChangeComplete}
          onPanDrag={() => Keyboard.dismiss()}
        />

        {/* Fixed pin in the middle of the map; its tip marks the chosen point. Apple Maps centres the
            region inside the safe area, so the pin layer uses the same insets. */}
        <View
          pointerEvents="none"
          style={[styles.pinLayer, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
        >
          <Animated.View style={[styles.pinShadow, { transform: [{ scale: shadowScale }] }]} />
          <Animated.View style={[styles.pin, { transform: [{ translateY: pinTranslate }] }]}>
            <View style={styles.pinHead}>
              <Ionicons name="location-sharp" size={22} color={colors.surface} />
            </View>
            <View style={styles.pinStem} />
          </Animated.View>
        </View>

        {/* Header: close + search */}
        <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
          <View style={styles.headerRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={onClose}
              style={styles.roundButton}
            >
              <Ionicons name="close" size={22} color={colors.text} />
            </Pressable>
            <View style={styles.searchBox}>
              <Ionicons name="search" size={18} color={colors.textMuted} />
              <TextInput
                ref={searchInputRef}
                style={styles.searchInput}
                placeholder="Search an address or place"
                placeholderTextColor={colors.textSubtle}
                value={query}
                onChangeText={setQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                returnKeyType="search"
                autoCorrect={false}
              />
              {isSearching ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : query.length > 0 ? (
                <Pressable accessibilityLabel="Clear search" onPress={() => setQuery("")} hitSlop={8}>
                  <Ionicons name="close-circle" size={18} color={colors.textSubtle} />
                </Pressable>
              ) : null}
            </View>
          </View>

          {showResults && (
            <View style={styles.results}>
              {results.length === 0 ? (
                <Text style={styles.noResults}>
                  {isSearching ? "Searching..." : "No places found. Try a street, a city or a landmark."}
                </Text>
              ) : (
                <FlatList
                  data={results}
                  keyExtractor={(result) => result.id}
                  keyboardShouldPersistTaps="handled"
                  ItemSeparatorComponent={ResultSeparator}
                  renderItem={({ item: result }) => (
                    <Pressable
                      onPress={() => selectResult(result)}
                      style={({ pressed }) => [styles.resultRow, pressed && styles.resultRowPressed]}
                    >
                      <View style={styles.resultIcon}>
                        <Ionicons name="location-outline" size={18} color={colors.primaryDark} />
                      </View>
                      <View style={styles.resultText}>
                        <Text style={styles.resultTitle} numberOfLines={1}>
                          {result.title}
                        </Text>
                        {result.subtitle ? (
                          <Text style={styles.resultSubtitle} numberOfLines={1}>
                            {result.subtitle}
                          </Text>
                        ) : null}
                      </View>
                      {userLocation ? (
                        <Text style={styles.resultDistance}>
                          {formatDistance(distanceInKm(userLocation, result))}
                        </Text>
                      ) : null}
                    </Pressable>
                  )}
                />
              )}
            </View>
          )}
        </View>

        {/* Bottom sheet */}
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Use my current location"
            onPress={goToMyLocation}
            style={styles.locateButton}
          >
            {isLocating ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Ionicons name="navigate" size={20} color={colors.primary} />
            )}
          </Pressable>

          <Text style={styles.sheetLabel}>{title}</Text>
          <View style={styles.addressRow}>
            <View style={styles.addressIcon}>
              <Ionicons name="location" size={18} color={colors.primaryDark} />
            </View>
            <View style={styles.addressTextWrap}>
              {!center ? (
                <Text style={styles.addressPlaceholder}>Search, or zoom in on the map to choose a spot</Text>
              ) : isMoving || isResolving ? (
                <View style={styles.resolvingRow}>
                  <ActivityIndicator size="small" color={colors.textMuted} />
                  <Text style={styles.addressPlaceholder}>Finding address...</Text>
                </View>
              ) : (
                <Text style={styles.addressText} numberOfLines={2}>
                  {address ?? fallbackAddress(center)}
                </Text>
              )}
              {center && userLocation && !isMoving ? (
                <Text style={styles.addressMeta}>
                  {isSameSpot(center, userLocation)
                    ? "Your current location"
                    : `${formatDistance(distanceInKm(userLocation, center))} from you`}
                </Text>
              ) : null}
            </View>
          </View>
          <Text style={styles.sheetHint}>Drag the map to place the pin exactly where it happened.</Text>
          <AppButton
            title="Confirm location"
            size="large"
            onPress={confirm}
            disabled={!center || isMoving || isResolving}
          />
        </View>
      </View>
    </Modal>
  );
};

const ResultSeparator = () => <View style={styles.resultSeparator} />;

const PIN_HEAD = 40;
const PIN_STEM = 12;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.backgroundDark,
  },
  pinLayer: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  pin: {
    // Twice the pin's height with the pin in the top half: the stem's tip lands on the map centre.
    height: (PIN_HEAD + PIN_STEM) * 2,
    alignItems: "center",
  },
  pinHead: {
    width: PIN_HEAD,
    height: PIN_HEAD,
    borderRadius: PIN_HEAD / 2,
    backgroundColor: colors.primary,
    borderWidth: 3,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    ...shadows.lg,
  },
  pinStem: {
    width: 3,
    height: PIN_STEM,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    backgroundColor: colors.primaryDark,
  },
  pinShadow: {
    position: "absolute",
    width: 14,
    height: 6,
    borderRadius: 7,
    backgroundColor: "rgba(17, 24, 39, 0.3)",
  },
  header: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: spacing.lg,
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
  searchBox: {
    flex: 1,
    height: 46,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    ...shadows.md,
  },
  searchInput: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
  },
  results: {
    marginTop: spacing.sm,
    maxHeight: 320,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    paddingVertical: spacing.xs,
    ...shadows.lg,
  },
  noResults: {
    padding: spacing.lg,
    color: colors.textMuted,
    fontSize: 14,
    textAlign: "center",
  },
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  resultRowPressed: {
    backgroundColor: colors.background,
  },
  resultIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  resultText: {
    flex: 1,
  },
  resultTitle: {
    fontSize: 15,
    fontWeight: "600",
    color: colors.text,
  },
  resultSubtitle: {
    marginTop: 2,
    fontSize: 13,
    color: colors.textMuted,
  },
  resultDistance: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.textMuted,
  },
  resultSeparator: {
    height: 1,
    marginLeft: 64,
    backgroundColor: colors.borderSoft,
  },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: spacing.xl,
    paddingHorizontal: spacing.xl,
    gap: spacing.md,
    borderTopLeftRadius: radii.xxl,
    borderTopRightRadius: radii.xxl,
    backgroundColor: colors.surface,
    ...shadows.xl,
  },
  locateButton: {
    position: "absolute",
    right: spacing.lg,
    top: -62,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    ...shadows.lg,
  },
  sheetLabel: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: colors.textMuted,
  },
  addressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  addressIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  addressTextWrap: {
    flex: 1,
    minHeight: 40,
    justifyContent: "center",
  },
  addressText: {
    fontSize: 17,
    fontWeight: "700",
    color: colors.text,
  },
  addressPlaceholder: {
    fontSize: 15,
    color: colors.textMuted,
  },
  addressMeta: {
    marginTop: 2,
    fontSize: 13,
    color: colors.primaryDark,
    fontWeight: "600",
  },
  resolvingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  sheetHint: {
    fontSize: 13,
    color: colors.textSubtle,
  },
});

export default LocationPickerModal;
