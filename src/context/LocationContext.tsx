import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Alert, AppState } from "react-native";

import {
  Coordinates,
  LocationPermission,
  getCurrentCoordinates,
  getLocationPermission,
  openLocationSettings,
  requestLocationPermission,
} from "../services/locationService";

interface LocationContextValue {
  /** Last known position of the user, or null when unknown / not allowed. */
  userLocation: Coordinates | null;
  permission: LocationPermission;
  isLocating: boolean;
  /**
   * Gets a fresh position. With `ask`, prompts for permission (or offers Settings when it was
   * refused for good). Resolves to null when the position is not available.
   */
  locateUser: (options?: { ask?: boolean }) => Promise<Coordinates | null>;
}

const LocationContext = createContext<LocationContextValue | undefined>(undefined);

export const showLocationBlockedAlert = () =>
  Alert.alert(
    "Location is turned off",
    "Allow location access for Lost & Found in Settings to use your current location.",
    [
      { text: "Not now", style: "cancel" },
      { text: "Open Settings", onPress: () => openLocationSettings() },
    ],
  );

export const LocationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [userLocation, setUserLocation] = useState<Coordinates | null>(null);
  const [permission, setPermission] = useState<LocationPermission>("undetermined");
  const [isLocating, setIsLocating] = useState(false);
  const pendingRef = useRef<Promise<Coordinates | null> | null>(null);

  const locateUser = useCallback(async ({ ask = false }: { ask?: boolean } = {}) => {
    if (pendingRef.current && !ask) return pendingRef.current;

    const run = async (): Promise<Coordinates | null> => {
      const status = ask ? await requestLocationPermission() : await getLocationPermission();
      setPermission(status);

      if (status !== "granted") {
        if (ask && status === "blocked") showLocationBlockedAlert();
        return null;
      }

      setIsLocating(true);
      try {
        const coords = await getCurrentCoordinates();
        setUserLocation(coords);
        return coords;
      } catch (error) {
        console.warn("Could not get the current location:", error);
        if (ask) {
          Alert.alert("Location unavailable", "We could not find your location. Please try again.");
        }
        return null;
      } finally {
        setIsLocating(false);
      }
    };

    const promise = run().finally(() => {
      if (pendingRef.current === promise) pendingRef.current = null;
    });
    pendingRef.current = promise;
    return promise;
  }, []);

  // Quietly refresh the position when the app starts or returns to the foreground,
  // but only if the user already allowed it; never prompt here.
  useEffect(() => {
    locateUser().catch(() => undefined);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") locateUser().catch(() => undefined);
    });
    return () => subscription.remove();
  }, [locateUser]);

  const value = useMemo(
    () => ({ userLocation, permission, isLocating, locateUser }),
    [userLocation, permission, isLocating, locateUser],
  );

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
};

export const useUserLocation = () => {
  const context = useContext(LocationContext);
  if (!context) throw new Error("useUserLocation must be used inside LocationProvider");
  return context;
};
