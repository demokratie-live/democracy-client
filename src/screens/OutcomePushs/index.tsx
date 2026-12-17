import React, { useContext, useEffect, useState } from "react";
import { Alert, Linking, View } from "react-native";
import styled from "styled-components/native";
import { NotificationsContext } from "../../api/state/notificationPermission";
import { defaultNotificationData } from "../Introduction/PushInstructions/data";
import { NotificationBox } from "../Introduction/PushInstructions/NotificationBox";
import { Button } from "@democracy-deutschland/ui";
import { Headline } from "../../components/Headline";
import { AppLogo } from "../../components/AppLogo";
import { useGlobalSearchParams, useNavigation } from "expo-router";
import { VoteStackParamList } from "../../app/(vote)/_layout";

const ScrollView = styled.ScrollView.attrs({
  contentContainerStyle: {
    alignItems: "center",
    justifyContent: "space-around",
    flexGrow: 1,
    marginHorizontal: 18,
  },
})``;

const Subtitle = styled.Text`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 15px;
  margin-top: 18px;
  margin-bottom: 18px;
  text-align: center;
`;

const SkipButton = styled(Button)`
  height: 72px;
`;

const ActivateButton = styled(Button)`
  margin-top: 18px;
`;

/**
 * Fragt nach der ersten Abstimmung, ob die App über das offizielle Ergebnis informieren soll.
 * Kommt nur einmal; danach geht es über die Einstellungen.
 */
export const OutcomePushs: React.FC = () => {
  const navigation = useNavigation();
  const params = useGlobalSearchParams<VoteStackParamList["OutcomePush"]>();
  const { enable, setPromptAnswered } = useContext(NotificationsContext);
  const [busy, setBusy] = useState(false);

  // Auch wer per Geste oder Zurück-Taste geht, hat geantwortet: Die Frage kommt nur einmal.
  useEffect(() => () => setPromptAnswered(), [setPromptAnswered]);

  const done = () => {
    setPromptAnswered();
    navigation.goBack();
  };

  const pressActivate = async () => {
    setBusy(true);
    const result = await enable({ outcomePushs: true });
    setBusy(false);
    if (result === "blocked") {
      Alert.alert(
        "Benachrichtigungen sind aus",
        "Erlaube DEMOCRACY in den Einstellungen Deines Geräts, Mitteilungen zu senden.",
        [
          { text: "Später", style: "cancel", onPress: done },
          {
            text: "Einstellungen öffnen",
            onPress: () => {
              Linking.openSettings();
              done();
            },
          },
        ],
      );
      return;
    }
    if (result === "failed") {
      Alert.alert(
        "Das hat nicht geklappt",
        "Bitte versuche es später in den Einstellungen der App noch einmal.",
      );
    }
    done();
  };

  return (
    <ScrollView>
      <View style={{ paddingTop: 36, alignItems: "center" }}>
        <AppLogo />
        <Headline>Ergebnisse erhalten</Headline>
        <Subtitle>
          Sollen wir Dir Bescheid geben, sobald der Bundestag abgestimmt hat?
          Dann kannst Du Deine Stimme mit dem offiziellen Ergebnis vergleichen.
        </Subtitle>
      </View>
      <NotificationBox
        icon={require("../Introduction/components/assets/icon.logo.png")}
        owner="DEMOCRACY"
        title={defaultNotificationData.outcomePushs.title}
        text={params.title || defaultNotificationData.outcomePushs.text}
      />
      <Subtitle>
        Weitere Benachrichtigungen, etwa zur Sitzungswoche, kannst Du jederzeit
        in den Einstellungen ein- und ausschalten.
      </Subtitle>
      <Subtitle testID="outcome-push-privacy">
        Benachrichtigungen laufen über Apple bzw. Google. Sie sehen dabei, zu
        welchem Vorgang eine Benachrichtigung gehört.
      </Subtitle>
      <ActivateButton
        variant="primary"
        onPress={pressActivate}
        disabled={busy}
        testID="outcome-push-activate"
      >
        Benachrichtigen
      </ActivateButton>
      <SkipButton
        variant="secondary"
        onPress={done}
        disabled={busy}
        testID="outcome-push-skip"
      >
        Nicht jetzt
      </SkipButton>
    </ScrollView>
  );
};
