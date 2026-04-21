import { useState, useEffect, useRef, useCallback, useMemo, Dispatch, SetStateAction, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Timer,
  RotateCcw,
  Trophy,
  Crown,
  Users,
  Check,
  Wand2,
  CheckCircle2,
  ExternalLink,
  ChevronRight,
  MapPin,
  Keyboard,
  Maximize2,
  Minimize2,
  Gauge,
  Eye,
} from "lucide-react";
import { useAuth } from "@/components/Auth";
import { useToast } from "@/hooks/use-toast";

// ========== PICKBAN API HELPERS ==========
async function pbFetch(path: string, body?: object) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let payload: any = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }

  if (!res.ok) {
    const message = payload?.error?.message || payload?.message || `HTTP ${res.status}`;
    throw new Error(message);
  }

  if (payload && typeof payload === "object" && "ok" in payload) {
    if (payload.ok) return payload.data;
    throw new Error(payload.error?.message || "Unknown API error");
  }

  return payload;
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
const pbLinkLobby = (matchId: string, lobbyId: number | null, autoSync = true) =>
  pbFetch(`/api/matches/${matchId}/cybershoke-link`, { lobbyId, autoSync });

// ========== РўРРџР« ==========
type Player = { id: string; name: string; isCaptain?: boolean };
type Team = { id: string; name: string; color: string; players: Player[]; captainId?: string };
type PlayerStats = { kills: number; deaths: number; assists?: number };
type MatchStats = Record<string, PlayerStats>;
type MapResult = { map: string; scoreA: number; scoreB: number; stats: MatchStats };

export type Match = {
  id: string;
  round: number;
  stage?: "swiss" | "playoff";
  matchIndex: number;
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

export type PickBanState = {
  teamAId: string;
  teamBId: string;
  phase:
    | "ready"
    | "teamA_ban1"
    | "teamB_ban1"
    | "teamA_pick1"
    | "teamB_pick1"
    | "teamA_pick3"
    | "teamB_pick4"
    | "teamA_ban2"
    | "teamB_ban2"
    | "decider"
    | "completed";
  bannedMaps: string[];
  pickedMaps: string[];
  deciderMap: string | null;
  timeRemaining: number;
  history: string[];
  currentTurnTeamId: string | null;
  readyPlayers: Record<string, boolean>;
  timerStarted: boolean;
  // РџСЂРѕРіСЂРµСЃСЃ РїРѕ РєР°СЂС‚Р°Рј РїРѕСЃР»Рµ Р·Р°РІРµСЂС€РµРЅРёСЏ РїРёРє/Р±Р°РЅР°
  currentMapIndex: number;           // 0, 1, 2 вЂ” РєР°РєР°СЏ РєР°СЂС‚Р° СЃРµР№С‡Р°СЃ Р°РєС‚РёРІРЅР°
  completedMapIndices: number[];     // РёРЅРґРµРєСЃС‹ РєР°СЂС‚, РґР»СЏ РєРѕС‚РѕСЂС‹С… СѓР¶Рµ РІРІРµРґС‘РЅ СЃС‡С‘С‚
};

// РўРёРї РґР»СЏ РѕР±СЉРµРєС‚Р° СЃ СЃРѕСЃС‚РѕСЏРЅРёСЏРјРё РјР°С‚С‡РµР№
export type MatchStates = Record<string, PickBanState>;

// ========== Semifinal ==========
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

const isFinalPickbanMatch = (match: Match): boolean => match.round === 3 && match.stage !== "swiss";
const getExpectedPickCount = (match: Match): number => (isFinalPickbanMatch(match) ? 4 : 2);
const getExpectedBanCount = (match: Match): number => (isFinalPickbanMatch(match) ? 2 : 4);

const getPhaseLabels = (
  teamAName: string,
  teamBName: string,
  isFinal: boolean,
): Record<string, string> => ({
  teamA_ban1: `${teamAName} - BAN 1`,
  teamB_ban1: `${teamBName} - ${isFinal ? "BAN 2" : "BAN 1"}`,
  teamA_pick1: `${teamAName} - PICK 1`,
  teamB_pick1: `${teamBName} - PICK 2`,
  teamA_pick3: `${teamAName} - ${isFinal ? "PICK 1" : "PICK 3"}`,
  teamB_pick4: `${teamBName} - ${isFinal ? "PICK 2" : "PICK 4"}`,
  teamA_ban2: `${teamAName} - BAN 2`,
  teamB_ban2: `${teamBName} - BAN 2`,
  decider: "ДЕСАЙДЕР",
  completed: "ЗАВЕРШЕНО",
});

const getPickBadgeNumber = (match: Match, pickIndex: number): number => {
  if (!isFinalPickbanMatch(match)) return pickIndex + 1;
  if (pickIndex < 2) return pickIndex + 1;
  return pickIndex - 1;
};

// ========== РЎРЎР«Р›РљР РќРђ РљРђР РўР« (Р·Р°РјРµРЅРёС‚Рµ РЅР° СЂРµР°Р»СЊРЅС‹Рµ СЃСЃС‹Р»РєРё) ==========
const MAP_LINKS: Record<string, string> = {
  "de_nuke":            "https://cybershoke.net/ru/match/6816820",
  "de_inferno":         "https://cybershoke.net/ru/match/6816820",
  "de_dust2_wingman":   "https://cybershoke.net/ru/match/6816820",
  "de_mirage_wingman":  "https://cybershoke.net/ru/match/6816820",
  "de_anubis_wingman":  "https://cybershoke.net/ru/match/6816820",
  "de_overpass":        "https://cybershoke.net/ru/match/6816820",
  "de_lake":            "https://cybershoke.net/ru/match/6816820",
};

// Р¤СѓРЅРєС†РёСЏ РґР»СЏ СЃР»СѓС‡Р°Р№РЅРѕРіРѕ РІС‹Р±РѕСЂР° РєР°СЂС‚С‹
const getRandomMap = (availableMaps: string[]): string | null => {
  if (availableMaps.length === 0) return null;
  const randomIndex = Math.floor(Math.random() * availableMaps.length);
  return availableMaps[randomIndex];
};

interface PickBanProps {
  teams: Team[];
  matches: Match[];
  pickbanStates: Record<string, PickBanState>; // СЃС‚РµР№С‚ РїРёРє/Р±Р°РЅР° СЃ СЃРµСЂРІРµСЂР°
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
  // РСЃРїРѕР»СЊР·СѓРµРј СЃРµСЂРІРµСЂРЅС‹Р№ СЃС‚РµР№С‚ РґР»СЏ completedMapIndices Рё currentMapIndex вЂ” РѕРЅРё С‚РѕС‡РЅРµРµ
  const completedMapIndices = serverState?.completedMapIndices ?? state.completedMapIndices;
  const activeIdx = serverState?.currentMapIndex ?? state.currentMapIndex;

  if (orderedMaps.length === 0) return null;

  return (
    <div className="mt-6 space-y-4">
      {/* РџСЂРѕРіСЂРµСЃСЃ-Р·Р°РіРѕР»РѕРІРѕРє */}
      <div className="flex items-center gap-3">
        <MapPin className="w-5 h-5 text-primary" />
        <span className="font-semibold text-base">Прогресс карт матча</span>
        <Badge variant="outline" className="ml-auto text-xs">
          {state.completedMapIndices.length}/{orderedMaps.length} сыграно
        </Badge>
      </div>

      {/* РљР°СЂС‚РѕС‡РєРё РєР°СЂС‚ */}
      <div className="space-y-3">
        {orderedMaps.map((mapKey, idx) => {
          const isDeciderMap = state.deciderMap === mapKey;
          const isCompleted = completedMapIndices.includes(idx);
          const isActive = idx === activeIdx && !isCompleted;
          const isLocked = idx > activeIdx && !isCompleted;
          const mapLink = MAP_LINKS[mapKey];
          const mapLabel = isDeciderMap ? "Десайдер" : `Карта ${idx + 1}`;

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
                {/* РџСЂРµРІСЊСЋ РєР°СЂС‚С‹ */}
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

                {/* РРЅС„РѕСЂРјР°С†РёСЏ */}
                <div className="flex-1 px-4 py-3">
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border
                      ${isDeciderMap
                        ? "text-yellow-500 border-yellow-500/30 bg-yellow-500/10"
                        : "text-primary border-primary/30 bg-primary/10"}`}>
                      {mapLabel}
                    </span>
                    {isCompleted && (
                      <Badge className="bg-green-500 text-xs">Сыграна</Badge>
                    )}
                    {isActive && (
                      <Badge className="text-xs animate-pulse">Идёт</Badge>
                    )}
                    {isLocked && (
                      <span className="text-xs text-muted-foreground">Ожидание</span>
                    )}
                  </div>
                  <div className="font-bold text-lg">{MAP_NAMES[mapKey]}</div>
                  <div className="text-xs text-muted-foreground">Карта {idx + 1} из {orderedMaps.length}</div>
                </div>

                {/* Р”РµР№СЃС‚РІРёСЏ */}
                <div className="flex flex-col items-end gap-2 px-4 py-3 flex-shrink-0">
                  {/* РЎСЃС‹Р»РєР° РЅР° РјР°С‚С‡ */}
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

                        {/* Кнопка перезапуска - только для админа */}
                  {(isActive || isCompleted) && canOpenScore && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-xs h-7 px-3"
                      onClick={() => onOpenModal(matchId, idx, mapKey)}
                    >
                      {isCompleted ? "Изменить счёт" : "Ввести счёт ->"}
                    </Button>
                  )}

                  {/* РРЅРґРёРєР°С‚РѕСЂ РЅРѕРјРµСЂР° */}
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black border-2
                    ${isCompleted
                      ? "bg-green-500 border-green-400 text-white"
                      : isActive
                      ? "bg-primary border-primary/60 text-white"
                      : "bg-background border-border text-muted-foreground"}`}>
                    {isCompleted ? "?" : idx + 1}
                  </div>
                </div>
              </div>

              {/* РђРєС‚РёРІРЅР°СЏ РєР°СЂС‚Р° вЂ” РІС‹РґРµР»СЏРµРј РіР»Рѕ */}
              {isActive && (
                <div className="absolute inset-x-0 bottom-0 h-0.5 bg-gradient-to-r from-transparent via-primary to-transparent" />
              )}
            </div>
          );
        })}
      </div>

      {/* Р’СЃРµ РєР°СЂС‚С‹ СЃС‹РіСЂР°РЅС‹ */}
      {completedMapIndices.length === orderedMaps.length && orderedMaps.length > 0 && (
        <div className="flex items-center gap-3 p-3 rounded-xl border border-green-500/30 bg-green-500/8 text-green-400">
          <Trophy className="w-5 h-5 flex-shrink-0" />
          <span className="font-semibold text-sm">Все карты сыграны. Матч завершён.</span>
        </div>
      )}
    </div>
  );
};

export default function PickBan({ teams, matches, pickbanStates, onMapsSelected, onSaveMapScore, matchStates, setMatchStates }: PickBanProps) {
  const { user, isAdmin } = useAuth();
  const { toast } = useToast();
  
  // РњР°С‚С‡Рё РґР»СЏ РїРёРє/Р±Р°РЅР°: РѕР±Рµ РєРѕРјР°РЅРґС‹ РѕРїСЂРµРґРµР»РµРЅС‹, РїРѕР±РµРґРёС‚РµР»СЊ РµС‰С‘ РќР• РѕРїСЂРµРґРµР»С‘РЅ
  // winnerId !== null РѕР·РЅР°С‡Р°РµС‚ С‡С‚Рѕ РјР°С‚С‡ СѓР¶Рµ СЃС‹РіСЂР°РЅ вЂ” РїРёРє/Р±Р°РЅ РґР»СЏ РЅРµРіРѕ РЅРµ РЅСѓР¶РµРЅ
  const allActiveMatches: Match[] = matches.filter((m: Match): m is Match => 
    m.teamAId !== null && m.teamBId !== null && m.winnerId === null
  );

  // matchStates Р¶РёРІС‘С‚ РІ Home вЂ” РЅРµ С‚РµСЂСЏРµС‚СЃСЏ РїСЂРё РїРµСЂРµРєР»СЋС‡РµРЅРёРё РІРєР»Р°РґРѕРє
  const [activeMatchId, setActiveMatchId] = useState<string>("");
  const [initialized, setInitialized] = useState(false);
  const [isRefereeMode, setIsRefereeMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (!isAdmin && isRefereeMode) {
      setIsRefereeMode(false);
    }
  }, [isAdmin, isRefereeMode]);

  const userVisibleMatches = useMemo(() => {
    if (isAdmin) return allActiveMatches;
    if (!user) return allActiveMatches;

    const participantMatches = allActiveMatches.filter((match) => {
      const teamA = teams.find((team) => team.id === match.teamAId);
      const teamB = teams.find((team) => team.id === match.teamBId);
      return [...(teamA?.players || []), ...(teamB?.players || [])].some(
        (player) => player.name === user.username,
      );
    });

    if (participantMatches.length > 0) return participantMatches;

    const finalMatches = allActiveMatches.filter((match) => isFinalPickbanMatch(match));
    if (finalMatches.length > 0) return finalMatches;

    return allActiveMatches;
  }, [allActiveMatches, isAdmin, teams, user]);

  // РќР°С…РѕРґРёРј РјР°С‚С‡ РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ РІ Р»СЋР±РѕРј СЂР°СѓРЅРґРµ вЂ” РѕР±С‹С‡РЅР°СЏ РїРµСЂРµРјРµРЅРЅР°СЏ, РЅРµ С…СѓРє
  const userMatch = (() => {
    if (!user) return undefined;
    const candidates = allActiveMatches.filter(match => {
      const teamA = teams.find(t => t.id === match.teamAId);
      const teamB = teams.find(t => t.id === match.teamBId);
      const allPlayers = [...(teamA?.players || []), ...(teamB?.players || [])];
      return allPlayers.some(p => p.name === user.username);
    });
    // РџСЂРёРѕСЂРёС‚РµС‚: РЅРµР·Р°РІРµСЂС€С‘РЅРЅС‹Р№ РїРёРє/Р±Р°РЅ (РЅРµС‚ СЃС‚РµР№С‚Р° РёР»Рё С„Р°Р·Р° РЅРµ completed)
    const incomplete = candidates.find(m => {
      const state = matchStates[m.id];
      return !state || state.phase !== "completed";
    });
    return incomplete ?? candidates[candidates.length - 1];
  })();

  // РРЅРёС†РёР°Р»РёР·Р°С†РёСЏ: РїСЂРё РїРѕСЏРІР»РµРЅРёРё РЅРѕРІРѕРіРѕ РјР°С‚С‡Р° вЂ” СЃРѕР·РґР°С‘Рј РїРёРє/Р±Р°РЅ СЃС‚РµР№С‚ РЅР° СЃРµСЂРІРµСЂРµ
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

      // РРЅРёС†РёР°Р»РёР·РёСЂСѓРµРј РЅР° СЃРµСЂРІРµСЂРµ РµСЃР»Рё РЅРµС‚ СЃС‚РµР№С‚Р° РёР»Рё РїРѕРјРµРЅСЏР»РёСЃСЊ РєРѕРјР°РЅРґС‹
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

  // в”Ђв”Ђ РЎРёРЅС…СЂРѕРЅРёР·Р°С†РёСЏ pickbanStates СЃ СЃРµСЂРІРµСЂР° в†’ matchStates (РґР»СЏ СЃРѕРІРјРµСЃС‚РёРјРѕСЃС‚Рё UI) в”Ђв”Ђ
  useEffect(() => {
    setMatchStates(prev => {
      let changed = false;
      const next = { ...prev };

      allActiveMatches.forEach(match => {
        const server = pickbanStates[match.id];
        if (!server) return;

        const local = prev[match.id];
        // РЎРёРЅС…СЂРѕРЅРёР·РёСЂСѓРµРј РІСЃС‘ РєСЂРѕРјРµ timeRemaining вЂ” РµРіРѕ С‚РёРєР°РµС‚ Р»РѕРєР°Р»СЊРЅС‹Р№ С‚Р°Р№РјРµСЂ
        // timeRemaining СЃ СЃРµСЂРІРµСЂР° РёСЃРїРѕР»СЊР·СѓРµРј С‚РѕР»СЊРєРѕ РїСЂРё СЃРјРµРЅРµ С„Р°Р·С‹ (reset С‚Р°Р№РјРµСЂР°)
        const phaseChanged = !local || local.phase !== server.phase;
        if (!local
          || phaseChanged
          || local.bannedMaps.length !== server.bannedMaps.length
          || local.pickedMaps.length !== server.pickedMaps.length
          || local.deciderMap !== server.deciderMap
          || Object.keys(local.readyPlayers).length !== Object.keys(server.readyPlayers).length
        ) {
          // РџСЂРё СЃРјРµРЅРµ С„Р°Р·С‹ Р±РµСЂС‘Рј timeRemaining СЃ СЃРµСЂРІРµСЂР° (СЃР±СЂРѕСЃ С‚Р°Р№РјРµСЂР°)
          // Р’ РѕСЃС‚Р°Р»СЊРЅС‹С… СЃР»СѓС‡Р°СЏС… СЃРѕС…СЂР°РЅСЏРµРј Р»РѕРєР°Р»СЊРЅС‹Р№ timeRemaining
          next[match.id] = {
            ...server,
            timeRemaining: phaseChanged ? server.timeRemaining : (local?.timeRemaining ?? server.timeRemaining),
          };
          changed = true;
        }
      });

      // РЈСЃС‚Р°РЅРѕРІРёС‚СЊ Р°РєС‚РёРІРЅС‹Р№ РјР°С‚С‡ РґР»СЏ РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ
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

  // РџРѕР»СѓС‡РµРЅРёРµ РёРЅС„РѕСЂРјР°С†РёРё Рѕ РєРѕРјР°РЅРґР°С… РґР»СЏ РјР°С‚С‡Р°
  const getMatchTeams = (matchId: string) => {
    // РС‰РµРј РІРѕ РІСЃРµС… РјР°С‚С‡Р°С…, РЅРµ С‚РѕР»СЊРєРѕ Р°РєС‚РёРІРЅС‹С… вЂ” РёРЅР°С‡Рµ РїСЂРё winnerId != null РёРіСЂРѕРєРё РЅРµ РЅР°С…РѕРґСЏС‚СЃСЏ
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

  // РџСЂРѕРІРµСЂРєР° РіРѕС‚РѕРІРЅРѕСЃС‚Рё РІСЃРµС… РёРіСЂРѕРєРѕРІ РґР»СЏ РјР°С‚С‡Р°
  const allPlayersReady = (matchId: string): boolean => {
    const state = matchStates[matchId];
    if (!state) return false;
    
    const { teamAPlayers, teamBPlayers } = getMatchTeams(matchId);
    if (teamAPlayers.length === 0 || teamBPlayers.length === 0) return false;
    
    const teamAReady = teamAPlayers.every(p => state.readyPlayers[p.id]);
    const teamBReady = teamBPlayers.every(p => state.readyPlayers[p.id]);
    return teamAReady && teamBReady;
  };

  // РџСЂРѕРІРµСЂРєР° СѓС‡Р°СЃС‚РёСЏ РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ РІ РјР°С‚С‡Рµ
  const isUserInMatch = (matchId: string): boolean => {
    if (!user) return false;
    const { allPlayers } = getMatchTeams(matchId);
    return allPlayers.some(p => p.name === user.username);
  };

  // РџСЂРѕРІРµСЂРєР° РїСЂР°РІ РєР°РїРёС‚Р°РЅР°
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

  const getPhaseLabelForState = useCallback(
    (match: Match, state: PickBanState, teamAName: string, teamBName: string) => {
      if (state.phase === "ready") return "ОЖИДАНИЕ ИГРОКОВ";
      const phaseLabels = getPhaseLabels(teamAName, teamBName, isFinalPickbanMatch(match));
      return phaseLabels[state.phase] || state.phase;
    },
    [],
  );

  const getRefereeStatus = useCallback(
    (match: Match, state: PickBanState) => {
      const { teamA, teamB } = getMatchTeams(match.id);
      const teamAName = teamA?.name || "Команда A";
      const teamBName = teamB?.name || "Команда B";

      if (state.phase === "ready") {
        const { allPlayers } = getMatchTeams(match.id);
        return {
          label: `Готовность ${Object.keys(state.readyPlayers).length}/${allPlayers.length}`,
          tone: "warning" as const,
        };
      }

      if (state.phase !== "completed") {
        return {
          label: `Вето: ${getPhaseLabelForState(match, state, teamAName, teamBName)}`,
          tone: "live" as const,
        };
      }

      const orderedMaps = [...state.pickedMaps, ...(state.deciderMap ? [state.deciderMap] : [])];
      if (orderedMaps.length === 0) {
        return { label: "Вето завершено", tone: "ok" as const };
      }

      if (match.winnerId) {
        return { label: "Матч завершён", tone: "ok" as const };
      }

      const playedCount = state.completedMapIndices.length;
      if (playedCount < orderedMaps.length) {
        return {
          label: `Идёт карта ${Math.min(state.currentMapIndex + 1, orderedMaps.length)}`,
          tone: "live" as const,
        };
      }

      return { label: "Ожидание результата", tone: "warning" as const };
    },
    [getPhaseLabelForState],
  );

  const getFocusableMatchId = useCallback(() => {
    if (isAdmin) {
      return activeMatchId || userVisibleMatches[0]?.id || "";
    }

    const firstIncomplete = userVisibleMatches.find((match) => {
      const state = matchStates[match.id];
      return !state || state.phase !== "completed";
    });

    return firstIncomplete?.id || userVisibleMatches[0]?.id || "";
  }, [activeMatchId, isAdmin, matchStates, userVisibleMatches]);

  const toggleFullscreen = useCallback(async () => {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
    } else {
      await document.exitFullscreen();
    }
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  // в”Ђв”Ђ Р“РѕС‚РѕРІРЅРѕСЃС‚СЊ: РѕС‚РїСЂР°РІР»СЏРµРј РЅР° СЃРµСЂРІРµСЂ, РѕРЅ СЃРёРЅС…СЂРѕРЅРёР·РёСЂСѓРµС‚ РІСЃРµРј в”Ђв”Ђ
  const pendingRef = useRef<Set<string>>(new Set());

  const handleReady = async (matchId: string) => {
    if (!user?.username) return;
    const { allPlayers } = getMatchTeams(matchId);
    const player = allPlayers.find(p => p.name === user.username);
    if (!player) {
      toast({ title: "Ошибка", description: "Вы не участвуете в этом матче", variant: "destructive" });
      return;
    }
    const key = `${matchId}:${player.id}`;
    if (pendingRef.current.has(key)) return;
    pendingRef.current.add(key);
    // РћРїС‚РёРјРёСЃС‚РёС‡РЅС‹Р№ Р°РїРґРµР№С‚
    setMatchStates(prev => {
      const cur = prev[matchId];
      if (!cur) return prev;
      return { ...prev, [matchId]: { ...cur, readyPlayers: { ...cur.readyPlayers, [player.id]: true } } };
    });
    toast({ title: "Готово", description: "Вы подтвердили участие" });
    try {
      const newState = await pbReady(matchId, player.id);
      // РџСЂРѕРІРµСЂСЏРµРј РІСЃРµ Р»Рё РіРѕС‚РѕРІС‹ вЂ” РµСЃР»Рё РґР°, Р·Р°РїСѓСЃРєР°РµРј РЅР° СЃРµСЂРІРµСЂРµ
      const { teamAPlayers, teamBPlayers } = getMatchTeams(matchId);
      if (
        teamAPlayers.length > 0 && teamBPlayers.length > 0 &&
        teamAPlayers.every(p => newState.readyPlayers[p.id]) &&
        teamBPlayers.every(p => newState.readyPlayers[p.id]) &&
        newState.phase === "ready"
      ) {
        const started = await pbStart(matchId);
        const { teamA } = getMatchTeams(matchId);
        toast({ title: "Все игроки готовы", description: `Матч ${teamA?.name} начинается` });
      }
    } catch (e) {
      console.error("Ready error:", e);
    } finally {
      pendingRef.current.delete(key);
    }
  };

  // в”Ђв”Ђ РљРѕРіРґР° СЃРµСЂРІРµСЂ РїСЂРёСЃС‹Р»Р°РµС‚ С‡С‚Рѕ РІСЃРµ РіРѕС‚РѕРІС‹ в†’ Р·Р°РїСѓСЃРєР°РµРј (РґР»СЏ admins Рё Р·СЂРёС‚РµР»РµР№) в”Ђв”Ђ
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

  // в”Ђв”Ђ onMapsSelected РєРѕРіРґР° РїРёРє/Р±Р°РЅ Р·Р°РІРµСЂС€С‘РЅ в”Ђв”Ђ
  useEffect(() => {
    allActiveMatches.forEach(match => {
      const state = pickbanStates[match.id];
      if (state?.phase === "completed" && state.deciderMap && onMapsSelected) {
        const allMaps = [...state.pickedMaps, state.deciderMap];
        onMapsSelected(match.id, allMaps);
      }
    });
  }, [JSON.stringify(allActiveMatches.map(m => pickbanStates[m.id]?.phase + pickbanStates[m.id]?.deciderMap))]);

  // в”Ђв”Ђ Р’С‹Р±РѕСЂ/Р±Р°РЅ РєР°СЂС‚С‹: РѕС‚РїСЂР°РІР»СЏРµРј РЅР° СЃРµСЂРІРµСЂ в”Ђв”Ђ
  const handleMapAction = async (matchId: string, mapName: string) => {
    const state = matchStates[matchId];
    if (!state) return;
    if (state.phase === "completed" || state.phase === "decider") return;
    if (state.bannedMaps.includes(mapName) || state.pickedMaps.includes(mapName)) return;
    if (!canUserAct(matchId)) return;
    try {
      await pbAction(matchId, mapName);
      // UI РѕР±РЅРѕРІРёС‚СЃСЏ С‡РµСЂРµР· polling в†’ syncEffect РІС‹С€Рµ
    } catch (e) {
      toast({ title: "Ошибка", description: "Не удалось выполнить действие", variant: "destructive" });
    }
  };

  // Р›РѕРєР°Р»СЊРЅС‹Р№ РІРёР·СѓР°Р»СЊРЅС‹Р№ С‚Р°Р№РјРµСЂ вЂ” С‚РёРєР°РµС‚ РєР°Р¶РґСѓСЋ СЃРµРєСѓРЅРґСѓ РЅРµР·Р°РІРёСЃРёРјРѕ РѕС‚ polling
  // РџСЂРё РїРѕР»СѓС‡РµРЅРёРё РґР°РЅРЅС‹С… СЃ СЃРµСЂРІРµСЂР° matchStates СЃРёРЅС…СЂРѕРЅРёР·РёСЂСѓРµС‚СЃСЏ С‡РµСЂРµР· syncEffect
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

  // РЎР±СЂРѕСЃ РїРёРє/Р±Р°РЅР°
  const handleReset = async (matchId: string) => {
    try {
      await pbReset(matchId);
      initializedMatchIds.current.delete(matchId);
    } catch (e) {
      console.error("Reset error:", e);
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      const focusMatchId = getFocusableMatchId();
      const focusMatch = focusMatchId ? allActiveMatches.find((match) => match.id === focusMatchId) : null;
      const focusState = focusMatchId ? matchStates[focusMatchId] : undefined;

      if (event.key.toLowerCase() === "m") {
        if (!isAdmin) return;
        event.preventDefault();
        setIsRefereeMode((prev) => !prev);
        return;
      }

      if (event.key.toLowerCase() === "f") {
        if (!isAdmin) return;
        event.preventDefault();
        void toggleFullscreen();
        return;
      }

      if (!focusMatch || !focusState) return;

      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        if (!isAdmin) return;
        const visibleIds = allActiveMatches.map((match) => match.id);
        if (visibleIds.length <= 1) return;
        const currentIndex = visibleIds.indexOf(focusMatchId);
        if (currentIndex < 0) return;
        const shift = event.key === "ArrowRight" ? 1 : -1;
        const nextIndex = (currentIndex + shift + visibleIds.length) % visibleIds.length;
        setActiveMatchId(visibleIds[nextIndex]);
        event.preventDefault();
        return;
      }

      if (event.key.toLowerCase() === "r" && isAdmin) {
        event.preventDefault();
        void handleReset(focusMatchId);
        return;
      }

      if (event.key.toLowerCase() === "s" && isAdmin && focusState.phase === "ready") {
        event.preventDefault();
        const { allPlayers } = getMatchTeams(focusMatchId);
        void (async () => {
          try {
            await Promise.all(allPlayers.map((player) => pbReady(focusMatchId, player.id)));
            await pbStart(focusMatchId);
            toast({ title: "Пик/бан начат", description: "Режим судьи: матч запущен" });
          } catch (error) {
            toast({
              title: "Error",
              description: error instanceof Error ? error.message : "Не удалось запустить матч",
              variant: "destructive",
            });
          }
        })();
        return;
      }

      if (event.key === " " && focusState.phase === "ready" && !isAdmin && user) {
        event.preventDefault();
        const { allPlayers } = getMatchTeams(focusMatchId);
        const currentPlayer = allPlayers.find((player) => player.name === user.username);
        if (currentPlayer) void handleReady(focusMatchId);
        return;
      }

      if (/^[1-7]$/.test(event.key)) {
        const mapIndex = Number(event.key) - 1;
        const mapName = MAPS[mapIndex];
        if (!mapName) return;

        event.preventDefault();
        void handleMapAction(focusMatchId, mapName);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    allActiveMatches,
    getFocusableMatchId,
    getMatchTeams,
    handleMapAction,
    handleReady,
    handleReset,
    isAdmin,
    matchStates,
    toggleFullscreen,
    toast,
    user,
  ]);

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
    lobbyInput: string;
    playerStats: ModalPlayerStats;
  } | null>(null);
  const finalIntroShownRef = useRef<Set<string>>(new Set());
  const finalIntroTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finalIntroAudioCtxRef = useRef<AudioContext | null>(null);
  const [finalIntroMatchId, setFinalIntroMatchId] = useState<string | null>(null);
  const [finalIntroVariant, setFinalIntroVariant] = useState<"standard" | "ultra">("ultra");

  const stopFinalIntroAudio = useCallback(() => {
    const ctx = finalIntroAudioCtxRef.current;
    finalIntroAudioCtxRef.current = null;
    if (ctx && ctx.state !== "closed") {
      void ctx.close().catch(() => undefined);
    }
  }, []);

  const playFinalIntroAudio = useCallback(async () => {
    stopFinalIntroAudio();

    const AudioContextCtor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;

    const ctx = new AudioContextCtor();
    finalIntroAudioCtxRef.current = ctx;

    if (ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch {
        return;
      }
    }

    const master = ctx.createGain();
    master.gain.value = 0.24;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -24;
    compressor.knee.value = 18;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.24;
    master.connect(compressor);
    compressor.connect(ctx.destination);

    const now = ctx.currentTime;
    const scheduledCtx = ctx;

    const tone = (
      start: number,
      duration: number,
      fromHz: number,
      toHz: number,
      gainValue: number,
      type: OscillatorType,
    ) => {
      if (scheduledCtx.state === "closed") return;
      const osc = scheduledCtx.createOscillator();
      const gain = scheduledCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(1, fromHz), now + start);
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, toHz), now + start + duration);
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainValue), now + start + Math.min(0.08, duration * 0.28));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now + start);
      osc.stop(now + start + duration + 0.06);
    };

    const noise = (
      start: number,
      duration: number,
      gainValue: number,
      highpassHz: number,
      lowpassHz: number,
    ) => {
      if (scheduledCtx.state === "closed") return;
      const frameCount = Math.max(1, Math.floor(scheduledCtx.sampleRate * duration));
      const buffer = scheduledCtx.createBuffer(1, frameCount, scheduledCtx.sampleRate);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < frameCount; i += 1) {
        channel[i] = (Math.random() * 2 - 1) * (1 - i / frameCount);
      }
      const source = scheduledCtx.createBufferSource();
      source.buffer = buffer;
      const hp = scheduledCtx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = highpassHz;
      const lp = scheduledCtx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = lowpassHz;
      const gain = scheduledCtx.createGain();
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainValue), now + start + Math.min(0.05, duration * 0.35));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);
      source.connect(hp);
      hp.connect(lp);
      lp.connect(gain);
      gain.connect(master);
      source.start(now + start);
      source.stop(now + start + duration + 0.05);
    };

    // 0) Низкий кинематографичный гул на всю сцену
    tone(0.0, 10.2, 38, 29, 0.065, "sine");
    tone(0.0, 9.6, 52, 44, 0.038, "triangle");

    // 1) Подъём энергии
    tone(1.45, 2.9, 120, 560, 0.045, "sawtooth");
    tone(1.8, 2.4, 210, 820, 0.025, "triangle");

    // 2) Формирование первой команды
    tone(2.55, 0.52, 190, 78, 0.13, "triangle");
    noise(2.56, 0.28, 0.08, 240, 5200);

    // 3) Центровка и ударный VS
    tone(4.72, 0.66, 260, 62, 0.19, "sawtooth");
    tone(4.8, 0.22, 960, 330, 0.09, "square");
    noise(4.77, 0.36, 0.12, 380, 7600);

    // 4) Формирование второй команды
    tone(6.12, 0.58, 175, 70, 0.14, "triangle");
    noise(6.16, 0.3, 0.085, 260, 5600);

    // 5) Кульминация столкновения
    tone(8.78, 0.88, 320, 48, 0.23, "sawtooth");
    tone(8.82, 0.62, 650, 140, 0.1, "triangle");
    noise(8.84, 0.62, 0.16, 180, 8200);

    // 6) Финальный cinematic warp в матч
    tone(9.72, 0.42, 420, 1380, 0.06, "triangle");
    noise(9.78, 0.26, 0.07, 1200, 9800);
  }, [stopFinalIntroAudio]);

  const parseLobbyIdFromInput = useCallback((value: string): number | null => {
    const raw = value.trim();
    if (!raw) return null;

    const direct = Number(raw);
    if (Number.isInteger(direct) && direct > 0) return direct;

    const parsePositiveInt = (candidate: string | null | undefined): number | null => {
      if (!candidate) return null;
      const parsed = Number(candidate);
      if (!Number.isInteger(parsed) || parsed <= 0) return null;
      return parsed;
    };

    try {
      const url = new URL(raw.startsWith("http://") || raw.startsWith("https://") ? raw : `https://${raw}`);
      const queryKeys = ["lobbyId", "lobby_id", "id_lobby", "matchId", "match_id", "id"];

      for (const key of queryKeys) {
        const parsed = parsePositiveInt(url.searchParams.get(key));
        if (parsed) return parsed;
      }

      const pathMatches = url.pathname.match(/\d{4,}/g);
      if (pathMatches && pathMatches.length > 0) {
        const parsed = parsePositiveInt(pathMatches[pathMatches.length - 1]);
        if (parsed) return parsed;
      }
    } catch {
      // ignore parse errors and continue regex fallback
    }

    const fallback = raw.match(/(?:lobby(?:_|)id|id_lobby|match(?:es)?|lobby)[^\d]{0,6}(\d{4,})/i);
    if (fallback?.[1]) {
      const parsed = parsePositiveInt(fallback[1]);
      if (parsed) return parsed;
    }

    const numericFragments = raw.match(/\d{4,}/g);
    if (!numericFragments || numericFragments.length === 0) return null;
    return parsePositiveInt(numericFragments[numericFragments.length - 1]);
  }, []);

  // РџРѕР»СѓС‡РёС‚СЊ СѓРїРѕСЂСЏРґРѕС‡РµРЅРЅС‹Р№ СЃРїРёСЃРѕРє РІСЃРµС… 3 РєР°СЂС‚ РґР»СЏ РјР°С‚С‡Р°: [pick1, pick2, decider]
  const getOrderedMaps = (state: PickBanState): string[] => {
    const maps: string[] = [...state.pickedMaps];
    if (state.deciderMap) maps.push(state.deciderMap);
    return maps;
  };

  // РРЅРёС†РёР°Р»РёР·РёСЂРѕРІР°С‚СЊ РїСѓСЃС‚СѓСЋ СЃС‚Р°С‚РёСЃС‚РёРєСѓ РґР»СЏ РІСЃРµС… РёРіСЂРѕРєРѕРІ РјР°С‚С‡Р°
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

  const getExistingMapResult = (matchId: string, mapIndex: number, mapKey: string) => {
    const match = allActiveMatches.find((item) => item.id === matchId);
    if (!match?.mapResults?.length) return null;
    const byIndex = match.mapResults[mapIndex];
    if (byIndex && (byIndex.map === mapKey || !byIndex.map)) return byIndex;
    return match.mapResults.find((result) => result.map === mapKey) ?? null;
  };

  // РћР±СЂР°Р±РѕС‚С‡РёРє РёР·РјРµРЅРµРЅРёСЏ СЃС‚Р°С‚ РёРіСЂРѕРєР° РІ РјРѕРґР°Р»Рµ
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

  // РћР±СЂР°Р±РѕС‚С‡РёРє: СЃРѕС…СЂР°РЅРёС‚СЊ СЂРµР·СѓР»СЊС‚Р°С‚ РєР°СЂС‚С‹ Рё РїРµСЂРµР№С‚Рё Рє СЃР»РµРґСѓСЋС‰РµР№
  const handleMapScoreSave = async () => {
    if (!mapScoreModal) return;
    const { matchId, mapIndex, mapKey, scoreA, scoreB, playerStats } = mapScoreModal;
    const sA = parseInt(scoreA) || 0;
    const sB = parseInt(scoreB) || 0;

    // РџСЂРµРѕР±СЂР°Р·СѓРµРј ModalPlayerStats в†’ { [id]: { kills, deaths } } РґР»СЏ СЃРѕРІРјРµСЃС‚РёРјРѕСЃС‚Рё СЃ Home
    const statsForHome: Record<string, { kills: number; deaths: number; assists: number }> = {};
    Object.entries(playerStats).forEach(([pid, ps]) => {
      statsForHome[pid] = {
        kills:   parseInt(ps.kills)   || 0,
        deaths:  parseInt(ps.deaths)  || 0,
        assists: parseInt(ps.assists) || 0,
      };
    });

    // РЎРѕС…СЂР°РЅСЏРµРј СЃС‡С‘С‚ РєР°СЂС‚С‹ РІ РјР°С‚С‡ (Home РѕР±РЅРѕРІР»СЏРµС‚ scoreA/scoreB Рё mapResults)
    onSaveMapScore?.(matchId, mapIndex, sA, sB, mapKey, statsForHome);

    // РЎРёРЅС…СЂРѕРЅРёР·РёСЂСѓРµРј completedMapIndices РЅР° СЃРµСЂРІРµСЂРµ вЂ” РІСЃРµ РєР»РёРµРЅС‚С‹ СѓРІРёРґСЏС‚ РїСЂРѕРіСЂРµСЃСЃ
    try {
      await pbFetch(`/api/pickban/${matchId}/mapresult`, { mapIndex });
    } catch (e) {
      console.error("Map result save error:", e);
    }

    // РћР±РЅРѕРІР»СЏРµРј local state: РѕС‚РјРµС‡Р°РµРј РєР°СЂС‚Сѓ РІС‹РїРѕР»РЅРµРЅРЅРѕР№, РїРµСЂРµС…РѕРґРёРј Рє СЃР»РµРґСѓСЋС‰РµР№
    setMatchStates(prev => {
      const cur = prev[matchId];
      if (!cur) return prev;
      const wasCompleted = cur.completedMapIndices.includes(mapIndex);
      const newCompleted = cur.completedMapIndices.includes(mapIndex)
        ? cur.completedMapIndices
        : [...cur.completedMapIndices, mapIndex];
      const totalMaps = getOrderedMaps(cur).length;
      const nextIndex = wasCompleted
        ? cur.currentMapIndex
        : (newCompleted.length < totalMaps ? mapIndex + 1 : mapIndex);
      return {
        ...prev,
        [matchId]: {
          ...cur,
          completedMapIndices: newCompleted,
          currentMapIndex: Math.min(nextIndex, totalMaps - 1),
        },
      };
    });

    const existing = getExistingMapResult(matchId, mapIndex, mapKey);
    toast({
      title: existing ? "Карта обновлена" : "Карта сохранена",
      description: existing
        ? `Карта ${mapIndex + 1} (${MAP_NAMES[mapKey] || mapKey}) обновлена`
        : `Карта ${mapIndex + 1} (${MAP_NAMES[mapKey] || mapKey}) завершена`,
    });
    setMapScoreModal(null);
  };

  // РћС‚РєСЂС‹С‚СЊ РјРѕРґР°Р» РІРІРѕРґР° СЃС‡С‘С‚Р° РґР»СЏ РєР°СЂС‚С‹
  const openMapScoreModal = (matchId: string, mapIndex: number, mapKey: string) => {
    const initialStats = initPlayerStats(matchId);
    const existing = getExistingMapResult(matchId, mapIndex, mapKey);
    const modalMatch = allActiveMatches.find((item) => item.id === matchId);
    const hydratedStats: ModalPlayerStats = { ...initialStats };

    if (existing?.stats) {
      Object.entries(existing.stats).forEach(([playerId, stats]) => {
        hydratedStats[playerId] = {
          kills: String(stats.kills ?? 0),
          deaths: String(stats.deaths ?? 0),
          assists: String(stats.assists ?? 0),
        };
      });
    }

    setMapScoreModal({
      matchId,
      mapIndex,
      mapName: MAP_NAMES[mapKey] || mapKey,
      mapKey,
      scoreA: existing ? String(existing.scoreA ?? 0) : "",
      scoreB: existing ? String(existing.scoreB ?? 0) : "",
      lobbyInput:
        typeof modalMatch?.externalLobbyId === "number" && modalMatch.externalLobbyId > 0
          ? String(modalMatch.externalLobbyId)
          : "",
      playerStats: hydratedStats,
    });
  };

  const handleExtractLobbyIdInModal = useCallback(() => {
    if (!mapScoreModal) return;
    const lobbyId = parseLobbyIdFromInput(mapScoreModal.lobbyInput);
    if (!lobbyId) {
      toast({
        title: "Не удалось распознать lobbyId",
        description: "Вставьте ссылку CyberShoke или числовой ID лобби",
        variant: "destructive",
      });
      return;
    }

    setMapScoreModal((prev) => (prev ? { ...prev, lobbyInput: String(lobbyId) } : prev));
    toast({
      title: "Lobby ID найден",
      description: `ID: ${lobbyId}`,
    });
  }, [mapScoreModal, parseLobbyIdFromInput, toast]);

  const handleSaveLobbyLinkInModal = useCallback(async () => {
    if (!mapScoreModal) return;
    const lobbyId = parseLobbyIdFromInput(mapScoreModal.lobbyInput);
    if (!lobbyId) {
      toast({
        title: "Некорректный lobbyId",
        description: "Нужен корректный ID лобби или ссылка CyberShoke",
        variant: "destructive",
      });
      return;
    }

    try {
      await pbLinkLobby(mapScoreModal.matchId, lobbyId, true);
      setMapScoreModal((prev) => (prev ? { ...prev, lobbyInput: String(lobbyId) } : prev));
      toast({
        title: "Лобби привязано",
        description: `Матч связан с lobbyId ${lobbyId}`,
      });
    } catch (error) {
      toast({
        title: "Не удалось привязать лобби",
        description: error instanceof Error ? error.message : "Ошибка запроса",
        variant: "destructive",
      });
    }
  }, [mapScoreModal, parseLobbyIdFromInput, toast]);

  const handleClearLobbyLinkInModal = useCallback(async () => {
    if (!mapScoreModal) return;

    try {
      await pbLinkLobby(mapScoreModal.matchId, null, false);
      setMapScoreModal((prev) => (prev ? { ...prev, lobbyInput: "" } : prev));
      toast({
        title: "Привязка удалена",
        description: "Лобби больше не привязано к матчу",
      });
    } catch (error) {
      toast({
        title: "Не удалось удалить привязку",
        description: error instanceof Error ? error.message : "Ошибка запроса",
        variant: "destructive",
      });
    }
  }, [mapScoreModal, toast]);

  const closeFinalIntro = useCallback(() => {
    if (finalIntroTimerRef.current) {
      clearTimeout(finalIntroTimerRef.current);
      finalIntroTimerRef.current = null;
    }
    stopFinalIntroAudio();
    setFinalIntroMatchId(null);
  }, [stopFinalIntroAudio]);

  const openFinalIntro = useCallback(
    (matchId: string, force = false) => {
      const match = matches.find((item) => item.id === matchId);
      if (!match || !isFinalPickbanMatch(match)) return;
      if (!force && finalIntroShownRef.current.has(matchId)) return;

      finalIntroShownRef.current.add(matchId);
      if (finalIntroTimerRef.current) clearTimeout(finalIntroTimerRef.current);
      setFinalIntroVariant("ultra");
      setFinalIntroMatchId(matchId);
      finalIntroTimerRef.current = setTimeout(() => {
        setFinalIntroMatchId(null);
        stopFinalIntroAudio();
        finalIntroTimerRef.current = null;
      }, 10400);
    },
    [matches, stopFinalIntroAudio],
  );

  useEffect(() => {
    return () => {
      if (finalIntroTimerRef.current) clearTimeout(finalIntroTimerRef.current);
      stopFinalIntroAudio();
    };
  }, [stopFinalIntroAudio]);

  const focusedMatchId = getFocusableMatchId();
  const focusedMatch = focusedMatchId
    ? allActiveMatches.find((match) => match.id === focusedMatchId) || null
    : null;
  const focusedState = focusedMatchId ? matchStates[focusedMatchId] : undefined;
  const focusedStatus =
    focusedMatch && focusedState ? getRefereeStatus(focusedMatch, focusedState) : null;

  useEffect(() => {
    if (!focusedMatchId) return;
    const match = matches.find((item) => item.id === focusedMatchId);
    if (!match || !isFinalPickbanMatch(match)) return;
    const state = matchStates[match.id] ?? pickbanStates[match.id];
    if (!state || state.phase === "completed") return;
    if (finalIntroShownRef.current.has(match.id)) return;
    openFinalIntro(match.id);
  }, [focusedMatchId, matches, matchStates, pickbanStates, openFinalIntro]);

  useEffect(() => {
    if (!finalIntroMatchId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeFinalIntro();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeFinalIntro, finalIntroMatchId]);

  const finalIntroMatchData = useMemo(() => {
    if (!finalIntroMatchId) return null;
    const match = matches.find((item) => item.id === finalIntroMatchId);
    if (!match) return null;
    const teamA = teams.find((team) => team.id === match.teamAId);
    const teamB = teams.find((team) => team.id === match.teamBId);
    return {
      match,
      teamAName: teamA?.name || "КОМАНДА A",
      teamAColor: teamA?.color || "#3b82f6",
      teamBName: teamB?.name || "КОМАНДА B",
      teamBColor: teamB?.color || "#ef4444",
    };
  }, [finalIntroMatchId, matches, teams]);

  const finalIntroStyleVars = finalIntroMatchData
    ? ({
        "--fi-team-a": finalIntroMatchData.teamAColor,
        "--fi-team-b": finalIntroMatchData.teamBColor,
      } as CSSProperties)
    : undefined;

  const finalIntroOverlay = finalIntroMatchData ? (
    <div
      className={`final-intro-overlay ${finalIntroVariant === "ultra" ? "final-intro-overlay--ultra" : ""}`}
      style={finalIntroStyleVars}
      onClick={closeFinalIntro}
    >
      <div className="final-intro-camera">
      <div className="final-intro-audio-bed final-intro-layer final-intro-layer--far" aria-hidden />
      <div className="final-intro-blackout final-intro-layer final-intro-layer--backdrop" />
      <div className="final-intro-smoke-layer final-intro-smoke-layer--a final-intro-layer final-intro-layer--far" aria-hidden />
      <div className="final-intro-smoke-layer final-intro-smoke-layer--b final-intro-layer final-intro-layer--far" aria-hidden />
      <div className="final-intro-crystal-field final-intro-crystal-field--a final-intro-layer final-intro-layer--mid" aria-hidden>
        {Array.from({ length: 12 }).map((_, index) => (
          <span
            key={`fi-crystal-a-${index}`}
            className="final-intro-crystal"
            style={
              {
                "--fi-delay": `${index * 65}ms`,
                "--fi-x": `${4 + index * 8}%`,
                "--fi-scale": `${0.84 + (index % 3) * 0.2}`,
                "--fi-rot": `${-8 + (index % 5) * 4}deg`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div className="final-intro-crystal-field final-intro-crystal-field--b final-intro-layer final-intro-layer--mid" aria-hidden>
        {Array.from({ length: 12 }).map((_, index) => (
          <span
            key={`fi-crystal-b-${index}`}
            className="final-intro-crystal"
            style={
              {
                "--fi-delay": `${180 + index * 65}ms`,
                "--fi-x": `${4 + index * 8}%`,
                "--fi-scale": `${0.92 + (index % 4) * 0.16}`,
                "--fi-rot": `${8 - (index % 5) * 4}deg`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div className="final-intro-particle-layer final-intro-particle-layer--a final-intro-layer final-intro-layer--near" aria-hidden>
        {Array.from({ length: 30 }).map((_, index) => (
          <span
            key={`fi-particle-a-${index}`}
            className="final-intro-particle"
            style={
              {
                "--fi-delay": `${160 + index * 34}ms`,
                "--fi-px": `${4 + (index % 15) * 6}%`,
                "--fi-rise": `${28 + (index % 8) * 7}vh`,
                "--fi-size": `${2 + (index % 4)}px`,
                "--fi-drift": `${-10 + (index % 6) * 4}px`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div className="final-intro-particle-layer final-intro-particle-layer--b final-intro-layer final-intro-layer--near" aria-hidden>
        {Array.from({ length: 30 }).map((_, index) => (
          <span
            key={`fi-particle-b-${index}`}
            className="final-intro-particle"
            style={
              {
                "--fi-delay": `${280 + index * 34}ms`,
                "--fi-px": `${4 + (index % 15) * 6}%`,
                "--fi-rise": `${28 + (index % 8) * 7}vh`,
                "--fi-size": `${2 + (index % 4)}px`,
                "--fi-drift": `${10 - (index % 6) * 4}px`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div className="final-intro-compress-flash final-intro-layer final-intro-layer--fx" aria-hidden />
      <div className="final-intro-vs-impact-shockwave final-intro-layer final-intro-layer--fx" aria-hidden />
      <div className="final-intro-clash-burst final-intro-layer final-intro-layer--fx" aria-hidden />
      <div className="final-intro-transition-warp final-intro-layer final-intro-layer--fx" aria-hidden />

      <div className="final-intro-cinematic final-intro-layer final-intro-layer--front" onClick={(event) => event.stopPropagation()}>
        <div className="final-intro-kicker">
          <Trophy className="w-4 h-4" />
          GRAND FINAL
          {finalIntroVariant === "ultra" && <span className="final-intro-ultra-badge">ULTRA MODE</span>}
        </div>

        <div className="final-intro-stage final-intro-stage--team-a">
          <div className="final-intro-stage-flare final-intro-stage-flare--a" />
          <div className="final-intro-team-full" style={{ color: finalIntroMatchData.teamAColor }}>
            {finalIntroMatchData.teamAName}
          </div>
        </div>

        <div className="final-intro-stage final-intro-stage--vs">
          <div className="final-intro-vs-ring" />
          <div className="final-intro-vs-mark">VS</div>
        </div>

        <div className="final-intro-stage final-intro-stage--team-b">
          <div className="final-intro-stage-flare final-intro-stage-flare--b" />
          <div className="final-intro-team-full" style={{ color: finalIntroMatchData.teamBColor }}>
            {finalIntroMatchData.teamBName}
          </div>
        </div>

        <div className="final-intro-showdown">
          <div className="final-intro-showdown-side final-intro-showdown-side--a">
            <span className="final-intro-showdown-glow" />
            <span className="final-intro-showdown-name">{finalIntroMatchData.teamAName}</span>
          </div>
          <div className="final-intro-showdown-vs-wrap">
            <div className="final-intro-showdown-vs-ring" />
            <div className="final-intro-showdown-vs">VS</div>
          </div>
          <div className="final-intro-showdown-side final-intro-showdown-side--b">
            <span className="final-intro-showdown-glow" />
            <span className="final-intro-showdown-name">{finalIntroMatchData.teamBName}</span>
          </div>
          <div className="final-intro-energy-stream final-intro-energy-stream--a" />
          <div className="final-intro-energy-stream final-intro-energy-stream--b" />
        </div>

        <div className="final-intro-final-title">ФИНАЛ ТУРНИРА</div>

        <div className="final-intro-hero-frame">
          <div className="final-intro-hero-glow final-intro-hero-glow--a" />
          <div className="final-intro-hero-glow final-intro-hero-glow--b" />
          <div className="final-intro-hero-topline">GRAND FINAL</div>
          <div className="final-intro-hero-main">
            <span className="final-intro-hero-team final-intro-hero-team--a">{finalIntroMatchData.teamAName}</span>
            <span className="final-intro-hero-vs">VS</span>
            <span className="final-intro-hero-team final-intro-hero-team--b">{finalIntroMatchData.teamBName}</span>
          </div>
          <div className="final-intro-hero-subline">ФИНАЛ ТУРНИРА • BO5</div>
        </div>

        <div className="final-intro-meta-hud">
          <div className="final-intro-meta-row">
            <span className="final-intro-pill">BO5</span>
            <span className="final-intro-pill">до 3 побед</span>
            <span className="final-intro-pill">Раунд {finalIntroMatchData.match.round}</span>
          </div>
          <div className="final-intro-hint">
            <Wand2 className="w-4 h-4" />
            Esc - пропустить интро
          </div>
        </div>
      </div>
      </div>
      <div className="final-intro-postfx final-intro-postfx--vignette" aria-hidden />
      <div className="final-intro-postfx final-intro-postfx--grain" aria-hidden />
      <div className="final-intro-postfx final-intro-postfx--aberration" aria-hidden />
    </div>
  ) : null;

  const refereeToolbar = isAdmin ? (
    <Card className={`judge-toolbar border-primary/30 bg-card/70 backdrop-blur ${isRefereeMode ? "ring-2 ring-primary/40" : ""}`}>
      <CardContent className="pt-4 md:pt-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Gauge className="w-4 h-4 text-primary" />
              <span className="text-sm font-semibold">Режим судьи</span>
              <Badge variant={isRefereeMode ? "default" : "outline"}>
                {isRefereeMode ? "ВКЛ" : "ВЫКЛ"}
              </Badge>
              {focusedStatus && (
                <Badge
                  className={
                    focusedStatus.tone === "live"
                      ? "bg-orange-500"
                      : focusedStatus.tone === "ok"
                        ? "bg-green-600"
                        : "bg-yellow-500 text-black"
                  }
                >
                  {focusedStatus.label}
                </Badge>
              )}
            </div>
            <div className="text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
              <Keyboard className="w-3.5 h-3.5" />
              <span>`M` mode</span>
              <span>`F` fullscreen</span>
              <span>`1-7` map</span>
              <span>`S` start</span>
              <span>`R` reset</span>
              {!isAdmin && <span>`Space` ready</span>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 judge-toolbar-actions">
            <Button
              variant={isRefereeMode ? "default" : "outline"}
              size="sm"
              onClick={() => setIsRefereeMode((prev) => !prev)}
              className={isRefereeMode ? "min-h-[44px] px-5 text-base font-bold" : ""}
            >
              <Gauge className="w-4 h-4 mr-2" />
              {isRefereeMode ? "Выключить режим" : "Включить режим"}
            </Button>

            <Button variant="outline" size="sm" onClick={() => void toggleFullscreen()}>
              {isFullscreen ? <Minimize2 className="w-4 h-4 mr-2" /> : <Maximize2 className="w-4 h-4 mr-2" />}
              {isFullscreen ? "Выйти из фуллскрина" : "Фуллскрин"}
            </Button>

            {isAdmin && focusedMatch && isFinalPickbanMatch(focusedMatch) && (
              <Button variant="outline" size="sm" onClick={() => openFinalIntro(focusedMatch.id, true)}>
                <Wand2 className="w-4 h-4 mr-2" />
                Интро финала
              </Button>
            )}

            {focusedMatch && focusedState?.phase === "ready" && isAdmin && (
              <Button
                size="sm"
                onClick={async () => {
                  const { allPlayers } = getMatchTeams(focusedMatch.id);
                  try {
                    await Promise.all(allPlayers.map((player) => pbReady(focusedMatch.id, player.id)));
                    await pbStart(focusedMatch.id);
                    toast({ title: "Пик/бан начат", description: "Матч запущен из режима судьи" });
                  } catch (error) {
                    toast({
                      title: "Ошибка",
                      description: error instanceof Error ? error.message : "Не удалось запустить матч",
                      variant: "destructive",
                    });
                  }
                }}
                className={isRefereeMode ? "min-h-[48px] px-6 text-base font-bold" : ""}
              >
                Запустить матч
              </Button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  ) : null;

  // ====== MAP PROGRESS BLOCK (РїРµСЂРµРёСЃРїРѕР»СЊР·СѓРµРјС‹Р№) ======
  // MapProgressBlock moved to top-level component below

  // Р•СЃР»Рё РЅРµС‚ РјР°С‚С‡РµР№
  if (allActiveMatches.length === 0) {
    return (
      <Card className="border-border bg-card/50">
        <CardContent className="py-8 text-center text-muted-foreground">
          <p>No active matches</p>
          <p className="text-sm mt-2">Create a tournament bracket in the "Tournament" tab</p>
        </CardContent>
      </Card>
    );
  }

  // Р”Р»СЏ РѕР±С‹С‡РЅРѕРіРѕ РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ РїРѕРєР°Р·С‹РІР°РµРј РІСЃРµ РµРіРѕ РјР°С‚С‡Рё (РІСЃРµ СЂР°СѓРЅРґС‹)
  if (!isAdmin) {
    // Р’СЃРµ РјР°С‚С‡Рё, РіРґРµ РёРіСЂРѕРє СѓС‡Р°СЃС‚РІСѓРµС‚
    const userMatches = allActiveMatches.filter(match => {
      const teamA = teams.find(t => t.id === match.teamAId);
      const teamB = teams.find(t => t.id === match.teamBId);
      const allPlayers = [...(teamA?.players || []), ...(teamB?.players || [])];
      return allPlayers.some(p => p.name === user?.username);
    });

    const isSpectatorMode = userMatches.length === 0;
    const visibleMatches = (isSpectatorMode ? userVisibleMatches : userMatches)
      .slice()
      .sort((a, b) => a.round - b.round);

    if (visibleMatches.length === 0) {
      return (
        <Card className="border-border bg-card/50">
          <CardContent className="py-8 text-center text-muted-foreground">
            <p>Нет доступных матчей для просмотра</p>
            <p className="text-sm mt-2">Дождитесь начала следующего этапа турнира</p>
          </CardContent>
        </Card>
      );
    }

    const roundName: Record<number, string> = { 1: "Quarterfinal", 2: "Semifinal", 3: "Final" };

    // РћРїСЂРµРґРµР»СЏРµРј Р°РєС‚РёРІРЅС‹Р№ РјР°С‚С‡ вЂ” РїРµСЂРІС‹Р№ РЅРµР·Р°РІРµСЂС€С‘РЅРЅС‹Р№
    const activeUserMatchId = visibleMatches.find(m => {
      const s = matchStates[m.id];
      return !s || s.phase !== "completed";
    })?.id ?? visibleMatches[visibleMatches.length - 1].id;
    const selectedUserMatchId = visibleMatches.some((m) => m.id === activeMatchId)
      ? activeMatchId
      : activeUserMatchId;

    return (
      <div className="space-y-6 pb-layout">
        {refereeToolbar}
        {/* РЈРІРµРґРѕРјР»РµРЅРёРµ РµСЃР»Рё РµСЃС‚СЊ РЅРѕРІС‹Р№ РјР°С‚С‡ РїРѕСЃР»Рµ РїРµСЂРІРѕРіРѕ */}
        {!isSpectatorMode && userMatches.length > 1 && (() => {
          const latestIncomplete = userMatches.find(m => {
            const s = matchStates[m.id];
            return !s || s.phase !== "completed";
          });
          if (latestIncomplete && latestIncomplete.round > 1) {
            const teamA = teams.find(t => t.id === latestIncomplete.teamAId);
            const teamB = teams.find(t => t.id === latestIncomplete.teamBId);
            return (
              <div className="flex items-center gap-3 px-4 py-3 rounded-xl border border-yellow-500/40 bg-yellow-500/8 text-yellow-400">
                <span className="text-xl animate-pulse">?</span>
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

        {isSpectatorMode && (
          <div className="flex items-center gap-3 px-4 py-3 rounded-xl border border-primary/35 bg-primary/10 text-primary">
            <Eye className="w-4 h-4" />
            <div className="text-sm">
              Режим зрителя: матч доступен для просмотра, но управление доступно только участникам и админам.
            </div>
          </div>
        )}

        {visibleMatches.map(match => {
          const state = matchStates[match.id];
          if (!state) return null;

          const { teamA, teamB, teamACaptain, teamBCaptain, teamAPlayers, teamBPlayers, allPlayers } = getMatchTeams(match.id);
          if (!teamA || !teamB) return null;

          const canAct = canUserAct(match.id);
          const userInMatch = isUserInMatch(match.id);
          const currentPlayer = allPlayers.find(p => p.name === user?.username);
          const isCurrentPlayerReady = currentPlayer ? state.readyPlayers[currentPlayer.id] : false;
          const isCurrentUserCaptainInMatch = currentPlayer?.isCaptain ?? false;
          const isActiveMatch = match.id === selectedUserMatchId;
          const isCompleted = state.phase === "completed";
          const isFinalMatch = isFinalPickbanMatch(match);

          const isBanPhase = state.phase.includes("ban");
          const isPickPhase = state.phase.includes("pick");
          const availableMaps = MAPS.filter(m => !state.bannedMaps.includes(m) && !state.pickedMaps.includes(m) && m !== state.deciderMap);

          const getPhaseLabel = () => {
            if (state.phase === "ready") return "ОЖИДАНИЕ ИГРОКОВ";
            const phaseLabels = getPhaseLabels(teamA.name, teamB.name, isFinalMatch);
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
            <div
              key={match.id}
              className={`pb-match-card space-y-6 transition-all pb-match-shell ${!isActiveMatch ? 'opacity-75 cursor-pointer hover:opacity-95' : 'is-active'} ${isCompleted ? 'is-completed' : state.phase === 'ready' ? 'is-ready' : 'is-live'}`}
              onClick={() => setActiveMatchId(match.id)}
            >
              {/* Р-Р°РіРѕР»РѕРІРѕРє РјР°С‚С‡Р° СЃ СЂР°СѓРЅРґРѕРј */}
              <div className="pb-broadcast-head pb-match-head flex items-center gap-3 flex-wrap">
                <span className={`pb-round-pill text-xs font-bold px-2.5 py-1 rounded-full border
                  ${match.round === 3
                    ? 'border-yellow-500/40 text-yellow-500 bg-yellow-500/10'
                    : isActiveMatch
                      ? 'border-primary/50 text-primary bg-primary/10'
                      : 'border-border text-muted-foreground bg-background/50'}`}>
                  {match.round === 3 && 'ФИНАЛ '}{roundName[match.round] ?? `Раунд ${match.round}`}
                </span>
                <h2 className={`pb-match-title text-2xl font-display font-bold ${!isActiveMatch ? 'text-muted-foreground' : ''}`}>
                  {teamA.name} <span className={isActiveMatch ? "text-primary" : "text-muted-foreground"}>vs</span> {teamB.name}
                </h2>
                {!isCompleted && state.phase !== "ready" && <span className="pb-live-dot ml-auto" />}
                {!isCompleted && (
                  <Badge
                    variant="outline"
                    className="pb-status-chip"
                    style={{ borderColor: `${getPhaseTeamColor()}66`, color: getPhaseTeamColor() }}
                  >
                    {getPhaseLabel()}
                  </Badge>
                )}
                {isCompleted && (
                  <span className="text-xs text-green-500 font-bold flex items-center gap-1">
                    <Check className="w-3 h-3" /> Пик/бан завершён
                  </span>
                )}
              </div>
              <div className="pb-match-teams">
                <div className="pb-team-chip" style={{ borderColor: `${teamA.color}66`, color: teamA.color }}>
                  <span className="pb-team-chip-dot" style={{ backgroundColor: teamA.color }} />
                  {teamA.name}
                </div>
                <span className="pb-vs-chip">VS</span>
                <div className="pb-team-chip" style={{ borderColor: `${teamB.color}66`, color: teamB.color }}>
                  <span className="pb-team-chip-dot" style={{ backgroundColor: teamB.color }} />
                  {teamB.name}
                </div>
              </div>

              {/* Р•СЃР»Рё Р·Р°РІРµСЂС€С‘РЅ вЂ” РїРѕРєР°Р·С‹РІР°РµРј С‚РѕР»СЊРєРѕ РёС‚РѕРі СЃРІС‘СЂРЅСѓС‚Рѕ */}
              {isCompleted && !isActiveMatch ? (
                <Card className="border-border/50 bg-card/30">
                  <CardContent className="py-4">
                    <div className="flex flex-wrap gap-3 items-center">
                      {state.pickedMaps.map((map, idx) => (
                        <div key={map} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-primary/10 border border-primary/20">
                          <img src={MAP_IMAGES[map]} alt={MAP_NAMES[map]} className="w-8 h-8 rounded object-cover" />
                          <div>
                            <div className="text-xs text-muted-foreground">Карта {idx + 1}</div>
                            <div className="text-sm font-bold text-primary">{MAP_NAMES[map]}</div>
                          </div>
                        </div>
                      ))}
                      {state.deciderMap && (
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-yellow-500/10 border border-yellow-500/20">
                          <img src={MAP_IMAGES[state.deciderMap]} alt={MAP_NAMES[state.deciderMap]} className="w-8 h-8 rounded object-cover" />
                          <div>
                            <div className="text-xs text-yellow-500/70">Десайдер</div>
                            <div className="text-sm font-bold text-yellow-500">{MAP_NAMES[state.deciderMap]}</div>
                          </div>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <>
                  {/* РРЅС„РѕСЂРјР°С†РёСЏ Рѕ РєР°РїРёС‚Р°РЅР°С… */}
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

                  {/* РЎС‚Р°С‚СѓСЃ РёРіСЂРѕРєРѕРІ */}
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
                                  <Badge variant="outline">Waiting</Badge>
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
                                  <Badge variant="outline">Waiting</Badge>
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
                              <span className="text-sm text-yellow-500 font-semibold">Вы капитан - вы управляете пиками и банами</span>
                            </div>
                          )}
                          <div className="flex justify-center">
                            {!isCurrentPlayerReady ? (
                              <Button 
                                size="lg" 
                                onClick={() => handleReady(match.id)}
                                className={`gap-2 min-w-[160px] min-h-[52px] text-base ${isRefereeMode ? "min-h-[64px] min-w-[220px] text-lg font-black" : ""}`}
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

                  {/* РћСЃРЅРѕРІРЅР°СЏ С‡Р°СЃС‚СЊ РїРёРє/Р±Р°РЅР° */}
                  {state.phase !== "ready" && (
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                      {/* РљР°СЂС‚С‹ Рё С„Р°Р·Р° */}
                      <div className="lg:col-span-2 space-y-6">
                        {/* РРЅРґРёРєР°С‚РѕСЂ С„Р°Р·С‹ */}
                        <Card className="pb-phase-card border-l-4" style={{ borderLeftColor: getPhaseTeamColor() }}>
                          <CardContent className="pt-6">
                            <div className="flex items-center justify-between">
                              <div>
                                <div className="text-sm text-muted-foreground uppercase tracking-widest mb-2">
                                  {!isAdmin && !canAct ? "Наблюдение" : "Текущий ход"}
                                </div>
                                <h2 className="pb-phase-title text-2xl font-display font-bold uppercase tracking-wider" style={{ color: getPhaseTeamColor() }}>
                                  {getPhaseLabel()}
                                </h2>
                                <p className="text-sm text-muted-foreground mt-0.1">
                                  {state.phase === "decider" 
                                    ? "Определяется решающая карта..." 
                                    : isBanPhase 
                                    ? "Выберите карту для BAN" 
                                    : isPickPhase 
                                    ? "Выберите карту для PICK" 
                                    : ""}
                                </p>
                                {state.currentTurnTeamId && (canAct || isAdmin) && (
                                  <p className="text-xs mt-2 flex items-center gap-1">
                                    <Crown className="w-3 h-3 text-yellow-500" />
                                    Капитан: {getCurrentTurnCaptainName()}
                                  </p>
                                )}
                              </div>
                              
                              {/* РўР°Р№РјРµСЂ */}
                              {state.phase !== "completed" && state.phase !== "decider" && (
                                <div className="pb-timer-wrap flex flex-col items-center gap-1 min-w-[92px]">
                                  <Timer className={`w-5 h-5 mb-1 ${state.timeRemaining <= 10 ? 'text-red-500' : 'text-primary'}`} />
                                  <div className={`pb-timer-value text-4xl font-display font-bold w-20 text-center tabular-nums ${state.timeRemaining <= 10 ? 'text-red-500 animate-pulse' : 'text-primary'}`}>
                                    {state.timeRemaining}
                                  </div>
                                  <div className="pb-timer-track w-20 h-2 bg-border rounded-full overflow-hidden mt-1">
                                    <div 
                                      className={`pb-timer-fill h-full rounded-full transition-all duration-1000 ${state.timeRemaining <= 10 ? 'bg-red-500' : state.timeRemaining <= 15 ? 'bg-yellow-500' : 'bg-primary'}`}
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

                        {/* РЎРµС‚РєР° РєР°СЂС‚ */}
                        <Card className="pb-map-pool">
                          <CardHeader>
                            <CardTitle className="text-lg">Пул карт ({availableMaps.length}/7)</CardTitle>
                          </CardHeader>
                          <CardContent>
                            <div className="pb-map-grid grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-4">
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
                                      pb-map-btn group
                                      relative w-full h-36 md:h-40 rounded-xl border-2 overflow-hidden
                                      ${isRefereeMode ? 'h-44 md:h-52' : ''}
                                      transition-all duration-300 select-none
                                      ${isBanned
                                        ? 'pb-map-btn--banned'
                                        : isPicked
                                        ? 'pb-map-btn--picked'
                                        : isDecider
                                        ? 'pb-map-btn--decider'
                                        : isClickable
                                        ? 'pb-map-btn--active cursor-pointer'
                                        : 'pb-map-btn--locked cursor-not-allowed'
                                      }
                                    `}
                                  >
                                    <img
                                      src={MAP_IMAGES[map]}
                                      alt={MAP_NAMES[map]}
                                      className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                                      onError={(e) => {
                                        e.currentTarget.style.display = 'none';
                                        const parent = e.currentTarget.parentElement;
                                        if (parent) {
                                          parent.style.background = 'linear-gradient(135deg, #2d2d2d, #1a1a1a)';
                                        }
                                      }}
                                    />

                                    <div className="pb-map-btn__veil absolute inset-0" />
                                    <div className="pb-map-btn__noise absolute inset-0" />

                                    <div className="absolute inset-x-2 top-2 flex items-center justify-between gap-2">
                                      {(isBanned || isPicked || isDecider) && (
                                        <span
                                          className={`
                                            pb-map-chip
                                            ${isBanned ? 'pb-map-chip--ban' : ''}
                                            ${isPicked ? 'pb-map-chip--pick' : ''}
                                            ${isDecider ? 'pb-map-chip--decider' : ''}
                                          `}
                                        >
                                          {isBanned ? "BAN" : isPicked ? `PICK ${getPickBadgeNumber(match, state.pickedMaps.indexOf(map))}` : "ДЕСАЙДЕР"}
                                        </span>
                                      )}

                                      {isPicked && (
                                        <span className="pb-map-order-badge">{getPickBadgeNumber(match, state.pickedMaps.indexOf(map))}</span>
                                      )}
                                    </div>

                                    <div className="absolute inset-x-2 bottom-2">
                                      <div className="pb-map-title">
                                        {MAP_NAMES[map]}
                                      </div>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </CardContent>
                        </Card>
                      </div>

                      {/* РСЃС‚РѕСЂРёСЏ */}
                      <div className="space-y-6">
                        <Card className="border-border bg-card/50 backdrop-blur sticky top-6 max-h-96">
                          <CardHeader>
                            <CardTitle className="text-lg">История</CardTitle>
                          </CardHeader>
                          <CardContent>
                            <div className="space-y-2 max-h-64 overflow-y-auto">
                              {state.history.length === 0 ? (
                                <p className="text-sm text-muted-foreground italic">История пуста</p>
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

                        {/* РС‚РѕРіРѕ */}
                        <Card>
                          <CardHeader>
                            <CardTitle className="text-lg">Сводка</CardTitle>
                          </CardHeader>
                          <CardContent className="space-y-4">
                            <div>
                              <div className="text-xs text-muted-foreground uppercase mb-2">Забанено ({state.bannedMaps.length}/{getExpectedBanCount(match)})</div>
                              <div className="space-y-1">
                                {state.bannedMaps.map(map => (
                                  <Badge key={map} variant="secondary" className="block text-center py-1">
                                    {MAP_NAMES[map] || map}
                                  </Badge>
                                ))}
                                {state.bannedMaps.length === 0 && <p className="text-xs text-muted-foreground italic">-</p>}
                              </div>
                            </div>
                            
                            <div>
                              <div className="text-xs text-muted-foreground uppercase mb-2">Выбрано ({state.pickedMaps.length}/{getExpectedPickCount(match)})</div>
                              <div className="space-y-1">
                                {state.pickedMaps.map((map, idx) => (
                                  <Badge key={map} className="block text-center py-1 bg-primary/20 text-primary border-primary/30">
                                    Карта {idx + 1}: {MAP_NAMES[map] || map}
                                  </Badge>
                                ))}
                                {state.pickedMaps.length === 0 && <p className="text-xs text-muted-foreground italic">-</p>}
                              </div>
                            </div>

                            {state.deciderMap && (
                              <div>
                                <div className="text-xs text-muted-foreground uppercase mb-2">Десайдер</div>
                                <Badge className="block text-center py-1 bg-yellow-500/20 text-yellow-500 border-yellow-500/30">                              ДЕСАЙДЕР {MAP_NAMES[state.deciderMap] || state.deciderMap}
                                </Badge>
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      </div>
                    </div>
                  )}

                  {/* Р-Р°РІРµСЂС€РµРЅРёРµ вЂ” USER VIEW */}
                  {state.phase === "completed" && (
                    <Card className="border-primary/30 bg-primary/10 backdrop-blur">
                      <CardContent className="pt-6">
                        <div className="flex items-center gap-3 mb-2">
                          <CheckCircle2 className="w-6 h-6 text-green-500 flex-shrink-0" />
                          <h3 className="text-2xl font-display font-bold text-primary">Пик/бан завершён!</h3>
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

                        {/* Кнопка перезапуска - только для админа */}
                        {isAdmin && (
                          <div className="mt-6 flex justify-center">
                            <Button onClick={() => handleReset(match.id)} variant="outline" size="sm">
                              <RotateCcw className="w-4 h-4 mr-2" /> Restart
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
        {finalIntroOverlay}
      </div>
    );
  }

  // Р”Р»СЏ Р°РґРјРёРЅР° РїРѕРєР°Р·С‹РІР°РµРј РІСЃРµ РјР°С‚С‡Рё
  const roundLabels: Record<number, string> = { 1: "Quarterfinal", 2: "Semifinal", 3: "Final" };
  const roundShort: Record<number, string> = { 1: "1/4", 2: "1/2", 3: "Ф" };

  // Р“СЂСѓРїРїРёСЂСѓРµРј РјР°С‚С‡Рё РїРѕ СЂР°СѓРЅРґР°Рј
  const matchesByRound = allActiveMatches.reduce((acc, m) => {
    if (!acc[m.round]) acc[m.round] = [];
    acc[m.round].push(m);
    return acc;
  }, {} as Record<number, Match[]>);

  // РќРѕРІС‹Рµ РјР°С‚С‡Рё (СЃС‚РµР№С‚ fresh вЂ” phase=ready Рё readyPlayers РїСѓСЃС‚РѕР№) РїРѕСЃР»Рµ РїРµСЂРІРёС‡РЅРѕР№ РёРЅРёС†РёР°Р»РёР·Р°С†РёРё
  const newMatchIds = new Set(
    allActiveMatches
      .filter(m => {
        const s = matchStates[m.id];
        return s && s.phase === "ready" && Object.keys(s.readyPlayers).length === 0 && m.round > 1;
      })
      .map(m => m.id)
  );

  return (
    <div className="space-y-6 pb-layout">
      {refereeToolbar}
      {/* РЈРІРµРґРѕРјР»РµРЅРёРµ Рѕ РЅРѕРІС‹С… РјР°С‚С‡Р°С… */}
      {newMatchIds.size > 0 && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl border border-yellow-500/30 bg-yellow-500/8 text-yellow-500">
          <span className="text-lg animate-pulse">?</span>
          <div>
            <div className="font-bold text-sm">Появились новые матчи!</div>
            <div className="text-xs opacity-75">
              Победители вышли в следующий раунд - ожидается пик/бан
            </div>
          </div>
        </div>
      )}

      <Tabs value={activeMatchId} onValueChange={setActiveMatchId} className="w-full">
        {/* Р’РєР»Р°РґРєРё СЃРіСЂСѓРїРїРёСЂРѕРІР°РЅРЅС‹Рµ РїРѕ СЂР°СѓРЅРґР°Рј */}
        <div className="space-y-2">
          {Object.entries(matchesByRound)
            .sort(([a], [b]) => Number(a) - Number(b))
            .map(([round, roundMatches]) => (
              <div key={round}>
                <div className="text-[10px] font-black uppercase tracking-[0.15em] text-muted-foreground mb-1 px-1">
                  {roundLabels[Number(round)] ?? `Round ${round}`}
                </div>
                <TabsList className="arena-tabs w-full flex flex-wrap h-auto gap-1 p-1.5">
                  {roundMatches.map((match, index) => {
                    const { teamA, teamB } = getMatchTeams(match.id);
                    const state = matchStates[match.id];
                    const isNew = newMatchIds.has(match.id);
                    const isLive = !!state && state.phase !== "ready" && state.phase !== "completed";
                    const isCompleted = state?.phase === "completed";
                    const roundMatchIndex = allActiveMatches.filter(m => m.round === match.round).indexOf(match);
                    return (
                      <TabsTrigger
                        key={match.id}
                        value={match.id}
                        className={`pb-match-tab flex-1 min-w-[160px] relative data-[state=active]:bg-primary/20 data-[state=active]:ring-1 data-[state=active]:ring-primary/45 ${isNew ? "is-new" : ""} ${isLive ? "is-live" : ""} ${isCompleted ? "is-completed" : ""}`}
                      >
                        <div className="pb-match-tab-head">
                          <div className="pb-match-tab-title">
                            <span className="pb-match-tab-round">{roundShort[match.round] ?? match.round}</span>
                            <span className="pb-match-tab-match">Match {roundMatchIndex + 1}</span>
                          </div>
                          <div className="pb-match-tab-state">
                            {isCompleted && <Check className="pb-match-tab-check flex-shrink-0" />}
                            {isNew && (
                              <span className="w-2 h-2 rounded-full bg-yellow-500 animate-pulse flex-shrink-0" title="New match" />
                            )}
                            {isLive && (
                              <span className="w-2 h-2 rounded-full bg-primary animate-pulse flex-shrink-0" title="Pick/Ban live" />
                            )}
                          </div>
                        </div>
                        <div className="pb-match-tab-teams">
                          <span className="pb-match-tab-team">{teamA?.name || "TBD"}</span>
                          <span className="pb-match-tab-vs">vs</span>
                          <span className="pb-match-tab-team">{teamB?.name || "TBD"}</span>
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
          const isCompleted = state.phase === "completed";
          const isFinalMatch = isFinalPickbanMatch(match);
          
          const isBanPhase = state.phase.includes("ban");
          const isPickPhase = state.phase.includes("pick");
          const availableMaps = MAPS.filter(m => !state.bannedMaps.includes(m) && !state.pickedMaps.includes(m) && m !== state.deciderMap);

          const getPhaseLabel = () => {
            if (state.phase === "ready") return "ОЖИДАНИЕ ИГРОКОВ";
            const phaseLabels = getPhaseLabels(teamA.name, teamB.name, isFinalMatch);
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
            <TabsContent key={match.id} value={match.id} className={`pb-match-card is-active space-y-6 tab-content pb-match-shell ${isCompleted ? "is-completed" : state.phase === "ready" ? "is-ready" : "is-live"}`}>
              {/* Р-Р°РіРѕР»РѕРІРѕРє РјР°С‚С‡Р° */}
              <div className="pb-broadcast-head pb-match-head flex items-center gap-3 flex-wrap">
                <h2 className="pb-match-title text-2xl font-display font-bold">
                  Match: {teamA.name} vs {teamB.name}
                </h2>
                {!isCompleted && state.phase !== "ready" && <span className="pb-live-dot ml-auto" />}
                {!isCompleted && (
                  <Badge
                    variant="outline"
                    className="pb-status-chip"
                    style={{ borderColor: `${getPhaseTeamColor()}66`, color: getPhaseTeamColor() }}
                  >
                    {getPhaseLabel()}
                  </Badge>
                )}
                {isAdmin && (
                  <Button variant="outline" size="sm" onClick={() => handleReset(match.id)}>
                    <RotateCcw className="w-4 h-4 mr-2" /> Reset
                  </Button>
                )}
              </div>

              {/* РРЅС„РѕСЂРјР°С†РёСЏ Рѕ РєР°РїРёС‚Р°РЅР°С… */}
              <div className="pb-match-teams">
                <div className="pb-team-chip" style={{ borderColor: `${teamA.color}66`, color: teamA.color }}>
                  <span className="pb-team-chip-dot" style={{ backgroundColor: teamA.color }} />
                  {teamA.name}
                </div>
                <span className="pb-vs-chip">VS</span>
                <div className="pb-team-chip" style={{ borderColor: `${teamB.color}66`, color: teamB.color }}>
                  <span className="pb-team-chip-dot" style={{ backgroundColor: teamB.color }} />
                  {teamB.name}
                </div>
              </div>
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

              {/* РЎС‚Р°С‚СѓСЃ РёРіСЂРѕРєРѕРІ */}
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
                              <Badge variant="outline">Waiting</Badge>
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
                              <Badge variant="outline">Waiting</Badge>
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
                            toast({ title: "All players marked", description: "All players are now ready" });
                          } catch (e) {
                            toast({ title: "Ошибка", description: "Не удалось отметить готовность", variant: "destructive" });
                          }
                        }}
                        variant="secondary"
                        className={isRefereeMode ? "min-h-[64px] px-8 text-lg font-black" : ""}
                      >
                        Отметить всех готовыми
                      </Button>

                      <Button
                        size="lg"
                        onClick={async () => {
                          try {
                            await Promise.all(allPlayers.map(p => pbReady(match.id, p.id)));
                            await pbStart(match.id);
                            toast({ title: "Принудительный старт", description: "Пик/бан запущен админом" });
                          } catch (e) {
                            toast({ title: "Ошибка", description: "Не удалось запустить", variant: "destructive" });
                          }
                        }}
                        className={`gap-2 ${isRefereeMode ? "min-h-[64px] px-8 text-lg font-black" : ""}`}
                      >
                        Запустить пик/бан
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* РћСЃРЅРѕРІРЅР°СЏ С‡Р°СЃС‚СЊ РїРёРє/Р±Р°РЅР° */}
              {state.phase !== "ready" && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* РљР°СЂС‚С‹ Рё С„Р°Р·Р° */}
                  <div className="lg:col-span-2 space-y-6">
                    {/* РРЅРґРёРєР°С‚РѕСЂ С„Р°Р·С‹ */}
                    <Card className="pb-phase-card border-l-4" style={{ borderLeftColor: getPhaseTeamColor() }}>
                      <CardContent className="pt-6">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="text-sm text-muted-foreground uppercase tracking-widest mb-2">
                              Текущий ход
                            </div>
                            <h2 className="pb-phase-title text-2xl font-display font-bold uppercase tracking-wider" style={{ color: getPhaseTeamColor() }}>
                              {getPhaseLabel()}
                            </h2>
                            <p className="text-sm text-muted-foreground mt-0.1">
                              {state.phase === "decider" 
                                ? "Определяется решающая карта..." 
                                : isBanPhase 
                                ? "Выберите карту для BAN" 
                                : isPickPhase 
                                ? "Выберите карту для PICK" 
                                : ""}
                            </p>
                            {state.currentTurnTeamId && (canAct || isAdmin) && (
                              <p className="text-xs mt-2 flex items-center gap-1">
                                <Crown className="w-3 h-3 text-yellow-500" />
                                Капитан: {getCurrentTurnCaptainName()}
                              </p>
                            )}
                          </div>
                          
                          {/* РўР°Р№РјРµСЂ */}
                          {state.phase !== "completed" && state.phase !== "decider" && (
                            <div className="pb-timer-wrap flex flex-col items-center gap-1 min-w-[92px]">
                              <Timer className={`w-5 h-5 mb-1 ${state.timeRemaining <= 10 ? 'text-red-500' : 'text-primary'}`} />
                              <div className={`pb-timer-value text-4xl font-display font-bold w-20 text-center tabular-nums ${state.timeRemaining <= 10 ? 'text-red-500 animate-pulse' : 'text-primary'}`}>
                                {state.timeRemaining}
                              </div>
                              <div className="pb-timer-track w-20 h-2 bg-border rounded-full overflow-hidden mt-1">
                                <div 
                                  className={`pb-timer-fill h-full rounded-full transition-all duration-1000 ${state.timeRemaining <= 10 ? 'bg-red-500' : state.timeRemaining <= 15 ? 'bg-yellow-500' : 'bg-primary'}`}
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

                    {/* РЎРµС‚РєР° РєР°СЂС‚ */}
                    <Card className="pb-map-pool">
                      <CardHeader>
                        <CardTitle className="text-lg">Пул карт ({availableMaps.length}/7)</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div className="pb-map-grid grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-4">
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
                                      pb-map-btn group
                                      relative w-full h-36 md:h-40 rounded-xl border-2 overflow-hidden
                                      ${isRefereeMode ? 'h-44 md:h-52' : ''}
                                      transition-all duration-300 select-none
                                      ${isBanned
                                        ? 'pb-map-btn--banned'
                                        : isPicked
                                        ? 'pb-map-btn--picked'
                                        : isDecider
                                        ? 'pb-map-btn--decider'
                                        : isClickable
                                        ? 'pb-map-btn--active cursor-pointer'
                                        : 'pb-map-btn--locked cursor-not-allowed'
                                      }
                                    `}
                                  >
                                    <img
                                      src={MAP_IMAGES[map]}
                                      alt={MAP_NAMES[map]}
                                      className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                                      onError={(e) => {
                                        e.currentTarget.style.display = 'none';
                                        const parent = e.currentTarget.parentElement;
                                        if (parent) {
                                          parent.style.background = 'linear-gradient(135deg, #2d2d2d, #1a1a1a)';
                                        }
                                      }}
                                    />

                                    <div className="pb-map-btn__veil absolute inset-0" />
                                    <div className="pb-map-btn__noise absolute inset-0" />

                                    <div className="absolute inset-x-2 top-2 flex items-center justify-between gap-2">
                                      {(isBanned || isPicked || isDecider) && (
                                        <span
                                          className={`
                                            pb-map-chip
                                            ${isBanned ? 'pb-map-chip--ban' : ''}
                                            ${isPicked ? 'pb-map-chip--pick' : ''}
                                            ${isDecider ? 'pb-map-chip--decider' : ''}
                                          `}
                                        >
                                          {isBanned ? "BAN" : isPicked ? `PICK ${getPickBadgeNumber(match, state.pickedMaps.indexOf(map))}` : "ДЕСАЙДЕР"}
                                        </span>
                                      )}

                                      {isPicked && (
                                        <span className="pb-map-order-badge">{getPickBadgeNumber(match, state.pickedMaps.indexOf(map))}</span>
                                      )}
                                    </div>

                                    <div className="absolute inset-x-2 bottom-2">
                                      <div className="pb-map-title">
                                        {MAP_NAMES[map]}
                                      </div>
                                    </div>
                                  </button>
                            );
                          })}
                        </div>
                      </CardContent>
                    </Card>
                  </div>

                  {/* РСЃС‚РѕСЂРёСЏ */}
                  <div className="space-y-6">
                    <Card className="border-border bg-card/50 backdrop-blur sticky top-6 max-h-96">
                      <CardHeader>
                        <CardTitle className="text-lg">История</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div className="space-y-2 max-h-64 overflow-y-auto">
                          {state.history.length === 0 ? (
                            <p className="text-sm text-muted-foreground italic">История пуста</p>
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

                    {/* РС‚РѕРіРѕ */}
                    <Card>
                      <CardHeader>
                        <CardTitle className="text-lg">Сводка</CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <div>
                          <div className="text-xs text-muted-foreground uppercase mb-2">Забанено ({state.bannedMaps.length}/{getExpectedBanCount(match)})</div>
                          <div className="space-y-1">
                            {state.bannedMaps.map(map => (
                              <Badge key={map} variant="secondary" className="block text-center py-1">
                                {MAP_NAMES[map] || map}
                              </Badge>
                            ))}
                            {state.bannedMaps.length === 0 && <p className="text-xs text-muted-foreground italic">-</p>}
                          </div>
                        </div>
                        
                        <div>
                          <div className="text-xs text-muted-foreground uppercase mb-2">Выбрано ({state.pickedMaps.length}/{getExpectedPickCount(match)})</div>
                          <div className="space-y-1">
                            {state.pickedMaps.map((map, idx) => (
                              <Badge key={map} className="block text-center py-1 bg-primary/20 text-primary border-primary/30">
                                Карта {idx + 1}: {MAP_NAMES[map] || map}
                              </Badge>
                            ))}
                            {state.pickedMaps.length === 0 && <p className="text-xs text-muted-foreground italic">-</p>}
                          </div>
                        </div>

                        {state.deciderMap && (
                          <div>
                            <div className="text-xs text-muted-foreground uppercase mb-2">Десайдер</div>
                            <Badge className="block text-center py-1 bg-yellow-500/20 text-yellow-500 border-yellow-500/30">                              ДЕСАЙДЕР {MAP_NAMES[state.deciderMap] || state.deciderMap}
                            </Badge>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </div>
                </div>
              )}

              {/* Р-Р°РІРµСЂС€РµРЅРёРµ вЂ” ADMIN VIEW */}
              {state.phase === "completed" && (
                <Card className="border-primary/30 bg-primary/10 backdrop-blur">
                  <CardContent className="pt-6">
                    <div className="flex items-center gap-3 mb-2">
                      <CheckCircle2 className="w-6 h-6 text-green-500 flex-shrink-0" />
                      <h3 className="text-2xl font-display font-bold text-primary">Пик/бан завершён!</h3>
                      {isAdmin && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleReset(match.id)}
                          className="ml-auto"
                        >
                          <RotateCcw className="w-4 h-4 mr-2" /> Restart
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
        const mapBackground = MAP_IMAGES[mapScoreModal.mapKey];

        const renderTeamStats = (team: Team | null | undefined) => {
          if (!team) return null;
          const named = team.players.filter(p => p.name);
          if (!named.length) return null;
          return (
            <div className="pb-score-teamstats space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider" style={{ color: team.color }}>
                <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: team.color }} />
                {team.name}
              </div>
              <div className="rounded-lg border border-border/80 overflow-hidden bg-background/70 backdrop-blur-sm">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted/30">
                      <th className="text-left py-1.5 px-3 font-medium text-muted-foreground">Игрок</th>
                      <th className="text-center py-1.5 px-2 font-medium text-muted-foreground w-14">K</th>
                      <th className="text-center py-1.5 px-2 font-medium text-muted-foreground w-14">D</th>
                      <th className="text-center py-1.5 px-2 font-medium text-muted-foreground w-14">A</th>
                      <th className="text-center py-1.5 px-2 font-medium text-muted-foreground w-16">K/D</th>
                    </tr>
                  </thead>
                  <tbody>
                    {named.map(player => {
                      const ps = mapScoreModal.playerStats[player.id] || { kills: "0", deaths: "0", assists: "0" };
                      const k = parseInt(ps.kills) || 0;
                      const d = parseInt(ps.deaths) || 0;
                      const kd = d === 0 ? (k > 0 ? k.toFixed(2) : "-") : (k / d).toFixed(2);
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
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            onClick={() => setMapScoreModal(null)}
          >
            <div
              className="pb-score-modal-shell bg-card border border-border rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden"
              onClick={e => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-4 border-b border-border flex-shrink-0">
                <div>
                  <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1 flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5" />
                    Карта {mapScoreModal.mapIndex + 1} из {totalMaps}
                    {isLastMap && (
                      <span className="px-1.5 py-0.5 rounded bg-yellow-500/15 text-yellow-500 border border-yellow-500/25 text-[10px] font-bold">ДЕСАЙДЕР</span>
                    )}
                  </div>
                  <h3 className="text-xl font-display font-bold tracking-wide">{mapScoreModal.mapName}</h3>
                </div>
                <button onClick={() => setMapScoreModal(null)} className="text-muted-foreground hover:text-foreground transition-colors p-1 mt-1 flex-shrink-0">X</button>
              </div>

              {/* Scrollable body */}
              <div className="pb-score-modal-body flex-1 overflow-y-auto px-6 py-4 space-y-5">
                <div
                  className="pb-score-map-hero"
                  style={mapBackground ? { backgroundImage: `url(${mapBackground})` } : undefined}
                >
                  <div className="pb-score-map-hero__veil" />
                  <div className="pb-score-map-hero__content">
                    <div className="pb-score-map-topline">
                      <span className="pb-score-meta-pill">
                        КАРТА {mapScoreModal.mapIndex + 1}/{totalMaps}
                      </span>
                      {isLastMap && (
                        <span className="pb-score-meta-pill pb-score-meta-pill--decider">ДЕСАЙДЕР</span>
                      )}
                    </div>
                    <div className="pb-scoreboard-layout">
                      <div className="pb-score-team-pill" title={tA?.name || "Команда A"}>
                        <span className="pb-score-team-dot" style={{ backgroundColor: tA?.color || "#888" }} />
                        <span className="truncate">{tA?.name || "КОМАНДА A"}</span>
                      </div>
                      <div className="pb-score-input-box">
                        <input
                          type="number"
                          min={0}
                          max={30}
                          value={mapScoreModal.scoreA}
                          onChange={e => setMapScoreModal(prev => prev ? { ...prev, scoreA: e.target.value } : prev)}
                          placeholder="0"
                          className="pb-score-main-input"
                        />
                      </div>
                      <div className="pb-score-separator">:</div>
                      <div className="pb-score-input-box">
                        <input
                          type="number"
                          min={0}
                          max={30}
                          value={mapScoreModal.scoreB}
                          onChange={e => setMapScoreModal(prev => prev ? { ...prev, scoreB: e.target.value } : prev)}
                          placeholder="0"
                          className="pb-score-main-input"
                        />
                      </div>
                      <div className="pb-score-team-pill justify-end text-right" title={tB?.name || "Команда B"}>
                        <span className="truncate">{tB?.name || "КОМАНДА B"}</span>
                        <span className="pb-score-team-dot" style={{ backgroundColor: tB?.color || "#888" }} />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Cybershoke link */}
                {MAP_LINKS[mapScoreModal.mapKey] && (
                  <a
                    href={MAP_LINKS[mapScoreModal.mapKey]}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 w-full px-4 py-2.5 rounded-xl border border-primary/30 bg-primary/8 text-primary hover:bg-primary/15 transition-all text-sm font-semibold"
                  >
                    <ExternalLink className="w-4 h-4 flex-shrink-0" />
                    Создать матч на Cybershoke - {mapScoreModal.mapName}
                    <ChevronRight className="w-4 h-4 ml-auto flex-shrink-0" />
                  </a>
                )}

                <div className="rounded-xl border border-border/70 bg-muted/20 p-3 space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    CyberShoke lobbyId для автосинхронизации
                  </div>
                  <div className="flex flex-col gap-2 md:flex-row">
                    <input
                      value={mapScoreModal.lobbyInput}
                      onChange={(e) =>
                        setMapScoreModal((prev) => (prev ? { ...prev, lobbyInput: e.target.value } : prev))
                      }
                      placeholder="Вставьте ссылку CyberShoke или lobbyId"
                      className="h-10 flex-1 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-primary transition-colors"
                    />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="h-10 px-3"
                        onClick={handleExtractLobbyIdInModal}
                      >
                        ID из URL
                      </Button>
                      <Button type="button" className="h-10 px-3" onClick={() => void handleSaveLobbyLinkInModal()}>
                        Привязать
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-10 px-3"
                        onClick={() => void handleClearLobbyLinkInModal()}
                      >
                        Отвязать
                      </Button>
                    </div>
                  </div>
                </div>

                {/* Player stats */}
                <div className="space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                    <Users className="w-3.5 h-3.5" /> Статистика игроков
                  </div>
                  <div className="grid gap-3 xl:grid-cols-2">
                    {renderTeamStats(tA)}
                    {renderTeamStats(tB)}
                  </div>
                </div>
              </div>

              {/* Footer */}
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
                    : `Сохранить -> карта ${mapScoreModal.mapIndex + 2}`}
                </Button>
              </div>
            </div>
          </div>
        );
      })()}
      {finalIntroOverlay}
    </div>
  );
}







