import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";

export async function registerRoutes(httpServer: Server, app: Express): Promise<Server> {
  app.use((req, res, next) => {
    if (req.path.startsWith("/api")) console.log(`🌐 API ${req.method} ${req.path}`);
    next();
  });

  // ==================== DATA ====================
  app.get("/api/data", async (_req, res) => {
    try { res.json(await storage.getAllData()); }
    catch (e) { res.status(500).json({ error: "Failed to get data" }); }
  });

  app.post("/api/data", async (req, res) => {
    try { res.json({ success: true, data: await storage.setAllData(req.body) }); }
    catch (e) { res.status(500).json({ error: "Failed to save data" }); }
  });

  // ==================== TEAMS ====================
  app.get("/api/teams", async (_req, res) => {
    try { res.json(await storage.getTeams()); }
    catch (e) { res.status(500).json({ error: "Failed to get teams" }); }
  });

  app.post("/api/teams", async (req, res) => {
    try { await storage.setTeams(req.body); res.json({ success: true }); }
    catch (e) { res.status(500).json({ error: "Failed to save teams" }); }
  });

  app.post("/api/teams/add", async (req, res) => {
    try {
      const teams = await storage.getTeams();
      await storage.setTeams([...teams, req.body]);
      res.json({ success: true, team: req.body });
    } catch (e) { res.status(500).json({ error: "Failed to add team" }); }
  });

  app.put("/api/teams/:teamId", async (req, res) => {
    try {
      const teams = await storage.getTeams();
      await storage.setTeams(teams.map(t => t.id === req.params.teamId ? req.body : t));
      res.json({ success: true });
    } catch (e) { res.status(500).json({ error: "Failed to update team" }); }
  });

  app.delete("/api/teams/:teamId", async (req, res) => {
    try {
      const teams = await storage.getTeams();
      await storage.setTeams(teams.filter(t => t.id !== req.params.teamId));
      res.json({ success: true });
    } catch (e) { res.status(500).json({ error: "Failed to delete team" }); }
  });

  // ==================== MATCHES ====================
  app.get("/api/matches", async (_req, res) => {
    try { res.json(await storage.getMatches()); }
    catch (e) { res.status(500).json({ error: "Failed to get matches" }); }
  });

  app.post("/api/matches", async (req, res) => {
    try { await storage.setMatches(req.body); res.json({ success: true }); }
    catch (e) { res.status(500).json({ error: "Failed to save matches" }); }
  });

  app.put("/api/matches/:matchId", async (req, res) => {
    try {
      const matches = await storage.getMatches();
      await storage.setMatches(matches.map(m => m.id === req.params.matchId ? req.body : m));
      res.json({ success: true });
    } catch (e) { res.status(500).json({ error: "Failed to update match" }); }
  });

  // ==================== READY (legacy — оставляем для совместимости) ====================
  app.post("/api/ready/:matchId/:playerId", async (req, res) => {
    try {
      const { matchId, playerId } = req.params;
      // Пробуем через новый pickban стейт
      try {
        const state = await storage.setPlayerReady(matchId, playerId);
        return res.json({ ok: true, readyPlayers: state.readyPlayers });
      } catch {
        // Fallback: старый способ через match.readyPlayers
        const matches = await storage.getMatches();
        const updated = matches.map((m: any) =>
          m.id !== matchId ? m : { ...m, readyPlayers: { ...(m.readyPlayers ?? {}), [playerId]: true } }
        );
        await storage.setMatches(updated);
        const m = updated.find((m: any) => m.id === matchId);
        return res.json({ ok: true, readyPlayers: m?.readyPlayers ?? {} });
      }
    } catch (e) { res.status(500).json({ error: "Failed to set ready" }); }
  });

  app.delete("/api/ready/:matchId", async (req, res) => {
    try {
      await storage.resetPickban(req.params.matchId);
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: "Failed to reset ready" }); }
  });

  // ==================== PICKBAN ====================

  // Инициализировать пик/бан для матча
  // POST /api/pickban/:matchId/init  { teamAId, teamBId }
  app.post("/api/pickban/:matchId/init", async (req, res) => {
    try {
      const { matchId } = req.params;
      const { teamAId, teamBId } = req.body;
      const state = await storage.initPickban(matchId, teamAId, teamBId);
      res.json(state);
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  // Сбросить пик/бан
  // POST /api/pickban/:matchId/reset
  app.post("/api/pickban/:matchId/reset", async (req, res) => {
    try {
      const state = await storage.resetPickban(req.params.matchId);
      res.json(state);
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  // Отметить игрока готовым
  // POST /api/pickban/:matchId/ready/:playerId
  app.post("/api/pickban/:matchId/ready/:playerId", async (req, res) => {
    try {
      const { matchId, playerId } = req.params;
      const state = await storage.setPlayerReady(matchId, playerId);
      res.json(state);
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  // Запустить пик/бан (все готовы)
  // POST /api/pickban/:matchId/start
  app.post("/api/pickban/:matchId/start", async (req, res) => {
    try {
      const state = await storage.startPickban(req.params.matchId);
      res.json(state);
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  // Действие: бан или пик карты
  // POST /api/pickban/:matchId/action  { mapName }
  app.post("/api/pickban/:matchId/action", async (req, res) => {
    try {
      const { mapName } = req.body;
      if (!mapName) return res.status(400).json({ error: "mapName required" });
      const state = await storage.doMapAction(req.params.matchId, mapName);
      res.json(state);
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  // Сохранить результат карты (обновить currentMapIndex)
  // POST /api/pickban/:matchId/mapresult  { mapIndex }
  app.post("/api/pickban/:matchId/mapresult", async (req, res) => {
    try {
      const { mapIndex } = req.body;
      const state = await storage.saveMapResult(req.params.matchId, mapIndex);
      res.json(state);
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  // ==================== UTILITY ====================
  app.get("/api/users", async (_req, res) => res.json([]));

  app.post("/api/clear", async (_req, res) => {
    try { await storage.clearAllData(); res.json({ success: true }); }
    catch (e) { res.status(500).json({ error: "Failed to clear data" }); }
  });

  app.get("/api/health", (_req, res) => res.json({ status: "ok", timestamp: Date.now() }));

  return httpServer;
}
