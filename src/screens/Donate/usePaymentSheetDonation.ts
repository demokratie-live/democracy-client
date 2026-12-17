import { useCallback } from "react";
import { Keyboard, Platform } from "react-native";
import * as Application from "expo-application";
import Constants from "expo-constants";
import { PaymentIntent, PaymentSheet, PaymentSheetError, PlatformPay, useStripe } from "@stripe/stripe-react-native";
import { DonationApiError, donationRequest, newIdempotencyKey } from "../../api/donations/client";
import { invalidateDonationConfig } from "../../api/donations/useDonationConfig";
import {
  MonthlyDonationCreatedSchema,
  OneTimeDonationResponseSchema,
  type DonationConfig,
  type DonationInterval,
  type DonationRequestBody,
} from "../../api/donations/types";
import { createDonor, loadDonor, saveDonor, type Donor } from "../../lib/donorKey";
import { formatEuro } from "../../lib/formatEuro";
import { STRIPE_RETURN_URL } from "./StripeDonationProvider";

/**
 * Öffnet das Stripe-Zahlungsfenster im Deferred-Intent-Verfahren:
 * Das Fenster zeigt den Betrag; erst wenn die Spender:in bestätigt, legt der Spenden-Service den
 * PaymentIntent an (`confirmHandler`), und das SDK bestätigt ihn mit dem zurückgegebenen clientSecret.
 * Zahlungsarten kommen aus dem Standard-Zahlungsprofil des Stripe-Kontos.
 *
 * Monatlich: Der Server legt eine Subscription an und liefert das clientSecret der ersten
 * Rechnung; `setupFutureUsage: OffSession` speichert die Zahlungsart für die Folgemonate. Der
 * Spender-Schlüssel wird vorher erzeugt (bzw. wiederverwendet) und erst nach `200` zusammen mit der
 * neuen Abo-Nummer gespeichert.
 */

export type DonationOutcome =
  | {
      status: "succeeded" | "processing";
      chargedAmountCents: number;
      interval: DonationInterval;
      /** Dauerspende: nächster Abbuchungstermin (ISO 8601) */
      nextChargeAt: string | null;
    }
  | { status: "canceled" }
  | { status: "failed"; message: string };

export interface DonationInput {
  interval: DonationInterval;
  /** Gewählter Betrag ohne Gebührenaufschlag (Cent) */
  amountCents: number;
  /** Angezeigter, belasteter Betrag inkl. Gebührenübernahme (Cent) – verbindlich rechnet der Server */
  chargedAmountCents: number;
  coverFees: boolean;
  email: string | null;
  config: DonationConfig;
  /** false, wenn der Spenden-Screen inzwischen verlassen wurde – dann kein Zahlungsfenster öffnen. */
  isActive?: () => boolean;
  /** Gebühren haben sich geändert: Konfiguration neu laden, damit die Anzeige wieder stimmt. */
  onConfigStale?: () => void;
}

const isInternalVariant = (Constants.expoConfig?.extra?.appVariant ?? "internal") === "internal";
// Ohne Merchant ID (lokale Builds) wird Apple Pay nicht angeboten
const applePayAvailable = Boolean(Constants.expoConfig?.extra?.applePayMerchantId);
const googlePayAvailable = Constants.expoConfig?.extra?.googlePayEnabled !== false;
const appVersion = Application.nativeApplicationVersion ?? undefined;
const platform = Platform.OS === "android" ? "android" : "ios";

const GENERIC_ERROR = "Die Spende konnte nicht abgeschlossen werden. Bitte versuche es erneut.";
const EMAIL_REQUIRED = "Für eine monatliche Spende brauchen wir Deine E-Mail-Adresse.";
const KEYCHAIN_ERROR =
  "Dein Gerät konnte die Daten Deiner Dauerspende gerade nicht lesen. Bitte versuche es gleich noch einmal.";
const SAVE_ERROR =
  "Dein Gerät konnte die Daten Deiner Dauerspende nicht speichern. Es wurde nichts abgebucht. Bitte versuche es noch einmal.";
const AMOUNT_CHANGED =
  "Der Betrag hat sich geändert (neue Gebührensätze). Bitte schließe das Fenster und prüfe den Betrag erneut.";
/** Zahlungsarten, die nach der Bestätigung erst Tage später eingehen. */
const DELAYED_METHODS = new Set(["SepaDebit"]);

/**
 * Apple Pay zeigt bei Dauerspenden „monatlich" samt Verwaltungslink an (iOS 16+). Ohne Login-Link
 * des Kundenportals bleibt es bei der normalen Anzeige.
 */
const recurringApplePayRequest = (chargedAmountCents: number, config: DonationConfig) =>
  config.portalLoginUrl
    ? {
        type: PlatformPay.PaymentRequestType.Recurring as const,
        description: `Monatliche Spende an ${config.merchantDisplayName}`,
        managementUrl: config.portalLoginUrl,
        billing: {
          paymentType: PlatformPay.PaymentType.Recurring as const,
          intervalUnit: PlatformPay.IntervalUnit.Month,
          intervalCount: 1,
          label: "Monatliche Spende",
          amount: (chargedAmountCents / 100).toFixed(2),
        },
      }
    : undefined;

export const usePaymentSheetDonation = () => {
  const { initPaymentSheet, presentPaymentSheet, retrievePaymentIntent } = useStripe();

  const donate = useCallback(
    async ({
      interval,
      amountCents,
      chargedAmountCents,
      coverFees,
      email,
      config,
      isActive = () => true,
      onConfigStale,
    }: DonationInput): Promise<DonationOutcome> => {
      const monthly = interval === "monthly";
      if (monthly && !email) return { status: "failed", message: EMAIL_REQUIRED };

      // Fokus aus E-Mail-/Betragsfeld nehmen: iOS gibt ihn sonst nach dem Schließen des Zahlungsfensters
      // zurück, und die Tastatur blitzt kurz auf, bevor der Danke-Screen erscheint.
      Keyboard.dismiss();

      // Vorhandene Zugangsdaten wiederverwenden: Anhand der Abo-Nummer ersetzt der Server eine unbezahlte
      // Dauerspende und sperrt eine zweite aktive (409). Ist der Schlüsselbund nicht lesbar, abbrechen –
      // neue Zugangsdaten würden die Sperre umgehen und die alten überschreiben.
      let donor: Donor | null = null;
      let stored: Donor | null = null;
      if (monthly) {
        try {
          stored = await loadDonor();
          donor = stored ?? createDonor();
        } catch {
          return { status: "failed", message: KEYCHAIN_ERROR };
        }
      }

      let clientSecret: string | null = null;
      let nextChargeAt: string | null = null;
      let methodType: string | null = null;

      const { error: initError } = await initPaymentSheet({
        merchantDisplayName: config.merchantDisplayName,
        style: "alwaysLight",
        primaryButtonLabel: monthly
          ? `${formatEuro(chargedAmountCents)} monatlich spenden`
          : `${formatEuro(chargedAmountCents)} spenden`,
        returnURL: STRIPE_RETURN_URL,
        allowsDelayedPaymentMethods: true,
        paymentMethodOrder: ["apple_pay", "google_pay", "sepa_debit", "paypal", "card"],
        applePay: applePayAvailable
          ? {
              merchantCountryCode: config.merchantCountryCode,
              request: monthly ? recurringApplePayRequest(chargedAmountCents, config) : undefined,
            }
          : undefined,
        googlePay: googlePayAvailable
          ? { merchantCountryCode: config.merchantCountryCode, currencyCode: "EUR", testEnv: isInternalVariant }
          : undefined,
        defaultBillingDetails: email ? { email } : undefined,
        // Nur erheben, was die gewählte Zahlungsart zwingend verlangt (z. B. Name + E-Mail bei SEPA)
        billingDetailsCollectionConfiguration: {
          name: PaymentSheet.CollectionMode.AUTOMATIC,
          email: PaymentSheet.CollectionMode.AUTOMATIC,
          phone: PaymentSheet.CollectionMode.NEVER,
          address: PaymentSheet.AddressCollectionMode.AUTOMATIC,
          attachDefaultsToPaymentMethod: Boolean(email),
        },
        appearance: { primaryButton: { colors: { background: "#4494d3" } } },
        intentConfiguration: {
          // capture_method muss exakt zum PaymentIntent passen (das SDK prüft das vor dem Bestätigen).
          // stripe-ios in SDK 0.38.6 liest „automatic_async" als „unknown" ein und lehnt es immer ab –
          // daher legt der Server PaymentIntents ausdrücklich mit „automatic" an. Nach einem SDK-Update
          // (mit dem nächsten Expo-Upgrade) kann auf automatic_async umgestellt werden.
          // Für Rechnungen von Subscriptions legt Stripe den PaymentIntent selbst mit „automatic" an
          // (geprüft 2026-11-19) – passt also auch für monatlich.
          mode: {
            amount: chargedAmountCents,
            currencyCode: "EUR",
            captureMethod: PaymentSheet.CaptureMethod.Automatic,
            setupFutureUsage: monthly ? "OffSession" : undefined,
          },
          confirmHandler: async (paymentMethod, _shouldSavePaymentMethod, intentCreationCallback) => {
            methodType = paymentMethod.paymentMethodType;
            const body: DonationRequestBody = {
              amountCents,
              coverFees,
              email: email ?? undefined,
              paymentMethodId: paymentMethod.id,
              platform,
              appVersion,
              expectedChargedAmountCents: chargedAmountCents,
            };
            // Neuer Idempotency-Key je Bezahlversuch; Wiederholung nur bei Netzwerkfehlern mit demselben Key.
            const idempotencyKey = newIdempotencyKey();
            let serverAmount: number | null = null;
            try {
              if (monthly && donor) {
                const response = await donationRequest("/monthly", {
                  method: "POST",
                  body,
                  donor,
                  idempotencyKey,
                  schema: MonthlyDonationCreatedSchema,
                });
                // Ein weiterer Versuch im selben Fenster (z. B. andere Karte) ersetzt diese Dauerspende.
                donor = { key: donor.key, subscriptionId: response.subscriptionId };
                // Erst jetzt dauerhaft speichern (siehe API-Vertrag). Scheitert das, nicht bezahlen: Ohne
                // Zugangsdaten gäbe es weder Verwaltung in der App noch die Sperre gegen eine zweite
                // Dauerspende. Ein neuer Versuch im selben Fenster ersetzt die unbezahlte Dauerspende.
                const saved = await saveDonor(donor).then(
                  () => true,
                  (error: unknown) => {
                    if (__DEV__) console.warn("[donations] saveDonor", String(error));
                    return false;
                  },
                );
                if (!saved) {
                  // iOS löscht den alten Eintrag vor dem Schreiben: wenigstens den bisherigen Stand
                  // zurückschreiben, damit Schlüssel und Verwaltung erhalten bleiben.
                  if (stored) await saveDonor(stored).catch(() => undefined);
                  intentCreationCallback({
                    error: { code: "Failed", message: SAVE_ERROR, localizedMessage: SAVE_ERROR },
                  });
                  return;
                }
                clientSecret = response.clientSecret;
                nextChargeAt = response.currentPeriodEnd ?? null;
                serverAmount = response.chargedAmountCents;
              } else {
                const response = await donationRequest("/one-time", {
                  method: "POST",
                  body,
                  idempotencyKey,
                  schema: OneTimeDonationResponseSchema,
                });
                clientSecret = response.clientSecret;
                serverAmount = response.chargedAmountCents;
              }
              // Der Server prüft den angezeigten Betrag schon vor dem Anlegen (409 amount_changed). Diese
              // Prüfung bleibt als zweite Sicherung (z. B. gegen einen Server ohne diese Prüfung).
              if (serverAmount !== chargedAmountCents) {
                invalidateDonationConfig();
                onConfigStale?.();
                intentCreationCallback({
                  error: { code: "Failed", message: AMOUNT_CHANGED, localizedMessage: AMOUNT_CHANGED },
                });
                return;
              }
              intentCreationCallback({ clientSecret });
            } catch (error) {
              if (error instanceof DonationApiError && error.code === "amount_changed") {
                invalidateDonationConfig();
                onConfigStale?.();
              }
              const message = error instanceof DonationApiError ? error.message : GENERIC_ERROR;
              intentCreationCallback({ error: { code: "Failed", message, localizedMessage: message } });
            }
          },
        },
      });
      if (initError) {
        if (__DEV__) console.warn("[donations] initPaymentSheet", JSON.stringify(initError));
        return { status: "failed", message: initError.localizedMessage ?? GENERIC_ERROR };
      }

      // Während Schlüssel und Zahlungsfenster vorbereitet wurden, kann der Screen verlassen worden sein.
      if (!isActive()) return { status: "canceled" };
      const { error: presentError } = await presentPaymentSheet();
      if (presentError) {
        if (presentError.code === PaymentSheetError.Canceled) return { status: "canceled" };
        if (__DEV__) console.warn("[donations] presentPaymentSheet", JSON.stringify(presentError));
        return { status: "failed", message: presentError.localizedMessage ?? GENERIC_ERROR };
      }

      // SEPA-Lastschriften sind nach der Bestätigung zunächst „processing" (Danke-Screen: „wird eingezogen").
      let status: "succeeded" | "processing" = "succeeded";
      if (clientSecret) {
        const { paymentIntent } = await retrievePaymentIntent(clientSecret).catch(() => ({ paymentIntent: null }));
        if (paymentIntent) {
          if (paymentIntent.status === PaymentIntent.Status.Processing) status = "processing";
        } else if (methodType && DELAYED_METHODS.has(methodType)) {
          // Status nicht abrufbar: Lastschriften sicherheitshalber als „wird eingezogen" anzeigen.
          status = "processing";
        }
      }
      return { status, chargedAmountCents, interval, nextChargeAt };
    },
    [initPaymentSheet, presentPaymentSheet, retrievePaymentIntent],
  );

  return { donate };
};
