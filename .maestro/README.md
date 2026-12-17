# E2E Tests with Maestro

This directory contains end-to-end tests using Maestro for the DEMOCRACY app.

## Prerequisites

1. Install Maestro:
```bash
curl -Ls "https://get.maestro.mobile.dev" | bash
```

2. Make sure you have either:
   - An iOS Simulator running (for iOS tests)
   - An Android Emulator running (for Android tests)

## Running Tests

Run all tests:
```bash
pnpm test:e2e
```

Run specific test flows:
```bash
pnpm test:e2e:smoke      # Run smoke tests
pnpm test:e2e:verification   # Run verification flow tests
```

## Test Flows

- `smoke.yaml`: Basic app launch and navigation tests
- `verification.yaml`: Tests the phone verification flow
- `vote.yaml`: Tests the core voting functionality

## Configuration

The `config.yaml` file contains general Maestro configuration settings. Modify device_type and other settings as needed for your testing environment.

## In-App-Spenden (`donations/`)

Eigene Suite mit Videos und Bildvergleich, damit Änderungen an Formular, Danke-Screen, Karte
„Deine Dauerspende“ und Verwaltung auffallen. Karte und Verwaltung mit Dauerspende brauchen echte
Zugangsdaten im Schlüsselbund und laufen deshalb nur in der Stripe-Suite (`21-monthly-card.yaml`). Sie läuft auf einem eigenen Simulator „DEMOCRACY E2E“
(iPhone 17, iOS 27, Deutsch, Statusleiste fest auf 09:41), den `run.sh` bei Bedarf anlegt.

```bash
pnpm test:e2e:donations                     # Oberfläche, feste Antworten, ohne Stripe
DONATIONS_UPSTREAM=http://localhost:3010 \
  pnpm test:e2e:donations:stripe            # echte Zahlungen im Stripe-Testmodus
.maestro/donations/run.sh snapshots --update  # Vorlagen neu aufnehmen (danach prüfen!)
FLOW=21-monthly-card.yaml .maestro/donations/run.sh stripe   # ein einzelner Flow
```

Videos (`startRecording/*.mp4`), Bildschirmfotos und ein HTML-Bericht landen in
`artifacts/maestro/donations/<suite>/<Zeitpunkt>/` (nicht im Git).

### App dafür bauen

Die App spricht nur mit dem Testserver `donations/server.mjs` (Port 4010). Dafür beim Build:

```bash
APP_VARIANT=internal DISABLE_APPLE_PAY=true GRAPHQL_URL=http://localhost:4010 \
  DONATIONS_API_URL=http://localhost:4010/donations/v1 DONATION_STATUS_URL=http://localhost:4010/api.php \
  npx expo prebuild -p ios --clean
cd ios && pod install && xcodebuild -workspace DEMOCRACYInternal.xcworkspace -scheme DEMOCRACYInternal \
  -configuration Release -sdk iphonesimulator -derivedDataPath build CODE_SIGN_IDENTITY=- build
```

`CODE_SIGN_IDENTITY=-` (Ad-hoc-Signatur) ist nötig: Ohne Signatur fehlen die Berechtigungen für den
Schlüsselbund, und die Dauerspende meldet „konnte die Daten nicht lesen“. `run.sh` nimmt die App aus
`ios/build/…/DEMOCRACYInternal.app` oder aus `APP_PATH`.

### Testserver

`donations/server.mjs` (ohne Abhängigkeiten) beantwortet GraphQL leer, liefert einen festen
Finanzierungsstand (`fixtures.json`) und für `/donations/v1` entweder feste Antworten oder leitet an
einen echten Spendendienst weiter (`DONATIONS_UPSTREAM`). Die Flows schalten Szenarien über
`/__test/set` um, z. B. Kill-Switch, Dienst nicht erreichbar, nur Einzelspenden, veraltete Gebühren
oder feste Zustände einer Dauerspende (aktiv, Lastschrift läuft, fehlgeschlagen, gekündigt, beendet,
unbezahlt) und ein zurückgehaltenes `GET /monthly` (`holdMonthly`, freigegeben mit `release`; langsames Netz).
Am Ende prüft jeder Flow über `/__test/check`, dass die App an den Spendendienst und an den
Finanzierungsstand keine Konto- oder Gerätedaten schickt: nur erlaubte Header, Spender-Schlüssel und
Abo-Nummer nur an `/monthly`, keine fremde `Authorization`. Als Köder setzen GraphQL und
Finanzierungsstand auf demselben Host ein Cookie; kommt es beim Spendendienst an, schlägt der Flow fehl
(geprüft: ohne `credentials: "omit"` scheitert `13-manage-empty.yaml`). Der Flow schlägt auch fehl, wenn
GraphQL nicht über den Testserver lief oder vor der ersten Spenden-Anfrage kein Köder ausgeliefert
wurde: Dann hätte die Prüfung nichts bewiesen. Zurück an GraphQL kommt der Köder in den Flows nicht,
weil die App GraphQL nur beim Start parallel abfragt. `run.sh` bricht ab, wenn Port
4010 schon belegt ist.

### Flows

| Flow | Suite | Inhalt |
|---|---|---|
| `10-form.yaml` | snapshots | Einstieg über das Menü, monatlich/einmalig, Gebühren, Mindest- und Höchstbetrag, E-Mail-Pflicht |
| `11-switches.yaml` | snapshots | Kill-Switch, Dienst nicht erreichbar, nur Einzelspenden |
| `12-thanks.yaml` | snapshots | alle Textvarianten des Danke-Screens |
| `13-manage-empty.yaml` | snapshots | Verwaltung ohne Dauerspende auf dem Gerät |
| `20-one-time-card.yaml` | stripe | abgelehnte Karte, dann erfolgreich; Spende ohne E-Mail |
| `21-monthly-card.yaml` | stripe | Dauerspende anlegen, zweite gesperrt, Betrag ändern, Kundenportal und Rücksprung, Zustände, kündigen |
| `22-monthly-sepa.yaml` | stripe | Dauerspende per SEPA („wird eingezogen“), kündigen |
| `23-amount-changed.yaml` | stripe | veraltete Gebühren: Server lehnt vor der Abbuchung ab, App lädt neu |

### Bildvergleich

`common/snapshot.yaml` vergleicht mit den Vorlagen in `donations/snapshots/` mit Schwelle 100 %: Jeder
Pixel, dessen Farbe um mehr als 10 % abweicht, lässt den Vergleich scheitern. Das hält, weil die Bilder
wiederholbar sind (mehrere Läufe hintereinander ohne Abweichung). Ein geändertes Wort im Danke-Screen
fällt ebenso auf wie eine geänderte Ziffer im Finanzierungsstand. Beträge prüfen die Flows zusätzlich
als Text. Damit die Bilder wiederholbar sind:

- verglichen wird nur ein Element oder der Scrollbereich, nie die Statusleiste (deren Schriftfarbe
  wechselt unter iOS 27 je nach Ablauf);
- lange Seiten nur ganz oben und ganz unten (`common/screen.yaml`); Zwischenstellungen schwanken
  um Bruchteile eines Punkts;
- vor dem Bild warten, bis der Scrollbalken verschwunden ist (`common/settle.yaml`).

Vorlagen entstehen nur mit `--update` neu. Danach die geänderten Bilder ansehen, bevor sie committet
werden. Die Vorlagen gelten für den Simulator oben; andere Geräte oder iOS-Versionen brauchen eigene.

### Stolpersteine

- Elemente unter der Kopfleiste hält Maestro für sichtbar und tippt dann auf die Kopfleiste.
  `common/find.yaml` sucht deshalb immer vom Seitenanfang nach unten.
- Im Stripe-Zahlungsfenster verdeckt die Tastatur die unteren Felder; die SEPA-Felder füllt der Flow
  mit der Eingabetaste von Feld zu Feld.
- Geschützte Leerzeichen vor „€“: in Suchmustern `10,00.€` statt `10,00 €`.
- Webhooks: `stripe listen` liefert Ereignisse in einer anderen API-Version, als der Dienst erwartet;
  er lehnt sie ab. Für die App-Flows ist das egal (die App liest den Stand direkt bei Stripe).
