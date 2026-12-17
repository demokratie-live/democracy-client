#!/bin/bash
# Push-Abläufe im Simulator „DEMOCRACY Push“ gegen eine lokale API. Nach jedem Ablauf steht im
# Protokoll, was die Datenbank über Push weiß (Tokens gekürzt). Siehe README.md.
#   .maestro/push/run.sh                    alle Abläufe
#   .maestro/push/run.sh 1-enable 2-tap     einzelne
set -u
cd "$(dirname "$0")"
: "${APP_PATH:?APP_PATH: Simulator-Build (.app) mit GRAPHQL_URL auf die lokale API}"
: "${DB_URL:?DB_URL: Test-Datenbank der lokalen API, z. B. mongodb://127.0.0.1:27017/pushtest}"
# Der Lauf löscht alle Geräte und Nutzer: nur gegen eine lokale Datenbank
[[ "$DB_URL" =~ ^mongodb://(127\.0\.0\.1|localhost)[:/] ]] || { echo "DB_URL muss lokal sein"; exit 1; }
MONGOSH=${MONGOSH:-mongosh}
NAME="DEMOCRACY Push"
SIM=$(xcrun simctl list devices -j | python3 -c "import json,sys;print(next((d['udid'] for r in json.load(sys.stdin)['devices'].values() for d in r if d['name']=='$NAME' and d['isAvailable']),''))")
[[ -n "$SIM" ]] || SIM=$(xcrun simctl create "$NAME" "${SIM_TYPE:-com.apple.CoreSimulator.SimDeviceType.iPhone-17}" "${SIM_RUNTIME:-com.apple.CoreSimulator.SimRuntime.iOS-27-0}")
xcrun simctl boot "$SIM" 2>/dev/null; xcrun simctl bootstatus "$SIM" -b >/dev/null
xcrun simctl spawn "$SIM" defaults write -g AppleLanguages -array de-DE
xcrun simctl spawn "$SIM" defaults write -g AppleLocale -string de_DE
xcrun simctl install "$SIM" "$APP_PATH"
SIM=$SIM DB_URL=$DB_URL MONGOSH=$MONGOSH node scripts/helper.mjs & HELPER=$!
trap 'kill $HELPER 2>/dev/null' EXIT
sleep 1
db() { "$MONGOSH" "$DB_URL" --quiet "$@"; }
OUT=../../artifacts/maestro/push/$(date +%Y%m%d-%H%M%S); mkdir -p "$OUT"
# Nur Testdaten: Die Datenbank darf keine echten Geräte enthalten.
db --eval 'db.devices.deleteMany({}); db.users.deleteMany({}); db.pushnotifications.deleteMany({})' >/dev/null
db --file scripts/seed.js >/dev/null
FAILED=0
for flow in ${@:-1-enable 2-tap 3-disable 4-prompt 5-vote 6-reinstall}; do
  echo "== $flow"
  maestro --device "$SIM" test --test-output-dir "$OUT/$flow" "$flow.yaml" >"$OUT/$flow.log" 2>&1 || FAILED=1
  grep -E "COMPLETED|FAILED" "$OUT/$flow.log" | tail -1
  echo "-- Datenbank:"; db --file scripts/state.js
done
echo "Berichte: $OUT"
exit $FAILED
