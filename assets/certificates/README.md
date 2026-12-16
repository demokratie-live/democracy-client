# Zusätzliche Root-Zertifikate (Android)

Diese Root-Zertifikate von Let's Encrypt trägt `plugins/withAndroidNetworkSecurityConfig.js` als
zusätzliche Vertrauensanker in die Android-App ein, nur für `bundestag.de` und Subdomains
(`domain-config`). Die System-CAs bleiben gültig. Hintergrund steht im Plugin.

| Datei              | Zertifikat   | SHA-256-Fingerprint                                                                               | Quelle                                             |
| ------------------ | ------------ | ------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `isrg-root-x2.crt` | ISRG Root X2 | `69:72:9B:8E:15:A8:6E:FC:17:7A:57:AF:B7:17:1D:FC:64:AD:D2:8C:2F:CA:8C:F1:50:7E:34:45:3C:CB:14:70` | https://letsencrypt.org/certs/isrg-root-x2.pem     |
| `root-ye.crt`      | Root YE      | `E1:4F:FC:AD:5B:00:25:73:10:06:CA:A4:3A:12:1A:22:D8:E9:70:0F:4F:B9:CF:85:2F:02:A7:08:AA:5D:56:66` | https://letsencrypt.org/certs/gen-y/root-ye.pem    |
| `root-yr.crt`      | Root YR      | `E5:7B:7E:6F:15:0C:41:91:02:E8:D5:C0:55:72:9F:F9:67:B9:D1:A8:29:BF:00:CE:C8:9C:A6:04:EB:F4:A8:6F` | https://letsencrypt.org/certs/gen-y/root-yr.pem    |

Geprüft am 14.12.2026: Der Fingerprint von ISRG Root X2 stimmt mit dem macOS-System-Truststore
überein. Die öffentlichen Schlüssel von Root YE und Root YR stimmen mit den Cross-Zertifikaten
überein, die dserver.bundestag.de ausliefert.

Prüfen: `openssl x509 -in assets/certificates/<datei>.crt -noout -fingerprint -sha256`
