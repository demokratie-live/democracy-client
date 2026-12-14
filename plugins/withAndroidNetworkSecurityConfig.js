// Expo-Config-Plugin: zusätzliche Vertrauensanker für Android (res/xml/network_security_config.xml).
//
// Warum: dserver.bundestag.de (alle Drucksachen-PDFs) liefert ein ECDSA-Zertifikat von Let's Encrypt
// „Generation Y" mit der Kette  Zertifikat ← YE1 ← Root YE ← ISRG Root X2  – ohne das Cross-Zertifikat
// von ISRG Root X1. ISRG Root X2 steht erst ab Android 14 im System-Truststore; Android 7–13 lehnt die
// Verbindung ab, die PDF-Anzeige bleibt bei 0 %. Root YE/YR sind noch in keinem Truststore. Sie stehen
// hier, damit auch die kürzeste Kette (… ← Root YE bzw. Root YR) funktioniert, falls ein Server sie
// ausliefert. Fingerprints: siehe assets/certificates/README.md.
//
// Die System-CAs bleiben vertrauenswürdig, die Datei ergänzt sie nur. Debug-Builds bekommen eine eigene
// Variante mit erlaubtem Klartext (Metro, lokale API über http): Sobald networkSecurityConfig gesetzt
// ist, ignoriert Android das Attribut usesCleartextTraffic aus dem Debug-Manifest.
//
// Als Config-Plugin bleibt das bei jedem `expo prebuild` erhalten (CNG, kein Handeingriff in android/).
const fs = require("fs");
const path = require("path");
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require("expo/config-plugins");

const CONFIG_NAME = "network_security_config";

const toResourceName = (file) =>
  path.basename(file, path.extname(file)).toLowerCase().replace(/[^a-z0-9_]/g, "_");

const buildXml = (resourceNames, { cleartextTrafficPermitted }) =>
  [
    '<?xml version="1.0" encoding="utf-8"?>',
    "<!-- Generiert von plugins/withAndroidNetworkSecurityConfig.js, nicht von Hand ändern. -->",
    "<network-security-config>",
    `  <base-config cleartextTrafficPermitted="${cleartextTrafficPermitted}">`,
    "    <trust-anchors>",
    '      <certificates src="system" />',
    ...resourceNames.map((name) => `      <certificates src="@raw/${name}" />`),
    "    </trust-anchors>",
    "  </base-config>",
    "</network-security-config>",
    "",
  ].join("\n");

const writeFile = (file, contents) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
};

module.exports = function withAndroidNetworkSecurityConfig(config, { certificates = [] } = {}) {
  if (certificates.length === 0) {
    throw new Error("withAndroidNetworkSecurityConfig: keine Zertifikate angegeben");
  }

  config = withDangerousMod(config, [
    "android",
    (cfg) => {
      const { projectRoot, platformProjectRoot } = cfg.modRequest;
      const appSrc = path.join(platformProjectRoot, "app", "src");

      const resourceNames = certificates.map((certificate) => {
        const source = path.resolve(projectRoot, certificate);
        const name = toResourceName(certificate);
        writeFile(path.join(appSrc, "main", "res", "raw", `${name}.crt`), fs.readFileSync(source));
        return name;
      });

      writeFile(
        path.join(appSrc, "main", "res", "xml", `${CONFIG_NAME}.xml`),
        buildXml(resourceNames, { cleartextTrafficPermitted: false }),
      );
      writeFile(
        path.join(appSrc, "debug", "res", "xml", `${CONFIG_NAME}.xml`),
        buildXml(resourceNames, { cleartextTrafficPermitted: true }),
      );
      return cfg;
    },
  ]);

  return withAndroidManifest(config, (cfg) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    application.$["android:networkSecurityConfig"] = `@xml/${CONFIG_NAME}`;
    return cfg;
  });
};
