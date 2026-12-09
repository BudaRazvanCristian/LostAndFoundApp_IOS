import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as apiService from "../services/apiService";
import { registerForPushNotificationsAsync } from "../services/notificationsService";

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  phone?: string;
  token: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName: string, phone?: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/** True when the JWT's `exp` claim is in the past. Unreadable tokens are left to the server to judge. */
const isTokenExpired = (token: string): boolean => {
  try {
    const payloadPart = token.split(".")[1];
    if (!payloadPart || typeof atob !== "function") return false;
    const base64 = payloadPart.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded)) as { exp?: number };
    return typeof payload.exp === "number" && payload.exp * 1000 <= Date.now();
  } catch {
    return false;
  }
};

const clearStoredSession = async () => {
  await AsyncStorage.multiRemove(["currentUser", "authToken"]);
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // On app start, restore session from AsyncStorage
  useEffect(() => {
    const restoreSession = async () => {
      try {
        const [storedUser, storedToken] = await Promise.all([
          AsyncStorage.getItem("currentUser"),
          AsyncStorage.getItem("authToken"),
        ]);

        if (!storedUser || !storedToken) {
          await AsyncStorage.removeItem("currentUser");
          await AsyncStorage.removeItem("authToken");
          setUser(null);
          return;
        }

        const parsed = JSON.parse(storedUser) as AuthUser;

        if (!parsed?.token || parsed.token !== storedToken || isTokenExpired(storedToken)) {
          await clearStoredSession();
          setUser(null);
          return;
        }

        setUser(parsed);
      } catch {
        await AsyncStorage.removeItem("currentUser");
        await AsyncStorage.removeItem("authToken");
        setUser(null);
      } finally {
        setIsLoading(false);
      }
    };

    restoreSession();
  }, []);

  // If the server rejects the token while the app is open, log out once and explain why.
  const isHandlingExpiryRef = useRef(false);
  useEffect(() => {
    apiService.setUnauthorizedHandler(() => {
      if (isHandlingExpiryRef.current) return;
      isHandlingExpiryRef.current = true;

      clearStoredSession()
        .catch(() => undefined)
        .finally(() => {
          setUser(null);
          Alert.alert("Session expired", apiService.SESSION_EXPIRED_MESSAGE, [
            { text: "OK", onPress: () => (isHandlingExpiryRef.current = false) },
          ]);
        });
    });

    return () => apiService.setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    const syncPushToken = async () => {
      if (!user?.token) return;

      try {
        const expoPushToken = await registerForPushNotificationsAsync();
        await apiService.updatePushToken(expoPushToken);
      } catch (error) {
        console.error("Failed to sync push token:", error);
      }
    };

    syncPushToken();
  }, [user?.token]);

  const login = async (email: string, password: string): Promise<void> => {
    const { user: apiUser, token } = await apiService.loginUser(email, password);
    const authUser: AuthUser = {
      id: apiUser.id,
      email: apiUser.email,
      displayName: apiUser.displayName,
      phone: apiUser.phone,
      token,
    };
    await AsyncStorage.setItem("currentUser", JSON.stringify(authUser));
    setUser(authUser);
  };

  const register = async (
    email: string,
    password: string,
    displayName: string,
    phone?: string
  ): Promise<void> => {
    const { user: apiUser, token } = await apiService.registerUser(email, password, displayName, phone);
    const authUser: AuthUser = {
      id: apiUser.id,
      email: apiUser.email,
      displayName: apiUser.displayName,
      phone: apiUser.phone,
      token,
    };
    await AsyncStorage.setItem("currentUser", JSON.stringify(authUser));
    setUser(authUser);
  };

  const logout = async (): Promise<void> => {
    try {
      await apiService.updatePushToken(null);
    } catch {
    }
    await apiService.logoutUser();
    await AsyncStorage.removeItem("currentUser");
    setUser(null);
  };

  const value: AuthContextValue = {
    user,
    isLoading,
    isAuthenticated: !!user,
    login,
    register,
    logout,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
