// Spenden- und Finanzierungsstand-Anfragen dürfen keine Konto- oder Gerätedaten enthalten (Header-Listen
// und Cookie-Köder in server.mjs). Optional: ALLOW_NONE=true (Flow ohne Spenden-Anfrage), NO_MONTHLY=true
// (keine Anfrage an /monthly, etwa ohne Zugangsdaten), COUNT="POST /one-time=3" (genau so viele Anfragen).
var result = json(http.get("http://localhost:4010/__test/check").body);
if (typeof ALLOW_NONE === "undefined" && result.donationRequests === 0) {
  throw new Error("Keine Spenden-Anfrage angekommen");
}
if (result.problems.length) throw new Error(result.problems.join("; "));
// Ohne ausgelieferten Köder prüft der Cookie-Test nichts (GRAPHQL_URL nicht auf dem Testserver?).
if (!result.graphqlRequests || (result.donationRequests && !result.baitBeforeDonation)) {
  throw new Error("Kein Köder-Cookie vor der ersten Spenden-Anfrage ausgeliefert: Cookie-Prüfung ohne Wirkung");
}
if (typeof NO_MONTHLY !== "undefined") {
  var monthly = result.donationPaths.filter(function (p) { return p.indexOf("/monthly") !== -1; });
  if (monthly.length) throw new Error("Unerwartete Anfragen: " + monthly.join(", "));
}
if (typeof COUNT !== "undefined") {
  var parts = COUNT.split("=");
  var seen = result.donationPaths.filter(function (p) { return p === parts[0]; }).length;
  if (seen !== Number(parts[1])) throw new Error(parts[0] + ": " + seen + " statt " + parts[1] + " Anfragen");
}
