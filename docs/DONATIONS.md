# In-App-Spenden (App)

Einmal- und Dauerspenden über Stripe: Karte, Apple Pay, Google Pay, PayPal und SEPA. Den Aufbau
beschreibt [ARCHITECTURE.md](./ARCHITECTURE.md#in-app-donations). Der Server ist ein eigener Dienst
in democracy-development unter `services/donations` und hat keine Datenbank. Dessen README enthält
den API-Vertrag, die Webhooks, die Konfiguration und das Betriebshandbuch.

Eigene Mails verschickt weder der Dienst noch die App. Quittungen kommen von Stripe (bei Einzelspenden
mit E-Mail-Adresse sofort, bei Dauerspenden nach jeder Abbuchung). Den Stand einer Dauerspende zeigt
die App.

## Zugang zur Dauerspende

Beim Einrichten erzeugt die App einen Spender-Schlüssel (32 Zufallsbytes) und speichert ihn nach der
Antwort des Servers zusammen mit der Abo-Nummer (`sub_…`) im Schlüsselbund, nur auf diesem Gerät
(`src/lib/donorKey.ts`). Bei Stripe liegt nur der SHA-256-Hash des Schlüssels. Alle Aufrufe von
`/monthly` schicken `Authorization: DonorKey …` und `Donation-Subscription: sub_…`.

- Antwortet der Server mit `404 not_found`, zeigt die App „keine Dauerspende“, löscht die Zugangsdaten
  aber nicht: Bei Stripe verschwinden Abos nicht, ein `404` deutet eher auf einen falsch konfigurierten
  Server hin. Eine neue Dauerspende überschreibt die Zugangsdaten.
- Ohne das ursprüngliche Gerät verwaltet man die Dauerspende über den Login-Link des Kundenportals
  (`portalLoginUrl` aus `/config`).
- Das Kundenportal öffnet die App in einer ephemeren Browser-Sitzung (ohne Cookies von Safari, ohne
  iOS-Rückfrage). Der „Zurück“-Link des Portals führt über `GET /monthly/portal-return` in die App.

## Lokal testen

1. Den Spenden-Service lokal mit Stripe-Testschlüsseln starten (siehe README des Service).
2. Die App als `internal`-Variante gegen den Service starten:

   ```bash
   APP_VARIANT=internal DONATIONS_API_URL=http://<lokale-IP>:<port>/donations/v1 \
     DISABLE_APPLE_PAY=true npx expo start --dev-client
   ```

   `DISABLE_APPLE_PAY=true` braucht es, solange Merchant ID und Zertifikat fehlen (siehe unten),
   `DISABLE_GOOGLE_PAY=true` für Android-Builds bis zur Freigabe des Production-Zugangs.
   Ohne `DONATIONS_API_URL` nutzt die App `<GRAPHQL_URL>/donations/v1`.
3. UI-Tests mit Maestro, Videos und Bildvergleich: siehe [.maestro/README.md](../.maestro/README.md).

Testkarten: `4242 4242 4242 4242` (erfolgreich), `4000 0027 6000 3184` (3-D Secure),
`4000 0000 0000 0002` (abgelehnt). Test-IBANs: `DE89 3704 0044 0532 0130 00` (erfolgreich),
`DE62 3704 0044 0532 0130 01` (fehlschlagend).

## Testszenarien (Stripe-Testmodus)

Spalte „Maestro“: Flow in `.maestro/donations/`, der das Szenario automatisch prüft.

| # | Szenario | Erwartet | Maestro |
|---|---|---|---|
| V1 | `GET /donations/v1/config` | `enabled: true`, nur `pk_test_…` | – |
| V2 | 10 € einmalig per Karte | Danke-Screen „erfolgreich“, mit E-Mail Hinweis auf die Quittung | 20 |
| V3 | Apple Pay / Google Pay | Wallet erscheint als erste Option, sonst wie V2 | – |
| V4 | 3-D Secure | Bankbestätigung in der App, danach „erfolgreich“ | – |
| V5 | Abgelehnte Karte, dann im selben Fenster erneut | Fehlermeldung, zweiter Versuch klappt, genau eine Zahlung je Bestätigung | 20 (zählt `POST /one-time`) |
| V6 | SEPA | Danke-Screen „wird eingezogen“ | 22 |
| V7 | SEPA schlägt fehl | Dauerspende zeigt „Die letzte Abbuchung ist fehlgeschlagen“ | 21 (feste Antwort) |
| V8 | Zahlungsfenster öffnen und schließen | keine Zahlung angelegt, Betrag bleibt gewählt | – |
| V9 | 3 € eingeben | Button deaktiviert, Hinweis auf Dauerauftrag und Bankverbindung | 10 |
| V10 | 5 € monatlich mit Gebührenübernahme | Anzeige und Abbuchung 5,39 € | 10 (10 € → 10,49 €) |
| V11 | Dauerspende anlegen | Danke-Screen mit nächstem Termin, Zugangsdaten im Schlüsselbund | 21, 22 |
| V12 | Folgeabbuchung (Stripe Test Clock) | zweite Abbuchung, Quittung von Stripe | – (Server-E2E) |
| V13 | Folgeabbuchung schlägt endgültig fehl | Dauerspende beendet | 21 (feste Antwort) |
| V14 | Verwalten: Betrag ändern, Zahlungsart (Portal), kündigen | wirkt ab nächster Periode, Kündigung zum Periodenende | 21 |
| V15 | Anderes Gerät: Login-Link des Kundenportals | Stripe-Kundenportal, Kündigung möglich | 13 (Hinweis) |
| V16 | Bei aktiver Dauerspende erneut „monatlich“ | Hinweis auf die Verwaltung statt neuer Zahlung | 21 |
| V17 | Kill-Switch `DONATIONS_ENABLED=false`, Dienst nicht erreichbar | nur Finanzierungsstand und Bankverbindung, Verwalten geht weiter | 11 |
| V18 | Fremdes Stripe-Event (`stripe trigger payment_intent.succeeded`) | Webhook `200`, nichts passiert | – (Server-E2E) |
| V19 | Datenschutz | keine Auth-/Geräte-Header an den Dienst, keine `/donations`-Zeilen im Ingress-Log, keine IPs/E-Mails in Logs | alle (Header), Rest im Cluster |
| V20 | Export im Stripe-Dashboard | Brutto, Gebühr, Netto je Zahlung | – |
| V21 | Monatlich: Karte abgelehnt, dann SEPA im selben Fenster | genau eine aktive Dauerspende | – |
| V22 | Monatlich per SEPA, vor Zahlungseingang erneut „monatlich“ | „Deine erste Spende wird gerade eingezogen“, keine zweite Dauerspende | 21 (feste Antwort, Button gesperrt), 22 (Anzeige) |
| V23 | Gebühren ändern sich, während das Formular offen ist | Server lehnt ab, bevor abgebucht wird, App lädt neue Gebühren | 23 |
| V24 | Nur Einzelspenden (`DONATION_MONTHLY_ENABLED=false`) | kein Umschalter „Monatlich“ | 11 |
| V25 | Langsames Netz: Betrag gewählt, bevor die bestehende Dauerspende geladen ist | Formular wechselt auf „einmalig“, der Betrag steht im Eingabefeld und im Button | 21 |
| V26 | Unbezahlter Versuch (`incomplete`) | keine Karte auf dem Spenden-Screen, Hinweis in der Verwaltung, neuer Versuch möglich | 21 (feste Antwort) |

## Stand und offene Punkte vor dem Release

Lokal auf dem iOS-Simulator (iOS 27, internal-Build) laufen alle Maestro-Flows gegen den Stripe-
Testmodus. Serverseitig sind V1, V2, V6, V9–V11, V14, V16–V18 gegen den Stripe-Testmodus
durchgelaufen; die Quittungen der Dauerspenden brauchen noch das Recht „Charges: Schreiben“ am
Testschlüssel.

- **Android:** noch nicht gebaut und nicht getestet (V2–V24). Google Pay: Testumgebung, danach
  Production-Zugang (Integrationstyp „Gateway“) in der Google Pay & Wallet Console beantragen; bis
  dahin mit `DISABLE_GOOGLE_PAY=true` bauen. Prüfen: Wiederherstellung aus einem Backup auf ein neues
  Gerät. Ist der Schlüsselbund-Eintrag dort unlesbar, sperrt die App Dauerspenden mit einem Hinweis,
  statt ihn zu löschen (sonst wäre eine zweite Dauerspende möglich). Gegebenenfalls den Eintrag vom
  Backup ausnehmen.
- **iOS:** V3, V4, V21 und ein Durchgang mit VoiceOver auf einem Gerät. Apple Pay: Merchant ID
  `merchant.de.democracy-deutschland.clientapp`, Capability für production und internal,
  Zertifikat über Stripe, Profile per fastlane match (siehe `deployment/IOS.md`).
- **PayPal in der App:** Anzeige im Zahlungsfenster und Rückleitung auf dem Gerät prüfen.
- **Quittungen:** erst im Live-Modus sichtbar (Stripe verschickt im Testmodus keine Mails). Vor dem
  Start je eine echte Kleinspende einmalig und monatlich. Ob die Stripe-Quittung als
  Zuwendungsnachweis genügt, mit der Steuerberatung klären.
- **Texte:** Angaben zum Freistellungsbescheid (Datum, Steuernummer) in App-Texten (`content.ts`);
  vereinfachten Zuwendungsnachweis um Online-Zahlungen ergänzen.
- **Rechtstexte:** Datenschutzerklärung und Nutzungsbedingungen auf der Website finalisieren, danach
  mit `node scripts/sync-legal-texts.mjs` in die App übernehmen. Store-Datenschutzangaben stehen als
  Entwurf in `deployment/IOS.md` und `deployment/ANDROID.md`.
- **Konto löschen in der App:** Apple verlangt es für Apps mit Konto (Guideline 5.1.1(v)). Das ist
  unabhängig von den Spenden, aber ein Risiko bei der Einreichung.
- **Server:** Live-Einrichtung, Deploy und Datenschutzprüfung V19 siehe README des Service.
- **Start:** Store-Freigabe beider Apps, dann `DONATIONS_ENABLED=true` und in der ersten Woche
  Stripe-Dashboard und fehlgeschlagene Zahlungen beobachten.
