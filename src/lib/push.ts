import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

/** Android-Kanal für alle Benachrichtigungen; der Server schickt an `default`. */
const ANDROID_CHANNEL_ID = "default";

export type PushOs = "ios" | "android";
export const pushOs: PushOs = Platform.OS === "ios" ? "ios" : "android";

/** Daten, die der Server mitschickt (siehe push-send-queued): Art und, bei einem Vorgang, dessen ID. */
export type PushData = { category?: string; procedureId?: string };

export type PermissionState = "granted" | "undetermined" | "denied";

// Benachrichtigungen auch zeigen, während die App offen ist; kein Zähler am App-Symbol.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Android 13+ fragt erst, wenn ein Kanal existiert; der Kanal kostet sonst nichts. */
const ensureAndroidChannel = async () => {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
    name: "Benachrichtigungen",
    importance: Notifications.AndroidImportance.HIGH,
  });
};

export const getPermission = async (): Promise<{
  state: PermissionState;
  canAskAgain: boolean;
}> => {
  const { granted, status, canAskAgain } =
    await Notifications.getPermissionsAsync();
  return {
    state: granted
      ? "granted"
      : status === "denied"
        ? "denied"
        : "undetermined",
    canAskAgain,
  };
};

/**
 * Fragt das System um Erlaubnis, falls nötig. `blocked`: Das System fragt nicht mehr (abgelehnt),
 * nur noch die System-Einstellungen helfen.
 */
export const requestPermission = async (): Promise<
  "granted" | "denied" | "blocked"
> => {
  await ensureAndroidChannel();
  const current = await getPermission();
  if (current.state === "granted") return "granted";
  if (!current.canAskAgain) return "blocked";
  const { granted } = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: true, allowBadge: false },
  });
  return granted ? "granted" : "denied";
};

/** So lange wartet die App auf das Token; ohne Netz antworten Apple bzw. Google mitunter nie. */
const TOKEN_TIMEOUT_MS = 10000;

/**
 * Das Token dieser Installation (iOS: APNs, Android: FCM). Nur aufrufen, wenn Push eingeschaltet und
 * erlaubt ist: Erst dieser Aufruf meldet das Gerät bei Apple bzw. Google an. Kommt das Token nicht
 * rechtzeitig, schlägt der Aufruf fehl; kommt es später, meldet es addPushTokenListener.
 */
export const getDeviceToken = async (): Promise<string> => {
  await ensureAndroidChannel();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("push token timeout")),
      TOKEN_TIMEOUT_MS,
    );
  });
  try {
    const { data } = await Promise.race([
      Notifications.getDevicePushTokenAsync(),
      timeout,
    ]);
    return String(data);
  } finally {
    clearTimeout(timer);
  }
};

/** Meldet das Gerät bei Apple bzw. Google ab; Android löscht dabei das FCM-Token. */
export const unregisterDevice = () =>
  Notifications.unregisterForNotificationsAsync().catch(() => undefined);

export const pushDataOf = (
  response: Notifications.NotificationResponse,
): PushData => {
  const data = response.notification.request.content.data as
    Record<string, unknown> | null | undefined;
  return {
    category: typeof data?.category === "string" ? data.category : undefined,
    procedureId:
      typeof data?.procedureId === "string" ? data.procedureId : undefined,
  };
};
