const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT || 8080);
const HOST = "0.0.0.0";
const ROOT = __dirname;
const DATA_FILE = path.join(ROOT, "impactdrive-data.json");
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
const SUPABASE_TABLE = process.env.SUPABASE_TABLE || "impactdrive_records";
const USE_SUPABASE = Boolean(SUPABASE_URL && SUPABASE_KEY);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

const server = http.createServer(async (request, response) => {
  try {
    if (request.url === "/api/records" && request.method === "GET") {
      sendJson(response, { records: await readRecords(), storage: USE_SUPABASE ? "supabase" : "local" });
      return;
    }

    if (request.url === "/api/records" && request.method === "PUT") {
      const body = await readBody(request);
      const parsed = JSON.parse(body || "{}");
      const records = Array.isArray(parsed.records) ? parsed.records : [];
      await writeRecords(records);
      sendJson(response, { ok: true, records, storage: USE_SUPABASE ? "supabase" : "local" });
      return;
    }

    if (request.url === "/health" && request.method === "GET") {
      sendJson(response, { ok: true, storage: USE_SUPABASE ? "supabase" : "local" });
      return;
    }

    serveStatic(request, response);
  } catch (error) {
    response.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: error.message }));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`ImpactDrive is running at http://localhost:${PORT}/ImpactDrive.html`);
  console.log(`Storage: ${USE_SUPABASE ? "Supabase" : "local JSON file"}`);
});

async function readRecords() {
  if (USE_SUPABASE) {
    return readSupabaseRecords();
  }

  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, "[]");
  }

  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  } catch {
    return [];
  }
}

async function writeRecords(records) {
  if (USE_SUPABASE) {
    await writeSupabaseRecords(records);
    return;
  }

  fs.writeFileSync(DATA_FILE, JSON.stringify(records, null, 2));
}

async function readSupabaseRecords() {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_TABLE}?select=payload&order=created_at.desc`, {
    headers: getSupabaseHeaders(),
  });

  if (!response.ok) {
    throw new Error(`Supabase read failed: ${response.status}`);
  }

  const rows = await response.json();
  return rows.map((row) => row.payload).filter(Boolean);
}

async function writeSupabaseRecords(records) {
  const deleteResponse = await fetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_TABLE}?id=not.is.null`, {
    method: "DELETE",
    headers: getSupabaseHeaders(),
  });

  if (!deleteResponse.ok) {
    throw new Error(`Supabase clear failed: ${deleteResponse.status}`);
  }

  if (!records.length) {
    return;
  }

  const rows = records.map((record) => ({
    external_id: String(record.id),
    payload: record,
    created_at: record.createdAt || new Date().toISOString(),
  }));

  const insertResponse = await fetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_TABLE}`, {
    method: "POST",
    headers: {
      ...getSupabaseHeaders(),
      Prefer: "return=minimal",
    },
    body: JSON.stringify(rows),
  });

  if (!insertResponse.ok) {
    throw new Error(`Supabase write failed: ${insertResponse.status}`);
  }
}

function getSupabaseHeaders() {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json",
  };
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        request.destroy();
      }
    });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });
}

function serveStatic(request, response) {
  const url = new URL(request.url, "http://localhost");
  const pathname = url.pathname === "/" ? "/ImpactDrive.html" : url.pathname;
  const filePath = path.normalize(path.join(ROOT, pathname));

  if (!filePath.startsWith(ROOT)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    response.writeHead(404);
    response.end("Not found");
    return;
  }

  const ext = path.extname(filePath);
  response.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(response);
}

function sendJson(response, payload) {
  response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}
