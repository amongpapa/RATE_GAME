import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { appRouter } from "../routers";
import { createContext } from "./context";

const GOOGLE_DRIVE_FILE_ID_REGEX = /^[a-zA-Z0-9_-]{20,}$/;
const GOOGLE_SHEETS_GID_REGEX = /^[0-9]+$/;

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);

  // Enable CORS for all routes - reflect the request origin to support credentials
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.header("Access-Control-Allow-Origin", origin);
    }
    res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    res.header(
      "Access-Control-Allow-Headers",
      "Origin, X-Requested-With, Content-Type, Accept, Authorization",
    );
    res.header("Access-Control-Allow-Credentials", "true");

    // Handle preflight requests
    if (req.method === "OPTIONS") {
      res.sendStatus(200);
      return;
    }
    next();
  });

  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  registerOAuthRoutes(app);

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  // Web client cannot read Google Drive direct CSV in many environments due to CORS.
  // This proxy endpoint fetches file content server-side and returns plain CSV.
  app.get("/api/drive-csv", async (req, res) => {
    const id = String(req.query.id ?? "");

    if (!GOOGLE_DRIVE_FILE_ID_REGEX.test(id)) {
      res.status(400).json({ error: "Invalid Google Drive file id" });
      return;
    }

    const driveUrl = `https://drive.google.com/uc?export=download&id=${id}`;

    try {
      const response = await fetch(driveUrl, {
        headers: {
          Accept: "text/csv,text/plain,*/*",
        },
      });

      if (!response.ok) {
        res
          .status(response.status)
          .json({ error: `Google Drive request failed: ${response.status}` });
        return;
      }

      const text = await response.text();
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Cache-Control", "public, max-age=60");
      res.send(text);
    } catch (error) {
      console.error("[api] drive-csv proxy error:", error);
      res.status(502).json({ error: "Failed to load Google Drive file" });
    }
  });

  // Web client can fail with direct Google Sheets CSV due to CORS; proxy via server.
  app.get("/api/sheets-csv", async (req, res) => {
    const spreadsheetId = String(req.query.spreadsheetId ?? "");
    const gidParam = req.query.gid;
    const gid = typeof gidParam === "string" ? gidParam.trim() : "";

    if (!GOOGLE_DRIVE_FILE_ID_REGEX.test(spreadsheetId)) {
      res.status(400).json({ error: "Invalid Google Sheets spreadsheet id" });
      return;
    }
    if (gid.length > 0 && !GOOGLE_SHEETS_GID_REGEX.test(gid)) {
      res.status(400).json({ error: "Invalid Google Sheets gid" });
      return;
    }

    const params = new URLSearchParams({ format: "csv" });
    if (gid.length > 0) {
      params.set("gid", gid);
    }
    const sheetUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?${params.toString()}`;

    try {
      const response = await fetch(sheetUrl, {
        headers: {
          Accept: "text/csv,text/plain,*/*",
        },
      });

      if (!response.ok) {
        res
          .status(response.status)
          .json({ error: `Google Sheets request failed: ${response.status}` });
        return;
      }

      const text = await response.text();
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Cache-Control", "public, max-age=60");
      res.send(text);
    } catch (error) {
      console.error("[api] sheets-csv proxy error:", error);
      res.status(502).json({ error: "Failed to load Google Sheets CSV" });
    }
  });

  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    }),
  );

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`[api] server listening on port ${port}`);
  });
}

startServer().catch(console.error);
