import React, { useContext, ReactNode, useCallback, useState } from "react";
import { SectionList, Switch, Alert, Linking } from "react-native";

// GraphQL
import { ListItem } from "./components/ListItem";
import { useNavigation } from "@react-navigation/core";
import styled, { useTheme } from "styled-components/native";
import { DrawerNavigationProp } from "@react-navigation/drawer";
import { CompositeNavigationProp } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { RootStackParamList } from "../../app/_layout";
import { useRecoilValue } from "recoil";
import { constituencyState } from "../../api/state/constituency";
import { initialState } from "../../api/state/initialState";
import {
  NotificationsContext,
  PUSH_KINDS,
} from "../../api/state/notificationPermission";
import { Segment } from "../../components/Segment/index";
import { useDevModeStore } from "../../api/state/dev";
import { TouchableOpacity } from "react-native-gesture-handler";
import { SidebarParamList } from "../../app/(sidebar)/_layout";

const Wrapper = styled.View`
  background-color: ${({ theme }) => theme.colors.background.secondary};
  flex: 1;
`;

const Text = styled.Text`
  font-size: 17px;
  margin-right: auto;
  color: ${({ theme }) => theme.colors.text.primary};
`;

// invisible button to toggle dev mode
const DevModeButton = styled(TouchableOpacity)<{ devMode: boolean }>`
  padding: 10px;
  margin-right: 10px;
  width: 20px;
  height: 20px;
  background-color: ${({ theme, devMode }) =>
    devMode ? "red" : "transparent"};
`;

type ScreenNavigationProp = CompositeNavigationProp<
  DrawerNavigationProp<SidebarParamList, "Settings">,
  NativeStackNavigationProp<RootStackParamList>
>;

interface ListData {
  title: string;
  text?: string;
  arrow?: boolean;
  onPress: () => void;
  component?: ReactNode;
  description?: string;
  testID?: string;
}

interface List {
  title: string;
  data: ListData[];
}

export const SettingsScreen: React.FC = () => {
  const { devMode, toggleDevMode } = useDevModeStore();
  const navigation = useNavigation<ScreenNavigationProp>();
  const constituency = useRecoilValue(constituencyState);
  const { isVerified } = useRecoilValue(initialState);
  const {
    notificationSettings,
    active,
    update: updateNotificationSettings,
    enable,
    disable,
  } = useContext(NotificationsContext);
  const { colors } = useTheme();
  const [switching, setSwitching] = useState(false);

  const navigateTo = useCallback(
    (screen: string) => () => {
      switch (screen) {
        case "constituency":
          navigation.navigate("Constituency", {});
          break;
        case "verificate":
          navigation.navigate("(verification)");
          break;
        case "SyncVotes":
          navigation.navigate("SyncVotes");
          break;

        default:
          break;
      }
    },
    [navigation],
  );

  // set right header button
  React.useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <DevModeButton devMode={devMode} onPress={toggleDevMode} />
      ),
    });
  }, [colors.text.colored, navigateTo, navigation, toggleDevMode, devMode]);

  /** Hauptschalter: Einschalten fragt das System und startet mit den Ergebnissen, wenn noch nichts gewählt ist. */
  const switchPush = async (on: boolean) => {
    setSwitching(true);
    try {
      if (!on) {
        if ((await disable()) === "failed") {
          Alert.alert(
            "Das hat nicht geklappt",
            "Benachrichtigungen bleiben eingeschaltet. Bitte versuche es mit Internetverbindung noch einmal.",
          );
        }
        return;
      }
      // Ohne eingeschaltete Art kämen keine Pushes: dann mit den Ergebnissen beginnen
      const anyKind = PUSH_KINDS.some((kind) => notificationSettings[kind]);
      const result = await enable(anyKind ? {} : { outcomePushs: true });
      if (result === "blocked") {
        Alert.alert(
          "Benachrichtigungen sind aus",
          "Erlaube DEMOCRACY in den Einstellungen Deines Geräts, Mitteilungen zu senden.",
          [
            { text: "Später", style: "cancel" },
            {
              text: "Einstellungen öffnen",
              onPress: () => Linking.openSettings(),
            },
          ],
        );
      } else if (result === "failed") {
        Alert.alert(
          "Das hat nicht geklappt",
          "Bitte versuche es später noch einmal.",
        );
      }
    } finally {
      setSwitching(false);
    }
  };

  const listData: List[] = [
    {
      title: "",
      data: [
        {
          title: "Status",
          text:
            isVerified === true
              ? "Verifiziert"
              : isVerified === false
                ? "Verifizieren"
                : "…",
          arrow: isVerified === false,
          onPress:
            isVerified === false ? navigateTo("verificate") : () => undefined,
          testID: isVerified === false ? "Verifizieren" : "Verifiziert",
        },
        {
          title: "Wahlkreis",
          text: constituency ? `WK ${constituency}` : "nicht ausgewählt",
          onPress: navigateTo("constituency"),
          arrow: true,
        },
        {
          title: "Stimmen übertragen",
          onPress: navigateTo("SyncVotes"),
          arrow: true,
        },
      ],
    },
  ];

  listData[0].data.push({
    title: "Benachrichtigungen",
    onPress: navigateTo("notifications-settings"),
    component: (
      <Switch
        testID="pushSwitch"
        value={active}
        disabled={switching}
        onValueChange={switchPush}
      />
    ),
    description: active
      ? undefined
      : "Zum Beispiel, sobald der Bundestag über Deine Abstimmungen entschieden hat. Benachrichtigungen laufen über Apple bzw. Google.",
  });

  if (active) {
    listData.push(
      {
        title: "Individuelle Benachrichtungen",
        data: [
          {
            title: "Bundestagsergebnisse",
            onPress: navigateTo("notifications-settings"),
            component: (
              <Switch
                testID="outcomePushsSwitch"
                value={!!notificationSettings.outcomePushs}
                disabled={switching}
                onValueChange={(value) => {
                  updateNotificationSettings({
                    outcomePushs: value,
                  });
                }}
              />
            ),
            description: isVerified
              ? "Werde nach Deiner Abstimmung standardmäßig über das offizielle Ergebnis des Bundestages informiert, sobald dieses vorliegt."
              : "Werde über das offizielle Ergebnis des Bundestages informiert, sobald dieses vorliegt.",
          },
        ],
      },
      {
        title: "Sitzungswoche",
        data: [
          {
            title: "Ankündigung",
            onPress: navigateTo("notifications-settings"),
            component: (
              <Switch
                value={!!notificationSettings.conferenceWeekPushs}
                disabled={switching}
                onValueChange={(value) => {
                  updateNotificationSettings({
                    conferenceWeekPushs: value,
                  });
                }}
              />
            ),
            description:
              "Werde Sonntags vor einer Sitzungswoche über die kommenden Abstimmungen informiert.",
          },
        ],
      },
    );
  }

  if (isVerified && active) {
    const tmp = listData.find(({ title }) => title === "Sitzungswoche");
    if (tmp) {
      tmp.data.push({
        title: "Wichtige Abstimmungen",
        onPress: navigateTo("notifications-settings"),
        component: (
          <Switch
            value={!!notificationSettings.voteConferenceWeekPushs}
            disabled={switching}
            onValueChange={(value) => {
              updateNotificationSettings({
                voteConferenceWeekPushs: value,
              });
            }}
          />
        ),
        description:
          "Werde täglich während einer laufenden Sitzungswoche, über eine populäre Abstimmung informiert.",
      });
    }
    listData.push({
      title: "Sitzungsfreie Zeit",
      data: [
        {
          title: "Populäre Abstimmungen",
          onPress: navigateTo("notifications-settings"),
          component: (
            <Switch
              value={!!notificationSettings.voteTOP100Pushs}
              disabled={switching}
              onValueChange={(value) => {
                updateNotificationSettings({
                  voteTOP100Pushs: value,
                });
              }}
            />
          ),
          description:
            "Challenge? Werde auch in der sitzungsfreien Zeit täglich über eine Abstimmung informiert, bei der Du noch nicht mitgemacht hast.",
        },
      ],
    });
  }

  return (
    <Wrapper>
      <SectionList<ListData>
        renderItem={({ item, index }) => (
          <ListItem
            key={index}
            text={item.text}
            description={item.description}
            arrow={item.arrow}
            onPress={item.onPress}
            component={item.component}
            testID={item.testID}
          >
            <Text>{item.title}</Text>
          </ListItem>
        )}
        renderSectionHeader={({ section: { title } }) => (
          <Segment text={title} />
        )}
        sections={listData}
        keyExtractor={(item) => item.title}
      />
    </Wrapper>
  );
};
