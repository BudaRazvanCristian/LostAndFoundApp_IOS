import { Linking } from "react-native";
import * as Location from "expo-location";

export interface Coordinates {
  latitude: number;
  longitude: number;
}

/** A point on the map plus a human readable address for it. */
export interface PickedLocation extends Coordinates {
  address: string;
}

export interface PlaceResult extends PickedLocation {
  id: string;
  title: string;
  subtitle: string;
}

export type LocationPermission = "granted" | "denied" | "blocked" | "undetermined";

/** Shown when we know nothing about the user's position (centre of Romania). */
export const FALLBACK_REGION = {
  latitude: 45.9432,
  longitude: 24.9668,
  latitudeDelta: 6,
  longitudeDelta: 6,
};

/** Street-level zoom used when centring on a precise point. */
export const STREET_DELTA = 0.006;

const toPermission = (response: Location.LocationPermissionResponse): LocationPermission => {
  if (response.granted) return "granted";
  if (response.status === Location.PermissionStatus.UNDETERMINED) return "undetermined";
  return response.canAskAgain ? "denied" : "blocked";
};

export const getLocationPermission = async (): Promise<LocationPermission> =>
  toPermission(await Location.getForegroundPermissionsAsync());

/** Asks for "while using the app" permission unless the user already answered for good. */
export const requestLocationPermission = async (): Promise<LocationPermission> => {
  const current = await Location.getForegroundPermissionsAsync();
  if (current.granted || !current.canAskAgain) return toPermission(current);
  return toPermission(await Location.requestForegroundPermissionsAsync());
};

export const openLocationSettings = () => Linking.openSettings();

/** Fast path: a fix from the last minute; otherwise asks the GPS for a fresh one. */
export const getCurrentCoordinates = async (): Promise<Coordinates> => {
  const lastKnown = await Location.getLastKnownPositionAsync({ maxAge: 60_000, requiredAccuracy: 200 });
  const position =
    lastKnown ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
  return { latitude: position.coords.latitude, longitude: position.coords.longitude };
};

const unique = (parts: (string | null | undefined)[]) => {
  const seen = new Set<string>();
  return parts.filter((part): part is string => {
    const value = part?.trim();
    if (!value || seen.has(value.toLowerCase())) return false;
    seen.add(value.toLowerCase());
    return true;
  });
};

/** Splits an address into a main line (place / street) and a secondary line (city, country). */
const describeAddress = (address: Location.LocationGeocodedAddress) => {
  const street = unique([address.street, address.streetNumber]).join(" ");
  const title = address.name?.trim() || street || address.district || address.city || "Pinned location";
  const city = address.city || address.subregion || address.region;
  const subtitleParts = unique([
    title.includes(street) || !street ? null : street,
    address.district && address.district !== title ? address.district : null,
    city,
    address.country,
  ]);
  return { title, subtitle: subtitleParts.join(", ") };
};

const formatShortAddress = (address: Location.LocationGeocodedAddress) => {
  const { title } = describeAddress(address);
  const city = address.city || address.subregion || address.region;
  return unique([title, city]).join(", ");
};

/** Reverse geocodes a point into a short address like "Strada Gheorghe Marinescu 38, Târgu Mureș". */
export const getAddressForCoordinates = async (coords: Coordinates): Promise<string | null> => {
  try {
    const [address] = await Location.reverseGeocodeAsync(coords);
    return address ? formatShortAddress(address) : null;
  } catch {
    return null;
  }
};

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** True when the address contains the first meaningful word of the search text. */
const mentionsQuery = (addressText: string, query: string) => {
  const firstWord = normalize(query)
    .split(/[\s,]+/)
    .find((word) => word.length >= 3);
  return !firstWord || normalize(addressText).includes(firstWord);
};

/** Looks up places / addresses by text, closest to `near` first. */
export const searchPlaces = async (query: string, near?: Coordinates | null): Promise<PlaceResult[]> => {
  const trimmed = query.trim();
  if (trimmed.length < 3) return [];

  const points = (await Location.geocodeAsync(trimmed)).slice(0, 5);
  const results = await Promise.all(
    points.map(async (point, index) => {
      const coords = { latitude: point.latitude, longitude: point.longitude };
      let title = trimmed;
      let subtitle = "";
      let address = trimmed;
      try {
        const [geo] = await Location.reverseGeocodeAsync(coords);
        if (geo) {
          const described = describeAddress(geo);
          const shortAddress = formatShortAddress(geo);
          if (mentionsQuery(`${described.title} ${described.subtitle}`, trimmed)) {
            ({ title, subtitle } = described);
            address = shortAddress;
          } else {
            // A place name (e.g. a shop): keep what the user typed and show the street below it.
            subtitle = unique([described.title, described.subtitle]).join(", ");
            const city = geo.city || geo.subregion;
            address = city && !normalize(trimmed).includes(normalize(city)) ? `${trimmed}, ${city}` : trimmed;
          }
        }
      } catch {
        // Keep the typed text as the label.
      }
      return { id: `${index}-${coords.latitude}-${coords.longitude}`, title, subtitle, address, ...coords };
    }),
  );

  if (!near) return results;
  return results.sort((a, b) => distanceInKm(near, a) - distanceInKm(near, b));
};

/** Great-circle distance between two points, in kilometres. */
export const distanceInKm = (from: Coordinates, to: Coordinates): number => {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(to.latitude - from.latitude);
  const dLng = toRad(to.longitude - from.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.latitude)) * Math.cos(toRad(to.latitude)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

/** "120 m", "1.4 km", "18 km". */
export const formatDistance = (km: number): string => {
  if (km < 0.1) return "< 100 m";
  if (km < 1) return `${Math.round(km * 100) * 10} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
};

export const hasCoordinates = (value: {
  latitude?: number | null;
  longitude?: number | null;
}): value is Coordinates =>
  typeof value.latitude === "number" &&
  typeof value.longitude === "number" &&
  Number.isFinite(value.latitude) &&
  Number.isFinite(value.longitude);

/** Distance label from `from` to an item, or null when either point is unknown. */
export const distanceLabelFor = (
  from: Coordinates | null,
  item: { latitude?: number | null; longitude?: number | null },
): string | null => (from && hasCoordinates(item) ? formatDistance(distanceInKm(from, item)) : null);

/** Items closest to `from` first; items without coordinates go last. */
export const sortByDistance = <T extends { latitude?: number | null; longitude?: number | null }>(
  items: T[],
  from: Coordinates,
): T[] =>
  items
    .map((item) => ({ item, km: hasCoordinates(item) ? distanceInKm(from, item) : Number.POSITIVE_INFINITY }))
    .sort((a, b) => a.km - b.km)
    .map(({ item }) => item);
