// Local listening station. node server.mjs [port]  -> http://localhost:3410
// Saves ratings to out/choices.json. "Use for the conversation" writes choice.json, which the candidate app reads on every reply (VOICE_CHOICE_FILE).
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const dir = path.dirname(new URL(import.meta.url).pathname); const port = Number(process.argv[2] ?? 3410);
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); } catch { return d; } };
const types = { ".mp3": "audio/mpeg", ".html": "text/html; charset=utf-8", ".json": "application/json", ".wav": "audio/wav", ".m4a": "audio/mp4" };
http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (req.method === "GET" && url.pathname === "/api/data") {
    const ref = fs.readdirSync(path.join(dir, "ref")).filter((f) => /\.(mp3|wav|m4a)$/i.test(f));
    res.setHeader("content-type", "application/json");
    return res.end(JSON.stringify({ passages: read("passages.json", []), voices: read("voices.json", []), ledger: read("out/ledger.json", {}), choices: read("out/choices.json", {}), choice: read("choice.json", null), ref }));
  }
  if (req.method === "POST" && url.pathname === "/api/save") {
    let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { fs.writeFileSync(path.join(dir, "out/choices.json"), JSON.stringify(JSON.parse(b), null, 1)); res.end("ok"); }); return;
  }
  if (req.method === "POST" && url.pathname === "/api/use") {
    let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
      const v = read("voices.json", []).find((x) => x.id === JSON.parse(b).id);
      if (!v) { res.statusCode = 400; return res.end("unknown voice"); }
      fs.writeFileSync(path.join(dir, "choice.json"), JSON.stringify({ id: v.id, model: v.model, speaker: v.speaker, ...(v.temperature ? { temperature: v.temperature } : {}), ...(v.pace ? { pace: v.pace } : {}) }));
      res.end("ok");
    }); return;
  }
  const rel = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
  const f = path.join(dir, rel);
  if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory() || /server\.mjs|gen\.mjs/.test(rel)) { res.statusCode = 404; return res.end("not found"); }
  res.setHeader("content-type", types[path.extname(f)] ?? "application/octet-stream"); fs.createReadStream(f).pipe(res);
}).listen(port, "127.0.0.1", () => console.log(`listening station: http://localhost:${port}`));
