import { randomUUID } from "crypto";
import { mkdir, readdir, unlink, writeFile } from "fs/promises";
import path from "path";
import type { Pool } from "pg";
import pg from "pg";
import { type InsertUser, type User } from "@shared/schema";
import {
  type Match,
  type PickBanState,
  type Team,
  type TournamentMeta,
  matchSchema,
  pickBanStateSchema,
  pickBanStatesSchema,
  setAllDataSchema,
  teamSchema,
  tournamentMetaSchema,
  tournamentStateSchema,
} from "@shared/tournament";
import { ApiError } from "./errors";
import { runMigrations } from "./migrations";

const { Pool: PgPool } = pg;

export type PickBanPhase = PickBanState["phase"];

type TournamentState = {
  teams: Team[];
  matches: Match[];
  pickbanStates: Record<string, PickBanState>;
  tournamentMeta: TournamentMeta;
};

export type BackupRecord = {
  id: number;
  reason: string;
  createdAt: string;
};

export type AuditLogRecord = {
  id: number;
  action: string;
  reason: string;
  details?: unknown;
  createdAt: string;
};

export type StorageEvent = {
  type: "state_changed" | "backup_created" | "backup_restored" | "audit_created";
  reason?: string;
  action?: string;
  at: string;
  details?: unknown;
};

export type StorageObserver = (event: StorageEvent) => void;

type BackupSnapshot = BackupRecord & {
  payload: TournamentState;
};

const MAPS = [
  "de_nuke",
  "de_inferno",
  "de_dust2_wingman",
  "de_mirage_wingman",
  "de_anubis_wingman",
  "de_overpass",
  "de_lake",
];

const MAP_NAMES: Record<string, string> = {
  de_nuke: "NUKE",
  de_inferno: "INFERNO",
  de_dust2_wingman: "DUST 2",
  de_mirage_wingman: "MIRAGE",
  de_anubis_wingman: "ANUBIS",
  de_overpass: "OVERPASS",
  de_lake: "LAKE",
};

const NEXT_PHASE_REGULAR: Partial<Record<PickBanPhase, PickBanPhase>> = {
  teamA_ban1: "teamB_ban1",
  teamB_ban1: "teamA_pick1",
  teamA_pick1: "teamB_pick1",
  teamB_pick1: "teamA_ban2",
  teamA_ban2: "teamB_ban2",
  teamB_ban2: "decider",
};

const NEXT_PHASE_FINAL: Partial<Record<PickBanPhase, PickBanPhase>> = {
  teamA_pick1: "teamB_pick1",
  teamB_pick1: "teamA_ban1",
  teamA_ban1: "teamB_ban1",
  teamB_ban1: "teamA_pick3",
  teamA_pick3: "teamB_pick4",
  teamB_pick4: "decider",
};

function randomMap(maps: string[]): string {
  return maps[Math.floor(Math.random() * maps.length)];
}

function normalizeState(state?: Partial<TournamentState>): TournamentState {
  const parsed = tournamentStateSchema.safeParse({
    teams: state?.teams ?? [],
    matches: state?.matches ?? [],
    pickbanStates: state?.pickbanStates ?? {},
    tournamentMeta: state?.tournamentMeta ?? {},
  });

  if (!parsed.success) {
    throw new ApiError(500, "STATE_CORRUPTED", "Stored tournament state is invalid", {
      issues: parsed.error.issues,
    });
  }

  return parsed.data;
}

function cloneState<T>(input: T): T {
  return JSON.parse(JSON.stringify(input)) as T;
}

export interface IStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  getTeams(): Promise<Team[]>;
  setTeams(teams: Team[]): Promise<Team[]>;
  getMatches(): Promise<Match[]>;
  setMatches(matches: Match[]): Promise<Match[]>;
  getTournamentMeta(): Promise<TournamentMeta>;
  setTournamentMeta(meta: TournamentMeta): Promise<TournamentMeta>;
  getAllData(): Promise<TournamentState>;
  setAllData(data: { teams: Team[]; matches: Match[]; tournamentMeta?: TournamentMeta }): Promise<TournamentState>;
  clearAllData(): Promise<void>;
  getPickbanStates(): Promise<Record<string, PickBanState>>;
  initPickban(matchId: string, teamAId: string, teamBId: string): Promise<PickBanState>;
  resetPickban(matchId: string): Promise<PickBanState>;
  setPlayerReady(matchId: string, playerId: string): Promise<PickBanState>;
  startPickban(matchId: string): Promise<PickBanState>;
  doMapAction(matchId: string, mapName: string): Promise<PickBanState>;
  saveMapResult(matchId: string, mapIndex: number): Promise<PickBanState>;
  createBackup(reason: string): Promise<void>;
  listBackups(limit?: number): Promise<BackupRecord[]>;
  restoreBackup(backupId: number): Promise<TournamentState>;
  listAuditLogs(limit?: number): Promise<AuditLogRecord[]>;
}

class BaseStorage implements IStorage {
  protected users: Map<string, User>;
  protected teams: Team[];
  protected matches: Match[];
  protected pickbanStates: Record<string, PickBanState>;
  protected tournamentMeta: TournamentMeta;
  protected timers: Record<string, NodeJS.Timeout>;
  protected observer?: StorageObserver;
  protected backupKeepCount: number;
  protected backupSnapshots: BackupSnapshot[];
  protected auditLogs: AuditLogRecord[];
  protected nextBackupId: number;
  protected nextAuditId: number;

  constructor(initialState?: Partial<TournamentState>, observer?: StorageObserver) {
    const normalized = normalizeState(initialState);
    this.users = new Map();
    this.teams = normalized.teams;
    this.matches = normalized.matches;
    this.pickbanStates = normalized.pickbanStates;
    this.tournamentMeta = normalized.tournamentMeta;
    this.timers = {};
    this.observer = observer;

    this.backupKeepCount = Math.max(5, Number(process.env.AUTO_BACKUP_KEEP ?? 200));
    this.backupSnapshots = [];
    this.auditLogs = [];
    this.nextBackupId = 1;
    this.nextAuditId = 1;
  }

  protected notify(event: StorageEvent) {
    this.observer?.(event);
  }

  protected shouldBroadcast(reason: string) {
    return reason !== "pickban-timer-tick";
  }

  protected shouldAudit(reason: string) {
    return reason !== "pickban-timer-tick";
  }

  protected async appendAudit(action: string, reason: string, details?: unknown): Promise<void> {
    const entry: AuditLogRecord = {
      id: this.nextAuditId++,
      action,
      reason,
      details,
      createdAt: new Date().toISOString(),
    };

    this.auditLogs.unshift(entry);
    if (this.auditLogs.length > this.backupKeepCount * 4) {
      this.auditLogs = this.auditLogs.slice(0, this.backupKeepCount * 4);
    }

    this.notify({
      type: "audit_created",
      action,
      reason,
      at: entry.createdAt,
      details,
    });
  }

  protected stopAllTimers() {
    Object.values(this.timers).forEach((timer) => clearInterval(timer));
    this.timers = {};
  }

  protected isFinalPickbanMatch(matchId: string): boolean {
    const match = this.matches.find((item) => item.id === matchId);
    if (!match) return false;
    return match.round === 3 && match.stage !== "swiss";
  }

  protected applyState(state: TournamentState) {
    const normalized = normalizeState(state);
    this.stopAllTimers();
    this.teams = normalized.teams;
    this.matches = normalized.matches;
    this.pickbanStates = normalized.pickbanStates;
    this.tournamentMeta = normalized.tournamentMeta;
  }

  protected async afterMutation(reason: string): Promise<void> {
    if (this.shouldAudit(reason)) {
      await this.appendAudit("state_change", reason);
    }

    if (this.shouldBroadcast(reason)) {
      this.notify({
        type: "state_changed",
        reason,
        at: new Date().toISOString(),
      });
    }
  }

  async createBackup(reason: string): Promise<void> {
    const snapshot: BackupSnapshot = {
      id: this.nextBackupId++,
      reason,
      createdAt: new Date().toISOString(),
      payload: cloneState(await this.getAllData()),
    };

    this.backupSnapshots.unshift(snapshot);
    if (this.backupSnapshots.length > this.backupKeepCount) {
      this.backupSnapshots = this.backupSnapshots.slice(0, this.backupKeepCount);
    }

    await this.appendAudit("backup_created", reason, { backupId: snapshot.id });
    this.notify({
      type: "backup_created",
      reason,
      at: snapshot.createdAt,
      details: { backupId: snapshot.id },
    });
  }

  async listBackups(limit = 30): Promise<BackupRecord[]> {
    return this.backupSnapshots.slice(0, limit).map(({ id, reason, createdAt }) => ({ id, reason, createdAt }));
  }

  async restoreBackup(backupId: number): Promise<TournamentState> {
    const snapshot = this.backupSnapshots.find((item) => item.id === backupId);
    if (!snapshot) {
      throw new ApiError(404, "NOT_FOUND", `Backup '${backupId}' not found`);
    }

    this.applyState(snapshot.payload);
    await this.appendAudit("backup_restored", "restore-backup", {
      backupId,
      sourceReason: snapshot.reason,
    });

    this.notify({
      type: "backup_restored",
      reason: `backup:${backupId}`,
      at: new Date().toISOString(),
      details: { backupId },
    });

    await this.afterMutation("restore-backup");
    return this.getAllData();
  }

  async listAuditLogs(limit = 120): Promise<AuditLogRecord[]> {
    return this.auditLogs.slice(0, limit);
  }

  async getUser(id: string) {
    return this.users.get(id);
  }

  async getUserByUsername(username: string) {
    return Array.from(this.users.values()).find((user) => user.username === username);
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const id = randomUUID();
    const user: User = { ...insertUser, id };
    this.users.set(id, user);
    return user;
  }

  async getTeams() {
    return this.teams;
  }

  async setTeams(teams: Team[]) {
    const parsed = teamSchema.array().parse(teams);
    this.teams = parsed;
    await this.afterMutation("set-teams");
    return this.teams;
  }

  async getMatches() {
    return this.matches;
  }

  async setMatches(matches: Match[]) {
    const parsed = matchSchema.array().parse(matches);
    this.matches = parsed;
    await this.afterMutation("set-matches");
    return this.matches;
  }

  async getTournamentMeta() {
    return this.tournamentMeta;
  }

  async setTournamentMeta(meta: TournamentMeta) {
    const parsed = tournamentMetaSchema.parse(meta);
    this.tournamentMeta = parsed;
    await this.afterMutation("set-tournament-meta");
    return this.tournamentMeta;
  }

  async getAllData(): Promise<TournamentState> {
    return {
      teams: this.teams,
      matches: this.matches,
      pickbanStates: this.pickbanStates,
      tournamentMeta: this.tournamentMeta,
    };
  }

  async setAllData(data: { teams: Team[]; matches: Match[]; tournamentMeta?: TournamentMeta }) {
    const parsed = setAllDataSchema.parse(data);

    this.teams = parsed.teams;
    this.tournamentMeta = tournamentMetaSchema.parse(parsed.tournamentMeta ?? this.tournamentMeta);
    this.matches = parsed.matches.map((incoming) => {
      const existing = this.matches.find((match) => match.id === incoming.id);
      return {
        ...incoming,
        readyPlayers: incoming.readyPlayers ?? existing?.readyPlayers ?? {},
      };
    });

    await this.afterMutation("set-all-data");
    return {
      teams: this.teams,
      matches: this.matches,
      pickbanStates: this.pickbanStates,
      tournamentMeta: this.tournamentMeta,
    };
  }

  async clearAllData() {
    await this.createBackup("before-clear");
    this.teams = [];
    this.matches = [];
    this.pickbanStates = {};
    this.tournamentMeta = tournamentMetaSchema.parse({});
    this.stopAllTimers();
    await this.afterMutation("clear-all-data");
  }

  async getPickbanStates() {
    return this.pickbanStates;
  }

  async initPickban(matchId: string, teamAId: string, teamBId: string): Promise<PickBanState> {
    if (!matchId || !teamAId || !teamBId) {
      throw new ApiError(400, "VALIDATION_ERROR", "matchId, teamAId and teamBId are required");
    }

    this.stopTimer(matchId);

    const state = pickBanStateSchema.parse({
      matchId,
      teamAId,
      teamBId,
      phase: "ready",
      bannedMaps: [],
      pickedMaps: [],
      deciderMap: null,
      timeRemaining: 30,
      history: [],
      currentTurnTeamId: teamAId,
      readyPlayers: {},
      timerStarted: false,
      currentMapIndex: 0,
      completedMapIndices: [],
    });

    this.pickbanStates[matchId] = state;
    await this.afterMutation("pickban-init");
    return state;
  }

  async resetPickban(matchId: string): Promise<PickBanState> {
    const current = this.pickbanStates[matchId];
    if (!current) {
      throw new ApiError(404, "NOT_FOUND", `Pick/ban state for match '${matchId}' not found`);
    }
    return this.initPickban(matchId, current.teamAId, current.teamBId);
  }

  async setPlayerReady(matchId: string, playerId: string): Promise<PickBanState> {
    const state = this.pickbanStates[matchId];
    if (!state) {
      throw new ApiError(404, "NOT_FOUND", `Pick/ban state for match '${matchId}' not found`);
    }

    const newState = pickBanStateSchema.parse({
      ...state,
      readyPlayers: {
        ...state.readyPlayers,
        [playerId]: true,
      },
    });

    this.pickbanStates[matchId] = newState;
    await this.afterMutation("pickban-ready");
    return newState;
  }

  async startPickban(matchId: string): Promise<PickBanState> {
    const state = this.pickbanStates[matchId];
    if (!state) {
      throw new ApiError(404, "NOT_FOUND", `Pick/ban state for match '${matchId}' not found`);
    }

    if (state.phase !== "ready") return state;

    const startPhase: PickBanPhase = this.isFinalPickbanMatch(matchId) ? "teamA_pick1" : "teamA_ban1";
    const newState = pickBanStateSchema.parse({
      ...state,
      phase: startPhase,
      timerStarted: true,
      timeRemaining: 30,
    });

    this.pickbanStates[matchId] = newState;
    this.startTimer(matchId);
    await this.afterMutation("pickban-start");
    return newState;
  }

  async doMapAction(matchId: string, mapName: string): Promise<PickBanState> {
    const state = this.pickbanStates[matchId];
    if (!state) {
      throw new ApiError(404, "NOT_FOUND", `Pick/ban state for match '${matchId}' not found`);
    }

    if (!MAPS.includes(mapName)) {
      throw new ApiError(400, "VALIDATION_ERROR", `Unknown map '${mapName}'`);
    }

    if (state.phase === "completed" || state.phase === "decider" || state.phase === "ready") {
      return state;
    }

    if (state.bannedMaps.includes(mapName) || state.pickedMaps.includes(mapName)) {
      return state;
    }

    const isBan = state.phase.includes("ban");
    const isPick = state.phase.includes("pick");
    const isTeamA = state.phase.includes("teamA");
    const teamName = isTeamA
      ? this.teams.find((team) => team.id === state.teamAId)?.name || "Team A"
      : this.teams.find((team) => team.id === state.teamBId)?.name || "Team B";

    const historyEntry = JSON.stringify({
      teamName,
      type: isBan ? "ban" : "pick",
      action: isBan ? "banned" : "picked",
      actionColor: isBan ? "text-red-500 font-bold" : "text-green-500 font-bold",
      mapName: MAP_NAMES[mapName] ?? mapName,
    });

    const nextPhaseMap = this.isFinalPickbanMatch(matchId) ? NEXT_PHASE_FINAL : NEXT_PHASE_REGULAR;
    const newPhase = nextPhaseMap[state.phase] ?? NEXT_PHASE_FINAL[state.phase] ?? NEXT_PHASE_REGULAR[state.phase] ?? state.phase;
    const newTurnTeamId = newPhase.includes("teamB") ? state.teamBId : state.teamAId;

    const newState = pickBanStateSchema.parse({
      ...state,
      bannedMaps: isBan ? [...state.bannedMaps, mapName] : state.bannedMaps,
      pickedMaps: isPick ? [...state.pickedMaps, mapName] : state.pickedMaps,
      history: [...state.history, historyEntry],
      timeRemaining: 30,
      phase: newPhase,
      currentTurnTeamId: newTurnTeamId,
    });

    this.pickbanStates[matchId] = newState;
    await this.afterMutation("pickban-map-action");

    if (newPhase === "decider") {
      setTimeout(() => {
        void this.resolveDecider(matchId);
      }, 500);
    }

    return newState;
  }

  async saveMapResult(matchId: string, mapIndex: number): Promise<PickBanState> {
    const state = this.pickbanStates[matchId];
    if (!state) {
      throw new ApiError(404, "NOT_FOUND", `Pick/ban state for match '${matchId}' not found`);
    }

    const orderedMaps = [...state.pickedMaps, ...(state.deciderMap ? [state.deciderMap] : [])];
    if (mapIndex < 0 || mapIndex >= Math.max(orderedMaps.length, 1)) {
      throw new ApiError(400, "VALIDATION_ERROR", "mapIndex is out of range");
    }

    const completed = state.completedMapIndices.includes(mapIndex)
      ? state.completedMapIndices
      : [...state.completedMapIndices, mapIndex];

    const totalMaps = orderedMaps.length;
    const nextMapIndex = totalMaps > 0 ? Math.min(mapIndex + 1, totalMaps - 1) : 0;

    const newState = pickBanStateSchema.parse({
      ...state,
      completedMapIndices: completed,
      currentMapIndex: nextMapIndex,
    });

    this.pickbanStates[matchId] = newState;
    await this.afterMutation("pickban-map-result");
    return newState;
  }

  protected async resolveDecider(matchId: string) {
    const state = this.pickbanStates[matchId];
    if (!state || state.phase !== "decider") return;

    const available = MAPS.filter(
      (map) => !state.bannedMaps.includes(map) && !state.pickedMaps.includes(map),
    );

    if (available.length === 0) return;

    const decider = available.length === 1 ? available[0] : randomMap(available);
    const historyEntry = JSON.stringify({
      type: "decider",
      teamName: "",
      action: "",
      actionColor: "",
      mapName: MAP_NAMES[decider] || decider,
      message: `Decider: ${MAP_NAMES[decider] || decider}`,
    });

    this.pickbanStates[matchId] = pickBanStateSchema.parse({
      ...state,
      deciderMap: decider,
      phase: "completed",
      history: [...state.history, historyEntry],
    });

    this.stopTimer(matchId);
    await this.afterMutation("pickban-decider");
  }

  protected startTimer(matchId: string) {
    this.stopTimer(matchId);

    this.timers[matchId] = setInterval(() => {
      const state = this.pickbanStates[matchId];
      if (!state || state.phase === "ready" || state.phase === "completed" || state.phase === "decider") {
        this.stopTimer(matchId);
        return;
      }

      if (state.timeRemaining <= 1) {
        const available = MAPS.filter(
          (map) => !state.bannedMaps.includes(map) && !state.pickedMaps.includes(map),
        );
        if (available.length > 0) {
          void this.doMapAction(matchId, randomMap(available));
        }
      } else {
        this.pickbanStates[matchId] = {
          ...state,
          timeRemaining: state.timeRemaining - 1,
        };
        void this.afterMutation("pickban-timer-tick");
      }
    }, 1000);
  }

  protected stopTimer(matchId: string) {
    const timer = this.timers[matchId];
    if (timer) {
      clearInterval(timer);
      delete this.timers[matchId];
    }
  }
}

export class MemStorage extends BaseStorage {
  constructor(initialState?: Partial<TournamentState>, observer?: StorageObserver) {
    super(initialState, observer);
  }
}

class PostgresStorage extends BaseStorage {
  private pool: Pool;
  private persistChain: Promise<void> = Promise.resolve();
  private backupTimer?: NodeJS.Timeout;
  private backupIntervalMs: number;
  private backupKeepCountDb: number;
  private backupDir: string;

  constructor(pool: Pool, state: TournamentState, observer?: StorageObserver) {
    super(state, observer);
    this.pool = pool;
    this.backupIntervalMs = Math.max(1, Number(process.env.AUTO_BACKUP_INTERVAL_MINUTES ?? 10)) * 60_000;
    this.backupKeepCountDb = Math.max(5, Number(process.env.AUTO_BACKUP_KEEP ?? 200));
    this.backupDir = path.resolve(process.cwd(), process.env.AUTO_BACKUP_DIR ?? "backups");

    this.backupTimer = setInterval(() => {
      void this.createBackup("auto-interval");
    }, this.backupIntervalMs);
    this.backupTimer.unref?.();
  }

  protected override async afterMutation(reason: string): Promise<void> {
    this.persistChain = this.persistChain
      .then(() => this.persistNow(reason))
      .catch((error) => {
        console.error("[storage] persist error", error);
        throw error;
      });

    await this.persistChain;

    if (this.shouldAudit(reason)) {
      await this.appendAudit("state_change", reason);
    }

    if (this.shouldBroadcast(reason)) {
      this.notify({
        type: "state_changed",
        reason,
        at: new Date().toISOString(),
      });
    }
  }

  protected override async appendAudit(action: string, reason: string, details?: unknown): Promise<void> {
    const result = await this.pool.query<{ id: unknown; created_at: Date | string }>(
      `
        INSERT INTO audit_logs (action, reason, details)
        VALUES ($1, $2, $3::jsonb)
        RETURNING id, created_at
      `,
      [action, reason, JSON.stringify(details ?? null)],
    );

    const row = result.rows[0];
    const createdAt = new Date(row.created_at).toISOString();

    this.notify({
      type: "audit_created",
      action,
      reason,
      at: createdAt,
      details,
    });
  }

  override async createBackup(reason: string): Promise<void> {
    const payload = await this.getAllData();

    const result = await this.pool.query<{ id: unknown; created_at: Date | string }>(
      `
        INSERT INTO app_state_backups (reason, payload)
        VALUES ($1, $2::jsonb)
        RETURNING id, created_at
      `,
      [reason, JSON.stringify(payload)],
    );

    await this.pool.query(
      `
        DELETE FROM app_state_backups
        WHERE id IN (
          SELECT id
          FROM app_state_backups
          ORDER BY created_at DESC
          OFFSET $1
        )
      `,
      [this.backupKeepCountDb],
    );

    await this.writeBackupFile(reason, payload);
    await this.appendAudit("backup_created", reason, { backupId: Number(result.rows[0]?.id) || 0 });

    this.notify({
      type: "backup_created",
      reason,
      at: new Date(result.rows[0]?.created_at ?? new Date()).toISOString(),
      details: { backupId: Number(result.rows[0]?.id) || 0 },
    });
  }

  override async listBackups(limit = 30): Promise<BackupRecord[]> {
    const rows = await this.pool.query<{ id: unknown; reason: string; created_at: Date | string }>(
      `
        SELECT id, reason, created_at
        FROM app_state_backups
        ORDER BY created_at DESC
        LIMIT $1
      `,
      [limit],
    );

    return rows.rows.map((row) => ({
      id: Number(row.id),
      reason: row.reason,
      createdAt: new Date(row.created_at).toISOString(),
    }));
  }

  override async restoreBackup(backupId: number): Promise<TournamentState> {
    const result = await this.pool.query<{ payload: unknown; reason: string }>(
      `
        SELECT payload, reason
        FROM app_state_backups
        WHERE id = $1
        LIMIT 1
      `,
      [backupId],
    );

    const row = result.rows[0];
    if (!row) {
      throw new ApiError(404, "NOT_FOUND", `Backup '${backupId}' not found`);
    }

    const state = normalizeState(row.payload as Partial<TournamentState>);
    this.applyState(state);

    await this.persistNow("restore-backup");
    await this.appendAudit("backup_restored", "restore-backup", {
      backupId,
      sourceReason: row.reason,
    });

    this.notify({
      type: "backup_restored",
      reason: `backup:${backupId}`,
      at: new Date().toISOString(),
      details: { backupId },
    });

    await this.afterMutation("restore-backup");
    return this.getAllData();
  }

  override async listAuditLogs(limit = 120): Promise<AuditLogRecord[]> {
    const rows = await this.pool.query<{
      id: unknown;
      action: string;
      reason: string;
      details: unknown;
      created_at: Date | string;
    }>(
      `
        SELECT id, action, reason, details, created_at
        FROM audit_logs
        ORDER BY created_at DESC
        LIMIT $1
      `,
      [limit],
    );

    return rows.rows.map((row) => ({
      id: Number(row.id),
      action: row.action,
      reason: row.reason,
      details: row.details,
      createdAt: new Date(row.created_at).toISOString(),
    }));
  }

  private async persistNow(reason: string) {
    const state = await this.getAllData();

    await this.pool.query(
      `
        INSERT INTO app_state (id, teams, matches, pickban_states, tournament_meta, updated_at)
        VALUES (1, $1::jsonb, $2::jsonb, $3::jsonb, $4::jsonb, now())
        ON CONFLICT (id) DO UPDATE
        SET
          teams = EXCLUDED.teams,
          matches = EXCLUDED.matches,
          pickban_states = EXCLUDED.pickban_states,
          tournament_meta = EXCLUDED.tournament_meta,
          updated_at = EXCLUDED.updated_at
      `,
      [
        JSON.stringify(state.teams),
        JSON.stringify(state.matches),
        JSON.stringify(state.pickbanStates),
        JSON.stringify(state.tournamentMeta),
      ],
    );

    if (process.env.DEBUG_PERSIST === "1") {
      console.log(`[storage] persisted state (${reason})`);
    }
  }

  private async writeBackupFile(reason: string, payload: TournamentState) {
    await mkdir(this.backupDir, { recursive: true });

    const safeReason = reason.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 48);
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const filePath = path.join(this.backupDir, `${timestamp}_${safeReason}.json`);

    await writeFile(filePath, JSON.stringify(payload, null, 2), "utf8");

    const files = (await readdir(this.backupDir)).filter((name) => name.endsWith(".json")).sort();

    const extraCount = files.length - this.backupKeepCountDb;
    if (extraCount <= 0) return;

    const toDelete = files.slice(0, extraCount);
    await Promise.all(toDelete.map((name) => unlink(path.join(this.backupDir, name)).catch(() => undefined)));
  }
}

async function loadDbState(pool: Pool): Promise<TournamentState> {
  const result = await pool.query<{
    teams: unknown;
    matches: unknown;
    pickban_states: unknown;
    tournament_meta: unknown;
  }>(
    `
      SELECT teams, matches, pickban_states, tournament_meta
      FROM app_state
      WHERE id = 1
      LIMIT 1
    `,
  );

  if (result.rowCount && result.rows[0]) {
    const row = result.rows[0];
    return normalizeState({
      teams: row.teams as Team[],
      matches: row.matches as Match[],
      pickbanStates: pickBanStatesSchema.parse(row.pickban_states),
      tournamentMeta: tournamentMetaSchema.parse(row.tournament_meta ?? {}),
    });
  }

  const emptyState = normalizeState();
  await pool.query(
    `
      INSERT INTO app_state (id, teams, matches, pickban_states, tournament_meta)
      VALUES (1, '[]'::jsonb, '[]'::jsonb, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (id) DO NOTHING
    `,
  );

  return emptyState;
}

export async function createStorage(observer?: StorageObserver): Promise<IStorage> {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    console.warn("[storage] DATABASE_URL is not set. Falling back to in-memory mode.");
    return new MemStorage(undefined, observer);
  }

  const pool = new PgPool({ connectionString: databaseUrl });
  await runMigrations(pool);
  const initialState = await loadDbState(pool);
  const storage = new PostgresStorage(pool, initialState, observer);
  await storage.createBackup("startup");
  return storage;
}
