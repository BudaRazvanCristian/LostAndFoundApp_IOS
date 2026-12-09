import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import { Ionicons } from "@expo/vector-icons";
import { CompositeNavigationProp, useNavigation } from "@react-navigation/native";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import AppButton from "../../components/AppButton";
import CategoryPicker from "../../components/CategoryPicker";
import DateField from "../../components/DateField";
import LocationField from "../../components/location/LocationField";
import type { PickedLocation } from "../../services/locationService";
import { matchCategory } from "../../constants/categories";
import { colors } from "../../constants/colors";
import { radii, shadows, spacing } from "../../constants/spacing";
import { useItems } from "../../context/ItemsContext";
import { useAuth } from "../../context/AuthContext";
import { analyzeItemImage, getPostMatches } from "../../services/apiService";
import type { MainStackParamList, MainTabParamList } from "../../navigation/MainNavigator";
import type { ItemAiAnalysis } from "../../types/ai";
import { Item, ItemStatus } from "../../types/item";

type AddPostNavigation = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, "AddPost">,
  NativeStackNavigationProp<MainStackParamList>
>;

const STEPS = [
  { key: "photo", title: "What happened?", subtitle: "Pick the post type and add a clear photo of the item." },
  { key: "details", title: "Describe the item", subtitle: "Check what the AI filled in and add anything it missed." },
  { key: "where", title: "Where and when?", subtitle: "A precise pin and date make a match much more likely." },
  { key: "review", title: "Review and publish", subtitle: "Make sure everything looks right before posting." },
] as const;

const LAST_STEP = STEPS.length - 1;

type AiState = "idle" | "analyzing" | "done" | "unavailable";

interface PublishedPost {
  item: Item;
  matchCount: number;
}

const buildUploadImageUri = (asset: ImagePicker.ImagePickerAsset): string => {
  if (asset.base64) {
    const mimeType = asset.mimeType || "image/jpeg";
    return `data:${mimeType};base64,${asset.base64}`;
  }

  return asset.uri;
};

const compressImageForUpload = async (sourceUri: string): Promise<string> => {
  try {
    const result = await ImageManipulator.manipulateAsync(sourceUri, [{ resize: { width: 1200 } }], {
      compress: 0.6,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    });

    if (result.base64) {
      return `data:image/jpeg;base64,${result.base64}`;
    }

    return result.uri || sourceUri;
  } catch (error) {
    console.warn("Image compression failed, falling back to original image:", error);
    return sourceUri;
  }
};

/** Fills a field when it is empty or still holds the previous AI suggestion, never over the user's text. */
const applySuggestion = (current: string, previous: string | undefined, next: string) => {
  const trimmed = current.trim();
  return !trimmed || (previous !== undefined && trimmed === previous.trim()) ? next : current;
};

const categoryFromAi = (analysis: ItemAiAnalysis | null | undefined) =>
  analysis ? matchCategory(analysis.suggestedCategory)?.label ?? "Other" : undefined;

const AddPostScreen: React.FC = () => {
  const { addItem } = useItems();
  const { user, isAuthenticated } = useAuth();
  const navigation = useNavigation<AddPostNavigation>();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);

  const [step, setStep] = useState(0);
  const [published, setPublished] = useState<PublishedPost | null>(null);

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
  const [aiState, setAiState] = useState<AiState>("idle");
  const [aiMessage, setAiMessage] = useState("");
  // Last AI suggestion written into the form (survives photo changes, unlike aiAnalysis).
  const lastAppliedAiRef = useRef<ItemAiAnalysis | null>(null);
  // Ignores AI answers for a photo that has since been replaced.
  const analysisRequestRef = useRef(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isLost = status === "Lost";
  const verb = isLost ? "lose" : "find";

  // Slide and fade each step in.
  const stepAnim = useRef(new Animated.Value(1)).current;
  const directionRef = useRef(1);
  useEffect(() => {
    stepAnim.setValue(0);
    Animated.timing(stepAnim, {
      toValue: 1,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [step, published, stepAnim]);

  const stepComplete = useMemo(
    () => [
      Boolean(imageUri && imageUploadUri),
      Boolean(title.trim() && category.trim() && description.trim()),
      Boolean(latitude !== null && longitude !== null && location.trim() && date.trim()),
      Boolean(ownerName.trim() && phoneNumber.trim()),
    ],
    [category, date, description, imageUploadUri, imageUri, latitude, location, longitude, ownerName, phoneNumber, title],
  );

  const missingHint = [
    "Add a photo to continue.",
    !title.trim() ? "Add a title to continue." : !category.trim() ? "Pick a category to continue." : "Add a short description to continue.",
    latitude === null ? "Pin the place on the map to continue." : !location.trim() ? "Add a place name to continue." : "Pick the date to continue.",
    !ownerName.trim() ? "Add your name so people know who posted it." : "Add a phone number so people can reach you.",
  ][step];

  const isDirty = Boolean(imageUri || title.trim() || description.trim() || latitude !== null || date);

  const resetForm = () => {
    analysisRequestRef.current += 1;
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
    setAiState("idle");
    setAiMessage("");
    lastAppliedAiRef.current = null;
    setStatus("Lost");
    setPublished(null);
    directionRef.current = 1;
    setStep(0);
  };

  const goToStep = (next: number) => {
    directionRef.current = next >= step ? 1 : -1;
    setStep(next);
  };

  const closeFlow = () => {
    const leave = () => {
      resetForm();
      navigation.navigate("Home");
    };
    if (!isDirty) {
      leave();
      return;
    }
    Alert.alert("Discard this post?", "What you've added so far will be lost.", [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: leave },
    ]);
  };

  const runAnalysis = async (uploadUri: string) => {
    const requestId = ++analysisRequestRef.current;
    setAiState("analyzing");
    setAiMessage("");

    try {
      const analysisImageUri = uploadUri.startsWith("data:") ? uploadUri : await compressImageForUpload(uploadUri);
      const result = await analyzeItemImage({
        imageUri: analysisImageUri,
        title,
        category,
        status,
        location,
        description,
      });
      if (requestId !== analysisRequestRef.current) return;

      if (!result.available) {
        setAiState("unavailable");
        setAiMessage(result.message || "AI analysis is not available right now.");
        return;
      }

      const previous = lastAppliedAiRef.current;
      lastAppliedAiRef.current = result.analysis;
      setAiAnalysis(result.analysis);
      setAiState("done");

      setTitle((current) => applySuggestion(current, previous?.suggestedTitle, result.analysis.suggestedTitle));
      setCategory((current) =>
        applySuggestion(current, categoryFromAi(previous), categoryFromAi(result.analysis) ?? ""),
      );
      setDescription((current) =>
        applySuggestion(current, previous?.shortDescription, result.analysis.shortDescription),
      );
    } catch (error) {
      if (requestId !== analysisRequestRef.current) return;
      setAiState("unavailable");
      setAiMessage(error instanceof Error ? error.message : "AI analysis failed.");
    }
  };

  const applyPhoto = async (asset: ImagePicker.ImagePickerAsset) => {
    const compressedUri = await compressImageForUpload(asset.uri);
    const uploadUri = compressedUri || buildUploadImageUri(asset);
    setImageUri(asset.uri);
    setImageUploadUri(uploadUri);
    setAiAnalysis(null);
    runAnalysis(uploadUri);
  };

  const pickFromLibrary = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Permission needed", "Gallery access is required to choose a photo.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.45,
      base64: true,
    });

    if (!result.canceled) {
      await applyPhoto(result.assets[0]);
    }
  };

  const takePhoto = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Permission needed", "Camera access is required to take a photo.");
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.45,
      base64: true,
    });

    if (!result.canceled) {
      await applyPhoto(result.assets[0]);
    }
  };

  const changePhoto = () => {
    Alert.alert("Change photo", undefined, [
      { text: "Take a photo", onPress: takePhoto },
      { text: "Choose from library", onPress: pickFromLibrary },
      { text: "Cancel", style: "cancel" },
    ]);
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

    const firstIncomplete = stepComplete.findIndex((complete) => !complete);
    if (firstIncomplete !== -1 || !imageUploadUri || latitude === null || longitude === null) {
      goToStep(Math.max(firstIncomplete, 0));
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

      setPublished({ item: createdItem, matchCount });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      Alert.alert("Error creating post", errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePrimary = () => {
    if (step === LAST_STEP) {
      submitPost();
    } else {
      goToStep(step + 1);
    }
  };

  const animatedStyle = {
    opacity: stepAnim,
    transform: [
      {
        translateX: stepAnim.interpolate({
          inputRange: [0, 1],
          outputRange: [directionRef.current * 28, 0],
        }),
      },
    ],
  };

  if (published) {
    const opposite = published.item.status === "Lost" ? "found" : "lost";
    return (
      <SafeAreaView style={styles.safeArea}>
        <Animated.View style={[styles.successWrap, { opacity: stepAnim }]}>
          <View style={styles.successIcon}>
            <Ionicons name="checkmark" size={44} color={colors.surface} />
          </View>
          <Text style={styles.successTitle}>Your post is live!</Text>
          <Text style={styles.successText}>
            {published.item.status === "Lost"
              ? "People nearby can now see it. We'll notify you when a matching found item is posted."
              : "Thanks for helping! We'll notify you when someone posts a matching lost item."}
          </Text>

          {published.matchCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const item = published.item;
                resetForm();
                navigation.navigate("Details", { item });
              }}
              style={({ pressed }) => [styles.matchBanner, pressed && styles.pressed]}
            >
              <Ionicons name="sparkles" size={22} color={colors.primaryDark} />
              <View style={styles.matchBannerText}>
                <Text style={styles.matchBannerTitle}>
                  {published.matchCount} possible match{published.matchCount === 1 ? "" : "es"} already
                </Text>
                <Text style={styles.matchBannerSubtitle}>
                  We found {opposite} items that look similar. Tap to see them.
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.primaryDark} />
            </Pressable>
          ) : null}

          <View style={styles.successActions}>
            <AppButton
              title="View my post"
              onPress={() => {
                const item = published.item;
                resetForm();
                navigation.navigate("Details", { item });
              }}
            />
            <AppButton title="Create another post" variant="secondary" onPress={resetForm} />
          </View>
        </Animated.View>
      </SafeAreaView>
    );
  }

  const current = STEPS[step];

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        {/* Top bar */}
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={step === 0 ? "Close" : "Back"}
            hitSlop={8}
            onPress={step === 0 ? closeFlow : () => goToStep(step - 1)}
            style={({ pressed }) => [styles.roundButton, pressed && styles.pressed]}
          >
            <Ionicons name={step === 0 ? "close" : "chevron-back"} size={22} color={colors.text} />
          </Pressable>
          <Text style={styles.topBarTitle}>New post</Text>
          <Text style={styles.stepCounter}>
            {step + 1}/{STEPS.length}
          </Text>
        </View>

        <View style={styles.progressRow}>
          {STEPS.map((item, index) => (
            <View key={item.key} style={[styles.progressSegment, index <= step && styles.progressSegmentActive]} />
          ))}
        </View>

        <ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
        >
          <Animated.View style={animatedStyle}>
            <Text style={styles.stepTitle}>{current.title}</Text>
            <Text style={styles.stepSubtitle}>{current.subtitle}</Text>

            {step === 0 ? (
              <>
                <View style={styles.typeRow}>
                  {(["Lost", "Found"] as ItemStatus[]).map((option) => {
                    const selected = status === option;
                    return (
                      <Pressable
                        key={option}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        onPress={() => setStatus(option)}
                        style={({ pressed }) => [
                          styles.typeCard,
                          selected && styles.typeCardSelected,
                          pressed && styles.pressed,
                        ]}
                      >
                        <View style={[styles.typeIcon, selected && styles.typeIconSelected]}>
                          <Ionicons
                            name={option === "Lost" ? "search" : "hand-left"}
                            size={20}
                            color={selected ? colors.surface : colors.primaryDark}
                          />
                        </View>
                        <Text style={styles.typeTitle}>{option === "Lost" ? "I lost something" : "I found something"}</Text>
                        <Text style={styles.typeText}>
                          {option === "Lost" ? "Ask the community to help you find it" : "Help it get back to its owner"}
                        </Text>
                        {selected ? (
                          <Ionicons name="checkmark-circle" size={20} color={colors.primary} style={styles.typeCheck} />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={styles.label}>Photo of the item</Text>
                {imageUri ? (
                  <View style={styles.photoFrame}>
                    <Image source={{ uri: imageUri }} style={styles.photo} />
                    <Pressable
                      accessibilityRole="button"
                      onPress={changePhoto}
                      style={({ pressed }) => [styles.photoChange, pressed && styles.pressed]}
                    >
                      <Ionicons name="camera-reverse-outline" size={16} color={colors.text} />
                      <Text style={styles.photoChangeText}>Change</Text>
                    </Pressable>
                    {aiState === "analyzing" ? (
                      <View style={styles.photoAiPill}>
                        <ActivityIndicator size="small" color={colors.surface} />
                        <Text style={styles.photoAiPillText}>AI is reading the photo...</Text>
                      </View>
                    ) : aiState === "done" ? (
                      <View style={styles.photoAiPill}>
                        <Ionicons name="sparkles" size={14} color={colors.surface} />
                        <Text style={styles.photoAiPillText}>Details filled in by AI</Text>
                      </View>
                    ) : null}
                  </View>
                ) : (
                  <View style={styles.photoEmpty}>
                    <View style={styles.photoEmptyIcon}>
                      <Ionicons name="camera" size={28} color={colors.primaryDark} />
                    </View>
                    <Text style={styles.photoEmptyTitle}>Add a clear photo</Text>
                    <Text style={styles.photoEmptyText}>
                      Our AI reads the photo and fills in the title, category and description for you.
                    </Text>
                    <View style={styles.photoButtons}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={takePhoto}
                        style={({ pressed }) => [styles.photoButtonPrimary, pressed && styles.pressed]}
                      >
                        <Ionicons name="camera-outline" size={18} color={colors.surface} />
                        <Text style={styles.photoButtonPrimaryText}>Take photo</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={pickFromLibrary}
                        style={({ pressed }) => [styles.photoButtonSecondary, pressed && styles.pressed]}
                      >
                        <Ionicons name="images-outline" size={18} color={colors.primaryDark} />
                        <Text style={styles.photoButtonSecondaryText}>Library</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
              </>
            ) : null}

            {step === 1 ? (
              <>
                {aiState === "analyzing" ? (
                  <View style={styles.aiCard}>
                    <ActivityIndicator color={colors.primaryDark} />
                    <View style={styles.aiCardText}>
                      <Text style={styles.aiCardTitle}>Analyzing your photo...</Text>
                      <Text style={styles.aiCardSubtitle}>The fields below fill in as soon as it's done.</Text>
                    </View>
                  </View>
                ) : aiState === "done" && aiAnalysis ? (
                  <View style={styles.aiCard}>
                    <Ionicons name="sparkles" size={20} color={colors.primaryDark} />
                    <View style={styles.aiCardText}>
                      <Text style={styles.aiCardTitle}>
                        Filled in by AI · {Math.round(aiAnalysis.confidence * 100)}% sure
                      </Text>
                      <Text style={styles.aiCardSubtitle} numberOfLines={2}>
                        {[aiAnalysis.objectType, aiAnalysis.brand, aiAnalysis.primaryColor].filter(Boolean).join(" · ")}
                      </Text>
                    </View>
                    {imageUploadUri ? (
                      <Pressable hitSlop={8} onPress={() => runAnalysis(imageUploadUri)}>
                        <Text style={styles.aiCardAction}>Redo</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : aiState === "unavailable" ? (
                  <View style={[styles.aiCard, styles.aiCardMuted]}>
                    <Ionicons name="information-circle-outline" size={20} color={colors.textMuted} />
                    <View style={styles.aiCardText}>
                      <Text style={styles.aiCardTitle}>Fill in the details yourself</Text>
                      <Text style={styles.aiCardSubtitle} numberOfLines={2}>
                        {aiMessage || "AI analysis is not available right now."}
                      </Text>
                    </View>
                    {imageUploadUri ? (
                      <Pressable hitSlop={8} onPress={() => runAnalysis(imageUploadUri)}>
                        <Text style={styles.aiCardAction}>Retry</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}

                <View style={styles.field}>
                  <Text style={styles.label}>Title</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. Black leather wallet"
                    placeholderTextColor={colors.textSubtle}
                    value={title}
                    onChangeText={setTitle}
                    returnKeyType="done"
                  />
                </View>

                <View style={styles.field}>
                  <Text style={styles.label}>Category</Text>
                  <CategoryPicker value={category} onChange={setCategory} />
                </View>

                <View style={styles.field}>
                  <Text style={styles.label}>Description</Text>
                  <TextInput
                    style={[styles.input, styles.textArea]}
                    placeholder="Color, brand, stickers, what was inside... anything that helps identify it."
                    placeholderTextColor={colors.textSubtle}
                    value={description}
                    onChangeText={setDescription}
                    multiline
                    textAlignVertical="top"
                  />
                </View>
              </>
            ) : null}

            {step === 2 ? (
              <>
                <View style={styles.field}>
                  <Text style={styles.label}>Where did you {verb} it?</Text>
                  <LocationField
                    value={pickedLocation}
                    onChange={handleLocationChange}
                    pickerTitle={`Where did you ${verb} it?`}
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
                  <Text style={styles.label}>When did you {verb} it?</Text>
                  <DateField value={date} onChange={setDate} title={`When did you ${verb} it?`} />
                </View>
              </>
            ) : null}

            {step === 3 ? (
              <>
                <View style={styles.previewCard}>
                  {imageUri ? <Image source={{ uri: imageUri }} style={styles.previewImage} /> : null}
                  <View style={styles.previewBody}>
                    <View style={styles.previewBadgeRow}>
                      <View style={[styles.previewBadge, isLost && styles.previewBadgeLost]}>
                        <Text style={[styles.previewBadgeText, isLost && styles.previewBadgeTextLost]}>{status}</Text>
                      </View>
                      <Text style={styles.previewCategory}>{category}</Text>
                    </View>
                    <Text style={styles.previewTitle}>{title}</Text>
                    <Text style={styles.previewDescription} numberOfLines={3}>
                      {description}
                    </Text>
                  </View>

                  <ReviewRow icon="location-outline" text={location} onEdit={() => goToStep(2)} />
                  <ReviewRow icon="calendar-outline" text={date} onEdit={() => goToStep(2)} />
                  <ReviewRow icon="create-outline" text="Photo, title and description" onEdit={() => goToStep(1)} />
                </View>

                <Text style={styles.sectionHeading}>How can people reach you?</Text>
                <View style={styles.field}>
                  <Text style={styles.label}>Your name</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Your name"
                    placeholderTextColor={colors.textSubtle}
                    value={ownerName}
                    onChangeText={setOwnerName}
                  />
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
                  <Text style={styles.helperText}>
                    Hidden until someone taps "Show number". They can also message you in the app.
                  </Text>
                </View>
              </>
            ) : null}
          </Animated.View>
        </ScrollView>

        {/* Footer */}
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
          {!stepComplete[step] ? <Text style={styles.footerHint}>{missingHint}</Text> : null}
          <AppButton
            title={step === LAST_STEP ? (isSubmitting ? "Publishing..." : "Publish post") : "Continue"}
            onPress={handlePrimary}
            disabled={!stepComplete[step] || isSubmitting}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const ReviewRow: React.FC<{
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
  onEdit: () => void;
}> = ({ icon, text, onEdit }) => (
  <View style={styles.reviewRow}>
    <Ionicons name={icon} size={18} color={colors.primaryDark} />
    <Text style={styles.reviewText} numberOfLines={1}>
      {text}
    </Text>
    <Pressable accessibilityRole="button" hitSlop={8} onPress={onEdit}>
      <Text style={styles.reviewEdit}>Edit</Text>
    </Pressable>
  </View>
);

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  roundButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    ...shadows.sm,
  },
  topBarTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
  },
  stepCounter: {
    width: 40,
    textAlign: "right",
    fontSize: 14,
    fontWeight: "700",
    color: colors.textMuted,
  },
  progressRow: {
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.md,
  },
  progressSegment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
  },
  progressSegmentActive: {
    backgroundColor: colors.primary,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.xxxl,
  },
  stepTitle: {
    fontSize: 28,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.4,
  },
  stepSubtitle: {
    marginTop: 6,
    marginBottom: spacing.xl,
    fontSize: 15,
    lineHeight: 21,
    color: colors.textMuted,
  },
  typeRow: {
    flexDirection: "row",
    gap: spacing.md,
    marginBottom: spacing.xl,
  },
  typeCard: {
    flex: 1,
    padding: spacing.lg,
    borderRadius: radii.xl,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  typeCardSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  typeIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primarySoft,
    marginBottom: spacing.md,
  },
  typeIconSelected: {
    backgroundColor: colors.primary,
  },
  typeTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
    marginBottom: 4,
  },
  typeText: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
  },
  typeCheck: {
    position: "absolute",
    top: spacing.md,
    right: spacing.md,
  },
  label: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.text,
    marginBottom: 8,
  },
  photoFrame: {
    borderRadius: radii.xl,
    overflow: "hidden",
    backgroundColor: colors.backgroundDark,
  },
  photo: {
    width: "100%",
    aspectRatio: 4 / 3,
  },
  photoChange: {
    position: "absolute",
    top: spacing.md,
    right: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    ...shadows.sm,
  },
  photoChangeText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.text,
  },
  photoAiPill: {
    position: "absolute",
    left: spacing.md,
    bottom: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.full,
    backgroundColor: "rgba(17, 24, 39, 0.72)",
  },
  photoAiPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.surface,
  },
  photoEmpty: {
    alignItems: "center",
    padding: spacing.xl,
    borderRadius: radii.xl,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: colors.primaryLight,
    backgroundColor: colors.surface,
  },
  photoEmptyIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primarySoft,
    marginBottom: spacing.md,
  },
  photoEmptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
  },
  photoEmptyText: {
    marginTop: 6,
    textAlign: "center",
    fontSize: 13,
    lineHeight: 19,
    color: colors.textMuted,
  },
  photoButtons: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.lg,
    alignSelf: "stretch",
  },
  photoButtonPrimary: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 46,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
  },
  photoButtonPrimaryText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.surface,
  },
  photoButtonSecondary: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 46,
    borderRadius: radii.full,
    borderWidth: 1.5,
    borderColor: colors.primaryLight,
  },
  photoButtonSecondaryText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.primaryDark,
  },
  aiCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.primarySoft,
    marginBottom: spacing.lg,
  },
  aiCardMuted: {
    backgroundColor: colors.backgroundDark,
  },
  aiCardText: {
    flex: 1,
  },
  aiCardTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.text,
  },
  aiCardSubtitle: {
    marginTop: 2,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
  },
  aiCardAction: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.primaryDark,
  },
  field: {
    marginBottom: spacing.lg,
  },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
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
    lineHeight: 17,
  },
  sectionHeading: {
    fontSize: 17,
    fontWeight: "800",
    color: colors.text,
    marginTop: spacing.xl,
    marginBottom: spacing.md,
  },
  previewCard: {
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    overflow: "hidden",
    ...shadows.md,
  },
  previewImage: {
    width: "100%",
    height: 170,
    backgroundColor: colors.backgroundDark,
  },
  previewBody: {
    padding: spacing.lg,
    paddingBottom: spacing.sm,
  },
  previewBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  previewBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.full,
    backgroundColor: colors.primarySoft,
  },
  previewBadgeLost: {
    backgroundColor: colors.accentSoft,
  },
  previewBadgeText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.primaryDark,
  },
  previewBadgeTextLost: {
    color: "#B45309",
  },
  previewCategory: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.textMuted,
  },
  previewTitle: {
    fontSize: 19,
    fontWeight: "800",
    color: colors.text,
  },
  previewDescription: {
    marginTop: 4,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
  },
  reviewRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderSoft,
  },
  reviewText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    color: colors.text,
  },
  reviewEdit: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.primaryDark,
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.borderSoft,
  },
  footerHint: {
    textAlign: "center",
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: spacing.sm,
  },
  successWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xxl,
  },
  successIcon: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
    marginBottom: spacing.xl,
    ...shadows.floating,
  },
  successTitle: {
    fontSize: 26,
    fontWeight: "800",
    color: colors.text,
  },
  successText: {
    marginTop: spacing.sm,
    textAlign: "center",
    fontSize: 15,
    lineHeight: 22,
    color: colors.textMuted,
  },
  matchBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    alignSelf: "stretch",
    marginTop: spacing.xl,
    padding: spacing.lg,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.primaryLight,
    backgroundColor: colors.primarySoft,
  },
  matchBannerText: {
    flex: 1,
  },
  matchBannerTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
  },
  matchBannerSubtitle: {
    marginTop: 2,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
  successActions: {
    alignSelf: "stretch",
    gap: spacing.sm,
    marginTop: spacing.xxl,
  },
});

export default AddPostScreen;
