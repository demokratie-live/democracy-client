// Szenario am Testserver umschalten: QUERY z. B. "reset=1&config=default"
var response = http.get("http://localhost:4010/__test/set?" + QUERY);
if (!response.ok) throw new Error("Testserver: " + response.status + " " + response.body);
