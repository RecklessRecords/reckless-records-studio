import http from "node:http";

const port = Number(process.env.HEALTH_PORT || 8787);
const interval = Math.max(10000, Number(process.env.HEARTBEAT_INTERVAL_MS || 30000));
const config = {
  supabaseUrl: (process.env.SUPABASE_URL || "").replace(/\/$/, ""),
  serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
  nodeKey: process.env.PLAYOUT_NODE_KEY || "",
  nodeName: process.env.PLAYOUT_NODE_NAME || "Reckless Records Playout",
  version: process.env.PLAYOUT_VERSION || "0.1.0",
  mode: process.env.PLAYOUT_MODE || "preflight"
};
let state = {
  startedAt: new Date().toISOString(),
  lastHeartbeatAt: null,
  databaseReady: false,
  schemaReady: false,
  nodeId: null,
  lastError: null
};
let busy = false;

function safeError(error) {
  // Do not leak request headers, URLs with credentials, or environment values.
  return String(error?.message || error).replace(/(Bearer\s+)\S+/gi, "$1[redacted]").slice(0, 240);
}
function validateConfig() {
  const missing = [];
  if (!/^https:\/\/[a-z0-9.-]+\.supabase\.co$/i.test(config.supabaseUrl)) missing.push("SUPABASE_URL");
  if (config.serviceKey.length < 40) missing.push("SUPABASE_SERVICE_ROLE_KEY");
  if (!/^[a-zA-Z0-9_-]{3,80}$/.test(config.nodeKey)) missing.push("PLAYOUT_NODE_KEY");
  if (config.mode !== "preflight") missing.push("PLAYOUT_MODE must remain 'preflight' until live adapter commissioning");
  return missing;
}
async function supabase(path, options = {}) {
  const response = await fetch(config.supabaseUrl + path, {
    ...options,
    headers: {
      apikey: config.serviceKey,
      Authorization: "Bearer " + config.serviceKey,
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    signal: AbortSignal.timeout(10000)
  });
  const body = await response.text();
  if (!response.ok) throw new Error("Supabase returned HTTP " + response.status + (body ? ": " + body.slice(0, 120) : ""));
  return body ? JSON.parse(body) : null;
}
async function heartbeat() {
  if (busy) return;
  busy = true;
  try {
    const missing = validateConfig();
    if (missing.length) throw new Error("Configuration incomplete: " + missing.join(", "));
    const rows = await supabase("/rest/v1/playout_nodes?on_conflict=node_key", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify([{
        node_key: config.nodeKey,
        display_name: config.nodeName,
        status: "online",
        software_version: config.version,
        last_heartbeat_at: new Date().toISOString(),
        metrics: { mode: "preflight", audio_output_enabled: false }
      }])
    });
    state.nodeId = rows?.[0]?.id || state.nodeId;
    state.databaseReady = true;
    state.schemaReady = true;
    state.lastHeartbeatAt = new Date().toISOString();
    state.lastError = null;
  } catch (error) {
    const message = safeError(error);
    state.databaseReady = false;
    state.schemaReady = !/404|relation .* does not exist|PGRST/i.test(message);
    state.lastError = message;
  } finally {
    busy = false;
  }
}
const server = http.createServer((req, res) => {
  if (req.url !== "/healthz" && req.url !== "/readyz") {
    res.writeHead(404).end("Not found");
    return;
  }
  const missing = validateConfig();
  const ready = missing.length === 0 && state.databaseReady && state.schemaReady;
  const payload = {
    service: "reckless-cloud-playout-agent",
    version: config.version,
    mode: "preflight",
    audioOutputEnabled: false,
    ready,
    missingConfiguration: missing,
    ...state
  };
  res.writeHead(req.url === "/readyz" && !ready ? 503 : 200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(payload, null, 2));
});
server.listen(port, "0.0.0.0", async () => {
  console.log("Reckless cloud node preflight agent listening on", port);
  await heartbeat();
  setInterval(heartbeat, interval).unref();
});
process.on("SIGTERM", () => server.close(() => process.exit(0)));
process.on("SIGINT", () => server.close(() => process.exit(0)));
