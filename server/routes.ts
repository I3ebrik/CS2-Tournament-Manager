import type { Express } from "express";
import { type Server } from "http";
import { z } from "zod";
import {
  mapActionBodySchema,
  mapResultBodySchema,
  matchSchema,
  setAllDataSchema,
  teamSchema,
  initPickbanBodySchema,
  tournamentMetaSchema,
} from "@shared/tournament";
import type { IStorage } from "./storage";
import { ApiError } from "./errors";
import { asyncHandler, parseBody, parseParams, parseWithSchema, sendOk } from "./http";
import {
  getCyberShokeStatus,
  setMatchCyberShokeLink,
  syncCompletedMatchesByNames,
  syncLinkedMatchesByLobbyIds,
} from "./cybershoke";

const idParamsSchema = z.object({
  matchId: z.string().trim().min(1),
});

const teamParamsSchema = z.object({
  teamId: z.string().trim().min(1),
});

const matchParamsSchema = z.object({
  matchId: z.string().trim().min(1),
});

const readyParamsSchema = z.object({
  matchId: z.string().trim().min(1),
  playerId: z.string().trim().min(1),
});

const listLimitQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).optional(),
});

const createBackupBodySchema = z.object({
  reason: z.string().trim().min(1).max(120).optional(),
});

const backupParamsSchema = z.object({
  backupId: z.coerce.number().int().positive(),
});

const tournamentMetaBodySchema = z.object({
  tournamentMeta: tournamentMetaSchema,
});

const cyberShokeSyncBodySchema = z.object({
  cookie: z.string().trim().min(10).max(8192).optional(),
  onlyFriends: z.boolean().optional().default(true),
  onlyMyMatches: z.boolean().optional().default(false),
  overwriteFinished: z.boolean().optional().default(false),
  dryRun: z.boolean().optional().default(false),
  onlyUnlinked: z.boolean().optional().default(true),
  pages: z.coerce.number().int().min(1).max(10).optional(),
});

const cyberShokeLinkedSyncBodySchema = z.object({
  cookie: z.string().trim().min(10).max(8192).optional(),
  overwriteFinished: z.boolean().optional().default(false),
  dryRun: z.boolean().optional().default(false),
  matchIds: z.array(z.string().trim().min(1)).max(256).optional(),
});

const cyberShokeLinkBodySchema = z.object({
  lobbyId: z.coerce.number().int().positive().nullable(),
  autoSync: z.boolean().optional().default(true),
});

export async function registerRoutes(httpServer: Server, app: Express, storage: IStorage): Promise<Server> {
  app.use((req, _res, next) => {
    if (process.env.LOG_API_REQUEST_START === "1" && req.path.startsWith("/api")) {
      console.log(`[api] ${req.method} ${req.path}`);
    }
    next();
  });

  app.get(
    "/api/data",
    asyncHandler(async (_req, res) => {
      return sendOk(res, await storage.getAllData());
    }),
  );

  app.post(
    "/api/data",
    asyncHandler(async (req, res) => {
      const body = parseBody(setAllDataSchema, req);
      const data = await storage.setAllData({
        teams: body.teams,
        matches: body.matches,
        tournamentMeta: body.tournamentMeta ? tournamentMetaSchema.parse(body.tournamentMeta) : undefined,
      });
      return sendOk(res, data);
    }),
  );

  app.get(
    "/api/tournament/meta",
    asyncHandler(async (_req, res) => {
      return sendOk(res, await storage.getTournamentMeta());
    }),
  );

  app.post(
    "/api/tournament/meta",
    asyncHandler(async (req, res) => {
      const body = parseBody(tournamentMetaBodySchema, req);
      const meta = await storage.setTournamentMeta(tournamentMetaSchema.parse(body.tournamentMeta));
      return sendOk(res, meta);
    }),
  );

  app.get(
    "/api/backups",
    asyncHandler(async (req, res) => {
      const { limit } = parseWithSchema(listLimitQuerySchema, req.query, "Query params are invalid");
      const backups = await storage.listBackups(limit);
      return sendOk(res, backups);
    }),
  );

  app.post(
    "/api/backups",
    asyncHandler(async (req, res) => {
      const body = parseBody(createBackupBodySchema, req);
      await storage.createBackup(body.reason ?? "manual");
      return sendOk(res, { success: true }, 201);
    }),
  );

  app.post(
    "/api/backups/:backupId/restore",
    asyncHandler(async (req, res) => {
      const { backupId } = parseParams(backupParamsSchema, req);
      const state = await storage.restoreBackup(backupId);
      return sendOk(res, state);
    }),
  );

  app.get(
    "/api/audit-logs",
    asyncHandler(async (req, res) => {
      const { limit } = parseWithSchema(listLimitQuerySchema, req.query, "Query params are invalid");
      const logs = await storage.listAuditLogs(limit);
      return sendOk(res, logs);
    }),
  );

  app.post(
    "/api/cybershoke/sync-completed",
    asyncHandler(async (req, res) => {
      const body = parseBody(cyberShokeSyncBodySchema, req);
      const result = await syncCompletedMatchesByNames(storage, {
        cookie: body.cookie,
        onlyFriends: body.onlyFriends ?? true,
        onlyMyMatches: body.onlyMyMatches ?? false,
        overwriteFinished: body.overwriteFinished ?? false,
        dryRun: body.dryRun ?? false,
        onlyUnlinked: body.onlyUnlinked ?? true,
        pages: body.pages,
      });
      return sendOk(res, result);
    }),
  );

  app.get(
    "/api/cybershoke/status",
    asyncHandler(async (_req, res) => {
      const status = await getCyberShokeStatus(storage);
      return sendOk(res, status);
    }),
  );

  app.post(
    "/api/cybershoke/sync-linked",
    asyncHandler(async (req, res) => {
      const body = parseBody(cyberShokeLinkedSyncBodySchema, req);
      const result = await syncLinkedMatchesByLobbyIds(storage, {
        cookie: body.cookie,
        overwriteFinished: body.overwriteFinished ?? false,
        dryRun: body.dryRun ?? false,
        matchIds: body.matchIds,
      });
      return sendOk(res, result);
    }),
  );

  app.get(
    "/api/teams",
    asyncHandler(async (_req, res) => {
      return sendOk(res, await storage.getTeams());
    }),
  );

  app.post(
    "/api/teams",
    asyncHandler(async (req, res) => {
      const teams = parseBody(z.array(teamSchema).max(128), req);
      await storage.setTeams(teams);
      return sendOk(res, { success: true });
    }),
  );

  app.post(
    "/api/teams/add",
    asyncHandler(async (req, res) => {
      const team = parseBody(teamSchema, req);
      const teams = await storage.getTeams();
      await storage.setTeams([...teams, team]);
      return sendOk(res, team, 201);
    }),
  );

  app.put(
    "/api/teams/:teamId",
    asyncHandler(async (req, res) => {
      const { teamId } = parseParams(teamParamsSchema, req);
      const team = parseBody(teamSchema, req);

      if (team.id !== teamId) {
        throw new ApiError(400, "VALIDATION_ERROR", "teamId in URL must match team.id in body");
      }

      const teams = await storage.getTeams();
      await storage.setTeams(teams.map((item) => (item.id === teamId ? team : item)));
      return sendOk(res, { success: true });
    }),
  );

  app.delete(
    "/api/teams/:teamId",
    asyncHandler(async (req, res) => {
      const { teamId } = parseParams(teamParamsSchema, req);
      const teams = await storage.getTeams();
      await storage.setTeams(teams.filter((team) => team.id !== teamId));
      return sendOk(res, { success: true });
    }),
  );

  app.get(
    "/api/matches",
    asyncHandler(async (_req, res) => {
      return sendOk(res, await storage.getMatches());
    }),
  );

  app.post(
    "/api/matches",
    asyncHandler(async (req, res) => {
      const matches = parseBody(z.array(matchSchema).max(512), req);
      await storage.setMatches(matches);
      return sendOk(res, { success: true });
    }),
  );

  app.put(
    "/api/matches/:matchId",
    asyncHandler(async (req, res) => {
      const { matchId } = parseParams(matchParamsSchema, req);
      const match = parseBody(matchSchema, req);

      if (match.id !== matchId) {
        throw new ApiError(400, "VALIDATION_ERROR", "matchId in URL must match match.id in body");
      }

      const matches = await storage.getMatches();
      await storage.setMatches(matches.map((item) => (item.id === matchId ? match : item)));
      return sendOk(res, { success: true });
    }),
  );

  app.post(
    "/api/matches/:matchId/cybershoke-link",
    asyncHandler(async (req, res) => {
      const { matchId } = parseParams(matchParamsSchema, req);
      const body = parseBody(cyberShokeLinkBodySchema, req);
      const updated = await setMatchCyberShokeLink(storage, matchId, {
        lobbyId: body.lobbyId,
        autoSync: body.autoSync ?? true,
      });
      return sendOk(res, updated);
    }),
  );

  app.post(
    "/api/ready/:matchId/:playerId",
    asyncHandler(async (req, res) => {
      const { matchId, playerId } = parseParams(readyParamsSchema, req);
      const state = await storage.setPlayerReady(matchId, playerId);
      return sendOk(res, { readyPlayers: state.readyPlayers });
    }),
  );

  app.delete(
    "/api/ready/:matchId",
    asyncHandler(async (req, res) => {
      const { matchId } = parseParams(idParamsSchema, req);
      await storage.resetPickban(matchId);
      return sendOk(res, { success: true });
    }),
  );

  app.post(
    "/api/pickban/:matchId/init",
    asyncHandler(async (req, res) => {
      const { matchId } = parseParams(idParamsSchema, req);
      const body = parseBody(initPickbanBodySchema, req);
      const state = await storage.initPickban(matchId, body.teamAId, body.teamBId);
      return sendOk(res, state);
    }),
  );

  app.post(
    "/api/pickban/:matchId/reset",
    asyncHandler(async (req, res) => {
      const { matchId } = parseParams(idParamsSchema, req);
      const state = await storage.resetPickban(matchId);
      return sendOk(res, state);
    }),
  );

  app.post(
    "/api/pickban/:matchId/ready/:playerId",
    asyncHandler(async (req, res) => {
      const { matchId, playerId } = parseParams(readyParamsSchema, req);
      const state = await storage.setPlayerReady(matchId, playerId);
      return sendOk(res, state);
    }),
  );

  app.post(
    "/api/pickban/:matchId/start",
    asyncHandler(async (req, res) => {
      const { matchId } = parseParams(idParamsSchema, req);
      const state = await storage.startPickban(matchId);
      return sendOk(res, state);
    }),
  );

  app.post(
    "/api/pickban/:matchId/action",
    asyncHandler(async (req, res) => {
      const { matchId } = parseParams(idParamsSchema, req);
      const body = parseBody(mapActionBodySchema, req);
      const state = await storage.doMapAction(matchId, body.mapName);
      return sendOk(res, state);
    }),
  );

  app.post(
    "/api/pickban/:matchId/mapresult",
    asyncHandler(async (req, res) => {
      const { matchId } = parseParams(idParamsSchema, req);
      const body = parseBody(mapResultBodySchema, req);
      const state = await storage.saveMapResult(matchId, body.mapIndex);
      return sendOk(res, state);
    }),
  );

  app.post(
    "/api/clear",
    asyncHandler(async (_req, res) => {
      await storage.clearAllData();
      return sendOk(res, { success: true });
    }),
  );

  app.get(
    "/api/health",
    asyncHandler(async (_req, res) => {
      return sendOk(res, { status: "ok", timestamp: Date.now() });
    }),
  );

  return httpServer;
}
