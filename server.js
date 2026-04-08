const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DB_PATH = path.join(ROOT, "leaderboard.json");
const WORLD_DB_PATH = path.join(ROOT, "world-leaderboard.json");
const DAY_MS = 24 * 60 * 60 * 1000;

function dayKey(now = Date.now()) {
  return Math.floor(now / DAY_MS);
}

function readBoard() {
  try {
    const raw = fs.readFileSync(DB_PATH, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return { dayKey: dayKey(), scores: [] };
    const scores = Array.isArray(parsed.scores) ? parsed.scores.filter(Number.isFinite).map(v => Math.floor(v)) : [];
    const key = Number(parsed.dayKey);
    return { dayKey: Number.isFinite(key) ? key : dayKey(), scores };
  } catch {
    return { dayKey: dayKey(), scores: [] };
  }
}

function writeBoard(board) {
  fs.writeFileSync(DB_PATH, JSON.stringify(board, null, 2), "utf8");
}

function getFreshBoard() {
  const board = readBoard();
  const currentKey = dayKey();
  if (board.dayKey !== currentKey) {
    const fresh = { dayKey: currentKey, scores: [] };
    writeBoard(fresh);
    return fresh;
  }
  return board;
}

function readWorldBoard() {
  try {
    const raw = fs.readFileSync(WORLD_DB_PATH, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return { entries: [] };
    const entries = Array.isArray(parsed.entries)
      ? parsed.entries
        .filter(entry => entry && Number.isFinite(Number(entry.score)))
        .map(entry => ({ score: Math.floor(Number(entry.score)) }))
      : [];
    return { entries };
  } catch {
    return { entries: [] };
  }
}

function writeWorldBoard(board) {
  fs.writeFileSync(WORLD_DB_PATH, JSON.stringify(board, null, 2), "utf8");
}

function contentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".js") return "application/javascript; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".svg") return "image/svg+xml";
  return "text/plain; charset=utf-8";
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function serveFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      sendJson(res, 404, { error: "Not found" });
      return;
    }
    res.writeHead(200, { "Content-Type": contentType(filePath) });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  if (!req.url) return sendJson(res, 400, { error: "Bad request" });

  if (req.url === "/api/leaderboard" && req.method === "GET") {
    return sendJson(res, 200, getFreshBoard());
  }

  if (req.url === "/api/leaderboard" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 1024 * 8) req.destroy();
    });
    req.on("end", () => {
      try {
        const data = JSON.parse(body || "{}");
        const score = Math.floor(Number(data.score));
        if (!Number.isFinite(score) || score < 0) {
          return sendJson(res, 400, { error: "Invalid score" });
        }
        const board = getFreshBoard();
        board.scores.push(score);
        board.scores.sort((a, b) => b - a);
        board.scores = board.scores.slice(0, 5);
        writeBoard(board);
        return sendJson(res, 200, board);
      } catch {
        return sendJson(res, 400, { error: "Invalid JSON" });
      }
    });
    return;
  }

  if (req.url === "/api/world-leaderboard" && req.method === "GET") {
    const board = readWorldBoard();
    board.entries.sort((a, b) => b.score - a.score);
    board.entries = board.entries.slice(0, 20);
    return sendJson(res, 200, board);
  }

  if (req.url === "/api/world-leaderboard" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 1024 * 8) req.destroy();
    });
    req.on("end", () => {
      try {
        const data = JSON.parse(body || "{}");
        const score = Math.floor(Number(data.score));
        if (!Number.isFinite(score) || score < 0) {
          return sendJson(res, 400, { error: "Invalid score" });
        }
        const board = readWorldBoard();
        board.entries.push({ score });
        board.entries.sort((a, b) => b.score - a.score);
        board.entries = board.entries.slice(0, 20);
        writeWorldBoard(board);
        return sendJson(res, 200, board);
      } catch {
        return sendJson(res, 400, { error: "Invalid JSON" });
      }
    });
    return;
  }

  const urlPath = req.url.split("?")[0];
  const cleanPath = urlPath === "/" ? "/index.html" : urlPath;
  const fullPath = path.resolve(ROOT, `.${cleanPath}`);
  if (!fullPath.startsWith(path.resolve(ROOT))) {
    return sendJson(res, 403, { error: "Forbidden" });
  }
  serveFile(res, fullPath);
});

server.listen(PORT, () => {
  console.log(`Neon Pulse Runner Server laeuft auf http://localhost:${PORT}`);
});
