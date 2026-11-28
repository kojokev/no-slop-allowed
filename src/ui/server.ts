/**
 * Live run dashboard: `npm run ui` (in a second terminal) → http://localhost:4173
 * Read-only. Serves the run folders under outputs/ and polls them; binds to 127.0.0.1 only.
 */
import { createReadStream, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { listRuns, readRun, resolveFile } from "./data";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const port = Number(arg("port") ?? 4173);
const outputs = resolve(arg("outputs") ?? "outputs");
const page = join(dirname(fileURLToPath(import.meta.url)), "index.html");

const TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".mp3": "audio/mpeg",
  ".json": "application/json",
};

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const send = (code: number, body: string, type = "application/json") => {
    res.writeHead(code, { "content-type": type, "cache-control": "no-store" });
    res.end(body);
  };
  try {
    if (url.pathname === "/") return send(200, readFileSync(page, "utf8"), "text/html; charset=utf-8");
    if (url.pathname === "/api/runs") return send(200, JSON.stringify(listRuns(outputs)));
    if (url.pathname === "/api/run") return send(200, JSON.stringify(readRun(outputs, url.searchParams.get("path") ?? "")));
    if (url.pathname === "/file") {
      const file = resolveFile(outputs, url.searchParams.get("path") ?? "");
      if (!file) return send(404, JSON.stringify({ error: "not found" }));
      const size = statSync(file).size;
      const type = TYPES[extname(file).toLowerCase()] ?? "application/octet-stream";
      const range = req.headers.range?.match(/bytes=(\d*)-(\d*)/);
      if (range) {
        const start = range[1] ? Number(range[1]) : 0;
        const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
        res.writeHead(206, { "content-type": type, "content-range": `bytes ${start}-${end}/${size}`, "accept-ranges": "bytes", "content-length": end - start + 1 });
        return createReadStream(file, { start, end }).pipe(res);
      }
      res.writeHead(200, { "content-type": type, "content-length": size, "accept-ranges": "bytes", "cache-control": "no-store" });
      return createReadStream(file).pipe(res);
    }
    send(404, JSON.stringify({ error: "not found" }));
  } catch (err) {
    send(500, JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Run dashboard: http://localhost:${port}  (watching ${outputs})`);
});
