import "dotenv/config";
import { createHash } from "crypto";
import express, { type NextFunction, type Request, type Response } from "express";
import { createServer } from "http";
import os from "os";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { createStorage } from "./storage";
import { ApiError, createErrorPayload, toApiError } from "./errors";
import { RealtimeHub } from "./realtime";
import { startCyberShokeAutoSync } from "./cybershoke";

const app = express();
const httpServer = createServer(app);

declare module "http" {
  interface IncomingMessage {
    rawBody?: Buffer;
  }
}

type RateBucket = {
  count: number;
  resetAt: number;
};

type IdempotentCacheEntry = {
  status: number;
  body: unknown;
  expiresAt: number;
};

const apiRateBuckets = new Map<string, RateBucket>();
const mutationRateBuckets = new Map<string, RateBucket>();
const duplicateFingerprintStore = new Map<string, number>();
const idempotencyCache = new Map<string, IdempotentCacheEntry>();

const API_RATE_WINDOW_MS = Number(process.env.API_RATE_WINDOW_MS ?? 60_000);
const API_RATE_LIMIT = Number(process.env.API_RATE_LIMIT ?? 360);
const MUTATION_RATE_WINDOW_MS = Number(process.env.MUTATION_RATE_WINDOW_MS ?? 60_000);
const MUTATION_RATE_LIMIT = Number(process.env.MUTATION_RATE_LIMIT ?? 150);
const DUPLICATE_WINDOW_MS = Number(process.env.DUPLICATE_WINDOW_MS ?? 1_500);
const IDEMPOTENCY_TTL_MS = Number(process.env.IDEMPOTENCY_TTL_MS ?? 60_000);
const LOG_API_BODY = process.env.LOG_API_BODY === "1";

function nowMs() {
  return Date.now();
}

function cleanupRateBuckets(buckets: Map<string, RateBucket>) {
  const now = nowMs();
  buckets.forEach((bucket, key) => {
    if (bucket.resetAt <= now) buckets.delete(key);
  });
}

function incrementRate(
  buckets: Map<string, RateBucket>,
  key: string,
  limit: number,
  windowMs: number,
): { count: number; remaining: number; resetAt: number } {
  const now = nowMs();
  const current = buckets.get(key);

  if (!current || current.resetAt <= now) {
    const next = { count: 1, resetAt: now + windowMs };
    buckets.set(key, next);
    return { count: next.count, remaining: Math.max(limit - next.count, 0), resetAt: next.resetAt };
  }

  current.count += 1;
  buckets.set(key, current);
  return { count: current.count, remaining: Math.max(limit - current.count, 0), resetAt: current.resetAt };
}

function getClientKey(req: Request) {
  return req.ip || req.socket.remoteAddress || "unknown";
}

function getLocalIp(): string {
  try {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
      for (const iface of interfaces[name] || []) {
        if (iface.family === "IPv4" && !iface.internal) return iface.address;
      }
    }
  } catch {
    // no-op
  }
  return "127.0.0.1";
}

app.use(
  express.json({
    limit: "2mb",
    verify: (req, _res, buf) => {
      req.rawBody = Buffer.from(buf);
    },
  }),
);
app.use(express.urlencoded({ extended: false, limit: "2mb" }));

app.use((req, _res, next) => {
  if (!req.path.startsWith("/api")) return next();

  cleanupRateBuckets(apiRateBuckets);

  const key = `api:${getClientKey(req)}`;
  const rate = incrementRate(apiRateBuckets, key, API_RATE_LIMIT, API_RATE_WINDOW_MS);

  if (rate.count > API_RATE_LIMIT) {
    return next(
      new ApiError(429, "RATE_LIMITED", "Too many API requests", {
        scope: "api",
        limit: API_RATE_LIMIT,
        resetAt: rate.resetAt,
      }),
    );
  }

  next();
});

app.use((req, _res, next) => {
  if (!req.path.startsWith("/api")) return next();

  const mutationMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);
  if (!mutationMethods.has(req.method)) return next();

  cleanupRateBuckets(mutationRateBuckets);

  const key = `mutation:${getClientKey(req)}`;
  const rate = incrementRate(mutationRateBuckets, key, MUTATION_RATE_LIMIT, MUTATION_RATE_WINDOW_MS);

  if (rate.count > MUTATION_RATE_LIMIT) {
    return next(
      new ApiError(429, "RATE_LIMITED", "Too many mutating requests", {
        scope: "mutation",
        limit: MUTATION_RATE_LIMIT,
        resetAt: rate.resetAt,
      }),
    );
  }

  next();
});

app.use((req, res, next) => {
  if (!req.path.startsWith("/api")) return next();

  const mutationMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);
  if (!mutationMethods.has(req.method)) return next();

  const now = nowMs();
  const idempotencyKey = req.header("x-idempotency-key")?.trim();
  const scope = `${req.method}:${req.path}`;

  idempotencyCache.forEach((entry, key) => {
    if (entry.expiresAt <= now) idempotencyCache.delete(key);
  });
  duplicateFingerprintStore.forEach((ts, fingerprint) => {
    if (now - ts > DUPLICATE_WINDOW_MS) duplicateFingerprintStore.delete(fingerprint);
  });

  if (idempotencyKey) {
    const cacheKey = `${scope}:${idempotencyKey}`;
    const cached = idempotencyCache.get(cacheKey);

    if (cached && cached.expiresAt > now) {
      return res.status(cached.status).json(cached.body);
    }

    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      idempotencyCache.set(cacheKey, {
        status: res.statusCode || 200,
        body,
        expiresAt: nowMs() + IDEMPOTENCY_TTL_MS,
      });
      return originalJson(body);
    }) as typeof res.json;

    return next();
  }

  const rawBody = req.rawBody?.toString("utf8") ?? JSON.stringify(req.body ?? {});
  const digest = createHash("sha256").update(rawBody).digest("hex");
  const fingerprint = `${scope}:${getClientKey(req)}:${digest}`;
  const previous = duplicateFingerprintStore.get(fingerprint);

  if (previous && now - previous <= DUPLICATE_WINDOW_MS) {
    return next(
      new ApiError(409, "DUPLICATE_REQUEST", "Duplicate request detected. Retry after a moment.", {
        windowMs: DUPLICATE_WINDOW_MS,
      }),
    );
  }

  duplicateFingerprintStore.set(fingerprint, now);
  next();
});

app.use((req, res, next) => {
  const startedAt = Date.now();
  let responseBody: unknown = undefined;

  if (LOG_API_BODY) {
    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      responseBody = body;
      return originalJson(body);
    }) as typeof res.json;
  }

  res.on("finish", () => {
    if (!req.path.startsWith("/api")) return;
    const ms = Date.now() - startedAt;
    const suffix = LOG_API_BODY && responseBody ? ` :: ${JSON.stringify(responseBody)}` : "";
    console.log(`[api] ${req.method} ${req.path} ${res.statusCode} in ${ms}ms${suffix}`);
  });

  next();
});

(async () => {
  const realtimeHub = new RealtimeHub();
  const storage = await createStorage((event) => {
    realtimeHub.broadcast(event.type, event);
  });

  app.get("/api/stream", (req, res) => {
    realtimeHub.subscribe(req, res);
  });

  await registerRoutes(httpServer, app, storage);
  startCyberShokeAutoSync(storage);

  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(error);

    const apiError = toApiError(error);

    console.error("[error]", apiError);

    return res.status(apiError.status).json({
      ok: false,
      error: createErrorPayload(apiError),
    });
  });

  if (process.env.NODE_ENV === "production") {
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  const port = parseInt(process.env.PORT || "5000", 10);

  httpServer.listen(port, "0.0.0.0", () => {
    console.log(`[server] listening on http://localhost:${port}`);
    console.log(`[server] LAN: http://${getLocalIp()}:${port}`);
  });
})();
