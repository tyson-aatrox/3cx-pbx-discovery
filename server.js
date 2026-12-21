import http from "node:http";
import {readFile, stat} from "node:fs/promises";
import {extname, resolve, sep} from "node:path";

const publicRoot = resolve(process.cwd(), "public");
const port = Number(process.env.PORT || 4302);
const appVersion = process.env.APP_VERSION || "0.1.0-preview1";
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".txt": "text/plain; charset=utf-8"
};

function send(res, status, body, contentType = "text/plain; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": contentType,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
  });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    send(res, 405, "Method not allowed");
    return;
  }

  try {
    const url = new URL(req.url || "/", "http://localhost");
    if (url.pathname === "/health" || url.pathname === "/api/health") {
      send(res, 200, JSON.stringify({
        status: "healthy",
        name: "PBX Discovery",
        version: appVersion
      }), "application/json; charset=utf-8");
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      send(res, 400, "Invalid URL path");
      return;
    }
    const relative = pathname === "/" ? "react-index.html" : pathname.replace(/^\/+/, "");
    const file = resolve(publicRoot, relative);
    if (file !== publicRoot && !file.startsWith(publicRoot + sep)) {
      send(res, 403, "Forbidden");
      return;
    }

    const info = await stat(file);
    if (!info.isFile()) {
      send(res, 404, "Not found");
      return;
    }

    // Read the body before committing response headers so filesystem errors
    // can still be returned as a clean 404 instead of a second writeHead().
    const body = req.method === "HEAD" ? null : await readFile(file);
    res.writeHead(200, {
      "Content-Type": mimeTypes[extname(file).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      "Content-Length": info.size
    });
    res.end(body);
  } catch {
    if (!res.headersSent) send(res, 404, "Not found");
    else res.destroy();
  }
});

server.listen(port, "0.0.0.0", () => {
  console.log("PBX Discovery listening on port " + port + " (version " + appVersion + ")");
});
