import { type User, type InsertUser } from "@shared/schema";
import { randomUUID } from "crypto";

// ========== ТИПЫ ==========
type Player = { id: string; name: string; isCaptain?: boolean };
type Team = { id: string; name: string; color: string; players: Player[]; captainId?: string };
type PlayerStats = { kills: number; deaths: number };
type MatchStats = Record<string, PlayerStats>;

type Match = {
  id: string;
  round: number;
  matchIndex: number;
  teamAId: string | null;
  teamBId: string | null;
  scoreA: number;
  scoreB: number;
  stats: MatchStats;
  winnerId: string | null;
  nextMatchId: string | null;
  maps?: string[];
  mapResults?: any[];
  readyPlayers?: Record<string, boolean>;
};

// ========== ПИК/БАН ==========
export type PickBanPhase =
  | "ready" | "teamA_ban1" | "teamB_ban1"
  | "teamA_pick1" | "teamB_pick1"
  | "teamA_ban2" | "teamB_ban2"
  | "decider" | "completed";

export type PickBanState = {
  matchId: string;
  teamAId: string;
  teamBId: string;
  phase: PickBanPhase;
  bannedMaps: string[];
  pickedMaps: string[];
  deciderMap: string | null;
  timeRemaining: number;
  history: string[];
  currentTurnTeamId: string | null;
  readyPlayers: Record<string, boolean>;
  timerStarted: boolean;
  currentMapIndex: number;
  completedMapIndices: number[];
};

const MAPS = [
  "de_nuke", "de_inferno", "de_dust2_wingman",
  "de_mirage_wingman", "de_anubis_wingman", "de_overpass", "de_lake"
];

const MAP_NAMES: Record<string, string> = {
  "de_nuke": "NUKE", "de_inferno": "INFERNO", "de_dust2_wingman": "DUST 2",
  "de_mirage_wingman": "MIRAGE", "de_anubis_wingman": "ANUBIS",
  "de_overpass": "OVERPASS", "de_lake": "LAKE"
};

const NEXT_PHASE: Partial<Record<PickBanPhase, PickBanPhase>> = {
  "teamA_ban1": "teamB_ban1", "teamB_ban1": "teamA_pick1",
  "teamA_pick1": "teamB_pick1", "teamB_pick1": "teamA_ban2",
  "teamA_ban2": "teamB_ban2", "teamB_ban2": "decider",
};

function randomMap(maps: string[]): string {
  return maps[Math.floor(Math.random() * maps.length)];
}

// ========== ИНТЕРФЕЙС ==========
export interface IStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  getTeams(): Promise<Team[]>;
  setTeams(teams: Team[]): Promise<Team[]>;
  getMatches(): Promise<Match[]>;
  setMatches(matches: Match[]): Promise<Match[]>;
  getAllData(): Promise<{ teams: Team[]; matches: Match[]; pickbanStates: Record<string, PickBanState> }>;
  setAllData(data: { teams: Team[]; matches: Match[] }): Promise<{ teams: Team[]; matches: Match[]; pickbanStates: Record<string, PickBanState> }>;
  clearAllData(): Promise<void>;
  getPickbanStates(): Promise<Record<string, PickBanState>>;
  initPickban(matchId: string, teamAId: string, teamBId: string): Promise<PickBanState>;
  resetPickban(matchId: string): Promise<PickBanState>;
  setPlayerReady(matchId: string, playerId: string): Promise<PickBanState>;
  startPickban(matchId: string): Promise<PickBanState>;
  doMapAction(matchId: string, mapName: string): Promise<PickBanState>;
  saveMapResult(matchId: string, mapIndex: number): Promise<PickBanState>;
}

// ========== РЕАЛИЗАЦИЯ ==========
export class MemStorage implements IStorage {
  private users: Map<string, User>;
  private teams: Team[];
  private matches: Match[];
  private pickbanStates: Record<string, PickBanState>;
  private timers: Record<string, NodeJS.Timeout>;

  constructor() {
    this.users = new Map();
    this.teams = [];
    this.matches = [];
    this.pickbanStates = {};
    this.timers = {};
  }

  // ── Users ──────────────────────────────────────────────
  async getUser(id: string) { return this.users.get(id); }
  async getUserByUsername(username: string) {
    return Array.from(this.users.values()).find(u => u.username === username);
  }
  async createUser(insertUser: InsertUser): Promise<User> {
    const id = randomUUID();
    const user: User = { ...insertUser, id };
    this.users.set(id, user);
    return user;
  }

  // ── Teams ──────────────────────────────────────────────
  async getTeams() { return this.teams; }
  async setTeams(teams: Team[]) { this.teams = teams; return this.teams; }

  // ── Matches ────────────────────────────────────────────
  async getMatches() { return this.matches; }
  async setMatches(matches: Match[]) { this.matches = matches; return this.matches; }

  // ── Data ───────────────────────────────────────────────
  async getAllData() {
    return { teams: this.teams, matches: this.matches, pickbanStates: this.pickbanStates };
  }

  async setAllData(data: { teams: Team[]; matches: Match[] }) {
    this.teams = data.teams;
    this.matches = data.matches.map(incoming => {
      const existing = this.matches.find(m => m.id === incoming.id);
      return { ...incoming, readyPlayers: incoming.readyPlayers ?? existing?.readyPlayers ?? {} };
    });
    return { teams: this.teams, matches: this.matches, pickbanStates: this.pickbanStates };
  }

  async clearAllData() {
    this.teams = [];
    this.matches = [];
    this.pickbanStates = {};
    Object.values(this.timers).forEach(t => clearInterval(t));
    this.timers = {};
  }

  // ── Pickban ────────────────────────────────────────────
  async getPickbanStates() { return this.pickbanStates; }

  async initPickban(matchId: string, teamAId: string, teamBId: string): Promise<PickBanState> {
    this._stopTimer(matchId);
    const state: PickBanState = {
      matchId, teamAId, teamBId,
      phase: "ready",
      bannedMaps: [], pickedMaps: [], deciderMap: null,
      timeRemaining: 30, history: [],
      currentTurnTeamId: teamAId,
      readyPlayers: {},
      timerStarted: false,
      currentMapIndex: 0, completedMapIndices: [],
    };
    this.pickbanStates[matchId] = state;
    return state;
  }

  async resetPickban(matchId: string): Promise<PickBanState> {
    const cur = this.pickbanStates[matchId];
    return this.initPickban(matchId, cur?.teamAId || "", cur?.teamBId || "");
  }

  async setPlayerReady(matchId: string, playerId: string): Promise<PickBanState> {
    const state = this.pickbanStates[matchId];
    if (!state) throw new Error("Pickban not found: " + matchId);
    const newState = { ...state, readyPlayers: { ...state.readyPlayers, [playerId]: true } };
    this.pickbanStates[matchId] = newState;
    return newState;
  }

  async startPickban(matchId: string): Promise<PickBanState> {
    const state = this.pickbanStates[matchId];
    if (!state) throw new Error("Pickban not found: " + matchId);
    if (state.phase !== "ready") return state;
    const newState: PickBanState = { ...state, phase: "teamA_ban1", timerStarted: true, timeRemaining: 30 };
    this.pickbanStates[matchId] = newState;
    this._startTimer(matchId);
    return newState;
  }

  async doMapAction(matchId: string, mapName: string): Promise<PickBanState> {
    const state = this.pickbanStates[matchId];
    if (!state) throw new Error("Pickban not found: " + matchId);
    if (state.phase === "completed" || state.phase === "decider" || state.phase === "ready") return state;
    if (state.bannedMaps.includes(mapName) || state.pickedMaps.includes(mapName)) return state;

    const isBan = state.phase.includes("ban");
    const isPick = state.phase.includes("pick");
    const teamName = state.phase.includes("teamA")
      ? (this.teams.find(t => t.id === state.teamAId)?.name || "Команда A")
      : (this.teams.find(t => t.id === state.teamBId)?.name || "Команда B");

    const historyEntry = JSON.stringify({
      teamName, type: isBan ? "ban" : "pick",
      action: isBan ? "забанила" : "выбрала",
      actionColor: isBan ? "text-red-500 font-bold" : "text-green-500 font-bold",
      mapName: MAP_NAMES[mapName] || mapName,
    });

    const newPhase = NEXT_PHASE[state.phase] ?? state.phase;
    const newTurnTeamId = newPhase.includes("teamB") ? state.teamBId : state.teamAId;

    const newState: PickBanState = {
      ...state,
      bannedMaps: isBan ? [...state.bannedMaps, mapName] : state.bannedMaps,
      pickedMaps: isPick ? [...state.pickedMaps, mapName] : state.pickedMaps,
      history: [...state.history, historyEntry],
      timeRemaining: 30,
      phase: newPhase,
      currentTurnTeamId: newTurnTeamId,
    };
    this.pickbanStates[matchId] = newState;

    if (newPhase === "decider") {
      setTimeout(() => this._resolveDecider(matchId), 500);
    }

    return newState;
  }

  async saveMapResult(matchId: string, mapIndex: number): Promise<PickBanState> {
    const state = this.pickbanStates[matchId];
    if (!state) throw new Error("Pickban not found: " + matchId);
    const newCompleted = state.completedMapIndices.includes(mapIndex)
      ? state.completedMapIndices : [...state.completedMapIndices, mapIndex];
    const totalMaps = [...state.pickedMaps, ...(state.deciderMap ? [state.deciderMap] : [])].length;
    const newState = { ...state, completedMapIndices: newCompleted, currentMapIndex: Math.min(mapIndex + 1, totalMaps - 1) };
    this.pickbanStates[matchId] = newState;
    return newState;
  }

  // ── Приватные ──────────────────────────────────────────
  private _resolveDecider(matchId: string) {
    const state = this.pickbanStates[matchId];
    if (!state || state.phase !== "decider") return;
    const available = MAPS.filter(m => !state.bannedMaps.includes(m) && !state.pickedMaps.includes(m));
    if (available.length === 0) return;
    const decider = available.length === 1 ? available[0] : randomMap(available);
    const historyEntry = JSON.stringify({
      type: "decider", teamName: "", action: "", actionColor: "",
      mapName: MAP_NAMES[decider] || decider,
      message: `❗ Decider: ${MAP_NAMES[decider] || decider}`,
    });
    this.pickbanStates[matchId] = { ...state, deciderMap: decider, phase: "completed", history: [...state.history, historyEntry] };
    this._stopTimer(matchId);
  }

  private _startTimer(matchId: string) {
    this._stopTimer(matchId);
    this.timers[matchId] = setInterval(() => {
      const state = this.pickbanStates[matchId];
      if (!state || state.phase === "ready" || state.phase === "completed" || state.phase === "decider") {
        this._stopTimer(matchId); return;
      }
      if (state.timeRemaining <= 1) {
        const available = MAPS.filter(m => !state.bannedMaps.includes(m) && !state.pickedMaps.includes(m));
        if (available.length > 0) this.doMapAction(matchId, randomMap(available));
      } else {
        this.pickbanStates[matchId] = { ...state, timeRemaining: state.timeRemaining - 1 };
      }
    }, 1000);
  }

  private _stopTimer(matchId: string) {
    if (this.timers[matchId]) { clearInterval(this.timers[matchId]); delete this.timers[matchId]; }
  }
}

export const storage = new MemStorage();
