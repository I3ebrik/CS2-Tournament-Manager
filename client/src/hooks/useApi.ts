import { useState, useEffect, useCallback } from "react";
import { useToast } from "./use-toast";

type Player = { id: string; name: string; isCaptain?: boolean };
type Team = {
  id: string;
  name: string;
  color: string;
  players: Player[];
  captainId?: string;
  createdBy?: string;
};

type PlayerStats = { kills: number; deaths: number; assists?: number };
type MatchStats = Record<string, PlayerStats>;

type MapResult = {
  map: string;
  scoreA: number;
  scoreB: number;
  stats: MatchStats;
};

type Match = {
  id: string;
  round: number;
  matchIndex: number;
  stage?: "swiss" | "playoff";
  swissRound?: number;
  tableNo?: number;
  isBye?: boolean;
  byeTeamId?: string | null;
  teamAId: string | null;
  teamBId: string | null;
  scoreA: number;
  scoreB: number;
  stats: MatchStats;
  winnerId: string | null;
  nextMatchId: string | null;
  maps?: string[];
  mapResults?: MapResult[];
  externalProvider?: "cybershoke";
  externalLobbyId?: number | null;
  externalAutoSync?: boolean;
  externalLastSyncAt?: string;
};

export type TournamentMeta = {
  format: "single_elimination" | "swiss";
  phase: "registration" | "swiss" | "playoff" | "completed";
  swissRoundsTotal: number;
  currentSwissRound: number;
  playoffSize: number;
  allowRematch: boolean;
};

export type PickBanState = import("../pages/PickBan").PickBanState;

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

export type CyberShokeSyncCompletedResult = {
  fetchedLobbies: number;
  completedCandidates: number;
  syncedMatches: number;
  updatedMatchIds: string[];
  unmatchedExternal: number;
  skippedExternal: number;
  usedFilterVariants: number;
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

type ApiEnvelope<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string; details?: unknown } };

type TournamentData = {
  teams: Team[];
  matches: Match[];
  pickbanStates: Record<string, PickBanState>;
  tournamentMeta?: TournamentMeta;
};

type UseApiOptions = {
  includeAdminData?: boolean;
  pollingIntervalMs?: number;
  reconnectDelayMs?: number;
};

const DEFAULT_TOURNAMENT_META: TournamentMeta = {
  format: "swiss",
  phase: "registration",
  swissRoundsTotal: 5,
  currentSwissRound: 0,
  playoffSize: 8,
  allowRematch: false,
};

function normalizeTournamentMeta(meta?: Partial<TournamentMeta>): TournamentMeta {
  return {
    ...DEFAULT_TOURNAMENT_META,
    ...(meta ?? {}),
  };
}

function toErrorMessage(errorPayload: ApiEnvelope<unknown> | unknown, fallback: string) {
  if (
    errorPayload &&
    typeof errorPayload === "object" &&
    "ok" in errorPayload &&
    (errorPayload as { ok?: boolean }).ok === false &&
    (errorPayload as { error?: { message?: string } }).error?.message
  ) {
    const payloadWithError = errorPayload as { error?: { message?: string } };
    return payloadWithError.error?.message ?? fallback;
  }
  return fallback;
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  const text = await response.text();

  let payload: ApiEnvelope<T> | unknown = null;
  try {
    payload = text ? (JSON.parse(text) as ApiEnvelope<T>) : null;
  } catch {
    payload = text;
  }

  if (!response.ok) {
    throw new Error(toErrorMessage(payload, `${response.status} ${response.statusText}`));
  }

  if (payload && typeof payload === "object" && "ok" in payload) {
    const envelope = payload as ApiEnvelope<T>;
    if (envelope.ok) return envelope.data;
    throw new Error(envelope.error.message || "Unknown API error");
  }

  return payload as T;
}

export function useApi(options: UseApiOptions = {}) {
  const includeAdminData = options.includeAdminData ?? false;
  const pollingIntervalMs = options.pollingIntervalMs ?? 30_000;
  const reconnectDelayMs = options.reconnectDelayMs ?? 2_500;
  const { toast } = useToast();
  const [teams, setTeams] = useState<Team[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [pickbanStates, setPickbanStates] = useState<Record<string, PickBanState>>({});
  const [tournamentMeta, setTournamentMeta] = useState<TournamentMeta>(DEFAULT_TOURNAMENT_META);
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [lastUpdate, setLastUpdate] = useState(Date.now());

  const loadData = useCallback(
    async (silent = false) => {
      try {
        const data = await requestJson<TournamentData>("/api/data");
        setTeams(data.teams || []);
        setMatches(data.matches || []);
        setPickbanStates(data.pickbanStates || {});
        setTournamentMeta(normalizeTournamentMeta(data.tournamentMeta));
      } catch (error) {
        console.error("Ошибка загрузки данных:", error);
        if (!silent) {
          toast({
            title: "Ошибка",
            description: error instanceof Error ? error.message : "Не удалось загрузить данные",
            variant: "destructive",
          });
        }
      } finally {
        setIsLoading(false);
      }
    },
    [toast],
  );

  const loadBackups = useCallback(
    async (silent = false) => {
      try {
        const data = await requestJson<BackupRecord[]>("/api/backups?limit=30");
        setBackups(data || []);
      } catch (error) {
        console.error("Ошибка загрузки бэкапов:", error);
        if (!silent) {
          toast({
            title: "Ошибка",
            description: error instanceof Error ? error.message : "Не удалось загрузить бэкапы",
            variant: "destructive",
          });
        }
      }
    },
    [toast],
  );

  const loadAuditLogs = useCallback(
    async (silent = false) => {
      try {
        const data = await requestJson<AuditLogRecord[]>("/api/audit-logs?limit=60");
        setAuditLogs(data || []);
      } catch (error) {
        console.error("Ошибка загрузки аудита:", error);
        if (!silent) {
          toast({
            title: "Ошибка",
            description: error instanceof Error ? error.message : "Не удалось загрузить аудит",
            variant: "destructive",
          });
        }
      }
    },
    [toast],
  );

  const loadAdminData = useCallback(
    async (silent = false) => {
      if (!includeAdminData) return;
      await Promise.all([loadBackups(silent), loadAuditLogs(silent)]);
    },
    [includeAdminData, loadBackups, loadAuditLogs],
  );

  const loadAll = useCallback(
    async (silent = false) => {
      await loadData(silent);
      await loadAdminData(silent);
    },
    [loadData, loadAdminData],
  );

  const saveData = useCallback(
    async (newTeams: Team[], newMatches: Match[], newMeta?: TournamentMeta) => {
      try {
        const metaToSave = normalizeTournamentMeta(newMeta ?? tournamentMeta);
        await requestJson<TournamentData>("/api/data", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ teams: newTeams, matches: newMatches, tournamentMeta: metaToSave }),
        });
        setLastUpdate(Date.now());
      } catch (error) {
        console.error("Ошибка сохранения данных:", error);
        toast({
          title: "Ошибка",
          description: error instanceof Error ? error.message : "Не удалось сохранить данные",
          variant: "destructive",
        });
      }
    },
    [toast, tournamentMeta],
  );

  const updateTeams = useCallback(
    async (newTeams: Team[]) => {
      setTeams(newTeams);
      await saveData(newTeams, matches, tournamentMeta);
    },
    [matches, saveData, tournamentMeta],
  );

  const updateMatches = useCallback(
    async (newMatches: Match[]) => {
      setMatches(newMatches);
      await saveData(teams, newMatches, tournamentMeta);
    },
    [teams, saveData, tournamentMeta],
  );

  const updateTournamentMeta = useCallback(
    async (newMeta: TournamentMeta) => {
      const normalized = normalizeTournamentMeta(newMeta);
      setTournamentMeta(normalized);
      await saveData(teams, matches, normalized);
    },
    [matches, saveData, teams],
  );

  const saveTournamentState = useCallback(
    async (nextTeams: Team[], nextMatches: Match[], nextMeta: TournamentMeta) => {
      const normalized = normalizeTournamentMeta(nextMeta);
      setTeams(nextTeams);
      setMatches(nextMatches);
      setTournamentMeta(normalized);
      await saveData(nextTeams, nextMatches, normalized);
    },
    [saveData],
  );

  const createBackup = useCallback(
    async (reason = "manual") => {
      try {
        await requestJson<{ success: boolean }>("/api/backups", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason }),
        });
        await loadAdminData(true);
        setLastUpdate(Date.now());
        toast({
          title: "Бэкап создан",
          description: "Резервная копия состояния сохранена",
        });
      } catch (error) {
        console.error("Ошибка создания бэкапа:", error);
        toast({
          title: "Ошибка",
          description: error instanceof Error ? error.message : "Не удалось создать бэкап",
          variant: "destructive",
        });
      }
    },
    [loadAdminData, toast],
  );

  const restoreBackup = useCallback(
    async (backupId: number) => {
      try {
        const data = await requestJson<TournamentData>(`/api/backups/${backupId}/restore`, {
          method: "POST",
        });

        setTeams(data.teams || []);
        setMatches(data.matches || []);
        setPickbanStates(data.pickbanStates || {});
        setTournamentMeta(normalizeTournamentMeta(data.tournamentMeta));

        await loadAdminData(true);
        setLastUpdate(Date.now());

        toast({
          title: "Состояние восстановлено",
          description: `Восстановлен бэкап #${backupId}`,
        });
      } catch (error) {
        console.error("Ошибка восстановления бэкапа:", error);
        toast({
          title: "Ошибка",
          description: error instanceof Error ? error.message : "Не удалось восстановить бэкап",
          variant: "destructive",
        });
      }
    },
    [loadAdminData, toast],
  );

  const clearAllData = useCallback(async () => {
    try {
      await requestJson<{ success: boolean }>("/api/clear", { method: "POST" });
      setTeams([]);
      setMatches([]);
      setPickbanStates({});
      setTournamentMeta(DEFAULT_TOURNAMENT_META);
      await loadAdminData(true);
      setLastUpdate(Date.now());
      toast({ title: "Успешно", description: "Все данные удалены" });
    } catch (error) {
      console.error("Ошибка очистки данных:", error);
      toast({
        title: "Ошибка",
        description: error instanceof Error ? error.message : "Не удалось очистить данные",
        variant: "destructive",
      });
    }
  }, [loadAdminData, toast]);

  const syncCyberShokeCompleted = useCallback(
    async (
      cookie?: string,
      options?: {
        onlyFriends?: boolean;
        onlyMyMatches?: boolean;
        overwriteFinished?: boolean;
        dryRun?: boolean;
      },
    ) => {
      const trimmedCookie = cookie?.trim();

      const result = await requestJson<CyberShokeSyncCompletedResult>("/api/cybershoke/sync-completed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cookie: trimmedCookie || undefined,
          onlyFriends: options?.onlyFriends ?? true,
          onlyMyMatches: options?.onlyMyMatches ?? false,
          overwriteFinished: options?.overwriteFinished ?? false,
          dryRun: options?.dryRun ?? false,
        }),
      });

      await loadAll(true);
      setLastUpdate(Date.now());
      return result;
    },
    [loadAll],
  );

  const syncCyberShokeLinked = useCallback(
    async (options?: { cookie?: string; overwriteFinished?: boolean; dryRun?: boolean; matchIds?: string[] }) => {
      const result = await requestJson<CyberShokeLinkedSyncResult>("/api/cybershoke/sync-linked", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cookie: options?.cookie?.trim() || undefined,
          overwriteFinished: options?.overwriteFinished ?? false,
          dryRun: options?.dryRun ?? false,
          matchIds: options?.matchIds,
        }),
      });

      await loadAll(true);
      setLastUpdate(Date.now());
      return result;
    },
    [loadAll],
  );

  const getCyberShokeStatus = useCallback(async () => {
    return requestJson<CyberShokeStatus>("/api/cybershoke/status");
  }, []);

  const linkMatchToCyberShokeLobby = useCallback(
    async (matchId: string, lobbyId: number | null, autoSync = true) => {
      if (!matchId.trim()) throw new Error("matchId is required");

      const data = await requestJson<Match>(`/api/matches/${encodeURIComponent(matchId)}/cybershoke-link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lobbyId,
          autoSync,
        }),
      });

      await loadAll(true);
      setLastUpdate(Date.now());
      return data;
    },
    [loadAll],
  );

  useEffect(() => {
    void loadAll();

    const interval = setInterval(() => {
      void loadData(true);
    }, pollingIntervalMs);

    return () => clearInterval(interval);
  }, [loadAll, loadData, pollingIntervalMs]);

  useEffect(() => {
    let eventSource: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const onStateChanged = () => {
      setLastUpdate(Date.now());
      void loadData(true);
    };

    const onBackupCreated = () => {
      setLastUpdate(Date.now());
      void loadAdminData(true);
    };

    const onBackupRestored = () => {
      setLastUpdate(Date.now());
      void loadAll(true);
    };

    const onAuditCreated = () => {
      setLastUpdate(Date.now());
      void loadAdminData(true);
    };

    const connect = () => {
      if (cancelled) return;

      eventSource = new EventSource("/api/stream");
      eventSource.addEventListener("state_changed", onStateChanged);
      eventSource.addEventListener("backup_created", onBackupCreated);
      eventSource.addEventListener("backup_restored", onBackupRestored);
      eventSource.addEventListener("audit_created", onAuditCreated);

      eventSource.onerror = () => {
        eventSource?.close();
        if (!cancelled) {
          reconnectTimer = setTimeout(connect, reconnectDelayMs);
        }
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (eventSource) eventSource.close();
    };
  }, [loadAll, loadData, loadAdminData, reconnectDelayMs]);

  return {
    teams,
    matches,
    pickbanStates,
    tournamentMeta,
    backups,
    auditLogs,
    isLoading,
    lastUpdate,
    updateTeams,
    updateMatches,
    updateTournamentMeta,
    saveTournamentState,
    createBackup,
    restoreBackup,
    clearAllData,
    syncCyberShokeCompleted,
    syncCyberShokeLinked,
    getCyberShokeStatus,
    linkMatchToCyberShokeLobby,
    refresh: loadAll,
  };
}
