import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Timer, RotateCcw, Trophy, Crown, Users, Check, Wand2 } from "lucide-react";
import { useAuth } from "@/components/Auth";
import { useToast } from "@/hooks/use-toast";

type Player = { id: string; name: string; isCaptain?: boolean };
type Team = { id: string; name: string; color: string; players: Player[]; captainId?: string };
type Match = {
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

type PickBanState = {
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
};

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

// Функция для случайного выбора карты
const getRandomMap = (availableMaps: string[]): string | null => {
  if (availableMaps.length === 0) return null;
  const randomIndex = Math.floor(Math.random() * availableMaps.length);
  return availableMaps[randomIndex];
};

interface PickBanProps {
  teams: Team[];
  matches: Match[];
  onMapsSelected?: (matchId: string, maps: string[]) => void;
}

export default function PickBan({ teams, matches, onMapsSelected }: PickBanProps) {
  const { user, isAdmin } = useAuth();
  const { toast } = useToast();
  
  // Все матчи у которых определены обе команды (любой раунд)
  // Пик/бан доступен только для НЕЗАВЕРШЁННЫХ матчей (winnerId === null)
  const allActiveMatches = matches.filter(m => m.teamAId && m.teamBId && m.winnerId === null);

  // Состояния для каждого матча — объявляем ДО userMatch чтобы не нарушать порядок хуков
  const [matchStates, setMatchStates] = useState<Record<string, PickBanState>>({});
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

  // Инициализация состояния для матча
  const initializeMatchState = (match: Match): PickBanState => {
    return {
      teamAId: match.teamAId || "",
      teamBId: match.teamBId || "",
      phase: "ready",
      bannedMaps: [],
      pickedMaps: [],
      deciderMap: null,
      timeRemaining: 30,
      history: [],
      currentTurnTeamId: match.teamAId,
      readyPlayers: {},
      timerStarted: false
    };
  };

  // Первичная инициализация
  useEffect(() => {
    if (initialized) return;
    const newStates: Record<string, PickBanState> = {};
    if (isAdmin) {
      allActiveMatches.forEach(match => { newStates[match.id] = initializeMatchState(match); });
      if (allActiveMatches.length > 0 && !activeMatchId) setActiveMatchId(allActiveMatches[0].id);
    } else {
      // для пользователя инициализируем все матчи где он есть
      allActiveMatches.forEach(match => {
        const teamA = teams.find(t => t.id === match.teamAId);
        const teamB = teams.find(t => t.id === match.teamBId);
        const allPlayers = [...(teamA?.players || []), ...(teamB?.players || [])];
        if (allPlayers.some(p => p.name === user?.username)) {
          newStates[match.id] = initializeMatchState(match);
        }
      });
      if (Object.keys(newStates).length > 0) {
        const firstKey = Object.keys(newStates)[0];
        setActiveMatchId(firstKey);
      }
    }
    if (Object.keys(newStates).length > 0) {
      setMatchStates(newStates);
      setInitialized(true);
    }
  }, [allActiveMatches.length, isAdmin]);

  // Реагируем на появление новых матчей (победители вышли в следующий раунд)
  useEffect(() => {
    if (!initialized) return;
    setMatchStates(prev => {
      const next = { ...prev };
      let changed = false;
      allActiveMatches.forEach(match => {
        // Инициализируем только если матча ещё нет в стейте или команды изменились
        const existing = prev[match.id];
        const teamsChanged = existing && (existing.teamAId !== match.teamAId || existing.teamBId !== match.teamBId);
        if (!existing || teamsChanged) {
          next[match.id] = initializeMatchState(match);
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [allActiveMatches.map(m => `${m.id}:${m.teamAId}:${m.teamBId}`).join(','), initialized]);

  // Получение информации о командах для матча
  const getMatchTeams = (matchId: string) => {
    const match = allActiveMatches.find(m => m.id === matchId);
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

  // Обработчик готовности
  const handleReady = (matchId: string) => {
    if (!user?.username) return;
    
    const { allPlayers } = getMatchTeams(matchId);
    const player = allPlayers.find(p => p.name === user.username);
    if (!player) {
      toast({
        title: "Ошибка",
        description: "Вы не состоите в этом матче",
        variant: "destructive"
      });
      return;
    }
    
    // Немедленное обновление состояния
    setMatchStates(prev => {
      const currentState = prev[matchId];
      if (!currentState) return prev;
      
      const newReadyPlayers = {
        ...currentState.readyPlayers,
        [player.id]: true
      };
      
      console.log("Обновление готовности:", player.name, newReadyPlayers);
      
      return {
        ...prev,
        [matchId]: {
          ...currentState,
          readyPlayers: newReadyPlayers
        }
      };
    });
    
    toast({
      title: "Готов!",
      description: "Вы подтвердили участие"
    });
  };

  // Запуск пик/бана при готовности всех игроков
  useEffect(() => {
    const matchesToCheck = isAdmin
      ? allActiveMatches
      : allActiveMatches.filter(m => {
          const teamA = teams.find(t => t.id === m.teamAId);
          const teamB = teams.find(t => t.id === m.teamBId);
          const all = [...(teamA?.players || []), ...(teamB?.players || [])];
          return all.some(p => p.name === user?.username);
        });
    
    matchesToCheck.forEach(match => {
      if (!match) return;
      const state = matchStates[match.id];
      if (!state) return;
      
      const { teamAPlayers, teamBPlayers } = getMatchTeams(match.id);
      
      if (state.phase === "ready" && 
          teamAPlayers.length > 0 && 
          teamBPlayers.length > 0 && 
          teamAPlayers.every(p => state.readyPlayers[p.id]) && 
          teamBPlayers.every(p => state.readyPlayers[p.id]) && 
          !state.timerStarted) {
        
        console.log("Все игроки готовы! Запускаем матч", match.id);
        
        setTimeout(() => {
          setMatchStates(prev => ({
            ...prev,
            [match.id]: {
              ...prev[match.id],
              phase: "teamA_ban1",
              timerStarted: true
            }
          }));
          
          const { teamA } = getMatchTeams(match.id);
          toast({
            title: "Все игроки готовы!",
            description: `Матч ${teamA?.name} vs начинается`
          });
        }, 1000);
      }
    });
  }, [matchStates, isAdmin, user]);

  // Автовыбор decider
  useEffect(() => {
    const matchesToCheck = isAdmin
      ? allActiveMatches
      : allActiveMatches.filter(m => {
          const teamA = teams.find(t => t.id === m.teamAId);
          const teamB = teams.find(t => t.id === m.teamBId);
          const all = [...(teamA?.players || []), ...(teamB?.players || [])];
          return all.some(p => p.name === user?.username);
        });
    
    matchesToCheck.forEach(match => {
      if (!match) return;
      const state = matchStates[match.id];
      if (state?.phase === "decider" && !state.deciderMap) {
        const availableMaps = MAPS.filter(m => 
          !state.bannedMaps.includes(m) && !state.pickedMaps.includes(m)
        );
        
        if (availableMaps.length > 0) {
          const decider = availableMaps.length === 1 ? availableMaps[0] : getRandomMap(availableMaps);
          if (decider) {
            const deciderEntry = {
              type: 'decider',
              mapName: MAP_NAMES[decider],
              message: `❗ Decider карта: ${MAP_NAMES[decider]}`
            };
            
            setTimeout(() => {
              setMatchStates(prev => ({
                ...prev,
                [match.id]: {
                  ...prev[match.id],
                  deciderMap: decider,
                  phase: "completed",
                  history: [...(prev[match.id]?.history || []), JSON.stringify(deciderEntry)]
                }
              }));
              // Сохраняем карты в матч: [pick1, pick2, decider]
              const state = matchStates[match.id];
              if (state && onMapsSelected) {
                const allMaps = [...state.pickedMaps, decider];
                onMapsSelected(match.id, allMaps);
              }
            }, 1000);
          }
        }
      }
    });
  }, [matchStates, isAdmin, user]);

  // Обработка выбора карты
  const handleMapAction = (matchId: string, mapName: string) => {
    const state = matchStates[matchId];
    if (!state) return;
    
    if (state.phase === "completed" || state.phase === "decider") return;
    if (state.bannedMaps.includes(mapName) || state.pickedMaps.includes(mapName)) return;
    
    if (!canUserAct(matchId)) return;

    const isBanPhase = state.phase.includes("ban");
    const isPickPhase = state.phase.includes("pick");
    
    const { teamA, teamB } = getMatchTeams(matchId);
    const teamName = (state.phase.includes("teamA") ? teamA?.name : teamB?.name) || "Команда";
    
    const action = isBanPhase ? "забанила" : "выбрала";
    const actionColor = isBanPhase ? "text-red-500 font-bold" : "text-green-500 font-bold";
    
    const historyEntry = {
      teamName,
      action,
      actionColor,
      mapName: MAP_NAMES[mapName] || mapName,
      type: isBanPhase ? 'ban' : 'pick'
    };

    const nextPhase: Record<string, any> = {
      "teamA_ban1": "teamB_ban1",
      "teamB_ban1": "teamA_pick1",
      "teamA_pick1": "teamB_pick1",
      "teamB_pick1": "teamA_ban2",
      "teamA_ban2": "teamB_ban2",
      "teamB_ban2": "decider"
    };

    const newPhase = nextPhase[state.phase];
    const newTurnTeamId = newPhase?.includes("teamB") ? state.teamBId : state.teamAId;

    setMatchStates(prev => ({
      ...prev,
      [matchId]: {
        ...state,
        bannedMaps: isBanPhase ? [...state.bannedMaps, mapName] : state.bannedMaps,
        pickedMaps: isPickPhase ? [...state.pickedMaps, mapName] : state.pickedMaps,
        history: [...state.history, JSON.stringify(historyEntry)],
        timeRemaining: 30,
        phase: newPhase || state.phase,
        currentTurnTeamId: newTurnTeamId || state.currentTurnTeamId
      }
    }));
  };

  // Таймеры для каждого матча
  useEffect(() => {
    const timers: NodeJS.Timeout[] = [];
    
    const matchesToCheck = isAdmin
      ? allActiveMatches
      : allActiveMatches.filter(m => {
          const teamA = teams.find(t => t.id === m.teamAId);
          const teamB = teams.find(t => t.id === m.teamBId);
          const all = [...(teamA?.players || []), ...(teamB?.players || [])];
          return all.some(p => p.name === user?.username);
        });
    
    matchesToCheck.forEach(match => {
      if (!match) return;
      const state = matchStates[match.id];
      if (state && state.phase !== "ready" && state.phase !== "completed" && state.phase !== "decider") {
        const timer = setInterval(() => {
          setMatchStates(prev => {
            const currentState = prev[match.id];
            if (!currentState) return prev;
            
            if (currentState.timeRemaining <= 1) {
              const availableMaps = MAPS.filter(m => 
                !currentState.bannedMaps.includes(m) && 
                !currentState.pickedMaps.includes(m) && 
                m !== currentState.deciderMap
              );
              
              if (availableMaps.length > 0) {
                const randomMap = getRandomMap(availableMaps);
                if (randomMap) {
                  const isBanPhase = currentState.phase.includes("ban");
                  const { teamA, teamB } = getMatchTeams(match.id);
                  const teamName = (currentState.phase.includes("teamA") ? teamA?.name : teamB?.name) || "Команда";
                  
                  const historyEntry = {
                    teamName,
                    action: isBanPhase ? "забанила (авто)" : "выбрала (авто)",
                    actionColor: isBanPhase ? "text-red-500 font-bold" : "text-green-500 font-bold",
                    mapName: MAP_NAMES[randomMap] || randomMap,
                    type: isBanPhase ? 'ban' : 'pick'
                  };

                  const nextPhase: Record<string, any> = {
                    "teamA_ban1": "teamB_ban1",
                    "teamB_ban1": "teamA_pick1",
                    "teamA_pick1": "teamB_pick1",
                    "teamB_pick1": "teamA_ban2",
                    "teamA_ban2": "teamB_ban2",
                    "teamB_ban2": "decider"
                  };

                  const newPhase = nextPhase[currentState.phase];
                  const newTurnTeamId = newPhase?.includes("teamB") ? currentState.teamBId : currentState.teamAId;

                  return {
                    ...prev,
                    [match.id]: {
                      ...currentState,
                      bannedMaps: isBanPhase ? [...currentState.bannedMaps, randomMap] : currentState.bannedMaps,
                      pickedMaps: !isBanPhase ? [...currentState.pickedMaps, randomMap] : currentState.pickedMaps,
                      history: [...currentState.history, JSON.stringify(historyEntry)],
                      timeRemaining: 30,
                      phase: newPhase || currentState.phase,
                      currentTurnTeamId: newTurnTeamId || currentState.currentTurnTeamId
                    }
                  };
                }
              }
              return prev;
            }
            
            return {
              ...prev,
              [match.id]: {
                ...currentState,
                timeRemaining: currentState.timeRemaining - 1
              }
            };
          });
        }, 1000);
        timers.push(timer);
      }
    });
    
    return () => timers.forEach(timer => clearInterval(timer));
  }, [matchStates, isAdmin, user]);

  // Сброс пик/бана для матча
  const handleReset = (matchId: string) => {
    const match = allActiveMatches.find(m => m.id === matchId);
    if (!match) return;
    
    setMatchStates(prev => ({
      ...prev,
      [matchId]: initializeMatchState(match)
    }));
  };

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

  // Для обычного пользователя показываем только его матч
  if (!isAdmin) {
    if (!userMatch) {
      return (
        <Card className="border-border bg-card/50">
          <CardContent className="py-8 text-center text-muted-foreground">
            <p>Вы не участвуете ни в одном матче</p>
            <p className="text-sm mt-2">Дождитесь когда ваша команда выйдет в следующий раунд</p>
          </CardContent>
        </Card>
      );
    }

    const state = matchStates[userMatch.id];
    if (!state) return null;
    
    const { teamA, teamB, teamACaptain, teamBCaptain, teamAPlayers, teamBPlayers, allPlayers } = getMatchTeams(userMatch.id);
    if (!teamA || !teamB) return null;
    
    const canAct = canUserAct(userMatch.id);
    const userInMatch = isUserInMatch(userMatch.id);
    const currentPlayer = allPlayers.find(p => p.name === user?.username);
    const isCurrentPlayerReady = currentPlayer ? state.readyPlayers[currentPlayer.id] : false;
    const isCurrentUserCaptainInMatch = currentPlayer?.isCaptain ?? false;
    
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
      <div className="space-y-6">
        {/* Заголовок матча */}
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-display font-bold">
            Ваш матч: {teamA.name} vs {teamB.name}
          </h2>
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
                      onClick={() => handleReady(userMatch.id)}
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
                          onClick={() => handleMapAction(userMatch.id, map)}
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

        {/* Завершение */}
        {state.phase === "completed" && (
          <Card className="border-primary/30 bg-primary/10 backdrop-blur">
            <CardContent className="pt-6">
              <div className="text-center">
                <h3 className="text-2xl font-display font-bold text-primary mb-4">Пик/Бан завершен!</h3>
                <div className="space-y-3">
                  {state.pickedMaps.map((map, idx) => (
                    <div key={map} className="flex items-center justify-center gap-4 p-4 bg-background/50 rounded-lg">
                      <div className="w-12 h-12 rounded-lg overflow-hidden">
                        <img 
                          src={MAP_IMAGES[map]} 
                          alt={MAP_NAMES[map]}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <span className="font-bold text-xl">Game {idx + 1}</span>
                      <span className="text-primary font-semibold text-xl">{MAP_NAMES[map]}</span>
                    </div>
                  ))}
                  {state.deciderMap && (
                    <div className="flex items-center justify-center gap-4 p-4 bg-yellow-500/10 rounded-lg border border-yellow-500/30">
                      <div className="w-12 h-12 rounded-lg overflow-hidden">
                        <img 
                          src={MAP_IMAGES[state.deciderMap]} 
                          alt={MAP_NAMES[state.deciderMap]}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <span className="font-bold text-xl text-yellow-500">Decider</span>
                      <span className="text-yellow-500 font-semibold text-xl">{MAP_NAMES[state.deciderMap]}</span>
                    </div>
                  )}
                </div>
                <Button onClick={() => handleReset(userMatch.id)} className="mt-6" size="lg">
                  Начать заново
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  // Для админа показываем все матчи
  const roundLabels: Record<number, string> = { 1: "1/4", 2: "1/2", 3: "Финал" };

  return (
    <div className="space-y-6">
      <Tabs value={activeMatchId} onValueChange={setActiveMatchId} className="w-full">
        <TabsList className="bg-card/50 border border-border w-full flex flex-wrap h-auto">
          {allActiveMatches.map((match, index) => {
            const { teamA, teamB } = getMatchTeams(match.id);
            const state = matchStates[match.id];
            
            return (
              <TabsTrigger 
                key={match.id} 
                value={match.id}
                className={`flex-1 data-[state=active]:bg-primary/20 relative`}
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs opacity-60">{roundLabels[match.round] ?? `R${match.round}`}</span>
                  <span>Матч {index + 1}</span>
                  {state?.phase === "completed" && <Check className="w-3 h-3 text-green-500" />}
                  {(!state || state.phase === "ready") && <span className="w-2 h-2 rounded-full bg-yellow-500 animate-pulse" />}
                </div>
                <div className="text-xs truncate max-w-[120px]">
                  {teamA?.name || 'TBD'} vs {teamB?.name || 'TBD'}
                </div>
              </TabsTrigger>
            );
          })}
        </TabsList>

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
                <Button variant="outline" size="sm" onClick={() => handleReset(match.id)}>
                  <RotateCcw className="w-4 h-4 mr-2" /> Сбросить
                </Button>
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
                        onClick={() => {
                          const allReady: Record<string, boolean> = {};
                          allPlayers.forEach(p => { allReady[p.id] = true; });
                          setMatchStates(prev => ({
                            ...prev,
                            [match.id]: {
                              ...prev[match.id],
                              readyPlayers: allReady
                            }
                          }));
                          toast({
                            title: "Все игроки отмечены",
                            description: "Все игроки теперь готовы"
                          });
                        }}
                        variant="secondary"
                      >
                        Отметить всех готовыми
                      </Button>
                      
                      <Button
                        size="lg"
                        onClick={() => {
                          setMatchStates(prev => ({
                            ...prev,
                            [match.id]: {
                              ...prev[match.id],
                              phase: "teamA_ban1",
                              timerStarted: true
                            }
                          }));
                          toast({
                            title: "Принудительный старт",
                            description: "Пик/Бан начат администратором"
                          });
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

              {/* Завершение */}
              {state.phase === "completed" && (
                <Card className="border-primary/30 bg-primary/10 backdrop-blur">
                  <CardContent className="pt-6">
                    <div className="text-center">
                      <h3 className="text-2xl font-display font-bold text-primary mb-4">Пик/Бан завершен!</h3>
                      <div className="space-y-3">
                        {state.pickedMaps.map((map, idx) => (
                          <div key={map} className="flex items-center justify-center gap-4 p-4 bg-background/50 rounded-lg">
                            <div className="w-12 h-12 rounded-lg overflow-hidden">
                              <img 
                                src={MAP_IMAGES[map]} 
                                alt={MAP_NAMES[map]}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <span className="font-bold text-xl">Game {idx + 1}</span>
                            <span className="text-primary font-semibold text-xl">{MAP_NAMES[map]}</span>
                          </div>
                        ))}
                        {state.deciderMap && (
                          <div className="flex items-center justify-center gap-4 p-4 bg-yellow-500/10 rounded-lg border border-yellow-500/30">
                            <div className="w-12 h-12 rounded-lg overflow-hidden">
                              <img 
                                src={MAP_IMAGES[state.deciderMap]} 
                                alt={MAP_NAMES[state.deciderMap]}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <span className="font-bold text-xl text-yellow-500">Decider</span>
                            <span className="text-yellow-500 font-semibold text-xl">{MAP_NAMES[state.deciderMap]}</span>
                          </div>
                        )}
                      </div>
                      <Button onClick={() => handleReset(match.id)} className="mt-6" size="lg">
                        Начать заново
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}
            </TabsContent>
          );
        })}
      </Tabs>
    </div>
  );
}