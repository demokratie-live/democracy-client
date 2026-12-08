# In-App-Spenden (App)

Einmal- und Dauerspenden über Stripe: Karte, Apple Pay, Google Pay, PayPal und SEPA. Den Aufbau
beschreibt [ARCHITECTURE.md](./ARCHITECTURE.md#in-app-donations). Der Server ist ein eigener Dienst
in democracy-development unter `services/donations`. Dessen README enthält den API-Vertrag, das
Datenmodell, die Webhooks, die Konfiguration und das Betriebshandbuch.

## Lokal testen

1. Den Spenden-Service lokal mit Stripe-Testschlüsseln, `stripe listen` und Mailpit starten (siehe
   README des Service).
2. Die App als `internal`-Variante gegen den Service starten:

   ```bash
   APP_VARIANT=internal DONATIONS_API_URL=http://<lokale-IP>:<port>/donations/v1 \
     DISABLE_APPLE_PAY=true npx expo start --dev-client
   ```

   `DISABLE_APPLE_PAY=true` braucht es, solange Merchant ID und Zertifikat fehlen (siehe unten).
   Ohne `DONATIONS_API_URL` nutzt die App `<GRAPHQL_URL>/donations/v1`.
3. UI-Tests: `pnpm test:e2e:donate` (Formular bis zum Zahlungsfenster) und `pnpm test:e2e:donate-manage`
   (Dauerspende verwalten und kündigen, braucht eine aktive Test-Dauerspende auf dem Gerät).

Testkarten: `4242 4242 4242 4242` (erfolgreich), `4000 0027 6000 3184` (3-D Secure),
`4000 0000 0000 0002` (abgelehnt). Test-IBANs: `DE89 3704 0044 0532 0130 00` (erfolgreich),
`DE62 3704 0044 0532 0130 01` (fehlschlagend).

## Testszenarien (Stripe-Testmodus)

| # | Szenario | Erwartet |
|---|---|---|
| V1 | `GET /donations/v1/config` | `enabled: true`, nur `pk_test_…` |
| V2 | 10 € einmalig per Karte | Danke-Screen „erfolgreich“, Bestätigungsmail |
| V3 | Apple Pay / Google Pay | Wallet erscheint als erste Option, sonst wie V2 |
| V4 | 3-D Secure | Bankbestätigung in der App, danach „erfolgreich“ |
| V5 | Abgelehnte Karte, dann im selben Fenster erneut | Fehlermeldung, zweiter Versuch klappt, genau eine Zahlung |
| V6 | SEPA | Danke-Screen „wird eingezogen“, Mail nach Zahlungseingang |
| V7 | SEPA schlägt fehl | Mail „Lastschrift nicht erfolgreich“ |
| V8 | Zahlungsfenster öffnen und schließen | keine Zahlung angelegt, Betrag bleibt gewählt |
| V9 | 3 € eingeben | Button deaktiviert, Hinweis auf Dauerauftrag und Bankverbindung |
| V10 | 5 € monatlich mit Gebührenübernahme | Anzeige und Abbuchung 5,39 € |
| V11 | Dauerspende anlegen | Danke-Screen mit nächstem Termin, Schlüssel im Schlüsselbund |
| V12 | Folgeabbuchung (Stripe Test Clock) | zweite Abbuchung, zweite Mail |
| V13 | Folgeabbuchung schlägt endgültig fehl | Dauerspende beendet, Mail „beendet“ |
| V14 | Verwalten: Betrag ändern, kündigen | wirkt ab nächster Periode, Kündigung zum Periodenende, Mail |
| V15 | App gelöscht: Login-Link aus der Mail | Stripe-Kundenportal, Kündigung möglich |
| V16 | Bei aktiver Dauerspende erneut „monatlich“ | Verwaltung statt neuer Zahlung |
| V17 | Kill-Switch `DONATIONS_ENABLED=false` | nur Finanzierungsstand und Bankverbindung, Verwalten geht weiter |
| V18 | Fremdes Stripe-Event (`stripe trigger payment_intent.succeeded`) | Webhook `200`, keine Mail |
| V19 | Datenschutz (internal-Cluster) | keine Auth-/Geräte-Header, keine `/donations`-Zeilen im Ingress-Log, keine IPs/E-Mails in Logs |
| V20 | Export im Stripe-Dashboard | Brutto, Gebühr, Netto je Zahlung |
| V21 | Monatlich: Karte abgelehnt, dann SEPA im selben Fenster | genau eine aktive Dauerspende, keine „beendet“-Mail |
| V22 | Monatlich per SEPA, vor Zahlungseingang erneut „monatlich“ | „Deine erste Spende wird gerade eingezogen“, keine zweite Dauerspende |

## Stand und offene Punkte vor dem Release

Geprüft auf dem iPhone (internal-Build): V2, V11, V14 teilweise. Serverseitig sind V1, V2, V6, V7,
V9–V11, V14, V16–V18 und V21 gegen den Stripe-Testmodus durchgelaufen.

- **Android:** noch nicht gebaut und nicht getestet (V2–V22). Google Pay: Testumgebung, danach
  Production-Zugang (Integrationstyp „Gateway“) in der Google Pay & Wallet Console beantragen.
- **iOS:** V3–V5, V8, V9, V14–V17, V21, V22 und ein Durchgang mit VoiceOver. Apple Pay: Merchant ID
  `merchant.de.democracy-deutschland.clientapp`, Capability für production und internal,
  Zertifikat über Stripe, Profile per fastlane match (siehe `deployment/IOS.md`).
- **PayPal in der App:** Anzeige im Zahlungsfenster und Rückleitung auf dem Gerät prüfen.
- **Texte:** Angaben zum Freistellungsbescheid (Datum, Steuernummer) in App-Texten (`content.ts`) und
  Mails; vereinfachten Zuwendungsnachweis um Online-Zahlungen ergänzen; Mail-Texte durch Vorstand bzw.
  Steuerberatung abnehmen lassen.
- **Rechtstexte:** Datenschutzerklärung und Nutzungsbedingungen auf der Website finalisieren, danach
  mit `node scripts/sync-legal-texts.mjs` in die App übernehmen. Store-Datenschutzangaben stehen als
  Entwurf in `deployment/IOS.md` und `deployment/ANDROID.md`.
- **Konto löschen in der App:** Apple verlangt es für Apps mit Konto (Guideline 5.1.1(v)). Das ist
  unabhängig von den Spenden, aber ein Risiko bei der Einreichung.
- **Server:** Live-Einrichtung, Deploy und Datenschutzprüfung V19 siehe README des Service.
- **Start:** Store-Freigabe beider Apps, dann `DONATIONS_ENABLED=true` und in der ersten Woche
  Stripe-Dashboard und fehlgeschlagene Zahlungen beobachten.
