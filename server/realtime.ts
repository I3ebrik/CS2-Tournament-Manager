import type { Request, Response } from "express";

export type StreamEventType = "connected" | "state_changed" | "backup_created" | "backup_restored" | "audit_created";

export type StreamEventPayload = {
  type: StreamEventType;
  reason?: string;
  action?: string;
  at: string;
  details?: unknown;
};

export class RealtimeHub {
  private clients = new Map<number, Response>();
  private nextClientId = 1;

  subscribe(req: Request, res: Response) {
    res.status(200);
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const clientId = this.nextClientId++;
    this.clients.set(clientId, res);

    this.send(res, "connected", {
      type: "connected",
      at: new Date().toISOString(),
      details: { clientId },
    });

    const ping = setInterval(() => {
      try {
        res.write(`: ping ${Date.now()}\n\n`);
      } catch {
        // no-op, close handler below will cleanup
      }
    }, 25_000);
    ping.unref?.();

    req.on("close", () => {
      clearInterval(ping);
      this.clients.delete(clientId);
      try {
        res.end();
      } catch {
        // ignore close race
      }
    });
  }

  broadcast(event: StreamEventType, payload: StreamEventPayload) {
    this.clients.forEach((client, clientId) => {
      try {
        this.send(client, event, payload);
      } catch {
        this.clients.delete(clientId);
        try {
          client.end();
        } catch {
          // ignore close race
        }
      }
    });
  }

  private send(res: Response, event: StreamEventType, payload: StreamEventPayload) {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  }
}
