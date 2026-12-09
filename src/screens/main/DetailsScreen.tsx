import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  Alert,
  Linking,
  Platform,
} from "react-native";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AppButton from "../../components/AppButton";
import MatchCard from "../../components/MatchCard";
import type { PostMatch } from "../../types/match";
import { colors } from "../../constants/colors";
import { radii, shadows, spacing } from "../../constants/spacing";
import { MainStackParamList } from "../../navigation/MainNavigator";
import { useAuth } from "../../context/AuthContext";
import { useItems } from "../../context/ItemsContext";
import * as apiService from "../../services/apiService";
import { useUserLocation } from "../../context/LocationContext";
import { distanceInKm, formatDistance, hasCoordinates } from "../../services/locationService";

// Load react-native-maps defensively to avoid startup crash if native setup is incomplete.
let mapsLib: any;
try {
  mapsLib = require("react-native-maps");
} catch {
  mapsLib = null;
}

const MapView = mapsLib?.default;
const Marker = mapsLib?.Marker;

const HERO_HEIGHT = 320;

type DetailsScreenProps = NativeStackScreenProps<MainStackParamList, "Details">;

const DetailsScreen: React.FC<DetailsScreenProps> = ({ navigation, route }) => {
  const { item } = route.params;
  const { user } = useAuth();
  const { refreshItems } = useItems();
  const { userLocation } = useUserLocation();
  const insets = useSafeAreaInsets();
  // Drives the top bar: transparent over the photo, solid with the title once the photo scrolls away.
  const scrollY = useRef(new Animated.Value(0)).current;
  const headerOpacity = scrollY.interpolate({
    inputRange: [HERO_HEIGHT - 120, HERO_HEIGHT - 40],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });
  const [isDeleting, setIsDeleting] = useState(false);
  const [isContacting, setIsContacting] = useState(false);

  const isOwner = useMemo(() => {
    return Boolean(user?.id && item.userId && user.id === item.userId);
  }, [item.userId, user?.id]);

  const [isResolved, setIsResolved] = useState(Boolean(item.isResolved));
  const [resolvedAt, setResolvedAt] = useState<string | null>(item.resolvedAt ?? null);
  const [isUpdatingResolved, setIsUpdatingResolved] = useState(false);

  const [matches, setMatches] = useState<PostMatch[]>([]);
  const [isLoadingMatches, setIsLoadingMatches] = useState(false);
  const [matchesError, setMatchesError] = useState<string | null>(null);
  const oppositeStatus = item.status === "Lost" ? "Found" : "Lost";

  const loadMatches = useCallback(async () => {
    if (!user) return;

    setIsLoadingMatches(true);
    setMatchesError(null);
    try {
      setMatches(await apiService.getPostMatches(item.id));
    } catch (error) {
      setMatchesError(error instanceof Error ? error.message : "Failed to load matches");
    } finally {
      setIsLoadingMatches(false);
    }
  }, [item.id, user]);

  useEffect(() => {
    loadMatches().catch(() => undefined);
  }, [loadMatches]);

  const updateResolved = async (resolved: boolean) => {
    try {
      setIsUpdatingResolved(true);
      const updated = await apiService.setPostResolved(item.id, resolved);
      setIsResolved(Boolean(updated.isResolved));
      setResolvedAt(updated.resolvedAt ?? null);
      navigation.setParams({
        item: {
          ...item,
          isResolved: updated.isResolved,
          resolvedAt: updated.resolvedAt,
        },
      });
      await refreshItems();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to update post";
      Alert.alert("Update failed", message);
    } finally {
      setIsUpdatingResolved(false);
    }
  };

  const handleToggleResolved = () => {
    if (isResolved) {
      Alert.alert(
        "Mark as not returned",
        "The post will be visible again in the lists and in possible matches.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Mark as active", onPress: () => updateResolved(false) },
        ],
      );
      return;
    }

    Alert.alert(
      "Mark as returned",
      item.status === "Lost"
        ? "Did you get your item back? The post will be hidden from the lists."
        : "Did the item reach its owner? The post will be hidden from the lists.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Yes, returned", onPress: () => updateResolved(true) },
      ],
    );
  };

  const resolvedDateLabel = useMemo(() => {
    if (!resolvedAt) return null;
    const parsed = new Date(resolvedAt);
    return Number.isNaN(parsed.getTime())
      ? null
      : parsed.toLocaleDateString(undefined, {
          day: "numeric",
          month: "short",
          year: "numeric",
        });
  }, [resolvedAt]);

  // The phone number stays hidden until someone asks for it, then a second tap calls it.
  const [phoneVisible, setPhoneVisible] = useState(false);
  const handlePhonePress = () => {
    if (!phoneVisible) {
      setPhoneVisible(true);
      return;
    }
    Linking.openURL(`tel:${item.phoneNumber.replace(/[^+\d]/g, "")}`).catch(() => {
      Alert.alert("Can't place a call", "Calling is not available on this device.");
    });
  };

  const handleEdit = () => {
    navigation.navigate("EditPost", { item });
  };

  const handleContactOwner = async () => {
    if (!item.userId) {
      Alert.alert("Chat unavailable", "This post does not have a valid owner.");
      return;
    }

    try {
      setIsContacting(true);
      const conversation = await apiService.createOrGetConversation(item.id, item.userId);

      navigation.navigate("ChatThread", {
        conversationId: conversation.id,
        otherUserName: conversation.otherUser?.displayName || item.ownerName,
        postTitle: item.title,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to open chat";
      Alert.alert("Chat error", message);
    } finally {
      setIsContacting(false);
    }
  };

  const handleDelete = () => {
    Alert.alert(
      "Delete post",
      "Are you sure you want to delete this post? This action cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              setIsDeleting(true);
              await apiService.deletePost(item.id);
              await refreshItems();
              Alert.alert("Post deleted", "Your post was deleted successfully.");
              navigation.goBack();
            } catch (error) {
              const message = error instanceof Error ? error.message : "Failed to delete post";
              Alert.alert("Delete failed", message);
            } finally {
              setIsDeleting(false);
            }
          },
        },
      ],
    );
  };

  const distanceLabel =
    userLocation && hasCoordinates(item) ? `${formatDistance(distanceInKm(userLocation, item))} away` : null;

  const openDirections = async () => {
    if (!hasCoordinates(item)) return;
    const { latitude: lat, longitude: lng } = item;
    const url =
      Platform.OS === "ios"
        ? `http://maps.apple.com/?daddr=${lat},${lng}&dirflg=w`
        : `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=walking`;
    try {
      await Linking.openURL(url);
    } catch (error) {
      console.error("Failed to open directions:", error);
      Alert.alert("Map unavailable", "Unable to open maps on this device.");
    }
  };

  const openExternalMap = async () => {
    if (typeof item.latitude !== "number" || typeof item.longitude !== "number") {
      return;
    }

    const lat = item.latitude;
    const lng = item.longitude;
    const label = encodeURIComponent(item.location || item.title || "Lost and Found");

    const mapUrl =
      Platform.OS === "ios"
        ? `http://maps.apple.com/?ll=${lat},${lng}&q=${label}`
        : `geo:${lat},${lng}?q=${lat},${lng}(${label})`;

    try {
      await Linking.openURL(mapUrl);
    } catch (error) {
      console.error("Failed to open external maps app:", error);
      Alert.alert("Map unavailable", "Unable to open maps on this device.");
    }
  };

  return (
    <View style={styles.screen}>
      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.sm }]}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: true,
        })}
      >
        <View style={styles.heroWrap}>
          <Image source={{ uri: item.imageUri }} style={styles.heroImage} />

          <View style={[styles.statusBadge, isResolved && styles.statusBadgeResolved]}>
            <Text style={styles.statusBadgeText}>{isResolved ? "Returned" : item.status}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.title}>{item.title}</Text>

          {isResolved && (
            <View style={styles.resolvedBanner}>
              <Ionicons name="checkmark-circle" size={22} color={colors.primaryDark} />
              <View style={styles.resolvedBannerText}>
                <Text style={styles.resolvedTitle}>Returned to its owner</Text>
                <Text style={styles.resolvedSubtitle}>
                  {resolvedDateLabel ? `Marked as returned on ${resolvedDateLabel}. ` : ""}
                  This post is no longer shown in the lists.
                </Text>
              </View>
            </View>
          )}

          <View style={styles.metaRow}>
            <View style={styles.metaChip}>
              <View style={styles.metaIcon}>
                <Ionicons name="pricetag-outline" size={16} color={colors.primaryDark} />
              </View>
              <View style={styles.metaTextWrap}>
                <Text style={styles.metaChipLabel}>Category</Text>
                <Text style={styles.metaChipValue} numberOfLines={1}>
                  {item.category}
                </Text>
              </View>
            </View>
            <View style={styles.metaChip}>
              <View style={styles.metaIcon}>
                <Ionicons name="calendar-outline" size={16} color={colors.primaryDark} />
              </View>
              <View style={styles.metaTextWrap}>
                <Text style={styles.metaChipLabel}>{item.status === "Lost" ? "Lost on" : "Found on"}</Text>
                <Text style={styles.metaChipValue} numberOfLines={1}>
                  {item.date}
                </Text>
              </View>
            </View>
          </View>

          <Text style={styles.sectionTitle}>Description</Text>
          <Text style={styles.description}>{item.description}</Text>

          <View style={styles.matchesSection}>
            <View style={styles.matchesHeader}>
              <Ionicons name="sparkles" size={16} color={colors.primaryDark} />
              <Text style={styles.matchesTitle}>
                {isOwner ? "Possible matches for your item" : "Possible matches"}
              </Text>
            </View>
            <Text style={styles.matchesHint}>
              Compared automatically using the AI photo analysis, color, brand, location and date.
            </Text>

            {isLoadingMatches && matches.length === 0 ? (
              <View style={styles.matchesState}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.matchesStateText}>
                  Looking for {oppositeStatus.toLowerCase()} items...
                </Text>
              </View>
            ) : matchesError ? (
              <View style={styles.matchesState}>
                <Text style={styles.matchesStateText}>Could not load matches.</Text>
                <Pressable onPress={() => loadMatches()} style={styles.retryButton}>
                  <Text style={styles.retryButtonText}>Try again</Text>
                </Pressable>
              </View>
            ) : matches.length === 0 ? (
              <View style={styles.matchesState}>
                <Ionicons name="search-outline" size={20} color={colors.textSubtle} />
                <Text style={styles.matchesStateText}>
                  There are no possible matches for this item yet.
                  {isOwner && !isResolved ? " You will get a notification when one is posted." : ""}
                </Text>
              </View>
            ) : (
              matches.map((match) => (
                <MatchCard
                  key={match.item.id}
                  match={match}
                  onPress={() => navigation.push("Details", { item: match.item })}
                />
              ))
            )}
          </View>

          {typeof item.latitude === "number" && typeof item.longitude === "number" && (
            <>
              <Text style={styles.sectionTitle}>Map location</Text>
              {MapView ? (
                <View style={styles.mapWrap}>
                  <MapView
                    style={styles.map}
                    initialRegion={{
                      latitude: item.latitude,
                      longitude: item.longitude,
                      latitudeDelta: 0.02,
                      longitudeDelta: 0.02,
                    }}
                    onPress={openExternalMap}
                    scrollEnabled={false}
                    zoomEnabled={false}
                    pitchEnabled={false}
                    rotateEnabled={false}
                  >
                    {Marker ? (
                      <Marker
                        coordinate={{
                          latitude: item.latitude,
                          longitude: item.longitude,
                        }}
                        title={item.title}
                        description={item.location}
                      />
                    ) : null}
                  </MapView>
                </View>
              ) : (
                <View style={styles.mapUnavailableWrap}>
                  <Text style={styles.mapUnavailableText}>
                    Map module not ready. Rebuild app after native install.
                  </Text>
                </View>
              )}
              <View style={styles.placeRow}>
                <View style={styles.placeIcon}>
                  <Ionicons name="location" size={18} color={colors.primaryDark} />
                </View>
                <View style={styles.placeTextWrap}>
                  <Text style={styles.placeText} numberOfLines={2}>
                    {item.location}
                  </Text>
                  {distanceLabel ? <Text style={styles.placeDistance}>{distanceLabel}</Text> : null}
                </View>
              </View>
              <View style={styles.mapActions}>
                <Pressable
                  onPress={openDirections}
                  style={({ pressed }) => [styles.mapActionPrimary, pressed && styles.mapActionPressed]}
                >
                  <Ionicons name="navigate" size={16} color={colors.surface} />
                  <Text style={styles.mapActionPrimaryText}>Directions</Text>
                </Pressable>
                <Pressable
                  onPress={openExternalMap}
                  style={({ pressed }) => [styles.mapActionSecondary, pressed && styles.mapActionPressed]}
                >
                  <Ionicons name="map-outline" size={16} color={colors.primaryDark} />
                  <Text style={styles.mapActionSecondaryText}>Open in Maps</Text>
                </Pressable>
              </View>
            </>
          )}

          <Text style={styles.sectionTitle}>Reported by</Text>
          <View style={styles.ownerCard}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{item.ownerName.slice(0, 1)}</Text>
            </View>
            <View style={styles.ownerTextWrap}>
              <Text style={styles.ownerName}>{item.ownerName}</Text>
              <Text style={styles.ownerSubtitle}>Verified community member</Text>
              {item.phoneNumber ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={phoneVisible ? `Call ${item.phoneNumber}` : "Show phone number"}
                  onPress={handlePhonePress}
                  disabled={isOwner}
                  style={({ pressed }) => [styles.phoneButton, pressed && styles.mapActionPressed]}
                >
                  <Ionicons name="call" size={15} color={colors.primaryDark} />
                  <Text style={styles.phoneButtonText}>
                    {phoneVisible || isOwner ? item.phoneNumber : "Show number"}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          {!isOwner && !isResolved && (
            <AppButton
              title={isContacting ? "Opening chat..." : "Contact owner"}
              onPress={handleContactOwner}
              disabled={isContacting}
              style={styles.primaryButton}
            />
          )}

          {isOwner && (
            <>
              <AppButton
                title={
                  isUpdatingResolved
                    ? "Saving..."
                    : isResolved
                    ? "Mark as not returned"
                    : "Mark as returned"
                }
                onPress={handleToggleResolved}
                variant={isResolved ? "secondary" : "primary"}
                disabled={isUpdatingResolved || isDeleting}
                style={styles.primaryButton}
              />
              <AppButton
                title="Edit post"
                onPress={handleEdit}
                variant="secondary"
                disabled={isDeleting}
                style={styles.editButton}
              />
              <AppButton
                title={isDeleting ? "Deleting..." : "Delete post"}
                onPress={handleDelete}
                variant="danger"
                disabled={isDeleting}
                style={styles.deleteButton}
              />
            </>
          )}
        </View>
      </Animated.ScrollView>

      {/* Top bar stays put so "back" is always one tap away. */}
      <View pointerEvents="box-none" style={[styles.topBar, { paddingTop: insets.top }]}>
        <Animated.View
          pointerEvents="none"
          style={[styles.topBarBackground, { opacity: headerOpacity }]}
        />
        <View pointerEvents="box-none" style={styles.topBarRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={8}
            onPress={() => navigation.goBack()}
            style={({ pressed }) => [styles.backButton, pressed && styles.backButtonPressed]}
          >
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </Pressable>
          <Animated.Text style={[styles.topBarTitle, { opacity: headerOpacity }]} numberOfLines={1}>
            {item.title}
          </Animated.Text>
          <View style={styles.topBarSpacer} />
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.huge,
  },
  heroWrap: {
    position: "relative",
    marginBottom: spacing.lg,
  },
  heroImage: {
    width: "100%",
    height: HERO_HEIGHT,
    borderRadius: radii.xl,
    backgroundColor: colors.borderSoft,
  },
  topBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
  },
  topBarBackground: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
    ...shadows.sm,
  },
  topBarRow: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg + spacing.sm,
    gap: spacing.md,
  },
  topBarTitle: {
    flex: 1,
    textAlign: "center",
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
  },
  topBarSpacer: {
    width: 40,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    ...shadows.sm,
  },
  backButtonPressed: {
    opacity: 0.85,
  },
  statusBadge: {
    position: "absolute",
    right: 16,
    bottom: 16,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.overlay,
  },
  statusBadgeResolved: {
    backgroundColor: colors.primaryDark,
  },
  resolvedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primaryLight,
    borderRadius: radii.lg,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  resolvedBannerText: {
    flex: 1,
  },
  resolvedTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.primaryDark,
    marginBottom: 2,
  },
  resolvedSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  statusBadgeText: {
    color: colors.surface,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    ...shadows.card,
  },
  title: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "800",
    color: colors.text,
    marginBottom: spacing.md,
  },
  metaRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  metaChip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    padding: spacing.md,
  },
  metaIcon: {
    width: 32,
    height: 32,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primarySoft,
  },
  metaTextWrap: {
    flex: 1,
  },
  metaChipLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  metaChipValue: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.text,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: colors.text,
    marginBottom: spacing.sm,
    marginTop: spacing.xs,
  },
  description: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.textMuted,
    marginBottom: spacing.lg,
  },
  matchesSection: {
    marginBottom: spacing.lg,
  },
  matchesHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 4,
  },
  matchesTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: colors.text,
  },
  matchesHint: {
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: spacing.md,
  },
  matchesState: {
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  matchesStateText: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: "center",
  },
  retryButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
    backgroundColor: colors.primarySoft,
  },
  retryButtonText: {
    color: colors.primaryDark,
    fontSize: 12,
    fontWeight: "700",
  },
  mapWrap: {
    borderRadius: radii.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.borderSoft,
    marginBottom: spacing.sm,
  },
  map: {
    width: "100%",
    height: 180,
  },
  mapUnavailableWrap: {
    minHeight: 100,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  mapUnavailableText: {
    color: colors.textMuted,
    fontSize: 13,
    textAlign: "center",
  },
  placeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  placeIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  placeTextWrap: {
    flex: 1,
  },
  placeText: {
    fontSize: 15,
    fontWeight: "600",
    color: colors.text,
  },
  placeDistance: {
    marginTop: 2,
    fontSize: 13,
    fontWeight: "600",
    color: colors.primaryDark,
  },
  mapActions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  mapActionPrimary: {
    flex: 1,
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: radii.lg,
    backgroundColor: colors.primary,
  },
  mapActionPrimaryText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.surface,
  },
  mapActionSecondary: {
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
  mapActionSecondaryText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.primaryDark,
  },
  mapActionPressed: {
    opacity: 0.85,
  },
  ownerCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    borderRadius: radii.lg,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.md,
  },
  avatarText: {
    fontSize: 18,
    fontWeight: "800",
    color: colors.primaryDark,
  },
  ownerTextWrap: {
    flex: 1,
  },
  ownerName: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
    marginBottom: 2,
  },
  ownerSubtitle: {
    fontSize: 13,
    color: colors.textMuted,
  },
  phoneButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.full,
    backgroundColor: colors.primarySoft,
    alignSelf: "flex-start",
    marginTop: spacing.sm,
  },
  phoneButtonText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.primaryDark,
  },
  primaryButton: {
    marginTop: spacing.xs,
  },
  editButton: {
    marginTop: spacing.sm,
  },
  deleteButton: {
    marginTop: spacing.sm,
  },
});

export default DetailsScreen;
