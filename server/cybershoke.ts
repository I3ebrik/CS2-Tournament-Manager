import type { Match, Team } from "@shared/tournament";
import { ApiError } from "./errors";
import type { IStorage } from "./storage";

const DEFAULT_API_BASE = "https://api.cybershoke.net";
const DEFAULT_REFERER = "https://cybershoke.net/ru/matches/completed";
const DEFAULT_TIMEOUT_MS = 15_000;

type PlainObject = Record<string, unknown>;

export type CyberShokeSyncCompletedOptions = {
  cookie?: string;
  onlyFriends?: boolean;
  onlyMyMatches?: boolean;
  overwriteFinished?: boolean;
  dryRun?: boolean;
  onlyUnlinked?: boolean;
  pages?: number;
};

export type CyberShokeSyncCompletedResult = {
  fetchedLobbies: number;
  completedCandidates: number;
  syncedMatches: number;
  updatedMatchIds: string[];
  unmatchedExternal: number;
  skippedExternal: number;
  usedFilterVariants: number;
};

export type CyberShokeLinkedSyncOptions = {
  cookie?: string;
  overwriteFinished?: boolean;
  dryRun?: boolean;
  matchIds?: string[];
};

export type CyberShokeLinkedSyncResult = {
  scannedMatches: number;
  linkedMatches: number;
  syncedMatches: number;
  updatedMatchIds: string[];
  skippedFinished: number;
  skippedUnresolved: number;
  failed: number;
  failures: Array<{ matchId: string; lobbyId: number; reason: string }>;
  dryRun: boolean;
};

export type CyberShokeStatus = {
  configured: boolean;
  autoSyncEnabled: boolean;
  autoDiscoverEnabled: boolean;
  intervalMs: number;
  linkedMatches: number;
  activeLinkedMatches: number;
};

type LobbyTeamSlot = {
  slot: number;
  name: string | null;
  score: number | null;
};

type MatchLobbyUpdate = {
  canApply: boolean;
  reason?: string;
  scoreA: number;
  scoreB: number;
  winnerId: string | null;
  stats: Match["stats"];
};

type ExternalPlayerStat = {
  name: string;
  kills: number;
  deaths: number;
  assists?: number;
};

function isObject(value: unknown): value is PlainObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asObject(value: unknown): PlainObject {
  return isObject(value) ? value : {};
}

function asString(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const normalized = value.trim().replace(",", ".");
    if (!normalized) return null;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toInt(value: unknown): number | null {
  const num = asNumber(value);
  if (num === null) return null;
  const rounded = Math.round(num);
  return Number.isFinite(rounded) ? rounded : null;
}

function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\u0400-\u04ff]+/gi, "")
    .trim();
}

function namesLikelyEqual(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  const left = normalizeName(a);
  const right = normalizeName(b);
  if (!left || !right) return false;
  return left === right || left.includes(right) || right.includes(left);
}

function getApiBase(): string {
  return (process.env.CYBERSHOKE_API_BASE ?? DEFAULT_API_BASE).replace(/\/+$/, "");
}

function getReferer(): string {
  return process.env.CYBERSHOKE_REFERER ?? DEFAULT_REFERER;
}

function getTimeoutMs(): number {
  const parsed = Number(process.env.CYBERSHOKE_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS);
  if (!Number.isFinite(parsed)) return DEFAULT_TIMEOUT_MS;
  return Math.max(1_000, Math.floor(parsed));
}

function getAutoSyncIntervalMs(): number {
  const parsed = Number(process.env.CYBERSHOKE_AUTO_SYNC_INTERVAL_MS ?? 45_000);
  if (!Number.isFinite(parsed)) return 45_000;
  return Math.max(10_000, Math.floor(parsed));
}

function isAutoSyncEnabled(): boolean {
  const value = String(process.env.CYBERSHOKE_AUTO_SYNC ?? "1").trim().toLowerCase();
  return value !== "0" && value !== "false" && value !== "off" && value !== "no";
}

function isAutoDiscoverEnabled(): boolean {
  const value = String(process.env.CYBERSHOKE_AUTO_DISCOVER ?? "1").trim().toLowerCase();
  return value !== "0" && value !== "false" && value !== "off" && value !== "no";
}

function getAutoDiscoverPages(): number {
  const parsed = Number(process.env.CYBERSHOKE_AUTO_DISCOVER_PAGES ?? 2);
  if (!Number.isFinite(parsed)) return 2;
  return Math.max(1, Math.min(10, Math.floor(parsed)));
}

function resolveCookie(cookieOverride?: string): string {
  const cookie = (cookieOverride?.trim() || process.env.CYBERSHOKE_COOKIE?.trim() || "");
  if (!cookie) {
    throw new ApiError(
      400,
      "CYBERSHOKE_COOKIE_REQUIRED",
      "CyberShoke cookie is missing. Set CYBERSHOKE_COOKIE in .env or pass cookie in request body.",
    );
  }
  return cookie;
}

async function cyberPost(path: string, cookie: string, body: PlainObject): Promise<unknown> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), getTimeoutMs());

  try {
    const response = await fetch(`${getApiBase()}${path}`, {
      method: "POST",
      headers: {
        "accept": "application/json, text/plain, */*",
        "content-type": "application/json",
        "cookie": cookie,
        "origin": "https://cybershoke.net",
        "referer": getReferer(),
        "user-agent": "Mozilla/5.0",
        "x-requested-with": "XMLHttpRequest",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const raw = await response.text();
    let parsed: unknown = {};
    try {
      parsed = raw ? JSON.parse(raw) : {};
    } catch {
      parsed = { raw };
    }

    if (!response.ok) {
      throw new ApiError(502, "CYBERSHOKE_HTTP_ERROR", `CyberShoke request failed with status ${response.status}`, {
        path,
        status: response.status,
      });
    }

    const envelope = asObject(parsed);
    if (String(envelope.result ?? "").toLowerCase() === "error") {
      throw new ApiError(502, "CYBERSHOKE_API_ERROR", "CyberShoke returned an error response", {
        path,
        payload: envelope,
      });
    }

    return envelope.data ?? envelope;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new ApiError(504, "CYBERSHOKE_TIMEOUT", "CyberShoke request timed out", { path });
    }
    throw new ApiError(502, "CYBERSHOKE_FETCH_ERROR", "Failed to communicate with CyberShoke", {
      path,
      message: error instanceof Error ? error.message : String(error),
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

function extractLobbiesFromListResponse(payload: unknown): PlainObject[] {
  const data = asObject(payload);
  const listCandidates: unknown[] = [
    data.lobbys,
    data.lobbies,
    data.list,
    asObject(data.data).lobbys,
    asObject(data.data).lobbies,
    asObject(data.data).list,
    asObject(asObject(data.pagination).items).lobbys,
  ];

  for (const candidate of listCandidates) {
    if (Array.isArray(candidate)) {
      return candidate.filter(isObject);
    }
  }

  return [];
}

function extractLobbyId(lobby: PlainObject): number | null {
  const direct = toInt(lobby.id_lobby ?? lobby.lobby_id ?? lobby.id);
  if (direct && direct > 0) return direct;
  const inner = asObject(lobby.lobby);
  const nested = toInt(inner.id_lobby ?? inner.lobby_id ?? inner.id);
  return nested && nested > 0 ? nested : null;
}

function extractLobbyRoot(payload: unknown): PlainObject {
  const root = asObject(payload);
  if (isObject(root.lobby)) return asObject(root.lobby);
  if (isObject(root.data)) {
    const inner = asObject(root.data);
    if (isObject(inner.lobby)) return asObject(inner.lobby);
    return inner;
  }
  return root;
}

function extractTeamSlots(lobby: PlainObject): LobbyTeamSlot[] {
  const matchSettings = asObject(lobby.match_settings);
  const matchStatsBase = asObject(asObject(lobby.match_stats).base);
  const discovered = new Set<number>([1, 2, 3, 4]);

  for (const key of Object.keys(matchSettings)) {
    const match = key.match(/^team_(\d+)_name$/);
    if (match) discovered.add(Number(match[1]));
  }

  for (const key of Object.keys(matchStatsBase)) {
    const match = key.match(/^team_(\d+)$/);
    if (match) discovered.add(Number(match[1]));
  }

  return Array.from(discovered)
    .filter((slot) => Number.isFinite(slot) && slot > 0)
    .sort((a, b) => a - b)
    .map((slot) => {
      const key = `team_${slot}`;
      const teamStats = asObject(matchStatsBase[key]);
      const teamInline = asObject(lobby[key]);
      const name =
        asString(matchSettings[`${key}_name`]) ??
        asString(teamStats.name) ??
        asString(teamInline.name) ??
        null;
      const score =
        asNumber(teamStats.score) ??
        asNumber(teamInline.score) ??
        asNumber(matchStatsBase[`${key}_score`]) ??
        null;
      return { slot, name, score };
    })
    .filter((slot) => slot.name !== null || slot.score !== null);
}

function extractWinnerSlot(lobby: PlainObject): number | null {
  const base = asObject(asObject(lobby.match_stats).base);
  return (
    toInt(base.team_winner) ??
    toInt(lobby.team_winner) ??
    toInt(asObject(lobby.result).team_winner) ??
    null
  );
}

function parsePlayerStatCandidate(value: unknown): ExternalPlayerStat | null {
  const source = asObject(value);
  const name =
    asString(source.name) ??
    asString(source.nickname) ??
    asString(source.nick) ??
    asString(source.player_name) ??
    null;
  if (!name) return null;

  const statsSource = asObject(source.stats);
  const kills =
    toInt(source.kills) ??
    toInt(source.frags) ??
    toInt(source.k) ??
    toInt(statsSource.kills) ??
    toInt(statsSource.frags) ??
    null;
  const deaths =
    toInt(source.deaths) ??
    toInt(source.d) ??
    toInt(statsSource.deaths) ??
    toInt(statsSource.d) ??
    null;
  const assists =
    toInt(source.assists) ??
    toInt(source.a) ??
    toInt(statsSource.assists) ??
    toInt(statsSource.a) ??
    null;

  if (kills === null || deaths === null) return null;
  return {
    name,
    kills: Math.max(0, kills),
    deaths: Math.max(0, deaths),
    assists: assists !== null ? Math.max(0, assists) : undefined,
  };
}

function collectExternalPlayerStats(lobby: PlainObject): ExternalPlayerStat[] {
  const containers: unknown[] = [
    asObject(lobby.match_stats).players,
    asObject(asObject(lobby.match_stats).base).players,
    lobby.players,
    asObject(lobby.player_stats).players,
    asObject(lobby.stats).players,
  ];

  const collected = new Map<string, ExternalPlayerStat>();

  const ingest = (candidate: unknown) => {
    const parsed = parsePlayerStatCandidate(candidate);
    if (!parsed) return;
    const key = normalizeName(parsed.name);
    if (!key) return;
    const prev = collected.get(key);
    if (!prev) {
      collected.set(key, parsed);
      return;
    }
    collected.set(key, {
      name: parsed.name,
      kills: Math.max(prev.kills, parsed.kills),
      deaths: Math.max(prev.deaths, parsed.deaths),
      assists:
        parsed.assists === undefined && prev.assists === undefined
          ? undefined
          : Math.max(prev.assists ?? 0, parsed.assists ?? 0),
    });
  };

  for (const container of containers) {
    if (Array.isArray(container)) {
      container.forEach(ingest);
      continue;
    }

    const objectContainer = asObject(container);
    Object.values(objectContainer).forEach((entry) => {
      ingest(entry);
      const nestedObject = asObject(entry);
      if (isObject(nestedObject.stats)) ingest(nestedObject.stats);
    });
  }

  return Array.from(collected.values());
}

function mapStatsToMatchPlayers(match: Match, teamsById: Map<string, Team>, lobby: PlainObject): Match["stats"] {
  const teamA = match.teamAId ? teamsById.get(match.teamAId) : undefined;
  const teamB = match.teamBId ? teamsById.get(match.teamBId) : undefined;
  if (!teamA && !teamB) return match.stats ?? {};

  const externalStats = collectExternalPlayerStats(lobby);
  if (externalStats.length === 0) return match.stats ?? {};

  const statsByName = new Map<string, ExternalPlayerStat>();
  for (const item of externalStats) {
    statsByName.set(normalizeName(item.name), item);
  }

  const mapped: Match["stats"] = { ...(match.stats ?? {}) };
  const players = [...(teamA?.players ?? []), ...(teamB?.players ?? [])];

  for (const player of players) {
    const key = normalizeName(player.name);
    if (!key) continue;

    let external = statsByName.get(key);
    if (!external) {
      external = externalStats.find((item) => namesLikelyEqual(item.name, player.name));
    }
    if (!external) continue;

    mapped[player.id] = {
      kills: external.kills,
      deaths: external.deaths,
      assists: external.assists,
    };
  }

  return mapped;
}

function findSlotByTeamName(teamName: string | null, slots: LobbyTeamSlot[], used: Set<number>): LobbyTeamSlot | null {
  if (!teamName) return null;

  for (const slot of slots) {
    if (used.has(slot.slot)) continue;
    if (namesLikelyEqual(slot.name, teamName)) return slot;
  }

  return null;
}

function buildMatchUpdateFromLobby(match: Match, teamsById: Map<string, Team>, lobby: PlainObject): MatchLobbyUpdate {
  const slots = extractTeamSlots(lobby);
  if (slots.length < 2) {
    return {
      canApply: false,
      reason: "Lobby teams not found in CyberShoke payload",
      scoreA: match.scoreA,
      scoreB: match.scoreB,
      winnerId: match.winnerId,
      stats: match.stats ?? {},
    };
  }

  const teamAName = match.teamAId ? teamsById.get(match.teamAId)?.name ?? null : null;
  const teamBName = match.teamBId ? teamsById.get(match.teamBId)?.name ?? null : null;
  const used = new Set<number>();

  const slotAByName = findSlotByTeamName(teamAName, slots, used);
  if (slotAByName) used.add(slotAByName.slot);

  const slotBByName = findSlotByTeamName(teamBName, slots, used);
  if (slotBByName) used.add(slotBByName.slot);

  const remaining = slots.filter((slot) => !used.has(slot.slot));
  const slotA = slotAByName ?? remaining.shift() ?? null;
  if (slotA) used.add(slotA.slot);
  const slotB = slotBByName ?? slots.find((slot) => !used.has(slot.slot)) ?? null;

  if (!slotA || !slotB) {
    return {
      canApply: false,
      reason: "Unable to map CyberShoke teams to tournament match teams",
      scoreA: match.scoreA,
      scoreB: match.scoreB,
      winnerId: match.winnerId,
      stats: match.stats ?? {},
    };
  }

  if (slotA.score === null || slotB.score === null) {
    return {
      canApply: false,
      reason: "Lobby score is not available yet",
      scoreA: match.scoreA,
      scoreB: match.scoreB,
      winnerId: match.winnerId,
      stats: match.stats ?? {},
    };
  }

  const scoreA = Math.max(0, Math.floor(slotA.score));
  const scoreB = Math.max(0, Math.floor(slotB.score));
  const winnerSlot = extractWinnerSlot(lobby);

  let winnerId: string | null = null;
  if (winnerSlot !== null) {
    if (winnerSlot === slotA.slot) winnerId = match.teamAId ?? null;
    if (winnerSlot === slotB.slot) winnerId = match.teamBId ?? null;
  }
  if (!winnerId) {
    if (scoreA > scoreB) winnerId = match.teamAId ?? null;
    if (scoreB > scoreA) winnerId = match.teamBId ?? null;
  }

  if (scoreA === 0 && scoreB === 0 && !winnerId) {
    return {
      canApply: false,
      reason: "Lobby looks unfinished (0:0 and no winner)",
      scoreA: match.scoreA,
      scoreB: match.scoreB,
      winnerId: match.winnerId,
      stats: match.stats ?? {},
    };
  }

  return {
    canApply: true,
    scoreA,
    scoreB,
    winnerId,
    stats: mapStatsToMatchPlayers(match, teamsById, lobby),
  };
}

async function fetchLobbyInfo(lobbyId: number, cookie: string): Promise<PlainObject> {
  const payload = await cyberPost("/api/v1/custom-matches/lobbys/info", cookie, {
    id_lobby: lobbyId,
    lobby_id: lobbyId,
  });
  return extractLobbyRoot(payload);
}

async function fetchCompletedLobbyRows(
  cookie: string,
  options: { onlyFriends: boolean; onlyMyMatches: boolean; pages: number },
): Promise<PlainObject[]> {
  const seen = new Set<number>();
  const rows: PlainObject[] = [];
  const perPage = 100;

  for (let page = 1; page <= options.pages; page += 1) {
    const payload = await cyberPost("/api/v1/custom-matches/lobbys/list", cookie, {
      page,
      per_page: perPage,
      lobby_status: 2,
      only_friends: options.onlyFriends ? 1 : 0,
      only_my_matches: options.onlyMyMatches ? 1 : 0,
    });

    const pageRows = extractLobbiesFromListResponse(payload);
    if (pageRows.length === 0) break;

    for (const row of pageRows) {
      const lobbyId = extractLobbyId(row);
      if (!lobbyId || seen.has(lobbyId)) continue;
      seen.add(lobbyId);
      rows.push(row);
    }

    if (pageRows.length < perPage) break;
  }

  return rows;
}

function rankMatchForAutoBinding(match: Match): number {
  const stageWeight = match.stage === "swiss" ? 0 : 1000;
  const roundWeight = (match.swissRound ?? match.round ?? 0) * 100;
  const indexWeight = match.matchIndex ?? 0;
  return stageWeight + roundWeight + indexWeight;
}

function matchPairKeyByTeams(teamA: Team | undefined, teamB: Team | undefined): string | null {
  if (!teamA || !teamB) return null;
  const names = [normalizeName(teamA.name), normalizeName(teamB.name)].sort();
  if (!names[0] || !names[1]) return null;
  return names.join("::");
}

function lobbyPairKey(slots: LobbyTeamSlot[]): string | null {
  const names = slots.map((slot) => normalizeName(slot.name ?? "")).filter(Boolean).sort();
  if (names.length < 2) return null;
  return `${names[0]}::${names[1]}`;
}

export async function syncCompletedMatchesByNames(
  storage: IStorage,
  options: CyberShokeSyncCompletedOptions = {},
): Promise<CyberShokeSyncCompletedResult> {
  const cookie = resolveCookie(options.cookie);
  const dryRun = options.dryRun ?? false;
  const overwriteFinished = options.overwriteFinished ?? false;
  const onlyUnlinked = options.onlyUnlinked ?? true;
  const pages = options.pages ?? getAutoDiscoverPages();
  const lobbies = await fetchCompletedLobbyRows(cookie, {
    onlyFriends: options.onlyFriends !== false,
    onlyMyMatches: options.onlyMyMatches ?? false,
    pages,
  });
  const allData = await storage.getAllData();
  const teamsById = new Map(allData.teams.map((team) => [team.id, team]));
  const pairToMatches = new Map<string, Match[]>();

  for (const match of allData.matches) {
    if (match.isBye) continue;
    if (!match.teamAId || !match.teamBId) continue;
    if (!overwriteFinished && match.winnerId) continue;
    if (onlyUnlinked && match.externalProvider === "cybershoke" && typeof match.externalLobbyId === "number" && match.externalLobbyId > 0) {
      continue;
    }
    const key = matchPairKeyByTeams(teamsById.get(match.teamAId), teamsById.get(match.teamBId));
    if (!key) continue;
    const list = pairToMatches.get(key) ?? [];
    list.push(match);
    pairToMatches.set(key, list);
  }

  pairToMatches.forEach((list, key) => {
    pairToMatches.set(
      key,
      list.sort((a, b) => rankMatchForAutoBinding(a) - rankMatchForAutoBinding(b)),
    );
  });

  const updatedById = new Map(allData.matches.map((match) => [match.id, match]));
  const updatedMatchIds: string[] = [];
  const consumedMatchIds = new Set<string>();
  const consumedLobbyIds = new Set<number>();
  let unmatchedExternal = 0;
  let skippedExternal = 0;

  for (const row of lobbies) {
    const id = extractLobbyId(row);
    if (!id || consumedLobbyIds.has(id)) {
      skippedExternal += 1;
      continue;
    }

    let lobby: PlainObject;
    try {
      lobby = await fetchLobbyInfo(id, cookie);
    } catch {
      skippedExternal += 1;
      continue;
    }

    const pairKey = lobbyPairKey(extractTeamSlots(lobby));
    if (!pairKey) {
      skippedExternal += 1;
      continue;
    }

    const candidates = pairToMatches.get(pairKey) ?? [];
    if (candidates.length === 0) {
      unmatchedExternal += 1;
      continue;
    }

    const match = candidates.find((item) => !consumedMatchIds.has(item.id)) ?? null;
    if (!match) {
      unmatchedExternal += 1;
      continue;
    }
    if (!overwriteFinished && match.winnerId) {
      skippedExternal += 1;
      continue;
    }

    const update = buildMatchUpdateFromLobby(match, teamsById, lobby);
    if (!update.canApply) {
      skippedExternal += 1;
      continue;
    }

    const patched: Match = {
      ...match,
      scoreA: update.scoreA,
      scoreB: update.scoreB,
      winnerId: update.winnerId,
      stats: update.stats,
      externalProvider: "cybershoke",
      externalLobbyId: id,
      externalAutoSync: match.externalAutoSync ?? true,
      externalLastSyncAt: new Date().toISOString(),
    };
    updatedById.set(match.id, patched);
    consumedMatchIds.add(match.id);
    consumedLobbyIds.add(id);
    if (!updatedMatchIds.includes(match.id)) updatedMatchIds.push(match.id);
  }

  if (!dryRun && updatedMatchIds.length > 0) {
    await storage.setMatches(allData.matches.map((match) => updatedById.get(match.id) ?? match));
  }

  return {
    fetchedLobbies: lobbies.length,
    completedCandidates: lobbies.length,
    syncedMatches: updatedMatchIds.length,
    updatedMatchIds,
    unmatchedExternal,
    skippedExternal,
    usedFilterVariants: pages,
  };
}

export async function syncLinkedMatchesByLobbyIds(
  storage: IStorage,
  options: CyberShokeLinkedSyncOptions = {},
): Promise<CyberShokeLinkedSyncResult> {
  const cookie = resolveCookie(options.cookie);
  const dryRun = options.dryRun ?? false;
  const overwriteFinished = options.overwriteFinished ?? false;

  const allData = await storage.getAllData();
  const teamsById = new Map(allData.teams.map((team) => [team.id, team]));
  const byId = new Map(allData.matches.map((match) => [match.id, match]));

  const scope = new Set((options.matchIds ?? []).filter(Boolean));
  const linkedMatches = allData.matches.filter((match) => {
    if (scope.size > 0 && !scope.has(match.id)) return false;
    return match.externalProvider === "cybershoke" && typeof match.externalLobbyId === "number" && match.externalLobbyId > 0;
  });

  const result: CyberShokeLinkedSyncResult = {
    scannedMatches: scope.size > 0 ? scope.size : allData.matches.length,
    linkedMatches: linkedMatches.length,
    syncedMatches: 0,
    updatedMatchIds: [],
    skippedFinished: 0,
    skippedUnresolved: 0,
    failed: 0,
    failures: [],
    dryRun,
  };

  for (const match of linkedMatches) {
    const lobbyId = match.externalLobbyId;
    if (!lobbyId || lobbyId <= 0) {
      result.skippedUnresolved += 1;
      continue;
    }

    if (!overwriteFinished && match.winnerId) {
      result.skippedFinished += 1;
      continue;
    }

    let lobby: PlainObject;
    try {
      lobby = await fetchLobbyInfo(lobbyId, cookie);
    } catch (error) {
      result.failed += 1;
      result.failures.push({
        matchId: match.id,
        lobbyId,
        reason: error instanceof Error ? error.message : String(error),
      });
      continue;
    }

    const update = buildMatchUpdateFromLobby(match, teamsById, lobby);
    if (!update.canApply) {
      result.skippedUnresolved += 1;
      continue;
    }

    const nextMatch: Match = {
      ...match,
      scoreA: update.scoreA,
      scoreB: update.scoreB,
      winnerId: update.winnerId,
      stats: update.stats,
      externalProvider: "cybershoke",
      externalLobbyId: lobbyId,
      externalAutoSync: match.externalAutoSync ?? true,
      externalLastSyncAt: new Date().toISOString(),
    };

    byId.set(match.id, nextMatch);
    result.syncedMatches += 1;
    result.updatedMatchIds.push(match.id);
  }

  if (!dryRun && result.updatedMatchIds.length > 0) {
    await storage.setMatches(allData.matches.map((match) => byId.get(match.id) ?? match));
  }

  return result;
}

export async function setMatchCyberShokeLink(
  storage: IStorage,
  matchId: string,
  payload: { lobbyId: number | null; autoSync?: boolean },
): Promise<Match> {
  const matches = await storage.getMatches();
  const target = matches.find((match) => match.id === matchId);
  if (!target) {
    throw new ApiError(404, "NOT_FOUND", `Match '${matchId}' not found`);
  }

  const patched: Match = {
    ...target,
    externalProvider: payload.lobbyId ? "cybershoke" : undefined,
    externalLobbyId: payload.lobbyId,
    externalAutoSync: payload.lobbyId ? (payload.autoSync ?? true) : false,
    externalLastSyncAt: payload.lobbyId ? target.externalLastSyncAt : undefined,
  };

  await storage.setMatches(matches.map((item) => (item.id === matchId ? patched : item)));
  return patched;
}

export async function getCyberShokeStatus(storage: IStorage): Promise<CyberShokeStatus> {
  const matches = await storage.getMatches();
  const linked = matches.filter(
    (match) => match.externalProvider === "cybershoke" && typeof match.externalLobbyId === "number" && match.externalLobbyId > 0,
  );

  return {
    configured: Boolean(process.env.CYBERSHOKE_COOKIE?.trim()),
    autoSyncEnabled: isAutoSyncEnabled(),
    autoDiscoverEnabled: isAutoDiscoverEnabled(),
    intervalMs: getAutoSyncIntervalMs(),
    linkedMatches: linked.length,
    activeLinkedMatches: linked.filter((match) => match.externalAutoSync !== false).length,
  };
}

let autoSyncStarted = false;
let autoSyncInFlight = false;

export function startCyberShokeAutoSync(storage: IStorage): void {
  if (autoSyncStarted) return;
  autoSyncStarted = true;

  if (!isAutoSyncEnabled()) {
    console.log("[cybershoke] auto-sync disabled by CYBERSHOKE_AUTO_SYNC");
    return;
  }

  if (!process.env.CYBERSHOKE_COOKIE?.trim()) {
    console.warn("[cybershoke] CYBERSHOKE_COOKIE is empty, auto-sync is skipped");
    return;
  }

  const run = async () => {
    if (autoSyncInFlight) return;
    autoSyncInFlight = true;
    try {
      const matches = await storage.getMatches();
      const activeLinked = matches.filter(
        (match) =>
          match.externalProvider === "cybershoke" &&
          typeof match.externalLobbyId === "number" &&
          match.externalLobbyId > 0 &&
          match.externalAutoSync !== false,
      );
      if (activeLinked.length > 0) {
        const result = await syncLinkedMatchesByLobbyIds(storage, {
          overwriteFinished: false,
          dryRun: false,
          matchIds: activeLinked.map((match) => match.id),
        });

        if (result.syncedMatches > 0 || result.failed > 0) {
          console.log(
            `[cybershoke] linked-sync: updated=${result.syncedMatches}, failed=${result.failed}, skipped=${result.skippedUnresolved + result.skippedFinished}`,
          );
        }
      }

      if (isAutoDiscoverEnabled()) {
        const discovered = await syncCompletedMatchesByNames(storage, {
          overwriteFinished: false,
          dryRun: false,
          onlyFriends: true,
          onlyMyMatches: false,
          onlyUnlinked: true,
          pages: getAutoDiscoverPages(),
        });

        if (discovered.syncedMatches > 0) {
          console.log(
            `[cybershoke] auto-discover: linked+updated=${discovered.syncedMatches}, unmatched=${discovered.unmatchedExternal}, skipped=${discovered.skippedExternal}`,
          );
        }
      }
    } catch (error) {
      console.error("[cybershoke] auto-sync error", error);
    } finally {
      autoSyncInFlight = false;
    }
  };

  const intervalMs = getAutoSyncIntervalMs();
  const timer = setInterval(() => {
    void run();
  }, intervalMs);
  timer.unref?.();

  console.log(
    `[cybershoke] auto-sync started, interval=${Math.round(intervalMs / 1000)}s, auto-discover=${isAutoDiscoverEnabled() ? "on" : "off"}`,
  );
  void run();
}

