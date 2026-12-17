// Lässt den Helfer alle Nutzer der Test-Datenbank als verifiziert markieren (Abstimmen setzt das voraus).
const response = http.get('http://localhost:4020/verify');
if (response.status !== 200) throw new Error('verify helper: ' + response.status + ' ' + response.body);
