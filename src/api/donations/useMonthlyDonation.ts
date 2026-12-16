import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { loadDonor, type Donor } from "../../lib/donorKey";
import { DonationApiError, donationRequest, newIdempotencyKey } from "./client";
import {
  MonthlyDonationStatusSchema,
  PortalSessionSchema,
  type DonationAmountBody,
  type MonthlyDonationStatus,
} from "./types";
import { invalidateDonationConfig } from "./useDonationConfig";

/**
 * Dauerspende verwalten: Status laden, Betrag ändern, kündigen, Kundenportal öffnen.
 * Ohne Zugangsdaten auf dem Gerät gibt es nichts zu laden. Antwortet der Server mit `404`, gilt: keine
 * Dauerspende. Die Zugangsdaten bleiben trotzdem gespeichert – sonst ginge der Zugang verloren, wenn der
 * Server einmal falsch konfiguriert ist. Eine neue Dauerspende überschreibt sie.
 */

/** Muss zu `PORTAL_RETURN_URL` im Spenden-Service (`src/routes/manage.ts`) passen. */
const PORTAL_RETURN_URL = "democracy://donate/manage";
const GENERIC_ERROR = "Das hat leider nicht geklappt. Bitte versuche es später erneut.";
const KEYCHAIN_ERROR = "Deine Dauerspende konnte auf diesem Gerät gerade nicht geladen werden. Bitte versuche es erneut.";

/** Nur die ausdrückliche Antwort „keine Dauerspende zu diesen Zugangsdaten“ – keine beliebige 404. */
const isNotFound = (error: unknown) =>
  error instanceof DonationApiError && error.status === 404 && error.code === "not_found";

/** Dauerspende läuft noch (ggf. mit Zahlungsproblem oder vorgemerkter Kündigung) – Karte anzeigen. */
export const isOngoing = (status: MonthlyDonationStatus | null): status is MonthlyDonationStatus =>
  status?.status === "active" || status?.status === "past_due";

/** Eine neue Dauerspende ist gesperrt, solange die bestehende läuft und nicht schon gekündigt ist. */
export const blocksNewMonthly = (status: MonthlyDonationStatus | null): boolean =>
  isOngoing(status) && !status.cancelAtPeriodEnd;

type Action = "update" | "cancel" | "portal";

interface State {
  loading: boolean;
  status: MonthlyDonationStatus | null;
  error: string | null;
}

const messageOf = (error: unknown) => (error instanceof DonationApiError ? error.message : GENERIC_ERROR);

interface Options {
  /** Gebühren haben sich geändert: Konfiguration neu laden, damit die Anzeige wieder stimmt. */
  onConfigStale?: () => void;
}

export const useMonthlyDonation = ({ onConfigStale }: Options = {}) => {
  const [state, setState] = useState<State>({ loading: true, status: null, error: null });
  const [busy, setBusy] = useState<Action | null>(null);

  const refresh = useCallback(async () => {
    let donor: Donor | null;
    try {
      donor = await loadDonor();
    } catch {
      // Lesefehler ≠ „keine Dauerspende": sonst entfiele die Sperre gegen eine zweite.
      setState({ loading: false, status: null, error: KEYCHAIN_ERROR });
      return;
    }
    if (!donor?.subscriptionId) {
      setState({ loading: false, status: null, error: null });
      return;
    }
    setState((previous) => ({ ...previous, loading: true, error: null }));
    try {
      const status = await donationRequest("/monthly", { donor, schema: MonthlyDonationStatusSchema });
      setState({ loading: false, status, error: null });
    } catch (error) {
      if (isNotFound(error)) setState({ loading: false, status: null, error: null });
      else setState((previous) => ({ ...previous, loading: false, error: messageOf(error) }));
    }
  }, []);

  // Bei jedem Anzeigen neu laden (z. B. nach Rückkehr aus Verwaltung oder Danke-Screen).
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  /** Führt eine Aktion aus; Rückgabe: Fehlermeldung oder null bei Erfolg. */
  const run = async (action: Action, request: (donor: Donor) => Promise<MonthlyDonationStatus>) => {
    const donor = await loadDonor().catch(() => null);
    if (!donor?.subscriptionId) return KEYCHAIN_ERROR;
    setBusy(action);
    try {
      const status = await request(donor);
      setState({ loading: false, status, error: null });
      return null;
    } catch (error) {
      if (error instanceof DonationApiError && error.code === "amount_changed") {
        invalidateDonationConfig();
        onConfigStale?.();
      }
      return messageOf(error);
    } finally {
      setBusy(null);
    }
  };

  const updateAmount = (body: DonationAmountBody) =>
    run("update", (donor) =>
      donationRequest("/monthly", {
        method: "PATCH",
        body,
        donor,
        idempotencyKey: newIdempotencyKey(),
        schema: MonthlyDonationStatusSchema,
      }),
    );

  const cancel = () =>
    run("cancel", (donor) =>
      donationRequest("/monthly", { method: "DELETE", donor, schema: MonthlyDonationStatusSchema }),
    );

  /** Zahlungsart ändern und Belege: Stripe-Kundenportal im In-App-Browser, danach neu laden. */
  const openPortal = () =>
    run("portal", async (donor) => {
      const { url } = await donationRequest("/monthly/portal-session", {
        method: "POST",
        donor,
        schema: PortalSessionSchema,
      });
      await WebBrowser.openAuthSessionAsync(url, PORTAL_RETURN_URL);
      return donationRequest("/monthly", { donor, schema: MonthlyDonationStatusSchema });
    });

  return { ...state, busy, refresh, updateAmount, cancel, openPortal };
};
