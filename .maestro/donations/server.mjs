// Testserver für die Spenden-Flows (siehe .maestro/README.md). Keine Abhängigkeiten.
//
// Die App (Build mit GRAPHQL_URL und DONATIONS_API_URL auf diesen Server) spricht nur mit ihm:
//  - GraphQL: leere Antwort, die Flows brauchen keine Abstimmungsdaten.
//  - /api.php: fester Finanzierungsstand statt der Website (DONATION_STATUS_URL), damit Bilder gleich bleiben.
//  - /donations/v1: feste Antworten (für Snapshots) oder Weiterleitung an einen echten Spendendienst
//    (DONATIONS_UPSTREAM, Stripe-Testmodus).
//  - /__test/set?config=…&monthly=…: Szenario umschalten, aufgerufen von den Flows. holdMonthly=<ms>:
//    GET /monthly antwortet erst nach release=1, spätestens nach <ms> (unter dem App-Timeout von 20 s).
//  - /__test/check: prüft, dass Spenden- und Finanzierungsstand-Anfragen keine Konto- oder Gerätedaten
//    enthalten, und meldet, ob der Köder-Cookie vor der ersten Spenden-Anfrage ausgeliefert wurde (sonst
//    prüft der Cookie-Test nichts).
import { createServer } from "node:http";
import { readFileSync } from "node:fs";

const PORT = Number(process.env.PORT ?? 4010);
const UPSTREAM = process.env.DONATIONS_UPSTREAM?.replace(/\/+$/, "") || null;
const fixtures = JSON.parse(readFileSync(new URL("./fixtures.json", import.meta.url), "utf8"));
const PLAIN_HEADERS = [
  "accept", "accept-encoding", "accept-language", "cache-control", "connection", "content-length", "content-type",
  "host", "pragma", "user-agent",
];
// Spender-Schlüssel und Abo-Nummer nur für /monthly, Idempotency-Key nur für Spenden-Anfragen.
const ALLOWED_HEADERS = {
  monthly: new Set([...PLAIN_HEADERS, "authorization", "donation-subscription", "idempotency-key"]),
  donations: new Set([...PLAIN_HEADERS, "idempotency-key"]),
  status: new Set(PLAIN_HEADERS),
};

const initial = () => ({ config: UPSTREAM ? "live" : "default", monthly: "live", holdMonthly: 0 });
/** Zurückgehaltene Antworten auf GET /monthly (holdMonthly), freigegeben mit release=1. */
let held = [];
let scenario = initial();
let problems = [];
let donationRequests = 0;
let donationPaths = [];
let statusRequests = 0;
let graphqlRequests = 0;
let baitServed = false;
let baitBeforeDonation = false;

const send = (res, status, body, extraHeaders = {}) => {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", ...extraHeaders });
  res.end(JSON.stringify(body));
};
// Köder: Die API setzt auf demselben Host Cookies (z. B. Debug-Tokens). Schickt die App sie an den
// Spendendienst mit, meldet checkPrivacy den Header „cookie“.
const BAIT_COOKIE = { "Set-Cookie": "debugToken=maestro-bait; Path=/; Max-Age=3600" };
const readBody = async (req) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
};

/** Trennung von Spenden und Konto: nur diese Header, und der Spender-Schlüssel nie ohne sein Schema. */
const checkPrivacy = (req, kind) => {
  for (const name of Object.keys(req.headers)) {
    if (!ALLOWED_HEADERS[kind].has(name)) problems.push(`${req.method} ${req.url}: unerwarteter Header ${name}`);
  }
  const { authorization } = req.headers;
  if (authorization && !/^DonorKey [A-Za-z0-9_-]{43}$/.test(authorization)) {
    problems.push(`${req.method} ${req.url}: fremde Authorization`);
  }
};

const proxy = async (req, res, body) => {
  if (!UPSTREAM) return send(res, 503, fixtures.errors.unavailable);
  const headers = {};
  for (const name of ["authorization", "content-type", "donation-subscription", "idempotency-key"]) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }
  const response = await fetch(UPSTREAM + req.url, { method: req.method, headers, body: body.length ? body : undefined });
  res.writeHead(response.status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(Buffer.from(await response.arrayBuffer()));
};

const handle = async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const body = await readBody(req);

  if (url.pathname === "/__test/set") {
    const next = Object.fromEntries(url.searchParams);
    if (next.reset) {
      scenario = initial();
      problems = [];
      donationRequests = 0;
      donationPaths = [];
      statusRequests = 0;
      graphqlRequests = 0;
      baitServed = false;
      baitBeforeDonation = false;
    }
    if (next.holdMonthly) scenario.holdMonthly = Number(next.holdMonthly);
    if (next.release) {
      scenario.holdMonthly = 0;
      for (const release of held.splice(0)) release();
    }
    for (const key of ["config", "monthly"]) {
      if (!next[key]) continue;
      if (next[key] !== "live" && !fixtures[key][next[key]]) return send(res, 400, { error: `unbekannt: ${next[key]}` });
      scenario[key] = next[key];
    }
    return send(res, 200, scenario);
  }
  if (url.pathname === "/__test/check") {
    return send(res, 200, {
      problems,
      donationRequests,
      donationPaths,
      statusRequests,
      graphqlRequests,
      baitBeforeDonation,
      upstream: Boolean(UPSTREAM),
    });
  }

  if (url.pathname.startsWith("/donations/v1")) {
    const path = url.pathname.slice("/donations/v1".length);
    donationRequests += 1;
    donationPaths.push(`${req.method} ${path}`);
    if (baitServed) baitBeforeDonation = true;
    checkPrivacy(req, path.startsWith("/monthly") ? "monthly" : "donations");
    console.log(`${new Date().toISOString()} ${req.method} ${path} [config=${scenario.config} monthly=${scenario.monthly}]`);
    if (path === "/config" && scenario.config !== "live") {
      if (scenario.config === "down") return send(res, 503, fixtures.errors.unavailable);
      // Abweichungen gelten auf Basis der echten Konfiguration, damit Stripe-Schlüssel und Profil passen.
      const base = UPSTREAM
        ? await (await fetch(`${UPSTREAM}/donations/v1/config`)).json()
        : fixtures.config.default;
      const config = { ...base, ...fixtures.config[scenario.config] };
      // „…Once“: nur die nächste Abfrage weicht ab, danach wieder die echte Konfiguration
      if (scenario.config.endsWith("Once")) scenario.config = UPSTREAM ? "live" : "default";
      return send(res, 200, { ...config, publishableKey: config.enabled ? base.publishableKey : null });
    }
    // Langsames Netz: der Stand der Dauerspende kommt erst nach der Konfiguration
    if (path === "/monthly" && req.method === "GET" && scenario.holdMonthly) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, scenario.holdMonthly);
        held.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    if (path === "/monthly" && req.method === "GET" && scenario.monthly !== "live") {
      return send(res, 200, { ...fixtures.monthly.active, ...fixtures.monthly[scenario.monthly] });
    }
    return proxy(req, res, body);
  }
  // Finanzierungsstand (sonst von der Website, siehe DONATION_STATUS_URL): ohne Konto- und Gerätedaten
  if (url.pathname === "/api.php") {
    statusRequests += 1;
    checkPrivacy(req, "status");
    baitServed = true;
    return send(res, 200, fixtures.donationStatus, BAIT_COOKIE);
  }
  // GraphQL der App
  graphqlRequests += 1;
  baitServed = true;
  return send(res, 200, { data: null }, BAIT_COOKIE);
};

const onRequest = (req, res) => {
  handle(req, res).catch((error) => {
    console.error(error);
    if (!res.headersSent) send(res, 502, fixtures.errors.unavailable);
  });
};
// „localhost" löst iOS zuerst als ::1 auf – beide Loopback-Adressen, aber nichts im Netz.
for (const host of ["127.0.0.1", "::1"]) createServer(onRequest).listen(PORT, host);
console.log(`Testserver auf http://localhost:${PORT}, Spendendienst: ${UPSTREAM ?? "feste Antworten"}`);
