# Push-Abläufe

Prüfen Push als Opt-in im iOS-Simulator gegen eine lokale API, einschließlich dessen, was danach in
der Datenbank steht. Der Simulator liefert ein echtes APNs-Token (Sandbox); verschickt wird nichts,
die Benachrichtigung in `2-tap` kommt per `xcrun simctl push`.

| Ablauf | Prüft |
|---|---|
| `1-enable` | Einschalten in den Einstellungen: Systemdialog, Ergebnisse an, Token auf dem Server |
| `2-tap` | Antippen einer Ergebnis-Benachrichtigung öffnet den Vorgang (braucht `1-enable`) |
| `3-disable` | Ausschalten löscht das Token auf dem Server (braucht `1-enable`) |
| `4-prompt` | Frage nach der ersten Abstimmung, „Nicht jetzt“: nichts an, Frage kommt nicht wieder |
| `5-vote` | Frage nach der ersten Abstimmung, „Benachrichtigen“: Token, Ergebnisse, Vorgang abonniert |
| `6-reinstall` | Neu installiert, Server kennt das Gerät noch: altes Token wird gelöscht (braucht `5-vote`) |

## Voraussetzungen

- MongoDB und `mongosh`, eine **eigene** Test-Datenbank (der Lauf löscht alle Geräte und Nutzer).
- democracy-api mit Push-Opt-in gegen diese Datenbank, `SMS_VERIFICATION=false`, Port 3000.
- Ein Simulator-Build mit `GRAPHQL_URL=http://localhost:3000` und einer App-Version über 1.5.13.
- Maestro, Node.

## Starten

```sh
APP_PATH=…/DEMOCRACYInternal.app DB_URL=mongodb://127.0.0.1:27017/pushtest .maestro/push/run.sh
```

Optional `MONGOSH` (Pfad zu mongosh). Berichte und Bilder landen in `artifacts/maestro/push/`.
