const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");

const host = process.env.HOST || "0.0.0.0";
const port = Number(process.env.PORT || 9910);
const rootDir = __dirname;

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml; charset=utf-8",
  ".ico": "image/x-icon",
};

function getClientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }

  const realIp = req.headers["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim();
  }

  return req.socket.remoteAddress || "";
}

function writeJson(res, statusCode, data) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function safeResolve(urlPath) {
  const decodedPath = decodeURIComponent(urlPath);
  const normalizedPath = decodedPath === "/" ? "/index.html" : decodedPath;
  const filePath = path.resolve(rootDir, `.${normalizedPath}`);
  if (!filePath.startsWith(rootDir)) {
    return null;
  }
  return filePath;
}

function serveFile(res, filePath) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    writeJson(res, 404, {
      ok: false,
      error: "Not Found",
      path: filePath,
    });
    return;
  }

  const body = fs.readFileSync(filePath);
  const extension = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    "Content-Type": CONTENT_TYPES[extension] || "application/octet-stream",
    "Cache-Control": "no-store",
    "Content-Length": body.length,
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  if (url.pathname === "/healthz") {
    writeJson(res, 200, {
      ok: true,
      listenPort: port,
      timestamp: new Date().toISOString(),
      clientIp: getClientIp(req),
    });
    return;
  }

  const filePath = safeResolve(url.pathname);
  if (!filePath) {
    writeJson(res, 403, {
      ok: false,
      error: "Forbidden",
      path: url.pathname,
    });
    return;
  }

  serveFile(res, filePath);
});

server.listen(port, host, () => {
  console.log(`[planet] listening on http://${host}:${port}`);
});
