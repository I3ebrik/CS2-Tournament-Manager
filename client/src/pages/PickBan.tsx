import { useState, useEffect, useRef, useCallback, Dispatch, SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Timer, RotateCcw, Trophy, Crown, Users, Check, Wand2, CheckCircle2, ExternalLink, ChevronRight, MapPin } from "lucide-react";
import { useAuth } from "@/components/Auth";
import { useToast } from "@/hooks/use-toast";

// ========== PICKBAN API HELPERS ==========
async function pbFetch(path: string, body?: object) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}
const pbInit   = (matchId: string, teamAId: string, teamBId: string) =>
  pbFetch(`/api/pickban/${matchId}/init`, { teamAId, teamBId });
const pbReady  = (matchId: string, playerId: string) =>
  pbFetch(`/api/pickban/${matchId}/ready/${playerId}`);
const pbStart  = (matchId: string) =>
  pbFetch(`/api/pickban/${matchId}/start`);
const pbAction = (matchId: string, mapName: string) =>
  pbFetch(`/api/pickban/${matchId}/action`, { mapName });
const pbReset  = (matchId: string) =>
  pbFetch(`/api/pickban/${matchId}/reset`);

// ========== ТИПЫ ==========
type Player = { id: string; name: string; isCaptain?: boolean };
type Team = { id: string; name: string; color: string; players: Player[]; captainId?: string };

export type Match = {
  id: string;
  round: number;
  matchIndex: number;
  teamAId: string | null;
  teamBId: string | null;
  scoreA: number;
  scoreB: number;
  stats: any;
  winnerId: string | null;
  nextMatchId: string | null;
};

export type PickBanState = {
  teamAId: string;
  teamBId: string;
  phase: "ready" | "teamA_ban1" | "teamB_ban1" | "teamA_pick1" | "teamB_pick1" | "teamA_ban2" | "teamB_ban2" | "decider" | "completed";
  bannedMaps: string[];
  pickedMaps: string[];
  deciderMap: string | null;
  timeRemaining: number;
  history: string[];
  currentTurnTeamId: string | null;
  readyPlayers: Record<string, boolean>;
  timerStarted: boolean;
  // Прогресс по картам после завершения пик/бана
  currentMapIndex: number;           // 0, 1, 2 — какая карта сейчас активна
  completedMapIndices: number[];     // индексы карт, для которых уже введён счёт
};

// Тип для объекта с состояниями матчей
export type MatchStates = Record<string, PickBanState>;

// ========== КОНСТАНТЫ ==========
const MAPS = [
  "de_nuke",
  "de_inferno", 
  "de_dust2_wingman",
  "de_mirage_wingman",
  "de_anubis_wingman",
  "de_overpass",
  "de_lake"
];

const MAP_IMAGES: Record<string, string> = {
  "de_nuke": "/images/maps/nuke.png",
  "de_inferno": "/images/maps/inferno.png", 
  "de_dust2_wingman": "/images/maps/dust2.png",
  "de_mirage_wingman": "/images/maps/mirage.png",
  "de_anubis_wingman": "/images/maps/anubis.png",
  "de_overpass": "/images/maps/overpass.png",
  "de_lake": "/images/maps/lake.png"
};

const MAP_NAMES: Record<string, string> = {
  "de_nuke": "NUKE",
  "de_inferno": "INFERNO",
  "de_dust2_wingman": "DUST 2",
  "de_mirage_wingman": "MIRAGE",
  "de_anubis_wingman": "ANUBIS",
  "de_overpass": "OVERPASS",
  "de_lake": "LAKE"
};

// ========== ССЫЛКИ НА КАРТЫ (замените на реальные ссылки) ==========
const MAP_LINKS: Record<string, string> = {
  "de_nuke":            "https://cybershoke.net/ru/match/6816820",
  "de_inferno":         "https://cybershoke.net/ru/match/6816820",
  "de_dust2_wingman":   "https://cybershoke.net/ru/match/6816820",
  "de_mirage_wingman":  "https://cybershoke.net/ru/match/6816820",
  "de_anubis_wingman":  "https://cybershoke.net/ru/match/6816820",
  "de_overpass":        "https://cybershoke.net/ru/match/6816820",
  "de_lake":            "https://cybershoke.net/ru/match/6816820",
};

// Функция для случайного выбора карты
const getRandomMap = (availableMaps: string[]): string | null => {
  if (availableMaps.length === 0) return null;
  const randomIndex = Math.floor(Math.random() * availableMaps.length);
  return availableMaps[randomIndex];
};

interface PickBanProps {
  teams: Team[];
  matches: Match[];
  pickbanStates: Record<string, PickBanState>; // стейт пик/бана с сервера
  onMapsSelected?: (matchId: string, maps: string[]) => void;
  onSaveMapScore?: (
    matchId: string,
    mapIndex: number,
    scoreA: number,
    scoreB: number,
    mapKey: string,
    playerStats: Record<string, { kills: number; deaths: number; assists: number }>
  ) => void;
  matchStates: MatchStates;
  setMatchStates: Dispatch<SetStateAction<MatchStates>>;
}

function MapProgressBlock({ matchId, state, teamA, teamB, canOpenScore, onOpenModal, serverState }: {
  matchId: string;
  state: PickBanState;
  teamA: Team;
  teamB: Team;
  canOpenScore: boolean;
  onOpenModal: (matchId: string, idx: number, mapKey: string) => void;
  serverState?: PickBanState;
}) {
  const orderedMaps = [...state.pickedMaps, ...(state.deciderMap ? [state.deciderMap] : [])];
  // Используем серверный стейт для completedMapIndices и currentMapIndex — они точнее
  const completedMapIndices = serverState?.completedMapIndices ?? state.completedMapIndices;
  const activeIdx = serverState?.currentMapIndex ?? state.currentMapIndex;

  if (orderedMaps.length === 0) return null;

  return (
    <div className="mt-6 space-y-4">
      {/* Прогресс-заголовок */}
      <div className="flex items-center gap-3">
        <MapPin className="w-5 h-5 text-primary" />
        <span className="font-semibold text-base">Прогресс матча по картам</span>
        <Badge variant="outline" className="ml-auto text-xs">
          {state.completedMapIndices.length}/{orderedMaps.length} сыграно
        </Badge>
      </div>

      {/* Карточки карт */}
      <div className="space-y-3">
        {orderedMaps.map((mapKey, idx) => {
          const isDeciderMap = idx === 2 || (orderedMaps.length === 3 && idx === 2);
          const isCompleted = completedMapIndices.includes(idx);
          const isActive = idx === activeIdx && !isCompleted;
          const isLocked = idx > activeIdx && !isCompleted;
          const mapLink = MAP_LINKS[mapKey];
          const mapLabel = isDeciderMap ? "Decider" : `Game ${idx + 1}`;

          return (
            <div
              key={`${mapKey}-${idx}`}
              className={`
                relative rounded-xl border-2 overflow-hidden transition-all duration-300
                ${isCompleted
                  ? "border-green-500/40 bg-green-500/5"
                  : isActive
                  ? "border-primary shadow-[0_0_20px_rgba(234,88,12,0.2)]"
                  : "border-border/40 opacity-50"}
              `}
            >
              <div className="flex items-center gap-0">
                {/* Превью карты */}
                <div className="w-24 h-20 flex-shrink-0 relative overflow-hidden">
                  <img
                    src={MAP_IMAGES[mapKey]}
                    alt={MAP_NAMES[mapKey]}
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                      const p = e.currentTarget.parentElement;
                      if (p) p.style.background = "linear-gradient(135deg,#1a1a1a,#2d2d2d)";
                    }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent to-background/60" />
                </div>

                {/* Информация */}
                <div className="flex-1 px-4 py-3">
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border
                      ${isDeciderMap
                        ? "text-yellow-500 border-yellow-500/30 bg-yellow-500/10"
                        : "text-primary border-primary/30 bg-primary/10"}`}>
                      {mapLabel}
                    </span>
                    {isCompleted && (
                      <Badge className="bg-green-500 text-xs">✓ Сыграно</Badge>
                    )}
                    {isActive && (
                      <Badge className="text-xs animate-pulse">▶ Активна</Badge>
                    )}
                    {isLocked && (
                      <span className="text-xs text-muted-foreground">🔒 Ожидание</span>
                    )}
                  </div>
                  <div className="font-bold text-lg">{MAP_NAMES[mapKey]}</div>
                  <div className="text-xs text-muted-foreground">Карта {idx + 1} из {orderedMaps.length}</div>
                </div>

                {/* Действия */}
                <div className="flex flex-col items-end gap-2 px-4 py-3 flex-shrink-0">
                  {/* Ссылка на матч */}
                  {(isActive || isCompleted) && mapLink && (
                    <a
                      href={mapLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`
                        inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border transition-all
                        ${isCompleted
                          ? "border-green-500/30 text-green-500 bg-green-500/10 hover:bg-green-500/20"
                          : "border-primary/40 text-primary bg-primary/10 hover:bg-primary/20 hover:border-primary/60"}
                      `}
                    >
                      Создать матч
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}

                  {/* Кнопка ввода счёта — для admin и для игроков матча */}
                  {isActive && canOpenScore && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-xs h-7 px-3"
                      onClick={() => onOpenModal(matchId, idx, mapKey)}
                    >
                      Ввести счёт →
                    </Button>
                  )}

                  {/* Индикатор номера */}
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black border-2
                    ${isCompleted
                      ? "bg-green-500 border-green-400 text-white"
                      : isActive
                      ? "bg-primary border-primary/60 text-white"
                      : "bg-background border-border text-muted-foreground"}`}>
                    {isCompleted ? "✓" : idx + 1}
                  </div>
                </div>
              </div>

              {/* Активная карта — выделяем гло */}
              {isActive && (
                <div className="absolute inset-x-0 bottom-0 h-0.5 bg-gradient-to-r from-transparent via-primary to-transparent" />
              )}
            </div>
          );
        })}
      </div>

      {/* Все карты сыграны */}
      {completedMapIndices.length === orderedMaps.length && orderedMaps.length > 0 && (
        <div className="flex items-center gap-3 p-3 rounded-xl border border-green-500/30 bg-green-500/8 text-green-400">
          <Trophy className="w-5 h-5 flex-shrink-0" />
          <span className="font-semibold text-sm">Все карты сыграны! Матч завершён.</span>
        </div>
      )}
    </div>
  );
};

export default function PickBan({ teams, matches, pickbanStates, onMapsSelected, onSaveMapScore, matchStates, setMatchStates }: PickBanProps) {
  const { user, isAdmin } = useAuth();
  const { toast } = useToast();
  
  // Матчи для пик/бана: обе команды определены, победитель ещё НЕ определён
  // winnerId !== null означает что матч уже сыгран — пик/бан для него не нужен
  const allActiveMatches: Match[] = matches.filter((m: Match): m is Match => 
    m.teamAId !== null && m.teamBId !== null && m.winnerId === null
  );

  // matchStates живёт в Home — не теряется при переключении вкладок
  const [activeMatchId, setActiveMatchId] = useState<string>("");
  const [initialized, setInitialized] = useState(false);

  // Находим матч пользователя в любом раунде — обычная переменная, не хук
  const userMatch = (() => {
    if (!user) return undefined;
    const candidates = allActiveMatches.filter(match => {
      const teamA = teams.find(t => t.id === match.teamAId);
      const teamB = teams.find(t => t.id === match.teamBId);
      const allPlayers = [...(teamA?.players || []), ...(teamB?.players || [])];
      return allPlayers.some(p => p.name === user.username);
    });
    // Приоритет: незавершённый пик/бан (нет стейта или фаза не completed)
    const incomplete = candidates.find(m => {
      const state = matchStates[m.id];
      return !state || state.phase !== "completed";
    });
    return incomplete ?? candidates[candidates.length - 1];
  })();

  // Инициализация: при появлении нового матча — создаём пик/бан стейт на сервере
  const initializedMatchIds = useRef<Set<string>>(new Set());

  const initializeMatchState = (match: Match): PickBanState => ({
    teamAId: match.teamAId || "",
    teamBId: match.teamBId || "",
    phase: "ready",
    bannedMaps: [], pickedMaps: [], deciderMap: null,
    timeRemaining: 30, history: [],
    currentTurnTeamId: match.teamAId,
    readyPlayers: {}, timerStarted: false,
    currentMapIndex: 0, completedMapIndices: [],
  });

  useEffect(() => {
    const matchKey = allActiveMatches.map(m => `${m.id}:${m.teamAId}:${m.teamBId}`).join(",");
    if (!matchKey) return;

    allActiveMatches.forEach(async match => {
      const serverState = pickbanStates[match.id];
      const teamsChanged = serverState
        && (serverState.teamAId !== match.teamAId || serverState.teamBId !== match.teamBId)
        && serverState.phase === "ready"
        && Object.keys(serverState.readyPlayers).length === 0;

      // Инициализируем на сервере если нет стейта или поменялись команды
      if ((!serverState || teamsChanged) && !initializedMatchIds.current.has(match.id)) {
        initializedMatchIds.current.add(match.id);
        try {
          await pbInit(match.id, match.teamAId!, match.teamBId!);
        } catch (e) {
          initializedMatchIds.current.delete(match.id);
        }
      }
    });

    if (!initialized) setInitialized(true);
  }, [allActiveMatches.map(m => `${m.id}:${m.teamAId}:${m.teamBId}`).join(","), isAdmin]);

  // ── Синхронизация pickbanStates с сервера → matchStates (для совместимости UI) ──
  useEffect(() => {
    setMatchStates(prev => {
      let changed = false;
      const next = { ...prev };

      allActiveMatches.forEach(match => {
        const server = pickbanStates[match.id];
        if (!server) return;

        const local = prev[match.id];
        // Синхронизируем всё кроме timeRemaining — его тикает локальный таймер
        // timeRemaining с сервера используем только при смене фазы (reset таймера)
        const phaseChanged = !local || local.phase !== server.phase;
        if (!local
          || phaseChanged
          || local.bannedMaps.length !== server.bannedMaps.length
          || local.pickedMaps.length !== server.pickedMaps.length
          || local.deciderMap !== server.deciderMap
          || Object.keys(local.readyPlayers).length !== Object.keys(server.readyPlayers).length
        ) {
          // При смене фазы берём timeRemaining с сервера (сброс таймера)
          // В остальных случаях сохраняем локальный timeRemaining
          next[match.id] = {
            ...server,
            timeRemaining: phaseChanged ? server.timeRemaining : (local?.timeRemaining ?? server.timeRemaining),
          };
          changed = true;
        }
      });

      // Установить активный матч для пользователя
      if (!isAdmin && !activeMatchId) {
        const myMatch = allActiveMatches.find(match => {
          const s = next[match.id];
          if (!s || s.phase === "completed") return false;
          const teamA = teams.find(t => t.id === match.teamAId);
          const teamB = teams.find(t => t.id === match.teamBId);
          return [...(teamA?.players || []), ...(teamB?.players || [])].some(p => p.name === user?.username);
        });
        if (myMatch) { setActiveMatchId(myMatch.id); }
      }
      if (isAdmin && !activeMatchId && allActiveMatches.length > 0) {
        setActiveMatchId(allActiveMatches[0].id);
      }

      return changed ? next : prev;
    });
  }, [JSON.stringify(pickbanStates)]);

  // Получение информации о командах для матча
  const getMatchTeams = (matchId: string) => {
    // Ищем во всех матчах, не только активных — иначе при winnerId != null игроки не находятся
    const match = matches.find((m: Match) => m.id === matchId);
    if (!match) return { teamA: null, teamB: null, teamACaptain: null, teamBCaptain: null, teamAPlayers: [], teamBPlayers: [], allPlayers: [], match: null };
    
    const teamA = teams.find(t => t.id === match.teamAId);
    const teamB = teams.find(t => t.id === match.teamBId);
    
    const teamAPlayers = teamA?.players || [];
    const teamBPlayers = teamB?.players || [];
    const allPlayers = [...teamAPlayers, ...teamBPlayers];
    
    const teamACaptain = teamA?.players.find(p => p.isCaptain);
    const teamBCaptain = teamB?.players.find(p => p.isCaptain);
    
    return { teamA, teamB, teamACaptain, teamBCaptain, teamAPlayers, teamBPlayers, allPlayers, match };
  };

  // Проверка готовности всех игроков для матча
  const allPlayersReady = (matchId: string): boolean => {
    const state = matchStates[matchId];
    if (!state) return false;
    
    const { teamAPlayers, teamBPlayers } = getMatchTeams(matchId);
    if (teamAPlayers.length === 0 || teamBPlayers.length === 0) return false;
    
    const teamAReady = teamAPlayers.every(p => state.readyPlayers[p.id]);
    const teamBReady = teamBPlayers.every(p => state.readyPlayers[p.id]);
    return teamAReady && teamBReady;
  };

  // Проверка участия пользователя в матче
  const isUserInMatch = (matchId: string): boolean => {
    if (!user) return false;
    const { allPlayers } = getMatchTeams(matchId);
    return allPlayers.some(p => p.name === user.username);
  };

  // Проверка прав капитана
  const canUserAct = (matchId: string): boolean => {
    if (!user) return false;
    if (isAdmin) return true;
    
    const state = matchStates[matchId];
    if (!state) return false;
    
    if (state.phase === "ready") return true;
    
    const { teamACaptain, teamBCaptain, match } = getMatchTeams(matchId);
    
    if (!state.currentTurnTeamId || !match) return false;
    
    if (state.currentTurnTeamId === match.teamAId) {
      return teamACaptain?.name === user.username;
    }
    if (state.currentTurnTeamId === match.teamBId) {
      return teamBCaptain?.name === user.username;
    }
    
    return false;
  };

  // ── Готовность: отправляем на сервер, он синхронизирует всем ──
  const pendingRef = useRef<Set<string>>(new Set());

  const handleReady = async (matchId: string) => {
    if (!user?.username) return;
    const { allPlayers } = getMatchTeams(matchId);
    const player = allPlayers.find(p => p.name === user.username);
    if (!player) {
      toast({ title: "Ошибка", description: "Вы не состоите в этом матче", variant: "destructive" });
      return;
    }
    const key = `${matchId}:${player.id}`;
    if (pendingRef.current.has(key)) return;
    pendingRef.current.add(key);
    // Оптимистичный апдейт
    setMatchStates(prev => {
      const cur = prev[matchId];
      if (!cur) return prev;
      return { ...prev, [matchId]: { ...cur, readyPlayers: { ...cur.readyPlayers, [player.id]: true } } };
    });
    toast({ title: "Готов!", description: "Вы подтвердили участие" });
    try {
      const newState = await pbReady(matchId, player.id);
      // Проверяем все ли готовы — если да, запускаем на сервере
      const { teamAPlayers, teamBPlayers } = getMatchTeams(matchId);
      if (
        teamAPlayers.length > 0 && teamBPlayers.length > 0 &&
        teamAPlayers.every(p => newState.readyPlayers[p.id]) &&
        teamBPlayers.every(p => newState.readyPlayers[p.id]) &&
        newState.phase === "ready"
      ) {
        const started = await pbStart(matchId);
        const { teamA } = getMatchTeams(matchId);
        toast({ title: "Все игроки готовы!", description: `Матч ${teamA?.name} начинается` });
      }
    } catch (e) {
      console.error("Ошибка готовности:", e);
    } finally {
      pendingRef.current.delete(key);
    }
  };

  // ── Когда сервер присылает что все готовы → запускаем (для admins и зрителей) ──
  useEffect(() => {
    allActiveMatches.forEach(async match => {
      const state = pickbanStates[match.id];
      if (!state || state.phase !== "ready" || state.timerStarted) return;
      const { teamAPlayers, teamBPlayers } = getMatchTeams(match.id);
      if (
        teamAPlayers.length > 0 && teamBPlayers.length > 0 &&
        teamAPlayers.every(p => state.readyPlayers[p.id]) &&
        teamBPlayers.every(p => state.readyPlayers[p.id])
      ) {
        try { await pbStart(match.id); } catch {}
      }
    });
  }, [JSON.stringify(
    allActiveMatches.map(m => ({
      id: m.id,
      ready: pickbanStates[m.id]?.readyPlayers,
      phase: pickbanStates[m.id]?.phase,
    }))
  )]);

  // ── onMapsSelected когда пик/бан завершён ──
  useEffect(() => {
    allActiveMatches.forEach(match => {
      const state = pickbanStates[match.id];
      if (state?.phase === "completed" && state.deciderMap && onMapsSelected) {
        const allMaps = [...state.pickedMaps, state.deciderMap];
        onMapsSelected(match.id, allMaps);
      }
    });
  }, [JSON.stringify(allActiveMatches.map(m => pickbanStates[m.id]?.phase + pickbanStates[m.id]?.deciderMap))]);

  // ── Выбор/бан карты: отправляем на сервер ──
  const handleMapAction = async (matchId: string, mapName: string) => {
    const state = matchStates[matchId];
    if (!state) return;
    if (state.phase === "completed" || state.phase === "decider") return;
    if (state.bannedMaps.includes(mapName) || state.pickedMaps.includes(mapName)) return;
    if (!canUserAct(matchId)) return;
    try {
      await pbAction(matchId, mapName);
      // UI обновится через polling → syncEffect выше
    } catch (e) {
      toast({ title: "Ошибка", description: "Не удалось выполнить действие", variant: "destructive" });
    }
  };

  // Локальный визуальный таймер — тикает каждую секунду независимо от polling
  // При получении данных с сервера matchStates синхронизируется через syncEffect
  useEffect(() => {
    const interval = setInterval(() => {
      setMatchStates(prev => {
        let changed = false;
        const next = { ...prev };
        Object.keys(next).forEach(matchId => {
          const s = next[matchId];
          if (!s || s.phase === "ready" || s.phase === "completed" || s.phase === "decider") return;
          if (s.timeRemaining > 0) {
            next[matchId] = { ...s, timeRemaining: s.timeRemaining - 1 };
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Сброс пик/бана
  const handleReset = async (matchId: string) => {
    try {
      await pbReset(matchId);
      initializedMatchIds.current.delete(matchId);
    } catch (e) {
      console.error("Ошибка сброса:", e);
    }
  };

  // ====== MAP SCORE MODAL STATE ======
  // playerStats: { [playerId]: { kills: string; deaths: string; assists: string } }
  type ModalPlayerStats = Record<string, { kills: string; deaths: string; assists: string }>;

  const [mapScoreModal, setMapScoreModal] = useState<{
    matchId: string;
    mapIndex: number;
    mapName: string;
    mapKey: string;
    scoreA: string;
    scoreB: string;
    playerStats: ModalPlayerStats;
  } | null>(null);

  // Получить упорядоченный список всех 3 карт для матча: [pick1, pick2, decider]
  const getOrderedMaps = (state: PickBanState): string[] => {
    const maps: string[] = [...state.pickedMaps];
    if (state.deciderMap) maps.push(state.deciderMap);
    return maps;
  };

  // Инициализировать пустую статистику для всех игроков матча
  const initPlayerStats = (matchId: string): ModalPlayerStats => {
    const m = allActiveMatches.find(mm => mm.id === matchId);
    if (!m) return {};
    const tA = teams.find(t => t.id === m.teamAId);
    const tB = teams.find(t => t.id === m.teamBId);
    const result: ModalPlayerStats = {};
    [...(tA?.players || []), ...(tB?.players || [])].forEach(p => {
      if (p.name) result[p.id] = { kills: "0", deaths: "0", assists: "0" };
    });
    return result;
  };

  // Обработчик изменения стат игрока в модале
  const updateModalStat = (
    playerId: string,
    field: "kills" | "deaths" | "assists",
    val: string
  ) => {
    setMapScoreModal(prev =>
      prev
        ? {
            ...prev,
            playerStats: {
              ...prev.playerStats,
              [playerId]: { ...(prev.playerStats[playerId] || { kills:"0", deaths:"0", assists:"0" }), [field]: val },
            },
          }
        : prev
    );
  };

  // Обработчик: сохранить результат карты и перейти к следующей
  const handleMapScoreSave = async () => {
    if (!mapScoreModal) return;
    const { matchId, mapIndex, mapKey, scoreA, scoreB, playerStats } = mapScoreModal;
    const sA = parseInt(scoreA) || 0;
    const sB = parseInt(scoreB) || 0;

    // Преобразуем ModalPlayerStats → { [id]: { kills, deaths } } для совместимости с Home
    const statsForHome: Record<string, { kills: number; deaths: number; assists: number }> = {};
    Object.entries(playerStats).forEach(([pid, ps]) => {
      statsForHome[pid] = {
        kills:   parseInt(ps.kills)   || 0,
        deaths:  parseInt(ps.deaths)  || 0,
        assists: parseInt(ps.assists) || 0,
      };
    });

    // Сохраняем счёт карты в матч (Home обновляет scoreA/scoreB и mapResults)
    onSaveMapScore?.(matchId, mapIndex, sA, sB, mapKey, statsForHome);

    // Синхронизируем completedMapIndices на сервере — все клиенты увидят прогресс
    try {
      await pbFetch(`/api/pickban/${matchId}/mapresult`, { mapIndex });
    } catch (e) {
      console.error("Ошибка сохранения результата карты:", e);
    }

    // Обновляем local state: отмечаем карту выполненной, переходим к следующей
    setMatchStates(prev => {
      const cur = prev[matchId];
      if (!cur) return prev;
      const newCompleted = cur.completedMapIndices.includes(mapIndex)
        ? cur.completedMapIndices
        : [...cur.completedMapIndices, mapIndex];
      const totalMaps = getOrderedMaps(cur).length;
      const nextIndex = newCompleted.length < totalMaps ? mapIndex + 1 : mapIndex;
      return {
        ...prev,
        [matchId]: {
          ...cur,
          completedMapIndices: newCompleted,
          currentMapIndex: Math.min(nextIndex, totalMaps - 1),
        },
      };
    });

    toast({ title: "Карта сохранена!", description: `Карта ${mapIndex + 1} (${MAP_NAMES[mapKey] || mapKey}) завершена` });
    setMapScoreModal(null);
  };

  // Открыть модал ввода счёта для карты
  const openMapScoreModal = (matchId: string, mapIndex: number, mapKey: string) => {
    setMapScoreModal({
      matchId,
      mapIndex,
      mapName: MAP_NAMES[mapKey] || mapKey,
      mapKey,
      scoreA: "",
      scoreB: "",
      playerStats: initPlayerStats(matchId),
    });
  };

  // ====== MAP PROGRESS BLOCK (переиспользуемый) ======
  // MapProgressBlock moved to top-level component below

  // Если нет матчей
  if (allActiveMatches.length === 0) {
    return (
      <Card className="border-border bg-card/50">
        <CardContent className="py-8 text-center text-muted-foreground">
          <p>Нет активных матчей</p>
          <p className="text-sm mt-2">Создайте сетку турнира на вкладке "Турнир"</p>
        </CardContent>
      </Card>
    );
  }

  // Для обычного пользователя показываем все его матчи (все раунды)
  if (!isAdmin) {
    // Все матчи где игрок участвует, по порядку раундов
    const userMatches = allActiveMatches.filter(match => {
      const teamA = teams.find(t => t.id === match.teamAId);
      const teamB = teams.find(t => t.id === match.teamBId);
      const allPlayers = [...(teamA?.players || []), ...(teamB?.players || [])];
      return allPlayers.some(p => p.name === user?.username);
    }).sort((a, b) => a.round - b.round);

    if (userMatches.length === 0) {
      return (
        <Card className="border-border bg-card/50">
          <CardContent className="py-8 text-center text-muted-foreground">
            <p>Вы не участвуете ни в одном матче</p>
            <p className="text-sm mt-2">Дождитесь когда ваша команда выйдет в следующий раунд</p>
          </CardContent>
        </Card>
      );
    }

    const roundName: Record<number, string> = { 1: "Четвертьфинал", 2: "Полуфинал", 3: "Финал" };

    // Определяем активный матч — первый незавершённый
    const activeUserMatchId = userMatches.find(m => {
      const s = matchStates[m.id];
      return !s || s.phase !== "completed";
    })?.id ?? userMatches[userMatches.length - 1].id;

    return (
      <div className="space-y-6">
        {/* Уведомление если есть новый матч после первого */}
        {userMatches.length > 1 && (() => {
          const latestIncomplete = userMatches.find(m => {
            const s = matchStates[m.id];
            return !s || s.phase !== "completed";
          });
          if (latestIncomplete && latestIncomplete.round > 1) {
            const teamA = teams.find(t => t.id === latestIncomplete.teamAId);
            const teamB = teams.find(t => t.id === latestIncomplete.teamBId);
            return (
              <div className="flex items-center gap-3 px-4 py-3 rounded-xl border border-yellow-500/40 bg-yellow-500/8 text-yellow-400">
                <span className="text-xl animate-pulse">🔔</span>
                <div>
                  <div className="font-bold text-sm">Ваша команда вышла в {roundName[latestIncomplete.round] ?? `Раунд ${latestIncomplete.round}`}!</div>
                  <div className="text-xs opacity-80">
                    Новый матч против {teamA?.name === teams.find(t => t.players.some(p => p.name === user?.username))?.name ? teamB?.name : teamA?.name} — подтвердите готовность
                  </div>
                </div>
              </div>
            );
          }
          return null;
        })()}

        {userMatches.map(match => {
          const state = matchStates[match.id];
          if (!state) return null;

          const { teamA, teamB, teamACaptain, teamBCaptain, teamAPlayers, teamBPlayers, allPlayers } = getMatchTeams(match.id);
          if (!teamA || !teamB) return null;

          const canAct = canUserAct(match.id);
          const userInMatch = isUserInMatch(match.id);
          const currentPlayer = allPlayers.find(p => p.name === user?.username);
          const isCurrentPlayerReady = currentPlayer ? state.readyPlayers[currentPlayer.id] : false;
          const isCurrentUserCaptainInMatch = currentPlayer?.isCaptain ?? false;
          const isActiveMatch = match.id === activeUserMatchId;
          const isCompleted = state.phase === "completed";

          const isBanPhase = state.phase.includes("ban");
          const isPickPhase = state.phase.includes("pick");
          const availableMaps = MAPS.filter(m => !state.bannedMaps.includes(m) && !state.pickedMaps.includes(m) && m !== state.deciderMap);

          const getPhaseLabel = () => {
            if (state.phase === "ready") return "ОЖИДАНИЕ ИГРОКОВ";
            const phaseLabels: Record<string, string> = {
              "teamA_ban1": `${teamA.name} — БАН 1`,
              "teamB_ban1": `${teamB.name} — БАН 1`,
              "teamA_pick1": `${teamA.name} — ПИК 1`,
              "teamB_pick1": `${teamB.name} — ПИК 2`,
              "teamA_ban2": `${teamA.name} — БАН 2`,
              "teamB_ban2": `${teamB.name} — БАН 2`,
              "decider": "ОПРЕДЕЛЕНИЕ DECIDER",
              "completed": "ЗАВЕРШЕНО"
            };
            return phaseLabels[state.phase];
          };

          const getPhaseTeamColor = () => {
            if (state.phase === "decider") return "#8d22e4";
            if (state.phase === "completed") return "#22c55e";
            if (state.phase === "ready") return "#fbbf24";
            const team = state.currentTurnTeamId === teamA.id ? teamA : teamB;
            return team?.color || "#ea580c";
          };

          const getCurrentTurnCaptainName = () => {
            if (state.currentTurnTeamId === teamA.id) return teamACaptain?.name || "Капитан";
            if (state.currentTurnTeamId === teamB.id) return teamBCaptain?.name || "Капитан";
            return "";
          };

          return (
            <div key={match.id} className={`space-y-6 ${!isActiveMatch ? 'opacity-60' : ''}`}>
              {/* Заголовок матча с раундом */}
              <div className="flex items-center gap-3 flex-wrap">
                <span className={`text-xs font-bold px-2.5 py-1 rounded-full border
                  ${match.round === 3
                    ? 'border-yellow-500/40 text-yellow-500 bg-yellow-500/10'
                    : isActiveMatch
                      ? 'border-primary/50 text-primary bg-primary/10'
                      : 'border-border text-muted-foreground bg-background/50'}`}>
                  {match.round === 3 && '🏆 '}{roundName[match.round] ?? `Раунд ${match.round}`}
                </span>
                <h2 className={`text-2xl font-display font-bold ${!isActiveMatch ? 'text-muted-foreground' : ''}`}>
                  {teamA.name} <span className={isActiveMatch ? "text-primary" : "text-muted-foreground"}>vs</span> {teamB.name}
                </h2>
                {isCompleted && (
                  <span className="ml-auto text-xs text-green-500 font-bold flex items-center gap-1">
                    <Check className="w-3 h-3" /> Пик/Бан завершён
                  </span>
                )}
              </div>

              {/* Если завершён — показываем только итог свёрнуто */}
              {isCompleted && !isActiveMatch ? (
                <Card className="border-border/50 bg-card/30">
                  <CardContent className="py-4">
                    <div className="flex flex-wrap gap-3 items-center">
                      {state.pickedMaps.map((map, idx) => (
                        <div key={map} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-primary/10 border border-primary/20">
                          <img src={MAP_IMAGES[map]} alt={MAP_NAMES[map]} className="w-8 h-8 rounded object-cover" />
                          <div>
                            <div className="text-xs text-muted-foreground">Game {idx + 1}</div>
                            <div className="text-sm font-bold text-primary">{MAP_NAMES[map]}</div>
                          </div>
                        </div>
                      ))}
                      {state.deciderMap && (
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-yellow-500/10 border border-yellow-500/20">
                          <img src={MAP_IMAGES[state.deciderMap]} alt={MAP_NAMES[state.deciderMap]} className="w-8 h-8 rounded object-cover" />
                          <div>
                            <div className="text-xs text-yellow-500/70">Decider</div>
                            <div className="text-sm font-bold text-yellow-500">{MAP_NAMES[state.deciderMap]}</div>
                          </div>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <>
                  {/* Информация о капитанах */}
                  <Card className="border-primary/30 bg-primary/5 backdrop-blur">
                    <CardContent className="pt-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-6">
                          <div className="flex items-center gap-3">
                            <div className="w-3 h-3 rounded-full" style={{ backgroundColor: teamA.color }}></div>
                            <span className="font-semibold">{teamA.name}</span>
                            {teamACaptain ? (
                              <Badge variant="outline" className="bg-yellow-500/10 text-yellow-500 border-yellow-500/30 flex items-center gap-1">
                                <Crown className="w-3 h-3" /> {teamACaptain.name}
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-muted-foreground">Нет капитана</Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="w-3 h-3 rounded-full" style={{ backgroundColor: teamB.color }}></div>
                            <span className="font-semibold">{teamB.name}</span>
                            {teamBCaptain ? (
                              <Badge variant="outline" className="bg-yellow-500/10 text-yellow-500 border-yellow-500/30 flex items-center gap-1">
                                <Crown className="w-3 h-3" /> {teamBCaptain.name}
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-muted-foreground">Нет капитана</Badge>
                            )}
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Статус игроков */}
                  <Card className="border-primary/30 bg-primary/5 backdrop-blur">
                    <CardHeader>
                      <CardTitle className="text-lg">Готовность игроков</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-2 gap-8">
                        <div>
                          <h3 className="font-semibold mb-3" style={{ color: teamA.color }}>{teamA.name}</h3>
                          <div className="space-y-2">
                            {teamAPlayers.map(player => (
                              <div key={player.id} className="flex items-center justify-between p-2 bg-background/50 rounded">
                                <span className="flex items-center gap-2">
                                  {player.isCaptain && <Crown className="w-4 h-4 text-yellow-500" />}
                                  {player.name}
                                  {player.name === user?.username && <Badge>Вы</Badge>}
                                </span>
                                {state.readyPlayers[player.id] ? (
                                  <Badge className="bg-green-500">Готов</Badge>
                                ) : (
                                  <Badge variant="outline">Ожидание</Badge>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                        <div>
                          <h3 className="font-semibold mb-3" style={{ color: teamB.color }}>{teamB.name}</h3>
                          <div className="space-y-2">
                            {teamBPlayers.map(player => (
                              <div key={player.id} className="flex items-center justify-between p-2 bg-background/50 rounded">
                                <span className="flex items-center gap-2">
                                  {player.isCaptain && <Crown className="w-4 h-4 text-yellow-500" />}
                                  {player.name}
                                  {player.name === user?.username && <Badge>Вы</Badge>}
                                </span>
                                {state.readyPlayers[player.id] ? (
                                  <Badge className="bg-green-500">Готов</Badge>
                                ) : (
                                  <Badge variant="outline">Ожидание</Badge>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      {state.phase === "ready" && userInMatch && (
                        <div className="mt-6 space-y-3">
                          {isCurrentUserCaptainInMatch && (
                            <div className="flex items-center justify-center gap-2 p-3 bg-yellow-500/10 border border-yellow-500/20 rounded-lg">
                              <Crown className="w-4 h-4 text-yellow-500" />
                              <span className="text-sm text-yellow-500 font-semibold">Вы капитан — вы управляете пик/баном</span>
                            </div>
                          )}
                          <div className="flex justify-center">
                            {!isCurrentPlayerReady ? (
                              <Button 
                                size="lg" 
                                onClick={() => handleReady(match.id)}
                                className="gap-2 min-w-[160px] min-h-[52px] text-base"
                              >
                                <Check className="w-5 h-5" /> Я готов!
                              </Button>
                            ) : (
                              <div className="text-center space-y-2">
                                <Badge className="bg-green-500 text-base px-4 py-2">✓ Вы готовы</Badge>
                                <p className="text-sm text-muted-foreground">
                                  Ожидание остальных игроков ({Object.keys(state.readyPlayers).length}/{allPlayers.length})
                                </p>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Основная часть пик/бана */}
                  {state.phase !== "ready" && (
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                      {/* Карты и фаза */}
                      <div className="lg:col-span-2 space-y-6">
                        {/* Индикатор фазы */}
                        <Card className={`border-l-4`} style={{ borderLeftColor: getPhaseTeamColor() }}>
                          <CardContent className="pt-6">
                            <div className="flex items-center justify-between">
                              <div>
                                <div className="text-sm text-muted-foreground uppercase tracking-widest mb-2">
                                  {!isAdmin && !canAct ? "Наблюдение" : "Текущий ход"}
                                </div>
                                <h2 className="text-2xl font-display font-bold uppercase tracking-wider" style={{ color: getPhaseTeamColor() }}>
                                  {getPhaseLabel()}
                                </h2>
                                <p className="text-sm text-muted-foreground mt-0.1">
                                  {state.phase === "decider" 
                                    ? "Определение финальной карты..." 
                                    : isBanPhase 
                                    ? "Выберите карту для БАНа" 
                                    : isPickPhase 
                                    ? "Выберите карту для ПИКа" 
                                    : ""}
                                </p>
                                {state.currentTurnTeamId && (canAct || isAdmin) && (
                                  <p className="text-xs mt-2 flex items-center gap-1">
                                    <Crown className="w-3 h-3 text-yellow-500" />
                                    Капитан: {getCurrentTurnCaptainName()}
                                  </p>
                                )}
                              </div>
                              
                              {/* Таймер */}
                              {state.phase !== "completed" && state.phase !== "decider" && (
                                <div className="flex flex-col items-center gap-1 min-w-[80px]">
                                  <Timer className={`w-5 h-5 mb-1 ${state.timeRemaining <= 10 ? 'text-red-500' : 'text-primary'}`} />
                                  <div className={`text-4xl font-display font-bold w-20 text-center tabular-nums ${state.timeRemaining <= 10 ? 'text-red-500 animate-pulse' : 'text-primary'}`}>
                                    {state.timeRemaining}
                                  </div>
                                  <div className="w-20 h-2 bg-border rounded-full overflow-hidden mt-1">
                                    <div 
                                      className={`h-full rounded-full transition-all duration-1000 ${state.timeRemaining <= 10 ? 'bg-red-500' : state.timeRemaining <= 15 ? 'bg-yellow-500' : 'bg-primary'}`}
                                      style={{ width: `${(state.timeRemaining / 30) * 100}%` }}
                                    />
                                  </div>
                                  <div className="text-xs text-muted-foreground">сек</div>
                                </div>
                              )}

                              {state.phase === "decider" && (
                                <div className="flex flex-col items-center">
                                  <Trophy className="w-8 h-8 text-yellow-500 mb-2" />
                                  <div className="text-sm font-bold text-yellow-500">ВЫБОР...</div>
                                </div>
                              )}
                            </div>
                          </CardContent>
                        </Card>

                        {/* Сетка карт */}
                        <Card>
                          <CardHeader>
                            <CardTitle className="text-lg">Пул карт ({availableMaps.length}/7)</CardTitle>
                          </CardHeader>
                          <CardContent>
                            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-4">
                              {MAPS.map(map => {
                                const isBanned = state.bannedMaps.includes(map);
                                const isPicked = state.pickedMaps.includes(map);
                                const isDecider = state.deciderMap === map;
                                const isAvailable = !isBanned && !isPicked && !isDecider;
                                
                                const isClickable = isAvailable && 
                                                  state.phase !== "completed" && 
                                                  state.phase !== "decider" &&
                                                  (canAct || isAdmin);

                                return (
                                  <button
                                    key={map}
                                    onClick={() => handleMapAction(match.id, map)}
                                    disabled={!isClickable}
                                    className={`
                                      relative w-full h-36 md:h-40 rounded-xl border-2 overflow-hidden
                                      transition-all duration-300 select-none
                                      ${isBanned 
                                        ? 'border-red-500/40 opacity-40 grayscale saturate-0 scale-95' 
                                        : isPicked 
                                        ? 'border-green-500 ring-4 ring-green-500/30 scale-[1.03] shadow-[0_0_30px_rgba(34,197,94,0.3)]' 
                                        : isDecider
                                        ? 'border-yellow-500 ring-4 ring-yellow-500/30 scale-[1.03] shadow-[0_0_30px_rgba(234,179,8,0.3)]'
                                        : isClickable
                                        ? 'border-border hover:border-primary hover:scale-[1.04] hover:shadow-[0_0_20px_rgba(234,88,12,0.3)] active:scale-95 cursor-pointer'
                                        : 'border-border/40 opacity-20 cursor-not-allowed'
                                      }
                                    `}
                                  >
                                    <img 
                                      src={MAP_IMAGES[map]}
                                      alt={MAP_NAMES[map]}
                                      className={`absolute inset-0 w-full h-full object-cover transition-all duration-300 ${isBanned ? '' : 'group-hover:scale-110'}`}
                                      onError={(e) => {
                                        e.currentTarget.style.display = 'none';
                                        const parent = e.currentTarget.parentElement;
                                        if (parent) {
                                          parent.style.background = 'linear-gradient(135deg, #2d2d2d, #1a1a1a)';
                                        }
                                      }}
                                    />
                                    
                                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent"></div>
                                    
                                    <div className="absolute inset-0 flex flex-col items-center justify-center p-1">
                                      <span className="text-white font-black text-lg md:text-xl drop-shadow-[0_4px_8px_rgba(0,0,0,0.8)] tracking-wider">
                                        {MAP_NAMES[map]}
                                      </span>
                                      
                                      {isBanned && (
                                        <span className="mt-0.5 px-2 py-1 bg-red-600/90 text-white text-xs font-bold rounded-full shadow-lg backdrop-blur-sm border border-red-400/30">
                                          🥺 БАН
                                        </span>
                                      )}
                                      {isPicked && (
                                        <span className="mt-0.5 px-2 py-1 bg-green-600/90 text-white text-xs font-bold rounded-full shadow-lg backdrop-blur-sm border border-green-400/30">
                                          🫡 ПИК {state.pickedMaps.indexOf(map) + 1}
                                        </span>
                                      )}
                                      {isDecider && (
                                        <span className="mt-0.5 px-2 py-1 bg-yellow-600/90 text-white text-xs font-bold rounded-full shadow-lg backdrop-blur-sm border border-yellow-400/30">
                                          🤝 DECIDER
                                        </span>
                                      )}
                                    </div>

                                    {isPicked && (
                                      <div className="absolute top-1 left-1 w-6 h-6 bg-green-500 rounded-full flex items-center justify-center text-white font-bold text-xs shadow-lg border-2 border-white/30">
                                        {state.pickedMaps.indexOf(map) + 1}
                                      </div>
                                    )}

                                    {isDecider && (
                                      <div className="absolute top-1 left-1 w-6 h-6 bg-yellow-500 rounded-full flex items-center justify-center text-white font-bold text-xs shadow-lg border-2 border-white/30">
                                        👑
                                      </div>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </CardContent>
                        </Card>
                      </div>

                      {/* История */}
                      <div className="space-y-6">
                        <Card className="border-border bg-card/50 backdrop-blur sticky top-6 max-h-96">
                          <CardHeader>
                            <CardTitle className="text-lg">История</CardTitle>
                          </CardHeader>
                          <CardContent>
                            <div className="space-y-2 max-h-64 overflow-y-auto">
                              {state.history.length === 0 ? (
                                <p className="text-sm text-muted-foreground italic">История пока пуста</p>
                              ) : (
                                state.history.map((entry, idx) => {
                                  try {
                                    const historyItem = JSON.parse(entry);
                                    if (historyItem.teamName) {
                                      return (
                                        <div key={idx} className="flex items-start gap-3 p-2 bg-background/50 rounded text-sm">
                                          <div className="text-primary font-bold flex-shrink-0 w-6">{idx + 1}</div>
                                          <div className="text-foreground">
                                            <span className="font-semibold">{historyItem.teamName}</span>{" "}
                                            <span className={historyItem.actionColor}>{historyItem.action}</span>{" "}
                                            <span className="font-bold text-primary">{historyItem.mapName}</span>
                                          </div>
                                        </div>
                                      );
                                    } else if (historyItem.type === 'decider') {
                                      return (
                                        <div key={idx} className="flex items-start gap-3 p-2 bg-yellow-500/10 rounded text-sm border border-yellow-500/30">
                                          <div className="text-yellow-500 font-bold flex-shrink-0 w-6">{idx + 1}</div>
                                          <div className="text-yellow-500">{historyItem.message}</div>
                                        </div>
                                      );
                                    }
                                  } catch {
                                    return null;
                                  }
                                  return null;
                                })
                              )}
                            </div>
                          </CardContent>
                        </Card>

                        {/* Итого */}
                        <Card>
                          <CardHeader>
                            <CardTitle className="text-lg">Итого</CardTitle>
                          </CardHeader>
                          <CardContent className="space-y-4">
                            <div>
                              <div className="text-xs text-muted-foreground uppercase mb-2">Забанено ({state.bannedMaps.length}/4)</div>
                              <div className="space-y-1">
                                {state.bannedMaps.map(map => (
                                  <Badge key={map} variant="secondary" className="block text-center py-1">
                                    {MAP_NAMES[map] || map}
                                  </Badge>
                                ))}
                                {state.bannedMaps.length === 0 && <p className="text-xs text-muted-foreground italic">—</p>}
                              </div>
                            </div>
                            
                            <div>
                              <div className="text-xs text-muted-foreground uppercase mb-2">Выбрано ({state.pickedMaps.length}/2)</div>
                              <div className="space-y-1">
                                {state.pickedMaps.map((map, idx) => (
                                  <Badge key={map} className="block text-center py-1 bg-primary/20 text-primary border-primary/30">
                                    Game {idx + 1}: {MAP_NAMES[map] || map}
                                  </Badge>
                                ))}
                                {state.pickedMaps.length === 0 && <p className="text-xs text-muted-foreground italic">—</p>}
                              </div>
                            </div>

                            {state.deciderMap && (
                              <div>
                                <div className="text-xs text-muted-foreground uppercase mb-2">Decider</div>
                                <Badge className="block text-center py-1 bg-yellow-500/20 text-yellow-500 border-yellow-500/30">
                                  👑 {MAP_NAMES[state.deciderMap] || state.deciderMap}
                                </Badge>
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      </div>
                    </div>
                  )}

                  {/* Завершение — USER VIEW */}
                  {state.phase === "completed" && (
                    <Card className="border-primary/30 bg-primary/10 backdrop-blur">
                      <CardContent className="pt-6">
                        <div className="flex items-center gap-3 mb-2">
                          <CheckCircle2 className="w-6 h-6 text-green-500 flex-shrink-0" />
                          <h3 className="text-2xl font-display font-bold text-primary">Пик/Бан завершен!</h3>
                        </div>
                        <p className="text-sm text-muted-foreground mb-1">
                          Перейдите по ссылке для каждой карты, чтобы создать матч на Cybershoke.
                        </p>

                        <MapProgressBlock
                          matchId={match.id}
                          state={state}
                          teamA={teamA}
                          teamB={teamB}
                          canOpenScore={isAdmin || isUserInMatch(match.id)}
                          onOpenModal={openMapScoreModal}
                          serverState={pickbanStates[match.id]}
                        />

                        {/* Кнопка "Начать заново" — только для админа */}
                        {isAdmin && (
                          <div className="mt-6 flex justify-center">
                            <Button onClick={() => handleReset(match.id)} variant="outline" size="sm">
                              <RotateCcw className="w-4 h-4 mr-2" /> Начать заново
                            </Button>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  // Для админа показываем все матчи
  const roundLabels: Record<number, string> = { 1: "1/4 финала", 2: "Полуфинал", 3: "Финал" };
  const roundShort: Record<number, string> = { 1: "1/4", 2: "1/2", 3: "🏆" };

  // Группируем матчи по раундам
  const matchesByRound = allActiveMatches.reduce((acc, m) => {
    if (!acc[m.round]) acc[m.round] = [];
    acc[m.round].push(m);
    return acc;
  }, {} as Record<number, Match[]>);

  // Новые матчи (стейт fresh — phase=ready и readyPlayers пустой) после первичной инициализации
  const newMatchIds = new Set(
    allActiveMatches
      .filter(m => {
        const s = matchStates[m.id];
        return s && s.phase === "ready" && Object.keys(s.readyPlayers).length === 0 && m.round > 1;
      })
      .map(m => m.id)
  );

  return (
    <div className="space-y-6">
      {/* Уведомление о новых матчах */}
      {newMatchIds.size > 0 && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl border border-yellow-500/30 bg-yellow-500/8 text-yellow-500">
          <span className="text-lg animate-pulse">🔔</span>
          <div>
            <div className="font-bold text-sm">Появились новые матчи!</div>
            <div className="text-xs opacity-75">
              Победители вышли в следующий раунд — ожидается пик/бан
            </div>
          </div>
        </div>
      )}

      <Tabs value={activeMatchId} onValueChange={setActiveMatchId} className="w-full">
        {/* Вкладки сгруппированные по раундам */}
        <div className="space-y-2">
          {Object.entries(matchesByRound)
            .sort(([a], [b]) => Number(a) - Number(b))
            .map(([round, roundMatches]) => (
              <div key={round}>
                <div className="text-[10px] font-black uppercase tracking-[0.15em] text-muted-foreground mb-1 px-1">
                  {roundLabels[Number(round)] ?? `Раунд ${round}`}
                </div>
                <TabsList className="bg-card/50 border border-border w-full flex flex-wrap h-auto">
                  {roundMatches.map((match, index) => {
                    const { teamA, teamB } = getMatchTeams(match.id);
                    const state = matchStates[match.id];
                    const isNew = newMatchIds.has(match.id);
                    const roundMatchIndex = allActiveMatches.filter(m => m.round === match.round).indexOf(match);
                    return (
                      <TabsTrigger
                        key={match.id}
                        value={match.id}
                        className="flex-1 data-[state=active]:bg-primary/20 relative"
                      >
                        <div className="flex items-center gap-1.5 flex-wrap justify-center">
                          <span className="font-semibold">Матч {roundMatchIndex + 1}</span>
                          {state?.phase === "completed" && <Check className="w-3 h-3 text-green-500 flex-shrink-0" />}
                          {isNew && (
                            <span className="w-2 h-2 rounded-full bg-yellow-500 animate-pulse flex-shrink-0" title="Новый матч" />
                          )}
                          {state && state.phase !== "ready" && state.phase !== "completed" && (
                            <span className="w-2 h-2 rounded-full bg-primary animate-pulse flex-shrink-0" title="Идёт пик/бан" />
                          )}
                        </div>
                        <div className="text-xs truncate max-w-[140px] opacity-60">
                          {teamA?.name || 'TBD'} vs {teamB?.name || 'TBD'}
                        </div>
                      </TabsTrigger>
                    );
                  })}
                </TabsList>
              </div>
            ))}
        </div>

        {allActiveMatches.map(match => {
          const state = matchStates[match.id];
          if (!state) return null;
          
          const { teamA, teamB, teamACaptain, teamBCaptain, teamAPlayers, teamBPlayers, allPlayers } = getMatchTeams(match.id);
          if (!teamA || !teamB) return null;
          
          const canAct = canUserAct(match.id);
          const userInMatch = isUserInMatch(match.id);
          
          const isBanPhase = state.phase.includes("ban");
          const isPickPhase = state.phase.includes("pick");
          const availableMaps = MAPS.filter(m => !state.bannedMaps.includes(m) && !state.pickedMaps.includes(m) && m !== state.deciderMap);

          const getPhaseLabel = () => {
            if (state.phase === "ready") return "ОЖИДАНИЕ ИГРОКОВ";
            const phaseLabels: Record<string, string> = {
              "teamA_ban1": `${teamA.name} — БАН 1`,
              "teamB_ban1": `${teamB.name} — БАН 1`,
              "teamA_pick1": `${teamA.name} — ПИК 1`,
              "teamB_pick1": `${teamB.name} — ПИК 2`,
              "teamA_ban2": `${teamA.name} — БАН 2`,
              "teamB_ban2": `${teamB.name} — БАН 2`,
              "decider": "ОПРЕДЕЛЕНИЕ DECIDER",
              "completed": "ЗАВЕРШЕНО"
            };
            return phaseLabels[state.phase];
          };

          const getPhaseTeamColor = () => {
            if (state.phase === "decider") return "#8d22e4";
            if (state.phase === "completed") return "#22c55e";
            if (state.phase === "ready") return "#fbbf24";
            const team = state.currentTurnTeamId === teamA.id ? teamA : teamB;
            return team?.color || "#ea580c";
          };

          const getCurrentTurnCaptainName = () => {
            if (state.currentTurnTeamId === teamA.id) return teamACaptain?.name || "Капитан";
            if (state.currentTurnTeamId === teamB.id) return teamBCaptain?.name || "Капитан";
            return "";
          };

          return (
            <TabsContent key={match.id} value={match.id} className="space-y-6">
              {/* Заголовок матча */}
              <div className="flex items-center justify-between">
                <h2 className="text-2xl font-display font-bold">
                  Матч: {teamA.name} vs {teamB.name}
                </h2>
                {isAdmin && (
                  <Button variant="outline" size="sm" onClick={() => handleReset(match.id)}>
                    <RotateCcw className="w-4 h-4 mr-2" /> Сбросить
                  </Button>
                )}
              </div>

              {/* Информация о капитанах */}
              <Card className="border-primary/30 bg-primary/5 backdrop-blur">
                <CardContent className="pt-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-6">
                      <div className="flex items-center gap-3">
                        <div className="w-3 h-3 rounded-full" style={{ backgroundColor: teamA.color }}></div>
                        <span className="font-semibold">{teamA.name}</span>
                        {teamACaptain ? (
                          <Badge variant="outline" className="bg-yellow-500/10 text-yellow-500 border-yellow-500/30 flex items-center gap-1">
                            <Crown className="w-3 h-3" /> {teamACaptain.name}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-muted-foreground">Нет капитана</Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="w-3 h-3 rounded-full" style={{ backgroundColor: teamB.color }}></div>
                        <span className="font-semibold">{teamB.name}</span>
                        {teamBCaptain ? (
                          <Badge variant="outline" className="bg-yellow-500/10 text-yellow-500 border-yellow-500/30 flex items-center gap-1">
                            <Crown className="w-3 h-3" /> {teamBCaptain.name}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-muted-foreground">Нет капитана</Badge>
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Статус игроков */}
              <Card className="border-primary/30 bg-primary/5 backdrop-blur">
                <CardHeader>
                  <CardTitle className="text-lg">Готовность игроков</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-2 gap-8">
                    <div>
                      <h3 className="font-semibold mb-3" style={{ color: teamA.color }}>{teamA.name}</h3>
                      <div className="space-y-2">
                        {teamAPlayers.map(player => (
                          <div key={player.id} className="flex items-center justify-between p-2 bg-background/50 rounded">
                            <span className="flex items-center gap-2">
                              {player.isCaptain && <Crown className="w-4 h-4 text-yellow-500" />}
                              {player.name}
                              {player.name === user?.username && <Badge>Вы</Badge>}
                            </span>
                            {state.readyPlayers[player.id] ? (
                              <Badge className="bg-green-500">Готов</Badge>
                            ) : (
                              <Badge variant="outline">Ожидание</Badge>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                    <div>
                      <h3 className="font-semibold mb-3" style={{ color: teamB.color }}>{teamB.name}</h3>
                      <div className="space-y-2">
                        {teamBPlayers.map(player => (
                          <div key={player.id} className="flex items-center justify-between p-2 bg-background/50 rounded">
                            <span className="flex items-center gap-2">
                              {player.isCaptain && <Crown className="w-4 h-4 text-yellow-500" />}
                              {player.name}
                              {player.name === user?.username && <Badge>Вы</Badge>}
                            </span>
                            {state.readyPlayers[player.id] ? (
                              <Badge className="bg-green-500">Готов</Badge>
                            ) : (
                              <Badge variant="outline">Ожидание</Badge>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {state.phase === "ready" && (
                    <div className="mt-6 flex gap-4 justify-center">
                      <Button
                        size="lg"
                        onClick={async () => {
                          try {
                            await Promise.all(allPlayers.map(p => pbReady(match.id, p.id)));
                            toast({ title: "Все игроки отмечены", description: "Все игроки теперь готовы" });
                          } catch (e) {
                            toast({ title: "Ошибка", description: "Не удалось отметить готовность", variant: "destructive" });
                          }
                        }}
                        variant="secondary"
                      >
                        Отметить всех готовыми
                      </Button>

                      <Button
                        size="lg"
                        onClick={async () => {
                          try {
                            await Promise.all(allPlayers.map(p => pbReady(match.id, p.id)));
                            await pbStart(match.id);
                            toast({ title: "Принудительный старт", description: "Пик/Бан начат администратором" });
                          } catch (e) {
                            toast({ title: "Ошибка", description: "Не удалось запустить", variant: "destructive" });
                          }
                        }}
                        className="gap-2"
                      >
                        Начать пик/бан
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Основная часть пик/бана */}
              {state.phase !== "ready" && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* Карты и фаза */}
                  <div className="lg:col-span-2 space-y-6">
                    {/* Индикатор фазы */}
                    <Card className={`border-l-4`} style={{ borderLeftColor: getPhaseTeamColor() }}>
                      <CardContent className="pt-6">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="text-sm text-muted-foreground uppercase tracking-widest mb-2">
                              Текущий ход
                            </div>
                            <h2 className="text-2xl font-display font-bold uppercase tracking-wider" style={{ color: getPhaseTeamColor() }}>
                              {getPhaseLabel()}
                            </h2>
                            <p className="text-sm text-muted-foreground mt-0.1">
                              {state.phase === "decider" 
                                ? "Определение финальной карты..." 
                                : isBanPhase 
                                ? "Выберите карту для БАНа" 
                                : isPickPhase 
                                ? "Выберите карту для ПИКа" 
                                : ""}
                            </p>
                            {state.currentTurnTeamId && (canAct || isAdmin) && (
                              <p className="text-xs mt-2 flex items-center gap-1">
                                <Crown className="w-3 h-3 text-yellow-500" />
                                Капитан: {getCurrentTurnCaptainName()}
                              </p>
                            )}
                          </div>
                          
                          {/* Таймер */}
                          {state.phase !== "completed" && state.phase !== "decider" && (
                            <div className="flex flex-col items-center gap-1 min-w-[80px]">
                              <Timer className={`w-5 h-5 mb-1 ${state.timeRemaining <= 10 ? 'text-red-500' : 'text-primary'}`} />
                              <div className={`text-4xl font-display font-bold w-20 text-center tabular-nums ${state.timeRemaining <= 10 ? 'text-red-500 animate-pulse' : 'text-primary'}`}>
                                {state.timeRemaining}
                              </div>
                              <div className="w-20 h-2 bg-border rounded-full overflow-hidden mt-1">
                                <div 
                                  className={`h-full rounded-full transition-all duration-1000 ${state.timeRemaining <= 10 ? 'bg-red-500' : state.timeRemaining <= 15 ? 'bg-yellow-500' : 'bg-primary'}`}
                                  style={{ width: `${(state.timeRemaining / 30) * 100}%` }}
                                />
                              </div>
                              <div className="text-xs text-muted-foreground">сек</div>
                            </div>
                          )}

                          {state.phase === "decider" && (
                            <div className="flex flex-col items-center">
                              <Trophy className="w-8 h-8 text-yellow-500 mb-2" />
                              <div className="text-sm font-bold text-yellow-500">ВЫБОР...</div>
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>

                    {/* Сетка карт */}
                    <Card>
                      <CardHeader>
                        <CardTitle className="text-lg">Пул карт ({availableMaps.length}/7)</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-4">
                          {MAPS.map(map => {
                            const isBanned = state.bannedMaps.includes(map);
                            const isPicked = state.pickedMaps.includes(map);
                            const isDecider = state.deciderMap === map;
                            const isAvailable = !isBanned && !isPicked && !isDecider;
                            
                            const isClickable = isAvailable && 
                                              state.phase !== "completed" && 
                                              state.phase !== "decider" &&
                                              (canAct || isAdmin);

                            return (
                              <button
                                key={map}
                                onClick={() => handleMapAction(match.id, map)}
                                disabled={!isClickable}
                                className={`
                                  relative w-full h-36 md:h-40 rounded-xl border-2 overflow-hidden
                                  transition-all duration-300 select-none
                                  ${isBanned 
                                    ? 'border-red-500/40 opacity-40 grayscale saturate-0 scale-95' 
                                    : isPicked 
                                    ? 'border-green-500 ring-4 ring-green-500/30 scale-[1.03] shadow-[0_0_30px_rgba(34,197,94,0.3)]' 
                                    : isDecider
                                    ? 'border-yellow-500 ring-4 ring-yellow-500/30 scale-[1.03] shadow-[0_0_30px_rgba(234,179,8,0.3)]'
                                    : isClickable
                                    ? 'border-border hover:border-primary hover:scale-[1.04] hover:shadow-[0_0_20px_rgba(234,88,12,0.3)] active:scale-95 cursor-pointer'
                                    : 'border-border/40 opacity-20 cursor-not-allowed'
                                  }
                                `}
                              >
                                <img 
                                  src={MAP_IMAGES[map]}
                                  alt={MAP_NAMES[map]}
                                  className="absolute inset-0 w-full h-full object-cover"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                    const parent = e.currentTarget.parentElement;
                                    if (parent) {
                                      parent.style.background = 'linear-gradient(135deg, #2d2d2d, #1a1a1a)';
                                    }
                                  }}
                                />
                                
                                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent"></div>
                                
                                <div className="absolute inset-0 flex flex-col items-center justify-center p-1">
                                  <span className="text-white font-black text-lg md:text-xl drop-shadow-[0_4px_8px_rgba(0,0,0,0.8)] tracking-wider">
                                    {MAP_NAMES[map]}
                                  </span>
                                  
                                  {isBanned && (
                                    <span className="mt-0.5 px-2 py-1 bg-red-600/90 text-white text-xs font-bold rounded-full shadow-lg backdrop-blur-sm border border-red-400/30">
                                      🥺 БАН
                                    </span>
                                  )}
                                  {isPicked && (
                                    <span className="mt-0.5 px-2 py-1 bg-green-600/90 text-white text-xs font-bold rounded-full shadow-lg backdrop-blur-sm border border-green-400/30">
                                      🫡 ПИК {state.pickedMaps.indexOf(map) + 1}
                                    </span>
                                  )}
                                  {isDecider && (
                                    <span className="mt-0.5 px-2 py-1 bg-yellow-600/90 text-white text-xs font-bold rounded-full shadow-lg backdrop-blur-sm border border-yellow-400/30">
                                      🤝 DECIDER
                                    </span>
                                  )}
                                </div>

                                {isPicked && (
                                  <div className="absolute top-1 left-1 w-6 h-6 bg-green-500 rounded-full flex items-center justify-center text-white font-bold text-xs shadow-lg border-2 border-white/30">
                                    {state.pickedMaps.indexOf(map) + 1}
                                  </div>
                                )}

                                {isDecider && (
                                  <div className="absolute top-1 left-1 w-6 h-6 bg-yellow-500 rounded-full flex items-center justify-center text-white font-bold text-xs shadow-lg border-2 border-white/30">
                                    👑
                                  </div>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </CardContent>
                    </Card>
                  </div>

                  {/* История */}
                  <div className="space-y-6">
                    <Card className="border-border bg-card/50 backdrop-blur sticky top-6 max-h-96">
                      <CardHeader>
                        <CardTitle className="text-lg">История</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div className="space-y-2 max-h-64 overflow-y-auto">
                          {state.history.length === 0 ? (
                            <p className="text-sm text-muted-foreground italic">История пока пуста</p>
                          ) : (
                            state.history.map((entry, idx) => {
                              try {
                                const historyItem = JSON.parse(entry);
                                if (historyItem.teamName) {
                                  return (
                                    <div key={idx} className="flex items-start gap-3 p-2 bg-background/50 rounded text-sm">
                                      <div className="text-primary font-bold flex-shrink-0 w-6">{idx + 1}</div>
                                      <div className="text-foreground">
                                        <span className="font-semibold">{historyItem.teamName}</span>{" "}
                                        <span className={historyItem.actionColor}>{historyItem.action}</span>{" "}
                                        <span className="font-bold text-primary">{historyItem.mapName}</span>
                                      </div>
                                    </div>
                                  );
                                } else if (historyItem.type === 'decider') {
                                  return (
                                    <div key={idx} className="flex items-start gap-3 p-2 bg-yellow-500/10 rounded text-sm border border-yellow-500/30">
                                      <div className="text-yellow-500 font-bold flex-shrink-0 w-6">{idx + 1}</div>
                                      <div className="text-yellow-500">{historyItem.message}</div>
                                    </div>
                                  );
                                }
                              } catch {
                                return null;
                              }
                              return null;
                            })
                          )}
                        </div>
                      </CardContent>
                    </Card>

                    {/* Итого */}
                    <Card>
                      <CardHeader>
                        <CardTitle className="text-lg">Итого</CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <div>
                          <div className="text-xs text-muted-foreground uppercase mb-2">Забанено ({state.bannedMaps.length}/4)</div>
                          <div className="space-y-1">
                            {state.bannedMaps.map(map => (
                              <Badge key={map} variant="secondary" className="block text-center py-1">
                                {MAP_NAMES[map] || map}
                              </Badge>
                            ))}
                            {state.bannedMaps.length === 0 && <p className="text-xs text-muted-foreground italic">—</p>}
                          </div>
                        </div>
                        
                        <div>
                          <div className="text-xs text-muted-foreground uppercase mb-2">Выбрано ({state.pickedMaps.length}/2)</div>
                          <div className="space-y-1">
                            {state.pickedMaps.map((map, idx) => (
                              <Badge key={map} className="block text-center py-1 bg-primary/20 text-primary border-primary/30">
                                Game {idx + 1}: {MAP_NAMES[map] || map}
                              </Badge>
                            ))}
                            {state.pickedMaps.length === 0 && <p className="text-xs text-muted-foreground italic">—</p>}
                          </div>
                        </div>

                        {state.deciderMap && (
                          <div>
                            <div className="text-xs text-muted-foreground uppercase mb-2">Decider</div>
                            <Badge className="block text-center py-1 bg-yellow-500/20 text-yellow-500 border-yellow-500/30">
                              👑 {MAP_NAMES[state.deciderMap] || state.deciderMap}
                            </Badge>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </div>
                </div>
              )}

              {/* Завершение — ADMIN VIEW */}
              {state.phase === "completed" && (
                <Card className="border-primary/30 bg-primary/10 backdrop-blur">
                  <CardContent className="pt-6">
                    <div className="flex items-center gap-3 mb-2">
                      <CheckCircle2 className="w-6 h-6 text-green-500 flex-shrink-0" />
                      <h3 className="text-2xl font-display font-bold text-primary">Пик/Бан завершен!</h3>
                      {isAdmin && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleReset(match.id)}
                          className="ml-auto"
                        >
                          <RotateCcw className="w-4 h-4 mr-2" /> Начать заново
                        </Button>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground mb-1">
                      Управляйте картами: создавайте матчи на Cybershoke и вводите счёт после каждой карты.
                    </p>

                    <MapProgressBlock
                      matchId={match.id}
                      state={state}
                      teamA={teamA}
                      teamB={teamB}
                      canOpenScore={isAdmin || isUserInMatch(match.id)}
                      onOpenModal={openMapScoreModal}
                      serverState={pickbanStates[match.id]}
                    />
                  </CardContent>
                </Card>
              )}
            </TabsContent>
          );
        })}
      </Tabs>

      {/* ====== MAP SCORE MODAL ====== */}
      {mapScoreModal && (() => {
        const matchState = matchStates[mapScoreModal.matchId];
        const modalMatch = allActiveMatches.find(m => m.id === mapScoreModal.matchId);
        const tA = modalMatch ? teams.find(t => t.id === modalMatch.teamAId) : null;
        const tB = modalMatch ? teams.find(t => t.id === modalMatch.teamBId) : null;
        const totalMaps = matchState ? getOrderedMaps(matchState).length : 3;
        const isLastMap = mapScoreModal.mapIndex + 1 >= totalMaps;

        const renderTeamStats = (team: Team | null | undefined) => {
          if (!team) return null;
          const named = team.players.filter(p => p.name);
          if (!named.length) return null;
          return (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider" style={{ color: team.color }}>
                <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: team.color }} />
                {team.name}
              </div>
              <div className="rounded-lg border border-border overflow-hidden">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted/30">
                      <th className="text-left py-1.5 px-3 font-medium text-muted-foreground">Игрок</th>
                      <th className="text-center py-1.5 px-2 font-medium text-muted-foreground w-14">💀 K</th>
                      <th className="text-center py-1.5 px-2 font-medium text-muted-foreground w-14">🪦 D</th>
                      <th className="text-center py-1.5 px-2 font-medium text-muted-foreground w-14">🤝 A</th>
                      <th className="text-center py-1.5 px-2 font-medium text-muted-foreground w-16">K/D</th>
                    </tr>
                  </thead>
                  <tbody>
                    {named.map(player => {
                      const ps = mapScoreModal.playerStats[player.id] || { kills: "0", deaths: "0", assists: "0" };
                      const k = parseInt(ps.kills) || 0;
                      const d = parseInt(ps.deaths) || 0;
                      const kd = d === 0 ? (k > 0 ? k.toFixed(2) : "—") : (k / d).toFixed(2);
                      const kdColor = d === 0 ? "" : k / d >= 1.5 ? "text-green-400" : k / d < 0.8 ? "text-red-400" : "text-primary";
                      return (
                        <tr key={player.id} className="border-b border-border/40 last:border-0 hover:bg-muted/20 transition-colors">
                          <td className="py-1.5 px-3">
                            <div className="flex items-center gap-1.5">
                              {player.isCaptain && <Crown className="w-3 h-3 text-yellow-500 flex-shrink-0" />}
                              <span className="font-medium truncate max-w-[90px]">{player.name}</span>
                            </div>
                          </td>
                          <td className="py-1 px-1">
                            <input
                              type="number" min="0" max="99"
                              value={ps.kills}
                              onChange={e => updateModalStat(player.id, "kills", e.target.value)}
                              className="w-full text-center h-7 rounded border border-border bg-background text-sm font-bold outline-none focus:border-primary transition-colors"
                            />
                          </td>
                          <td className="py-1 px-1">
                            <input
                              type="number" min="0" max="99"
                              value={ps.deaths}
                              onChange={e => updateModalStat(player.id, "deaths", e.target.value)}
                              className="w-full text-center h-7 rounded border border-border bg-background text-sm font-bold outline-none focus:border-primary transition-colors"
                            />
                          </td>
                          <td className="py-1 px-1">
                            <input
                              type="number" min="0" max="99"
                              value={ps.assists}
                              onChange={e => updateModalStat(player.id, "assists", e.target.value)}
                              className="w-full text-center h-7 rounded border border-border bg-background text-sm font-bold outline-none focus:border-primary transition-colors"
                            />
                          </td>
                          <td className={`py-1.5 px-2 text-center font-display font-bold text-sm ${kdColor}`}>{kd}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        };

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
            onClick={() => setMapScoreModal(null)}
          >
            <div
              className="bg-card border border-border rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
              onClick={e => e.stopPropagation()}
            >
              {/* ─── Header ─── */}
              <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-4 border-b border-border flex-shrink-0">
                <div>
                  <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1 flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5" />
                    Карта {mapScoreModal.mapIndex + 1} из {totalMaps}
                    {isLastMap && (
                      <span className="px-1.5 py-0.5 rounded bg-yellow-500/15 text-yellow-500 border border-yellow-500/25 text-[10px] font-bold">DECIDER</span>
                    )}
                  </div>
                  <h3 className="text-xl font-display font-bold">{mapScoreModal.mapName}</h3>
                </div>
                <button onClick={() => setMapScoreModal(null)} className="text-muted-foreground hover:text-foreground transition-colors p-1 mt-1 flex-shrink-0">✕</button>
              </div>

              {/* ─── Scrollable body ─── */}
              <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">

                {/* Cybershoke link */}
                {MAP_LINKS[mapScoreModal.mapKey] && (
                  <a
                    href={MAP_LINKS[mapScoreModal.mapKey]}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 w-full px-4 py-2.5 rounded-xl border border-primary/30 bg-primary/8 text-primary hover:bg-primary/15 transition-all text-sm font-semibold"
                  >
                    <ExternalLink className="w-4 h-4 flex-shrink-0" />
                    Создать матч на Cybershoke — {mapScoreModal.mapName}
                    <ChevronRight className="w-4 h-4 ml-auto flex-shrink-0" />
                  </a>
                )}

                {/* Score row */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs text-muted-foreground font-medium uppercase tracking-wider flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: tA?.color || "#888" }} />
                      {tA?.name || "Команда A"}
                    </label>
                    <input
                      type="number" min={0} max={30}
                      value={mapScoreModal.scoreA}
                      onChange={e => setMapScoreModal(prev => prev ? { ...prev, scoreA: e.target.value } : prev)}
                      placeholder="0"
                      className="w-full text-center text-3xl font-display font-bold h-16 bg-background border border-border rounded-xl outline-none focus:border-primary transition-colors"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-muted-foreground font-medium uppercase tracking-wider flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: tB?.color || "#888" }} />
                      {tB?.name || "Команда B"}
                    </label>
                    <input
                      type="number" min={0} max={30}
                      value={mapScoreModal.scoreB}
                      onChange={e => setMapScoreModal(prev => prev ? { ...prev, scoreB: e.target.value } : prev)}
                      placeholder="0"
                      className="w-full text-center text-3xl font-display font-bold h-16 bg-background border border-border rounded-xl outline-none focus:border-primary transition-colors"
                    />
                  </div>
                </div>

                {/* Player stats */}
                <div className="space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                    <Users className="w-3.5 h-3.5" /> Статистика игроков
                  </div>
                  {renderTeamStats(tA)}
                  {renderTeamStats(tB)}
                </div>
              </div>

              {/* ─── Footer ─── */}
              <div className="flex gap-3 px-6 py-4 border-t border-border flex-shrink-0 bg-background/50">
                <Button variant="outline" className="flex-1" onClick={() => setMapScoreModal(null)}>
                  Отмена
                </Button>
                <Button
                  className="flex-2 gap-2 min-w-[180px]"
                  onClick={handleMapScoreSave}
                  disabled={mapScoreModal.scoreA === "" || mapScoreModal.scoreB === ""}
                >
                  <Check className="w-4 h-4" />
                  {isLastMap
                    ? "Завершить матч"
                    : `Сохранить → карта ${mapScoreModal.mapIndex + 2}`}
                </Button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}