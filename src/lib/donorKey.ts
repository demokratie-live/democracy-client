import * as Crypto from "expo-crypto";
import * as Keychain from "react-native-keychain";

/**
 * Zugang zur Dauerspende: ein Spender-Schlüssel (32 Zufallsbytes, base64url) und die Abo-Nummer, beide
 * nur auf diesem Gerät im Schlüsselbund. Der Spenden-Service hat keine Datenbank; bei Stripe liegt nur
 * der SHA-256-Hash des Schlüssels. Keine Verbindung zu DEMOCRACY-Konto oder Abstimmungen.
 *
 * `THIS_DEVICE_ONLY`: Der Eintrag wandert nicht über Backups auf andere Geräte (Signal-Prinzip). Auf
 * einem anderen Gerät verwaltet man die Dauerspende über den Login-Link des Stripe-Kundenportals.
 */

const SERVICE = "de.democracy.donorKey";
const SUBSCRIPTION_PREFIX = "sub_";
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export interface Donor {
  key: string;
  /** Abo-Nummer der zuletzt angelegten Dauerspende; null vor der ersten. */
  subscriptionId: string | null;
}

/** base64url ohne Padding (RFC 4648 §5) – unabhängig davon, ob die JS-Engine `btoa` kennt. */
export const toBase64Url = (bytes: Uint8Array): string => {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const chunk = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const chars = Math.min(4, Math.ceil(((bytes.length - i) * 8) / 6));
    for (let c = 0; c < chars; c += 1) {
      out += ALPHABET[(chunk >> (18 - 6 * c)) & 63];
    }
  }
  return out;
};

export const createDonor = (): Donor => ({ key: toBase64Url(Crypto.getRandomBytes(32)), subscriptionId: null });

const readEntry = async (): Promise<Donor | null> => {
  const entry = await Keychain.getGenericPassword({ service: SERVICE });
  if (!entry) return null;
  const subscriptionId = entry.username.startsWith(SUBSCRIPTION_PREFIX) ? entry.username : null;
  return { key: entry.password, subscriptionId };
};

/**
 * Liest den Eintrag; ein Lesefehler wird einmal wiederholt. Bleibt er unlesbar – etwa auf Android nach
 * einer Backup-Wiederherstellung ohne den zugehörigen Keystore-Schlüssel –, wird er zurückgesetzt:
 * Das Gerät verhält sich dann wie ein neues, statt Spenden und Verwaltung dauerhaft zu blockieren.
 */
export const loadDonor = async (): Promise<Donor | null> => {
  try {
    return await readEntry();
  } catch {
    try {
      return await readEntry();
    } catch (error) {
      if (__DEV__) console.warn("[donations] Spender-Schlüssel unlesbar, wird zurückgesetzt", String(error));
      await Keychain.resetGenericPassword({ service: SERVICE });
      return null;
    }
  }
};

/** Erst aufrufen, wenn der Server die Dauerspende angelegt hat (`200` auf `POST /monthly`). */
export const saveDonor = async ({ key, subscriptionId }: Donor): Promise<void> => {
  await Keychain.setGenericPassword(subscriptionId ?? "", key, {
    service: SERVICE,
    accessible: Keychain.ACCESSIBLE.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
};
