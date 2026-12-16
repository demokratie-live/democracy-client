// Spenden-Anfragen dürfen keine Konto- oder Gerätedaten enthalten (Header-Liste und Cookie-Köder in
// server.mjs). Optional: ALLOW_NONE=true (Flow ohne Spenden-Anfrage), NO_MONTHLY=true (keine Anfrage
// an /monthly, etwa ohne Zugangsdaten).
var result = json(http.get("http://localhost:4010/__test/check").body);
if (typeof ALLOW_NONE === "undefined" && result.donationRequests === 0) {
  throw new Error("Keine Spenden-Anfrage angekommen");
}
if (result.problems.length) throw new Error(result.problems.join("; "));
if (typeof NO_MONTHLY !== "undefined") {
  var monthly = result.donationPaths.filter(function (p) { return p.indexOf("/monthly") !== -1; });
  if (monthly.length) throw new Error("Unerwartete Anfragen: " + monthly.join(", "));
}
