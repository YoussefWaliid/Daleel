import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

const ALLOWED_STATIC_FILES = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ["/style.css", "style.css"],
  ["/app.js", "app.js"],
  ["/data.json", "data.json"],
]);

app.use((req, res, next) => {
  const file = ALLOWED_STATIC_FILES.get(req.path);
  if (!file) {
    return next();
  }
  if (file === "data.json") {
    res.setHeader("Cache-Control", "no-store");
  }
  return res.sendFile(path.join(__dirname, file));
});

app.use((req, res) => {
  if (req.method === "GET" && req.accepts("html") && !path.extname(req.path)) {
    return res.sendFile(path.join(__dirname, "index.html"));
  }
  return res.status(404).send("Not Found");
});

app.listen(PORT, HOST, () => {
  console.log(`Daleel server listening on http://${HOST}:${PORT}`);
});
