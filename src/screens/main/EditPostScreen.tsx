import React, { useMemo, useRef, useState } from "react";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { NativeStackScreenProps } from "@react-navigation/native-stack";

import AppButton from "../../components/AppButton";
import CategoryPicker from "../../components/CategoryPicker";
import DateField from "../../components/DateField";
import LocationField from "../../components/location/LocationField";
import { PickedLocation, hasCoordinates } from "../../services/locationService";
import { colors } from "../../constants/colors";
import { radii, shadows, spacing } from "../../constants/spacing";
import { useAuth } from "../../context/AuthContext";
import { useItems } from "../../context/ItemsContext";
import { Item, ItemStatus } from "../../types/item";
import * as apiService from "../../services/apiService";

type EditPostScreenProps = NativeStackScreenProps<{ EditPost: { item: Item } }, "EditPost">;

const statusOptions: ItemStatus[] = ["Lost", "Found"];

const EditPostScreen: React.FC<EditPostScreenProps> = ({ navigation, route }) => {
  const { item } = route.params;
  const { user, isAuthenticated } = useAuth();
  const { refreshItems } = useItems();

  const [status, setStatus] = useState<ItemStatus>(item.status);
  const [title, setTitle] = useState(item.title);
  const [category, setCategory] = useState(item.category);
  const [location, setLocation] = useState(item.location);
  const [pickedLocation, setPickedLocation] = useState<PickedLocation | null>(
    hasCoordinates(item) ? { latitude: item.latitude, longitude: item.longitude, address: item.location } : null,
  );
  // Last address filled into "Place name" automatically, so the user's own text is never overwritten.
  const autoPlaceNameRef = useRef(item.location);
  const [date, setDate] = useState(item.date);
  const [description, setDescription] = useState(item.description);
  const [ownerName, setOwnerName] = useState(item.ownerName);
  const [phoneNumber, setPhoneNumber] = useState(item.phoneNumber);
  const [imageUri, setImageUri] = useState<string | null>(item.imageUri || null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isOwner = Boolean(user?.id && item.userId && user.id === item.userId);

  const canSubmit = useMemo(
    () =>
      Boolean(
        title.trim() &&
          category.trim() &&
          location.trim() &&
          date.trim() &&
          description.trim() &&
          ownerName.trim() &&
          phoneNumber.trim() &&
          imageUri,
      ),
    [category, date, description, imageUri, location, ownerName, phoneNumber, title],
  );

  const handleLocationChange = (picked: PickedLocation) => {
    setPickedLocation(picked);
    if (!location.trim() || location === autoPlaceNameRef.current) {
      setLocation(picked.address);
      autoPlaceNameRef.current = picked.address;
    }
  };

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
      quality: 0.9,
    });

    if (!result.canceled) {
      setImageUri(result.assets[0].uri);
    }
  };

  const takePhoto = async () => {
    const allowed = await requestCameraPermission();
    if (!allowed) return;

    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.9,
    });

    if (!result.canceled) {
      setImageUri(result.assets[0].uri);
    }
  };

  const submitEdit = async () => {
    if (!isAuthenticated) {
      Alert.alert("Not authenticated", "You must log in to edit a post.");
      return;
    }

    if (!isOwner) {
      Alert.alert("Not authorized", "You can edit only your own post.");
      return;
    }

    if (!canSubmit || !imageUri) {
      Alert.alert("Complete the form", "Please add an image and fill in all details.");
      return;
    }

    setIsSubmitting(true);
    try {
      await apiService.updatePost(item.id, {
        title: title.trim(),
        imageUri,
        status,
        category: category.trim(),
        location: location.trim(),
        latitude: pickedLocation?.latitude ?? item.latitude,
        longitude: pickedLocation?.longitude ?? item.longitude,
        date: date.trim(),
        description: description.trim(),
        ownerName: ownerName.trim(),
        phoneNumber: phoneNumber.trim(),
      });

      await refreshItems();
      Alert.alert("Post updated", "Your post was updated successfully.");
      navigation.goBack();
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      Alert.alert("Error updating post", errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        {/* Fixed top bar so "back" is reachable from anywhere in the form. */}
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={8}
            onPress={() => navigation.goBack()}
            style={({ pressed }) => [styles.backButton, pressed && styles.backButtonPressed]}
          >
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </Pressable>
          <Text style={styles.topBarTitle}>Edit post</Text>
          <View style={styles.topBarSpacer} />
        </View>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <Text style={styles.subtitle}>Only the post owner can update this announcement.</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Item photo</Text>
            <Text style={styles.sectionText}>Replace the current image or keep the existing one.</Text>

            <View style={styles.photoBox}>
              {imageUri ? (
                <Image source={{ uri: imageUri }} style={styles.previewImage} />
              ) : (
                <View style={styles.photoPlaceholder}>
                  <Text style={styles.photoPlaceholderTitle}>No photo selected</Text>
                  <Text style={styles.photoPlaceholderText}>Add a clear image so the item is easy to identify.</Text>
                </View>
              )}
            </View>

            <View style={styles.photoActions}>
              <AppButton title="Choose from device" onPress={pickFromLibrary} style={styles.photoButton} />
              <AppButton title="Take a photo" onPress={takePhoto} variant="secondary" style={styles.photoButton} />
            </View>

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
              <TextInput style={styles.input} value={title} onChangeText={setTitle} />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Category</Text>
              <CategoryPicker value={category} onChange={setCategory} />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Location</Text>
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
                value={location}
                onChangeText={setLocation}
                placeholder="e.g. Central Library, 2nd floor"
                placeholderTextColor={colors.textSubtle}
              />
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
              <TextInput style={styles.input} value={ownerName} onChangeText={setOwnerName} />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Phone number</Text>
              <TextInput
                style={styles.input}
                value={phoneNumber}
                onChangeText={setPhoneNumber}
                keyboardType="phone-pad"
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Description</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={description}
                onChangeText={setDescription}
                multiline
                textAlignVertical="top"
              />
            </View>

            <View style={styles.submitWrap}>
              <AppButton
                title={isSubmitting ? "Saving..." : "Save changes"}
                onPress={submitEdit}
                disabled={!canSubmit || isSubmitting || !isOwner}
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
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
    backgroundColor: colors.background,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    ...shadows.sm,
  },
  backButtonPressed: {
    opacity: 0.85,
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
  content: {
    paddingHorizontal: spacing.xxxl,
    paddingTop: spacing.lg,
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
  submitWrap: {
    marginTop: spacing.xs,
  },
});

export default EditPostScreen;
