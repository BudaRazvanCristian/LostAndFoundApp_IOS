import React from 'react';
import { StatusBar } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { enableScreens } from "react-native-screens";

import { colors } from "./src/constants/colors";
import { AuthProvider } from "./src/context/AuthContext";
import { ItemsProvider } from "./src/context/ItemsContext";
import { LocationProvider } from "./src/context/LocationContext";
import RootNavigator from "./src/navigation/RootNavigator";

const App: React.FC = () => {
  enableScreens();

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <ItemsProvider>
          <LocationProvider>
            <StatusBar barStyle="dark-content" backgroundColor={colors.background} />
            <RootNavigator />
          </LocationProvider>
        </ItemsProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
};

export default App;
