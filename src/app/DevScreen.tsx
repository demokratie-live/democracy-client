import AsyncStorage from "@react-native-async-storage/async-storage";
import React from "react";
import { Alert, Button } from "react-native";
import VotesLocal from "../lib/VotesLocal";

const DevScreen: React.FC = () => {
  // Kein Push-Token hier: Diese Seite ist per Link erreichbar, und ein Token gibt es nur nach
  // Einwilligung (src/lib/push.ts). Das Expo-Token schickte das Gerät außerdem an Expos Server.

  return (
    <>
      <Button
        title="Delete auth"
        onPress={() => {
          Alert.alert("Are you sure?", "This will delete all auth data", [
            {
              text: "Cancel",
              style: "cancel",
            },
            {
              text: "Delete",
              onPress: () => {
                AsyncStorage.removeItem("auth_refreshToken");
                AsyncStorage.removeItem("auth_token");
                AsyncStorage.removeItem("auth_phoneHash");
                AsyncStorage.removeItem("verification_code_resend_time");
                AsyncStorage.removeItem("verification_code_expire_time");
                AsyncStorage.removeItem("verification_tmp_phone_number");
                Alert.alert("auth deleted");
              },
            },
          ]);
        }}
      />
      <Button
        title="Delete local votes"
        onPress={() => {
          // alert to confirm deletion
          Alert.alert("Are you sure?", "This will delete all local votes", [
            {
              text: "Cancel",
              style: "cancel",
            },
            {
              text: "Delete",
              onPress: () => {
                VotesLocal.reset();
                Alert.alert("local votes deleted");
              },
            },
          ]);
        }}
      />
      <Button
        title="Delete all AsyncStorage data"
        onPress={() => {
          Alert.alert("Are you sure?", "This will delete the token", [
            {
              text: "Cancel",
              style: "cancel",
            },
            {
              text: "Delete",
              onPress: () => {
                AsyncStorage.clear();
                Alert.alert("AsyncStorage cleared");
              },
            },
          ]);
        }}
      />
    </>
  );
};

export default DevScreen;
