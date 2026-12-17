// Expo-Config-Plugin: Firebase Cloud Messaging erst nach Einwilligung.
//
// Ohne diese Einträge holt Firebase Messaging beim App-Start von selbst ein Token und meldet die
// Installation bei Google an, auch wenn niemand Push eingeschaltet hat. Mit
// firebase_messaging_auto_init_enabled=false passiert das erst, wenn die App nach dem Einschalten
// ausdrücklich ein Token abfragt (src/lib/push.ts). Analytics ist nicht eingebunden; der zweite
// Eintrag stellt sicher, dass eine später hinzukommende Abhängigkeit nichts sammelt.
const { withAndroidManifest, AndroidConfig } = require("expo/config-plugins");

const ENTRIES = {
  firebase_messaging_auto_init_enabled: "false",
  firebase_analytics_collection_deactivated: "true",
};

module.exports = function withFirebaseMessagingOptIn(config) {
  return withAndroidManifest(config, (config) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(
      config.modResults
    );
    for (const [name, value] of Object.entries(ENTRIES)) {
      AndroidConfig.Manifest.addMetaDataItemToMainApplication(
        application,
        name,
        value
      );
    }
    return config;
  });
};
