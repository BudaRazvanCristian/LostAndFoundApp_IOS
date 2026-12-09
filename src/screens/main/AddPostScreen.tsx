import React, { useMemo, useRef, useState } from "react";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";

import AppButton from "../../components/AppButton";
import DateField from "../../components/DateField";
import LocationField from "../../components/location/LocationField";
import type { PickedLocation } from "../../services/locationService";
import { colors } from "../../constants/colors";
import { radii, shadows, spacing } from "../../constants/spacing";
import { useItems } from "../../context/ItemsContext";
import { useAuth } from "../../context/AuthContext";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { analyzeItemImage, getPostMatches } from "../../services/apiService";
import type { MainStackParamList } from "../../navigation/MainNavigator";
import type { ItemAiAnalysis } from "../../types/ai";
import { Item, ItemStatus } from "../../types/item";

const statusOptions: ItemStatus[] = ["Lost", "Found"];

const buildUploadImageUri = (asset: ImagePicker.ImagePickerAsset): string => {
  if (asset.base64) {
    const mimeType = asset.mimeType || "image/jpeg";
    return `data:${mimeType};base64,${asset.base64}`;
  }

  return asset.uri;
};

const compressImageForUpload = async (sourceUri: string): Promise<string> => {
  try {
    const result = await ImageManipulator.manipulateAsync(
      sourceUri,
      [{ resize: { width: 1200 } }],
      {
        compress: 0.6,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      },
    );

    if (result.base64) {
      return `data:image/jpeg;base64,${result.base64}`;
    }

    return result.uri || sourceUri;
  } catch (error) {
    console.warn("Image compression failed, falling back to original image:", error);
    return sourceUri;
  }
};

const AddPostScreen: React.FC = () => {
  const { addItem } = useItems();
  const { user, isAuthenticated } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<MainStackParamList>>();

  const [status, setStatus] = useState<ItemStatus>("Lost");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [location, setLocation] = useState("");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [mapAddress, setMapAddress] = useState("");
  // Last address we filled into "Place name" automatically, so we never overwrite the user's own text.
  const autoPlaceNameRef = useRef("");
  const [date, setDate] = useState("");
  const [description, setDescription] = useState("");
  const [ownerName, setOwnerName] = useState(user?.displayName || "");
  const [phoneNumber, setPhoneNumber] = useState(user?.phone || "");
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [imageUploadUri, setImageUploadUri] = useState<string | null>(null);
  const [aiAnalysis, setAiAnalysis] = useState<ItemAiAnalysis | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  // Last AI suggestion written into the form (survives photo changes, unlike aiAnalysis).
  const lastAppliedAiRef = useRef<ItemAiAnalysis | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const canSubmit = useMemo(
    () =>
      Boolean(
        title.trim() &&
          category.trim() &&
          location.trim() &&
          latitude !== null &&
          longitude !== null &&
          date.trim() &&
          description.trim() &&
          ownerName.trim() &&
          phoneNumber.trim() &&
          imageUri &&
          imageUploadUri,
      ),
    [
      category,
      date,
      description,
      imageUri,
      imageUploadUri,
      latitude,
      location,
      longitude,
      ownerName,
      phoneNumber,
      title,
    ],
  );

  const requestCameraPermission = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();

    if (!permission.granted) {
      Alert.alert("Permission needed", "Camera access is required to take a photo.");
      return false;
    }

    return true;
  };

  const requestLibraryPermission = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert("Permission needed", "Gallery access is required to choose a photo.");
      return false;
    }

    return true;
  };

  const pickFromLibrary = async () => {
    const allowed = await requestLibraryPermission();
    if (!allowed) return;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.45,
      base64: true,
    });

    if (!result.canceled) {
      const selectedAsset = result.assets[0];
      const compressedUri = await compressImageForUpload(selectedAsset.uri);

      setImageUri(selectedAsset.uri);
      setImageUploadUri(compressedUri || buildUploadImageUri(selectedAsset));
      setAiAnalysis(null);
    }
  };

  const takePhoto = async () => {
    const allowed = await requestCameraPermission();
    if (!allowed) return;

    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.45,
      base64: true,
    });

    if (!result.canceled) {
      const selectedAsset = result.assets[0];
      const compressedUri = await compressImageForUpload(selectedAsset.uri);

      setImageUri(selectedAsset.uri);
      setImageUploadUri(compressedUri || buildUploadImageUri(selectedAsset));
      setAiAnalysis(null);
    }
  };

  const analyzePhoto = async () => {
    if (!imageUploadUri) {
      Alert.alert("Select a photo", "Please choose or capture an image before running AI analysis.");
      return;
    }

    setIsAnalyzing(true);

    try {
      const analysisImageUri = imageUploadUri.startsWith("data:")
        ? imageUploadUri
        : await compressImageForUpload(imageUploadUri);

      const result = await analyzeItemImage({
        imageUri: analysisImageUri,
        title,
        category,
        status,
        location,
        description,
      });

      if (!result.available) {
        const isMissingConfig = (result.message || "").toLowerCase().includes("not configured");
        Alert.alert(
          isMissingConfig ? "AI not configured" : "AI temporarily unavailable",
          result.message || "Add an AI API key to enable image analysis.",
        );
        return;
      }

      const previousAnalysis = lastAppliedAiRef.current;
      lastAppliedAiRef.current = result.analysis;
      // Fill a field when it is empty or still holds the previous AI suggestion,
      // so "Reanalyze" refreshes AI text but never overwrites what the user typed.
      const applySuggestion = (current: string, previous: string | undefined, next: string) => {
        const trimmed = current.trim();
        return !trimmed || (previous !== undefined && trimmed === previous.trim()) ? next : current;
      };

      setAiAnalysis(result.analysis);

      setTitle((current) =>
        applySuggestion(current, previousAnalysis?.suggestedTitle, result.analysis.suggestedTitle),
      );
      setCategory((current) =>
        applySuggestion(current, previousAnalysis?.suggestedCategory, result.analysis.suggestedCategory),
      );
      setDescription((current) =>
        applySuggestion(current, previousAnalysis?.shortDescription, result.analysis.shortDescription),
      );
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Failed to analyze image";
      Alert.alert("AI analysis failed", errorMessage);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const pickedLocation: PickedLocation | null =
    latitude !== null && longitude !== null
      ? { latitude, longitude, address: mapAddress || location || "Pinned location" }
      : null;

  const handleLocationChange = (picked: PickedLocation) => {
    setLatitude(picked.latitude);
    setLongitude(picked.longitude);
    setMapAddress(picked.address);
    if (!location.trim() || location === autoPlaceNameRef.current) {
      setLocation(picked.address);
      autoPlaceNameRef.current = picked.address;
    }
  };

  const submitPost = async () => {
    if (!isAuthenticated) {
      Alert.alert("Not authenticated", "You must log in to create a post.");
      return;
    }

    if (!canSubmit || !imageUri || !imageUploadUri || latitude === null || longitude === null) {
      Alert.alert("Complete the form", "Please add an image, the details and the location.");
      return;
    }

    setIsSubmitting(true);

    try {
      const newItem: Omit<Item, "id"> = {
        title: title.trim(),
        status,
        category: category.trim(),
        location: location.trim(),
        latitude,
        longitude,
        date: date.trim(),
        description: description.trim(),
        ownerName: ownerName.trim(),
        phoneNumber: phoneNumber.trim(),
        imageUri: imageUploadUri,
        aiAnalysis,
      };
      const postId = await addItem(newItem);
      const createdItem: Item = { ...newItem, id: postId, userId: user?.id };

      // Tell the author right away if similar Lost/Found posts already exist.
      let matchCount = 0;
      try {
        matchCount = (await getPostMatches(postId)).length;
      } catch (matchError) {
        console.warn("Could not check matches for the new post:", matchError);
      }

      if (matchCount > 0) {
        const opposite = status === "Lost" ? "found" : "lost";
        Alert.alert(
          "Post created",
          `We found ${matchCount} ${opposite} item${matchCount === 1 ? "" : "s"} that might be yours.`,
          [
            { text: "Later", style: "cancel" },
            { text: "View matches", onPress: () => navigation.navigate("Details", { item: createdItem }) },
          ],
        );
      } else {
        Alert.alert("Post created", "Your item was added successfully.", [{ text: "OK" }]);
      }

      // Reset form
      setTitle("");
      setCategory("");
      setLocation("");
      setLatitude(null);
      setLongitude(null);
      setMapAddress("");
      autoPlaceNameRef.current = "";
      setDate("");
      setDescription("");
      setOwnerName(user?.displayName || "");
      setPhoneNumber(user?.phone || "");
      setImageUri(null);
      setImageUploadUri(null);
      setAiAnalysis(null);
      lastAppliedAiRef.current = null;
      setStatus("Lost");
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      Alert.alert("Error creating post", errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <Text style={styles.badge}>Create</Text>
            <Text style={styles.title}>Add Post</Text>
            <Text style={styles.subtitle}>
              Create a clean post with your own photo, then it will instantly show in Home.
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Item photo</Text>
            <Text style={styles.sectionText}>
              Choose a photo from your device or take a new one with the camera.
            </Text>

            <View style={styles.photoBox}>
              {imageUri ? (
                <Image source={{ uri: imageUri }} style={styles.previewImage} />
              ) : (
                <View style={styles.photoPlaceholder}>
                  <Text style={styles.photoPlaceholderTitle}>No photo selected</Text>
                  <Text style={styles.photoPlaceholderText}>
                    Add a clear image so the item looks professional and easy to identify.
                  </Text>
                </View>
              )}
            </View>

            <View style={styles.photoActions}>
              <AppButton title="Choose from device" onPress={pickFromLibrary} style={styles.photoButton} />
              <AppButton title="Take a photo" onPress={takePhoto} variant="secondary" style={styles.photoButton} />
            </View>

            <View style={styles.analysisActionWrap}>
              <AppButton
                title={isAnalyzing ? "Analyzing..." : aiAnalysis ? "Reanalyze with AI" : "Analyze with AI"}
                onPress={analyzePhoto}
                variant="outline"
                disabled={!imageUploadUri || isAnalyzing}
              />
            </View>

            {aiAnalysis ? (
              <View style={styles.analysisCard}>
                <Text style={styles.analysisBadge}>AI insights</Text>
                <Text style={styles.analysisTitle}>{aiAnalysis.suggestedTitle}</Text>
                <Text style={styles.analysisText}>{aiAnalysis.shortDescription}</Text>

                <View style={styles.analysisGrid}>
                  <View style={styles.analysisRow}>
                    <Text style={styles.analysisLabel}>Object</Text>
                    <Text style={styles.analysisValue}>{aiAnalysis.objectType}</Text>
                  </View>
                  <View style={styles.analysisRow}>
                    <Text style={styles.analysisLabel}>Brand</Text>
                    <Text style={styles.analysisValue}>{aiAnalysis.brand || "Unknown"}</Text>
                  </View>
                  <View style={styles.analysisRow}>
                    <Text style={styles.analysisLabel}>Primary color</Text>
                    <Text style={styles.analysisValue}>{aiAnalysis.primaryColor || "Unknown"}</Text>
                  </View>
                  <View style={styles.analysisRow}>
                    <Text style={styles.analysisLabel}>Confidence</Text>
                    <Text style={styles.analysisValue}>{Math.round(aiAnalysis.confidence * 100)}%</Text>
                  </View>
                </View>

                {aiAnalysis.secondaryColors.length > 0 ? (
                  <Text style={styles.analysisMeta}>
                    Secondary colors: {aiAnalysis.secondaryColors.join(", ")}
                  </Text>
                ) : null}

                {aiAnalysis.distinguishingFeatures.length > 0 ? (
                  <Text style={styles.analysisMeta}>
                    Key details: {aiAnalysis.distinguishingFeatures.join(", ")}
                  </Text>
                ) : null}
              </View>
            ) : null}

            <View style={styles.divider} />

            <Text style={styles.sectionTitle}>Post type</Text>
            <View style={styles.segmentedControl}>
              {statusOptions.map((option) => {
                const selected = option === status;

                return (
                  <TouchableOpacity
                    key={option}
                    activeOpacity={0.85}
                    onPress={() => setStatus(option)}
                    style={[styles.segmentButton, selected && styles.segmentButtonActive]}
                  >
                    <Text style={[styles.segmentText, selected && styles.segmentTextActive]}>{option}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Title</Text>
              <TextInput style={styles.input} placeholder="e.g. Black leather wallet" placeholderTextColor={colors.textSubtle} value={title} onChangeText={setTitle} />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Category</Text>
              <TextInput style={styles.input} placeholder="Accessories, Electronics, Bags..." placeholderTextColor={colors.textSubtle} value={category} onChangeText={setCategory} />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>
                {status === "Lost" ? "Where did you lose it?" : "Where did you find it?"}
              </Text>
              <LocationField
                value={pickedLocation}
                onChange={handleLocationChange}
                pickerTitle={status === "Lost" ? "Where did you lose it?" : "Where did you find it?"}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Place name</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Central Library, 2nd floor"
                placeholderTextColor={colors.textSubtle}
                value={location}
                onChangeText={setLocation}
              />
              <Text style={styles.helperText}>
                Filled in from the map. Add details like a room, a bus line or a shop.
              </Text>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{status === "Lost" ? "When did you lose it?" : "When did you find it?"}</Text>
              <DateField
                value={date}
                onChange={setDate}
                title={status === "Lost" ? "When did you lose it?" : "When did you find it?"}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Owner / user name</Text>
              <TextInput style={styles.input} placeholder="Your name" placeholderTextColor={colors.textSubtle} value={ownerName} onChangeText={setOwnerName} />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Phone number</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. +40 712 345 678"
                placeholderTextColor={colors.textSubtle}
                value={phoneNumber}
                onChangeText={setPhoneNumber}
                keyboardType="phone-pad"
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Description</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                placeholder="Add all details that help identify the item..."
                placeholderTextColor={colors.textSubtle}
                value={description}
                onChangeText={setDescription}
                multiline
                textAlignVertical="top"
              />
            </View>

            <View style={styles.submitWrap}>
              <AppButton
                title={isSubmitting ? "Saving..." : "Create post"}
                onPress={submitPost}
                disabled={!canSubmit || isSubmitting}
              />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: spacing.xxxl,
    paddingTop: spacing.xxxl,
    paddingBottom: spacing.huge,
  },
  header: {
    marginBottom: spacing.xl,
  },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.card,
    color: colors.primaryDark,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
    marginBottom: 12,
  },
  title: {
    fontSize: 30,
    fontWeight: "800",
    color: colors.text,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: colors.textMuted,
    lineHeight: 22,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 24,
    padding: spacing.lg,
    shadowColor: "#0F172A",
    shadowOpacity: 0.08,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 4,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
    marginBottom: 6,
  },
  sectionText: {
    fontSize: 14,
    color: colors.textMuted,
    lineHeight: 20,
  },
  photoBox: {
    marginTop: spacing.md,
    borderRadius: radii.xl,
    overflow: "hidden",
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  previewImage: {
    width: "100%",
    height: 210,
  },
  photoPlaceholder: {
    minHeight: 210,
    padding: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  photoPlaceholderTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
    marginBottom: 6,
  },
  photoPlaceholderText: {
    textAlign: "center",
    color: colors.textMuted,
    lineHeight: 20,
  },
  photoActions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  photoButton: {
    flex: 1,
  },
  analysisActionWrap: {
    marginTop: spacing.md,
  },
  analysisCard: {
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  analysisBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.primarySoft,
    color: colors.primaryDark,
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 10,
  },
  analysisTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
    marginBottom: 6,
  },
  analysisText: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
    marginBottom: spacing.md,
  },
  analysisGrid: {
    gap: spacing.sm,
  },
  analysisRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  analysisLabel: {
    fontSize: 13,
    color: colors.textMuted,
    flexShrink: 0,
  },
  analysisValue: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.text,
    flex: 1,
    textAlign: "right",
  },
  analysisMeta: {
    marginTop: spacing.sm,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textMuted,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.lg,
  },
  segmentedControl: {
    flexDirection: "row",
    backgroundColor: colors.background,
    padding: 4,
    borderRadius: 999,
    marginBottom: spacing.lg,
  },
  segmentButton: {
    flex: 1,
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: "center",
  },
  segmentButtonActive: {
    backgroundColor: colors.surface,
    ...shadows.card,
  },
  segmentText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.textMuted,
  },
  segmentTextActive: {
    color: colors.text,
  },
  field: {
    marginBottom: spacing.md,
  },
  label: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.text,
    marginBottom: 8,
  },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    borderRadius: 16,
    paddingHorizontal: 14,
    backgroundColor: colors.background,
    color: colors.text,
    fontSize: 15,
  },
  textArea: {
    minHeight: 120,
    paddingTop: 14,
  },
  helperText: {
    marginTop: spacing.xs,
    color: colors.textMuted,
    fontSize: 12,
  },
  submitWrap: {
    marginTop: spacing.xs,
  },
});

export default AddPostScreen;
