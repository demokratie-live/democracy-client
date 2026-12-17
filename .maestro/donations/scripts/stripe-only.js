// Stripe-Flows brauchen den echten Spendendienst (Stripe-Testmodus) hinter dem Testserver.
if (!json(http.get("http://localhost:4010/__test/check").body).upstream) {
  throw new Error("Kein Spendendienst angebunden (DONATIONS_UPSTREAM)");
}
