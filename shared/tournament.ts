import { z } from "zod";

export const idSchema = z.string().trim().min(1).max(120);

export const playerSchema = z.object({
  id: idSchema,
  name: z.string().max(64),
  isCaptain: z.boolean().optional(),
});

export const teamSchema = z.object({
  id: idSchema,
  name: z.string().trim().min(1).max(64),
  color: z.string().trim().min(1).max(32),
  players: z.array(playerSchema).max(16),
  captainId: idSchema.optional(),
  createdBy: z.string().trim().max(64).optional(),
});

export const playerStatsSchema = z.object({
  kills: z.coerce.number().int().min(0).max(500),
  deaths: z.coerce.number().int().min(0).max(500),
  assists: z.coerce.number().int().min(0).max(500).optional(),
});

export const matchStatsSchema = z.record(z.string(), playerStatsSchema);

export const mapResultSchema = z.object({
  map: z.string().trim().min(1).max(64),
  scoreA: z.coerce.number().int().min(0).max(30),
  scoreB: z.coerce.number().int().min(0).max(30),
  stats: matchStatsSchema,
});

export const tournamentFormatSchema = z.enum(["single_elimination", "swiss"]);
export const tournamentPhaseSchema = z.enum(["registration", "swiss", "playoff", "completed"]);

export const tournamentMetaSchema = z.object({
  format: tournamentFormatSchema.default("swiss"),
  phase: tournamentPhaseSchema.default("registration"),
  swissRoundsTotal: z.coerce.number().int().min(1).max(9).default(5),
  currentSwissRound: z.coerce.number().int().min(0).max(9).default(0),
  playoffSize: z.coerce.number().int().min(2).max(32).default(8),
  allowRematch: z.boolean().default(false),
});

export const matchSchema = z.object({
  id: idSchema,
  round: z.coerce.number().int().min(1).max(16),
  matchIndex: z.coerce.number().int().min(0).max(1024),
  stage: z.enum(["swiss", "playoff"]).optional(),
  swissRound: z.coerce.number().int().min(1).max(16).optional(),
  tableNo: z.coerce.number().int().min(1).max(512).optional(),
  isBye: z.boolean().optional(),
  byeTeamId: idSchema.nullable().optional(),
  teamAId: idSchema.nullable(),
  teamBId: idSchema.nullable(),
  scoreA: z.coerce.number().int().min(0).max(9),
  scoreB: z.coerce.number().int().min(0).max(9),
  stats: matchStatsSchema,
  winnerId: idSchema.nullable(),
  nextMatchId: idSchema.nullable(),
  maps: z.array(z.string().trim().min(1).max(64)).max(7).optional(),
  mapResults: z.array(mapResultSchema).max(7).optional(),
  readyPlayers: z.record(z.string(), z.boolean()).optional(),
  externalProvider: z.enum(["cybershoke"]).optional(),
  externalLobbyId: z.coerce.number().int().positive().nullable().optional(),
  externalAutoSync: z.boolean().optional(),
  externalLastSyncAt: z.string().optional(),
});

export const pickBanPhaseSchema = z.enum([
  "ready",
  "teamA_ban1",
  "teamB_ban1",
  "teamA_pick1",
  "teamB_pick1",
  "teamA_pick3",
  "teamB_pick4",
  "teamA_ban2",
  "teamB_ban2",
  "decider",
  "completed",
]);

export const pickBanStateSchema = z.object({
  matchId: idSchema,
  teamAId: idSchema,
  teamBId: idSchema,
  phase: pickBanPhaseSchema,
  bannedMaps: z.array(z.string().trim().min(1).max(64)).max(7),
  pickedMaps: z.array(z.string().trim().min(1).max(64)).max(7),
  deciderMap: z.string().trim().min(1).max(64).nullable(),
  timeRemaining: z.coerce.number().int().min(0).max(120),
  history: z.array(z.string()).max(100),
  currentTurnTeamId: z.string().trim().min(1).max(120).nullable(),
  readyPlayers: z.record(z.string(), z.boolean()),
  timerStarted: z.boolean(),
  currentMapIndex: z.coerce.number().int().min(0).max(6),
  completedMapIndices: z.array(z.coerce.number().int().min(0).max(6)).max(7),
});

export const pickBanStatesSchema = z.record(z.string(), pickBanStateSchema);

export const tournamentStateSchema = z.object({
  teams: z.array(teamSchema).max(128),
  matches: z.array(matchSchema).max(512),
  pickbanStates: pickBanStatesSchema,
  tournamentMeta: tournamentMetaSchema.default({}),
});

export const setAllDataSchema = z.object({
  teams: z.array(teamSchema).max(128),
  matches: z.array(matchSchema).max(512),
  tournamentMeta: tournamentMetaSchema.optional(),
});

export const initPickbanBodySchema = z.object({
  teamAId: idSchema,
  teamBId: idSchema,
});

export const mapActionBodySchema = z.object({
  mapName: z.string().trim().min(1).max(64),
});

export const mapResultBodySchema = z.object({
  mapIndex: z.coerce.number().int().min(0).max(6),
});

export type Player = z.infer<typeof playerSchema>;
export type Team = z.infer<typeof teamSchema>;
export type Match = z.infer<typeof matchSchema>;
export type MatchStats = z.infer<typeof matchStatsSchema>;
export type PickBanState = z.infer<typeof pickBanStateSchema>;
export type TournamentState = z.infer<typeof tournamentStateSchema>;
export type TournamentMeta = z.infer<typeof tournamentMetaSchema>;
