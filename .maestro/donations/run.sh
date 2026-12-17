#!/bin/bash
# Spenden-Flows auf einem eigenen Simulator ausführen (siehe .maestro/README.md).
#   run.sh snapshots            Oberfläche mit festen Antworten, ohne Stripe
#   run.sh stripe               echte Zahlungen im Stripe-Testmodus (DONATIONS_UPSTREAM=http://localhost:3010)
#   run.sh <…> --update         Vorlagen in snapshots/ neu aufnehmen
#   FLOW=10-form.yaml run.sh …  nur einen Flow ausführen
# APP_PATH: gebaute Simulator-App (.app). Videos und Berichte: artifacts/maestro/donations/<suite>/
set -euo pipefail
cd "$(dirname "$0")"
SUITE=${1:?snapshots oder stripe}; UPDATE=false; [[ "${2:-}" == "--update" ]] && UPDATE=true
APP_ID=de.democracy-deutschland.clientapp.internal
SIM_NAME="DEMOCRACY E2E"
SIM_TYPE=${SIM_TYPE:-com.apple.CoreSimulator.SimDeviceType.iPhone-17}
SIM_RUNTIME=${SIM_RUNTIME:-com.apple.CoreSimulator.SimRuntime.iOS-27-0}
APP_PATH=${APP_PATH:-../../ios/build/Build/Products/Release-iphonesimulator/DEMOCRACYInternal.app}
OUT=../../artifacts/maestro/donations/$SUITE
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true

[[ -d "$APP_PATH" ]] || { echo "App fehlt: $APP_PATH (Build siehe README)"; exit 1; }
if [[ $SUITE == stripe && -z "${DONATIONS_UPSTREAM:-}" ]]; then echo "DONATIONS_UPSTREAM fehlt"; exit 1; fi
[[ $SUITE == snapshots ]] && unset DONATIONS_UPSTREAM

udid() { xcrun simctl list devices -j | python3 -c "import json,sys;print(next((d['udid'] for r in json.load(sys.stdin)['devices'].values() for d in r if d['name']=='$SIM_NAME' and d['isAvailable']),''))"; }
SIM=$(udid)
[[ -n "$SIM" ]] || SIM=$(xcrun simctl create "$SIM_NAME" "$SIM_TYPE" "$SIM_RUNTIME")
xcrun simctl bootstatus "$SIM" -b >/dev/null
xcrun simctl spawn "$SIM" defaults write -g AppleLanguages -array de-DE
xcrun simctl spawn "$SIM" defaults write -g AppleLocale -string de_DE
xcrun simctl status_bar "$SIM" override --time 09:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
xcrun simctl install "$SIM" "$APP_PATH"

# Ein übrig gebliebener Testserver hätte andere Szenarien oder ein anderes DONATIONS_UPSTREAM
if lsof -nP -iTCP:4010 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port 4010 ist belegt (alter Testserver?). Bitte erst beenden." >&2; exit 1
fi
node server.mjs & SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
for _ in $(seq 20); do curl -sf localhost:4010/__test/check >/dev/null && break; sleep 0.3; done

OUT="$OUT/$(date +%Y%m%d-%H%M%S)"; mkdir -p "$OUT"
STATUS=0
# Unter Last braucht der iOS-Treiber manchmal länger als die vorgegebene Minute
export MAESTRO_DRIVER_STARTUP_TIMEOUT=${MAESTRO_DRIVER_STARTUP_TIMEOUT:-180000}
maestro --device "$SIM" test --include-tags "$SUITE" -e UPDATE=$UPDATE --test-output-dir "$OUT" \
  --format HTML --output "$OUT/report.html" "${FLOW:-.}" || STATUS=$?
# Vorlagen auch aus erfolgreichen Flows eines teilweise fehlgeschlagenen Laufs übernehmen
if $UPDATE; then find "$OUT" -path '*takeScreenshot/snapshot/*' -name '*.png' -exec cp {} snapshots/ \; ; fi
echo "Videos und Bericht: $(cd "$OUT" && pwd)"
exit $STATUS
