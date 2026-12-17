// Lässt den Helfer auf Port 4020 eine simulierte Benachrichtigung schicken (xcrun simctl push).
const response = http.get('http://localhost:4020/push');
if (response.status !== 200) throw new Error('push helper: ' + response.status + ' ' + response.body);
