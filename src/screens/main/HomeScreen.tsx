import React, { useCallback, useState } from "react";
import { FlatList, StyleSheet, Text, TouchableOpacity, View, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";

import ItemCard from "../../components/ItemCard";
import ItemCardSkeleton from "../../components/ItemCardSkeleton";
import ScreenContainer from "../../components/ScreenContainer";
import { colors } from "../../constants/colors";
import { useItems } from "../../context/ItemsContext";
import { useUserLocation } from "../../context/LocationContext";
import { distanceLabelFor } from "../../services/locationService";
import { getPostStats } from "../../services/apiService";
import { spacing, shadows } from "../../constants/spacing";
import { Item } from "../../types/item";
import type { MainStackParamList } from "../../navigation/MainNavigator";

const SkeletonRow: React.FC = () => (
  <View style={styles.skeletonRow}>
    <ItemCardSkeleton />
    <ItemCardSkeleton />
    <ItemCardSkeleton />
  </View>
);

const EmptyRow: React.FC<{ text: string }> = ({ text }) => (
  <View style={styles.emptyRow}>
    <Ionicons name="file-tray-outline" size={22} color={colors.textSubtle} />
    <Text style={styles.emptyText}>{text}</Text>
  </View>
);

const HomeScreen: React.FC = () => {
  const { lostItems, foundItems, refreshItems, isLoading } = useItems();
  const navigation = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const [returnedCount, setReturnedCount] = useState(0);
  const { userLocation } = useUserLocation();

  useFocusEffect(
    useCallback(() => {
      refreshItems().catch(() => undefined);
      getPostStats()
        .then((stats) => setReturnedCount(stats.returned))
        .catch(() => undefined);
    }, [refreshItems]),
  );

  const openDetails = (item: Item) => {
    navigation.navigate("Details", { item });
  };

  const handleViewAllLost = () => {
    navigation.navigate("AllLostItems", { layout: "vertical" });
  };

  const handleViewAllFound = () => {
    navigation.navigate("AllFoundItems", { layout: "vertical" });
  };

  return (
    <ScreenContainer style={styles.screen}>
      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerContent}>
            <Text style={styles.greeting}>Welcome back</Text>
            <Text style={styles.title}>Lost & Found</Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Explore posts on the map"
              style={[styles.iconButton, shadows.sm]}
              activeOpacity={0.7}
              onPress={() => navigation.navigate("NearbyMap")}
            >
              <Ionicons name="map" size={20} color={colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity style={[styles.iconButton, shadows.sm]} activeOpacity={0.7}>
              <Ionicons name="notifications" size={20} color={colors.primary} />
            </TouchableOpacity>
          </View>
        </View>

        {returnedCount > 0 && (
          <View style={styles.returnedBanner}>
            <Ionicons name="heart-circle" size={26} color={colors.primaryDark} />
            <Text style={styles.returnedText}>
              <Text style={styles.returnedCount}>{returnedCount}</Text>
              {returnedCount === 1 ? " item is" : " items are"} back with their owners thanks to the community
            </Text>
          </View>
        )}

        {/* Your Lost Items */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Recent Lost Items</Text>
            <TouchableOpacity onPress={handleViewAllLost} activeOpacity={0.6}>
              <Text style={styles.seeAllButton}>See all →</Text>
            </TouchableOpacity>
          </View>
          <FlatList
            data={lostItems}
            keyExtractor={(item) => item.id}
            ListEmptyComponent={
              isLoading ? (
                <SkeletonRow />
              ) : (
                <EmptyRow text="No lost items right now. New posts will show up here." />
              )
            }
            horizontal
            scrollEnabled={true}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.itemList}
            ItemSeparatorComponent={ItemSeparator}
            nestedScrollEnabled={true}
            renderItem={({ item }) => (
              <ItemCard
                title={item.title}
                imageUri={item.imageUri}
                status={item.status}
                distanceLabel={distanceLabelFor(userLocation, item)}
                onPress={() => openDetails(item)}
              />
            )}
          />
        </View>

        {/* Your Found Items */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Recent Found Items</Text>
            <TouchableOpacity onPress={handleViewAllFound} activeOpacity={0.6}>
              <Text style={styles.seeAllButton}>See all →</Text>
            </TouchableOpacity>
          </View>
          <FlatList
            data={foundItems}
            keyExtractor={(item) => item.id}
            ListEmptyComponent={
              isLoading ? (
                <SkeletonRow />
              ) : (
                <EmptyRow text="No found items right now. New posts will show up here." />
              )
            }
            horizontal
            scrollEnabled={true}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.itemList}
            ItemSeparatorComponent={ItemSeparator}
            nestedScrollEnabled={true}
            renderItem={({ item }) => (
              <ItemCard
                title={item.title}
                imageUri={item.imageUri}
                status={item.status}
                distanceLabel={distanceLabelFor(userLocation, item)}
                onPress={() => openDetails(item)}
              />
            )}
          />
        </View>

        {/* Footer Spacing */}
        <View style={{ height: spacing.huge }} />
      </ScrollView>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  skeletonRow: {
    flexDirection: "row",
    gap: spacing.md,
  },
  emptyRow: {
    width: 320,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: 20,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  emptyText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
  headerActions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  screen: {
    backgroundColor: colors.background,
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: spacing.huge,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.xxxl,
    paddingTop: spacing.xl,
    paddingBottom: spacing.lg,
  },
  headerContent: {
    flex: 1,
  },
  greeting: {
    fontSize: 14,
    fontWeight: "500",
    color: colors.textMuted,
    marginBottom: 4,
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    color: colors.text,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },
  returnedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.xxxl,
    marginBottom: spacing.xl,
    padding: spacing.md,
    borderRadius: 16,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primaryLight,
  },
  returnedText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  returnedCount: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.primaryDark,
  },
  section: {
    marginBottom: spacing.xxl,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.lg,
    paddingHorizontal: spacing.xxxl,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.text,
  },
  seeAllButton: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.primary,
  },
  itemList: {
    gap: spacing.md,
    paddingHorizontal: spacing.xxxl,
    paddingRight: spacing.xxxl,
  },
  listSeparator: {
    width: spacing.md,
  },
});

const ItemSeparator = () => <View style={styles.listSeparator} />;

export default HomeScreen;
