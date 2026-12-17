import React, {
  createContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  PropsWithChildren,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { useAppState } from "../../../screens/Introduction/PushInstructions/useAppState";
import {
  NotificationSettings,
  UpdateNotificationSettingsMutationVariables,
  useAddTokenMutation,
  useNotificationSettingsQuery,
  useRemoveTokenMutation,
  useUpdateNotificationSettingsMutation,
} from "../../../__generated__/graphql";
import {
  getDeviceToken,
  getPermission,
  PermissionState,
  pushOs,
  requestPermission,
  unregisterDevice,
} from "../../../lib/push";

/**
 * Push ist Opt-in. Ein Token geht nur an den Server, solange Push eingeschaltet UND vom System
 * erlaubt ist. Fehlt eins davon, löscht die App das Token auf dem Server (removeToken).
 */

/** Das zuletzt an den Server gemeldete Token dieser Installation. */
const TOKEN_KEY = "PUSH_TOKEN";
/** Die Frage nach der ersten Abstimmung kommt nur einmal. */
const PROMPT_KEY = "PUSH_PROMPT_ANSWERED";
/** Früherer Schlüssel für „Nicht mehr anzeigen“ */
const LEGACY_PROMPT_KEY = "PUSH_OUTCOME_DENIED";

type Settings = Pick<
  NotificationSettings,
  | "conferenceWeekPushs"
  | "enabled"
  | "voteConferenceWeekPushs"
  | "voteTOP100Pushs"
  | "outcomePushs"
>;

export type PushKinds = Partial<Omit<Settings, "enabled">>;

/** Die vier Arten, jede einzeln schaltbar */
export const PUSH_KINDS = [
  "outcomePushs",
  "conferenceWeekPushs",
  "voteConferenceWeekPushs",
  "voteTOP100Pushs",
] as const satisfies readonly (keyof PushKinds)[];

export type EnableResult = "enabled" | "denied" | "blocked" | "failed";
export type DisableResult = "disabled" | "failed";

interface NotificationsInterface {
  notificationSettings: Settings;
  /** Erlaubnis des Systems für Benachrichtigungen */
  permission: PermissionState;
  /** Eingeschaltet und erlaubt: Nur dann kommen Pushes an. */
  active: boolean;
  promptAnswered: boolean;
  setPromptAnswered: () => void;
  /** Einzelne Arten schalten. Einschalten der Ergebnisse abonniert alle bisherigen Abstimmungen. */
  update: (
    options: UpdateNotificationSettingsMutationVariables,
  ) => Promise<void>;
  /** Fragt das System, schaltet Push mit den genannten Arten ein und meldet das Token an. */
  enable: (kinds: PushKinds) => Promise<EnableResult>;
  /** Schaltet Push aus und löscht das Token auf dem Server und beim Anbieter. */
  disable: () => Promise<DisableResult>;
}

const OFF: Settings = {
  conferenceWeekPushs: false,
  enabled: false,
  voteConferenceWeekPushs: false,
  voteTOP100Pushs: false,
  outcomePushs: false,
};

const missingProvider = () => {
  throw new Error("NotificationsContext: no NotificationsProvider");
};

export const NotificationsContext = createContext<NotificationsInterface>({
  notificationSettings: OFF,
  permission: "undetermined",
  active: false,
  promptAnswered: false,
  setPromptAnswered: missingProvider,
  update: missingProvider,
  enable: missingProvider,
  disable: missingProvider,
});

type RegisterResult = "registered" | "refused" | "pending";

const withSubscriptions = (
  options: UpdateNotificationSettingsMutationVariables,
): UpdateNotificationSettingsMutationVariables =>
  // Wer die Ergebnisse einschaltet, bekommt sie auch zu den Abstimmungen davor
  options.outcomePushs ? { ...options, outcomePushsEnableOld: true } : options;

export const NotificationsProvider: React.FC<PropsWithChildren> = ({
  children,
}) => {
  const [promptAnswered, setPromptAnsweredState] = useState(false);
  const [permission, setPermission] = useState<PermissionState>("undetermined");
  const [notificationSettings, setNotificationSettings] =
    useState<Settings>(OFF);
  const { data, refetch } = useNotificationSettingsQuery();
  const [updateSettings] = useUpdateNotificationSettingsMutation();
  const [addToken] = useAddTokenMutation();
  const [removeToken] = useRemoveTokenMutation();
  const { appState } = useAppState();
  const syncing = useRef(false);
  /** Einmal je Start meldet die App ihr Token in jedem Fall an bzw. ab (der Server kann es verloren haben). */
  const checkedThisLaunch = useRef(false);
  const registering = useRef<Promise<RegisterResult> | null>(null);

  useEffect(() => {
    if (data?.notificationSettings) {
      setNotificationSettings({ ...OFF, ...data.notificationSettings });
    }
  }, [data]);

  useEffect(() => {
    AsyncStorage.multiGet([PROMPT_KEY, LEGACY_PROMPT_KEY]).then((entries) => {
      if (entries.some(([, value]) => !!value)) setPromptAnsweredState(true);
    });
  }, []);

  const setPromptAnswered = useCallback(() => {
    setPromptAnsweredState(true);
    AsyncStorage.setItem(PROMPT_KEY, "true").catch(() => undefined);
  }, []);

  /**
   * Meldet das Token an. Ohne `force` nur, wenn es sich geändert hat. `refused`: Der Server nimmt es
   * nicht (z. B. Push dort aus); `pending`: kein Token oder kein Netz, sync() versucht es wieder.
   */
  const registerToken = useCallback(
    (force: boolean): Promise<RegisterResult> => {
      if (!registering.current) {
        registering.current = (async (): Promise<RegisterResult> => {
          try {
            const token = await getDeviceToken();
            if (!force && token === (await AsyncStorage.getItem(TOKEN_KEY))) {
              return "registered";
            }
            const result = await addToken({ variables: { token, os: pushOs } });
            if (!result.data?.addToken.succeeded) return "refused";
            await AsyncStorage.setItem(TOKEN_KEY, token);
            return "registered";
          } catch {
            return "pending";
          }
        })().finally(() => {
          registering.current = null;
        });
      }
      return registering.current;
    },
    [addToken],
  );

  const forgetToken = useCallback(async () => {
    await removeToken();
    await AsyncStorage.removeItem(TOKEN_KEY);
  }, [removeToken]);

  /** Bringt Server und Gerät in Einklang; beim Start, bei jeder Rückkehr in die App und bei neuem Token. */
  const sync = useCallback(async () => {
    const enabled = data?.notificationSettings?.enabled;
    if (enabled === undefined || syncing.current) return;
    syncing.current = true;
    try {
      const { state } = await getPermission();
      setPermission(state);
      const firstCheck = !checkedThisLaunch.current;
      if (enabled && state === "granted") {
        if ((await registerToken(firstCheck)) !== "pending") {
          checkedThisLaunch.current = true;
        }
      } else if (
        (enabled && firstCheck) ||
        (await AsyncStorage.getItem(TOKEN_KEY))
      ) {
        // Erlaubnis entzogen, ausgeschaltet oder neu installiert (der Server kennt das Gerät noch):
        // kein Token auf dem Server lassen
        await forgetToken();
        checkedThisLaunch.current = true;
      }
    } catch {
      // Kein Netz o. Ä.: beim nächsten Mal
    } finally {
      syncing.current = false;
    }
  }, [data, registerToken, forgetToken]);

  useEffect(() => {
    if (appState === "active") sync();
  }, [appState, sync]);

  useEffect(() => {
    const subscription = Notifications.addPushTokenListener(() => {
      sync();
    });
    return () => subscription.remove();
  }, [sync]);

  /**
   * Schreibt die Schalter. Ob es geklappt hat, sagt die Antwort der Mutation selbst; scheitert nur
   * das Nachladen danach, gilt der geänderte Stand nicht als Fehler.
   */
  const save = useCallback(
    async (variables: UpdateNotificationSettingsMutationVariables) => {
      const { data: saved } = await updateSettings({ variables });
      refetch().catch(() => undefined);
      return saved?.updateNotificationSettings;
    },
    [updateSettings, refetch],
  );

  const update = useCallback(
    async (options: UpdateNotificationSettingsMutationVariables) => {
      setNotificationSettings((previous) => ({ ...previous, ...options }));
      await save(withSubscriptions(options)).catch(() => {
        // Zurück auf den Stand des Servers
        if (data?.notificationSettings) {
          setNotificationSettings({ ...OFF, ...data.notificationSettings });
        }
      });
    },
    [save, data],
  );

  /**
   * Erst der Server, dann das Gerät: Kommt das Ausschalten nicht an (kein Netz), bleibt Push sichtbar
   * an. Sonst sähe der Schalter aus, als sei Push aus, während weiter Pushes kämen.
   */
  const disable = useCallback(async (): Promise<DisableResult> => {
    const saved = await save({ enabled: false }).catch(() => undefined);
    if (saved?.enabled !== false) return "failed";
    setNotificationSettings((previous) => ({ ...previous, enabled: false }));
    // Der Server hat die Tokens beim Ausschalten schon gelöscht; das hier räumt nur noch auf.
    await forgetToken().catch(() => undefined);
    await unregisterDevice();
    return "disabled";
  }, [save, forgetToken]);

  const enable = useCallback(
    async (kinds: PushKinds): Promise<EnableResult> => {
      const result = await requestPermission();
      setPermission(result === "granted" ? "granted" : "denied");
      if (result !== "granted") return result;
      const saved = await save(
        withSubscriptions({ ...kinds, enabled: true }),
      ).catch(() => undefined);
      // Der Server schaltet Push nur für App-Versionen nach 1.5.13 ein
      if (saved?.enabled !== true) return "failed";
      setNotificationSettings((previous) => ({
        ...previous,
        ...kinds,
        enabled: true,
      }));
      // Ohne Token oder ohne Netz holt sync() die Anmeldung nach. Lehnt der Server ab, wäre Push nur
      // scheinbar an: dann wieder ausschalten.
      if ((await registerToken(true)) === "refused") {
        await disable();
        return "failed";
      }
      return "enabled";
    },
    [save, registerToken, disable],
  );

  return (
    <NotificationsContext.Provider
      value={{
        notificationSettings,
        permission,
        active: !!notificationSettings.enabled && permission === "granted",
        promptAnswered,
        setPromptAnswered,
        update,
        enable,
        disable,
      }}
    >
      {children}
    </NotificationsContext.Provider>
  );
};
