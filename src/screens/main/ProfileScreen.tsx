import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import AppButton from "../../components/AppButton";
import { colors } from "../../constants/colors";
import { radii, spacing } from "../../constants/spacing";
import { useAuth } from "../../context/AuthContext";
import type { MainStackParamList } from "../../navigation/MainNavigator";
import { getPostsByUser } from "../../services/apiService";
import type { Item } from "../../types/item";

const ProfileScreen: React.FC = () => {
  const { user, logout } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [myPosts, setMyPosts] = useState<Item[]>([]);
  const [isLoadingPosts, setIsLoadingPosts] = useState(false);
  const [postsError, setPostsError] = useState<string | null>(null);

  const loadMyPosts = useCallback(async () => {
    if (!user?.id) return;

    setIsLoadingPosts(true);
    setPostsError(null);
    try {
      setMyPosts(await getPostsByUser(user.id));
    } catch (error) {
      setPostsError(error instanceof Error ? error.message : "Failed to load your posts");
    } finally {
      setIsLoadingPosts(false);
    }
  }, [user?.id]);

  // Reload every time the tab is opened, so status changes made in Details show up.
  useFocusEffect(
    useCallback(() => {
      loadMyPosts().catch(() => undefined);
    }, [loadMyPosts]),
  );

  const activeCount = myPosts.filter((post) => !post.isResolved).length;
  const returnedCount = myPosts.length - activeCount;

  const handleLogout = () => {
    Alert.alert("Log out", "Are you sure you want to log out?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Log out",
        style: "destructive",
        onPress: async () => {
          try {
            setIsLoggingOut(true);
            await logout();
          } catch (error) {
            const message = error instanceof Error ? error.message : "Failed to log out";
            Alert.alert("Logout failed", message);
          } finally {
            setIsLoggingOut(false);
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.backgroundTop} />
      <View style={styles.backgroundBottom} />
      <ScrollView style={styles.flex} contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.badge}>Account</Text>
          <Text style={styles.title}>Profile</Text>
          <Text style={styles.subtitle}>Review your account details and manage your session.</Text>
        </View>

        <View style={[styles.card, styles.cardSpacing]}>
          <View style={styles.postsHeader}>
            <Text style={styles.sectionTitleInline}>My posts</Text>
            {myPosts.length > 0 && (
              <Text style={styles.postsCounts}>
                {activeCount} active · {returnedCount} returned
              </Text>
            )}
          </View>

          {isLoadingPosts && myPosts.length === 0 ? (
            <ActivityIndicator color={colors.primary} style={styles.postsLoader} />
          ) : postsError ? (
            <Pressable onPress={() => loadMyPosts()}>
              <Text style={styles.postsEmpty}>Could not load your posts. Tap to try again.</Text>
            </Pressable>
          ) : myPosts.length === 0 ? (
            <Text style={styles.postsEmpty}>You have not posted any items yet.</Text>
          ) : (
            myPosts.map((post) => (
              <Pressable
                key={post.id}
                accessibilityRole="button"
                onPress={() => navigation.navigate("Details", { item: post })}
                style={({ pressed }) => [styles.postRow, pressed && styles.postRowPressed]}
              >
                <Image source={{ uri: post.imageUri }} style={styles.postImage} />
                <View style={styles.postBody}>
                  <Text style={styles.postTitle} numberOfLines={1}>
                    {post.title}
                  </Text>
                  <Text style={styles.postMeta} numberOfLines={1}>
                    {post.status} · {post.location}
                  </Text>
                </View>
                <View style={[styles.postBadge, post.isResolved ? styles.postBadgeReturned : styles.postBadgeActive]}>
                  {post.isResolved && <Ionicons name="checkmark" size={12} color={colors.textInverse} />}
                  <Text style={[styles.postBadgeText, post.isResolved && styles.postBadgeTextReturned]}>
                    {post.isResolved ? "Returned" : "Active"}
                  </Text>
                </View>
              </Pressable>
            ))
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Your details</Text>

          <View style={styles.fieldRow}>
            <Text style={styles.fieldLabel}>Name</Text>
            <Text style={styles.fieldValue}>{user?.displayName || "-"}</Text>
          </View>

          <View style={styles.fieldRow}>
            <Text style={styles.fieldLabel}>Email</Text>
            <Text style={styles.fieldValue}>{user?.email || "-"}</Text>
          </View>

          <View style={styles.fieldRow}>
            <Text style={styles.fieldLabel}>Phone</Text>
            <Text style={styles.fieldValue}>{user?.phone || "Not set"}</Text>
          </View>

          <View style={styles.fieldRow}>
            <Text style={styles.fieldLabel}>User ID</Text>
            <Text style={styles.fieldValueSmall}>{user?.id || "-"}</Text>
          </View>

          <View style={styles.divider} />

          <AppButton
            title={isLoggingOut ? "Logging out..." : "Log out"}
            onPress={handleLogout}
            variant="danger"
            disabled={isLoggingOut}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  backgroundTop: {
    position: "absolute",
    top: -120,
    right: -80,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: colors.primary,
    opacity: 0.12,
  },
  backgroundBottom: {
    position: "absolute",
    bottom: -140,
    left: -60,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: colors.primary,
    opacity: 0.1,
  },
  flex: {
    flex: 1,
  },
  container: {
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: spacing.huge,
  },
  cardSpacing: {
    marginBottom: spacing.lg,
  },
  postsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  sectionTitleInline: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
  },
  postsCounts: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.textMuted,
  },
  postsLoader: {
    paddingVertical: spacing.md,
  },
  postsEmpty: {
    fontSize: 14,
    color: colors.textMuted,
    paddingVertical: spacing.sm,
  },
  postRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSoft,
  },
  postRowPressed: {
    opacity: 0.7,
  },
  postImage: {
    width: 48,
    height: 48,
    borderRadius: radii.md,
    backgroundColor: colors.borderSoft,
    marginRight: spacing.md,
  },
  postBody: {
    flex: 1,
    marginRight: spacing.sm,
  },
  postTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
  },
  postMeta: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  postBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  postBadgeActive: {
    backgroundColor: colors.backgroundDark,
  },
  postBadgeReturned: {
    backgroundColor: colors.primaryDark,
  },
  postBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.textSecondary,
  },
  postBadgeTextReturned: {
    color: colors.textInverse,
  },
  header: {
    marginBottom: 28,
  },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.card,
    color: colors.primary,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
    marginBottom: 12,
  },
  title: {
    fontSize: 30,
    fontWeight: "700",
    color: colors.text,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: colors.mutedText,
    lineHeight: 22,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 20,
    shadowColor: "#0F172A",
    shadowOpacity: 0.08,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 4,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
    marginBottom: spacing.md,
  },
  fieldRow: {
    marginBottom: spacing.sm,
  },
  fieldLabel: {
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: 2,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    fontWeight: "700",
  },
  fieldValue: {
    fontSize: 16,
    color: colors.text,
    fontWeight: "600",
  },
  fieldValueSmall: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 16,
  },
});

export default ProfileScreen;
