import React, { useState, useEffect, useMemo, useCallback, memo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Trophy, Users, Crosshair, Plus, Swords, Save, BarChart3, Zap, Wand2, Users2, Trash2, Crown, Edit2, Flame } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import PickBan, { PickBanState } from "./PickBan";
import Players from "./Players";
import PlayerProfile from "./PlayerProfile";
import { useAuth } from "@/components/Auth";
import { useApi } from "@/hooks/useApi";

// Types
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
  map: string;         // имя карты
  scoreA: number;      // счёт команды А на этой карте
  scoreB: number;      // счёт команды Б на этой карте
  stats: MatchStats;   // статистика игроков на этой карте (kills/deaths/assists)
};

type Match = {
  id: string;
  round: number;
  matchIndex: number;
  teamAId: string | null;
  teamBId: string | null;
  scoreA: number;      // итоговый счёт (0:2, 1:2, 2:1, 2:0)
  scoreB: number;
  stats: MatchStats;   // суммарная статистика (для обратной совместимости)
  winnerId: string | null;
  nextMatchId: string | null;
  maps?: string[];     // выбранные карты из пик/бана [pick1, pick2, decider?]
  mapResults?: MapResult[]; // результаты по каждой карте
};

type PlayerProfile = {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  teamColor: string;
  totalKills: number;
  totalDeaths: number;
  kd: number;
  matchesPlayed: number;
  achievements: string[];
  isCaptain?: boolean;
};

// Функция для генерации ID (замена crypto.randomUUID)
const generateId = (): string => {
  return Date.now().toString(36) + Math.random().toString(36).substring(2) + Math.random().toString(36).substring(2);
};

const INITIAL_BRACKET: Match[] = [
  { id: "m1", round: 1, matchIndex: 0, teamAId: null, teamBId: null, scoreA: 0, scoreB: 0, stats: {}, winnerId: null, nextMatchId: "m5" },
  { id: "m2", round: 1, matchIndex: 1, teamAId: null, teamBId: null, scoreA: 0, scoreB: 0, stats: {}, winnerId: null, nextMatchId: "m5" },
  { id: "m3", round: 1, matchIndex: 2, teamAId: null, teamBId: null, scoreA: 0, scoreB: 0, stats: {}, winnerId: null, nextMatchId: "m6" },
  { id: "m4", round: 1, matchIndex: 3, teamAId: null, teamBId: null, scoreA: 0, scoreB: 0, stats: {}, winnerId: null, nextMatchId: "m6" },
  { id: "m5", round: 2, matchIndex: 0, teamAId: null, teamBId: null, scoreA: 0, scoreB: 0, stats: {}, winnerId: null, nextMatchId: "m7" },
  { id: "m6", round: 2, matchIndex: 1, teamAId: null, teamBId: null, scoreA: 0, scoreB: 0, stats: {}, winnerId: null, nextMatchId: "m7" },
  { id: "m7", round: 3, matchIndex: 0, teamAId: null, teamBId: null, scoreA: 0, scoreB: 0, stats: {}, winnerId: null, nextMatchId: null },
];

export default function Home({ isAdmin, isUser }: { isAdmin: boolean; isUser: boolean }) {
  const { toast } = useToast();
  const { user } = useAuth();
  const { teams: _teams, matches: _matches, pickbanStates, isLoading, updateTeams: _updateTeams, updateMatches, clearAllData, refresh } = useApi();
  // Кастуем к локальному типу Team/Match (которые включают дополнительные поля)
  const teams = _teams as Team[];
  const matches = _matches as Match[];
  const updateTeams = _updateTeams as (teams: Team[]) => void;
  
  console.log("🏠 Home рендер:", { isAdmin, isUser, user, teamsCount: teams.length, matchesCount: matches.length });

  // Черновики незавершённых матчей — хранятся между открытиями диалога
  // useRef: не вызывает ре-рендер Home при каждом нажатии клавиши
  const matchDraftsRef = React.useRef<Record<string, MapResult[]>>({});

  // Вспомогательная: инициализировать черновик из данных матча
  const initDraftFromMatch = useCallback((match: Match): MapResult[] => {
    const maps = match.maps && match.maps.length > 0 ? match.maps : [];
    if (maps.length > 0) {
      return maps.map((mapName, i) => match.mapResults?.[i] ?? { map: mapName, scoreA: 0, scoreB: 0, stats: {} });
    }
    return [{ map: "", scoreA: match.scoreA, scoreB: match.scoreB, stats: match.stats || {} }];
  }, []);

  const clearMatchDraft = useCallback((matchId: string) => {
    delete matchDraftsRef.current[matchId];
  }, []);

  const [isLoaded, setIsLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState("tournament");
  const [selectedPlayerProfile, setSelectedPlayerProfile] = useState<PlayerProfile | null>(null);
  const [selectedPickBanTeamA, setSelectedPickBanTeamA] = useState<string>("");
  const [selectedPickBanTeamB, setSelectedPickBanTeamB] = useState<string>("");

  // Стейт пик/банов живёт здесь — не теряется при переключении вкладок
  const [pickBanMatchStates, setPickBanMatchStates] = useState<Record<string, PickBanState>>({});

  const [newTeamName, setNewTeamName] = useState("");
  const [newTeamColor, setNewTeamColor] = useState("#ea580c");
  const [selectedTeamId, setSelectedTeamId] = useState<string>("");
  const [player1Name, setPlayer1Name] = useState("");
  const [player2Name, setPlayer2Name] = useState("");
  
  // Состояния для редактирования команды
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [editingTeamName, setEditingTeamName] = useState("");
  const [editingTeamColor, setEditingTeamColor] = useState("");

  useEffect(() => {
    if (!isLoading) {
      setIsLoaded(true);
    }
  }, [isLoading]);

  // Initialize pick/ban teams
  useEffect(() => {
    if (teams.length >= 2 && !selectedPickBanTeamA) {
      setSelectedPickBanTeamA(teams[0].id);
      setSelectedPickBanTeamB(teams[1].id);
    }
  }, [teams, selectedPickBanTeamA]);

  const aggregatePlayerStats = (): PlayerProfile[] => {
    const statsMap = new Map<string, { playerId: string; playerName: string; teamId: string; kills: number; deaths: number; assists: number; matches: number; isCaptain?: boolean }>();
    
    teams.forEach(team => {
      team.players.forEach(player => {
        statsMap.set(player.id, {
          playerId: player.id,
          playerName: player.name,
          teamId: team.id,
          kills: 0,
          deaths: 0,
          assists: 0,
          matches: 0,
          isCaptain: player.isCaptain
        });
      });
    });

    matches.forEach(match => {
      // Приоритет: статистика по картам (более детальная)
      if (match.mapResults && match.mapResults.length > 0) {
        match.mapResults.forEach(mr => {
          Object.entries(mr.stats).forEach(([playerId, stats]) => {
            const existing = statsMap.get(playerId);
            if (existing) {
              existing.kills   += stats.kills   || 0;
              existing.deaths  += stats.deaths  || 0;
              existing.assists += stats.assists || 0;
            }
          });
        });
        // Считаем матч как 1 для игроков которые имеют стат
        const playersInMatch = new Set(match.mapResults.flatMap(mr => Object.keys(mr.stats)));
        playersInMatch.forEach(pid => {
          const existing = statsMap.get(pid);
          if (existing) existing.matches += 1;
        });
      } else {
        // Фоллбэк: суммарная статистика матча
        Object.entries(match.stats).forEach(([playerId, stats]) => {
          const existing = statsMap.get(playerId);
          if (existing) {
            existing.kills   += stats.kills  || 0;
            existing.deaths  += stats.deaths || 0;
            existing.matches += 1;
          }
        });
      }
    });

    const result: PlayerProfile[] = Array.from(statsMap.values())
      .filter(stat => stat.matches > 0)
      .map(stat => {
        const team = teams.find(t => t.id === stat.teamId);
        const achievements: string[] = [];
        
        if (stat.matches >= 5) achievements.push("Участник");
        if (stat.kills > 50) achievements.push("Снайпер");
        if (stat.matches >= 10) achievements.push("Ветеран");
        if (stat.deaths > 0 && stat.kills / stat.deaths > 3) achievements.push("Лучший");
        if (stat.isCaptain) achievements.push("Капитан");

        return {
          playerId: stat.playerId,
          playerName: stat.playerName,
          teamId: stat.teamId,
          teamName: team?.name || "Unknown",
          teamColor: team?.color || "#999999",
          totalKills: stat.kills,
          totalDeaths: stat.deaths,
          kd: stat.deaths === 0 ? stat.kills : parseFloat((stat.kills / stat.deaths).toFixed(2)),
          matchesPlayed: stat.matches,
          achievements,
          isCaptain: stat.isCaptain
        };
      });

    return result;
  };

  // Проверка, состоит ли игрок уже в какой-либо команде
  const isPlayerInAnyTeam = (playerName: string, excludeTeamId?: string): boolean => {
    return teams.some(team => 
      team.id !== excludeTeamId && 
      team.players.some(p => p.name === playerName)
    );
  };

  // Проверка уникальности ника (для админа)
  const isNicknameUnique = (nickname: string, excludePlayerId?: string): boolean => {
    return !teams.some(team => 
      team.players.some(p => p.name === nickname && p.id !== excludePlayerId)
    );
  };

  // Команда где пользователь занимает игровой СЛОТ (вступил как игрок)
  const getUserPlayerTeam = (): Team | undefined => {
    if (!user) return undefined;
    return teams.find(team => team.players.some(p => p.name === user.username));
  };

  // Команда пользователя (создатель ИЛИ игрок) — для отображения "своя команда"
  const getUserTeam = (): Team | undefined => {
    if (!user) return undefined;
    return teams.find(team =>
      team.createdBy === user.username ||
      team.players.some(p => p.name === user.username)
    );
  };

  const handleAddTeam = () => {
    // Проверяем авторизацию
    if (!isAdmin && !user?.username) {
      toast({ title: "Ошибка", description: "Необходимо войти в систему", variant: "destructive" });
      return;
    }
    
    if (!newTeamName.trim()) {
      toast({ title: "Ошибка", description: "Введите название команды", variant: "destructive" });
      return;
    }
    
    // Для обычных пользователей — проверяем, нет ли уже команды
    if (!isAdmin) {
      // Проверяем: игрок уже занимает слот в какой-либо команде
      const alreadyInTeam = teams.some(team =>
        team.players.some(p => p.name === user!.username)
      );
      if (alreadyInTeam) {
        toast({ 
          title: "Нельзя создать команду", 
          description: "Вы уже состоите в команде. Сначала покиньте её.", 
          variant: "destructive" 
        });
        return;
      }

      // Проверяем: игрок уже создал команду (но ещё не вступил как игрок)
      const createdTeam = teams.find(t => t.createdBy === user!.username);
      if (createdTeam) {
        toast({ 
          title: "Нельзя создать команду", 
          description: `Вы уже создали команду «${createdTeam.name}». Вступите в неё или удалите её.`, 
          variant: "destructive" 
        });
        return;
      }
    }
    
    const teamId = generateId();
    const playerId = generateId();

    // Для обычного игрока — автоматически занимаем первый слот
    const initialPlayers: Player[] = isAdmin
      ? []
      : [
          { id: playerId, name: user!.username, isCaptain: true },
          { id: generateId(), name: "" }
        ];

    const newTeam: Team = {
      id: teamId,
      name: newTeamName,
      color: newTeamColor,
      players: initialPlayers,
      captainId: isAdmin ? undefined : playerId,
      createdBy: isAdmin ? undefined : user?.username
    };
    updateTeams([...teams, newTeam]);
    setNewTeamName("");

    if (isAdmin) {
      toast({ title: "Команда добавлена", description: `Команда «${newTeamName}» успешно создана.` });
    } else {
      toast({ 
        title: "Команда создана!", 
        description: `Вы создали команду «${newTeamName}» и автоматически вступили в неё как капитан.` 
      });
    }
  };

  const handleEditTeam = (teamId: string) => {
    const team = teams.find(t => t.id === teamId);
    if (!team) return;
    
    // Проверяем права на редактирование (админ или создатель команды)
    if (!isAdmin && team.createdBy !== user?.username) {
      toast({ title: "Ошибка", description: "Вы можете редактировать только свою команду", variant: "destructive" });
      return;
    }
    
    setEditingTeamId(team.id);
    setEditingTeamName(team.name);
    setEditingTeamColor(team.color);
  };

  const handleSaveEdit = () => {
    if (!editingTeamId || !editingTeamName.trim()) return;
    
    const updatedTeams = teams.map(team => 
      team.id === editingTeamId 
        ? { ...team, name: editingTeamName, color: editingTeamColor }
        : team
    );
    
    updateTeams(updatedTeams);
    setEditingTeamId(null);
    toast({ title: "Команда обновлена", description: "Название и цвет изменены" });
  };

  const handleDeleteTeam = (teamId: string) => {
    const team = teams.find(t => t.id === teamId);
    if (!team) return;
    
    // Проверка прав на удаление
    if (!isAdmin && team.createdBy !== user?.username) {
      toast({ title: "Ошибка", description: "Вы можете удалить только свою команду", variant: "destructive" });
      return;
    }
    
    if (confirm(`Вы уверены? Это удалит команду "${team.name}" со всеми игроками и статистикой.`)) {
      updateTeams(teams.filter(t => t.id !== teamId));
      toast({ title: "Команда удалена", description: `Команда ${team.name} удалена.` });
    }
  };

  const handleLeaveTeam = (teamId: string) => {
    if (!user?.username) return;
    const team = teams.find(t => t.id === teamId);
    if (!team) return;

    const playerInTeam = team.players.find(p => p.name === user.username);
    if (!playerInTeam) return;

    const namedPlayers = team.players.filter(p => p.name);

    if (namedPlayers.length <= 1) {
      // Последний игрок — удаляем команду полностью
      updateTeams(teams.filter(t => t.id !== teamId));
      toast({ title: "Команда удалена", description: `Вы вышли, и команда «${team.name}» была удалена.` });
      return;
    }

    // Ещё есть другие игроки — просто очищаем слот
    const updatedTeams = teams.map(t => {
      if (t.id !== teamId) return t;
      return {
        ...t,
        players: t.players.map(p =>
          p.id === playerInTeam.id ? { ...p, name: "", isCaptain: false } : p
        ),
        captainId: t.captainId === playerInTeam.id ? undefined : t.captainId
      };
    });

    updateTeams(updatedTeams);
    toast({ title: "Вы покинули команду", description: `Вы вышли из команды «${team.name}».` });
  };

  const handleTransferCaptain = (teamId: string, newCaptainId: string) => {
    if (!isAdmin) {
      // Позволяем текущему капитану передать капитанство
      const team = teams.find(t => t.id === teamId);
      if (!team) return;
      const currentCaptain = team.players.find(p => p.isCaptain);
      if (currentCaptain?.name !== user?.username) {
        toast({ title: "Доступ запрещен", description: "Только администратор или текущий капитан может передать капитанство", variant: "destructive" });
        return;
      }
    }
    handleSetCaptain(teamId, newCaptainId, true);
  };

  const handleSetCaptain = (teamId: string, playerId: string, force = false) => {
    if (!isAdmin && !force) {
      toast({ title: "Доступ запрещен", description: "Только администратор может назначать капитана", variant: "destructive" });
      return;
    }

    const updatedTeams = teams.map(team => {
      if (team.id === teamId) {
        const updatedPlayers = team.players.map(p => ({
          ...p,
          isCaptain: p.id === playerId
        }));
        
        return {
          ...team,
          players: updatedPlayers,
          captainId: playerId
        };
      }
      return team;
    });

    updateTeams(updatedTeams);
    toast({ title: "Капитан назначен", description: "Капитан команды успешно обновлен." });
  };

  const handleAddPlayers = () => {
    if (!selectedTeamId) return;
    
    if (isUser) {
      // Для обычного пользователя - добавляем его ник из авторизации
      if (!user?.username) {
        toast({ title: "Ошибка", description: "Не удалось определить ваш ник", variant: "destructive" });
        return;
      }

      // Проверяем, не состоит ли игрок уже в другой команде
      if (isPlayerInAnyTeam(user.username, selectedTeamId)) {
        toast({ 
          title: "Ошибка", 
          description: "Вы уже состоите в другой команде. Можно быть только в одной команде.", 
          variant: "destructive" 
        });
        return;
      }

      // Проверяем, есть ли свободные слоты в выбранной команде
      const team = teams.find(t => t.id === selectedTeamId);
      if (!team) return;

      const existingPlayers = team.players || [];
      const filledSlots = existingPlayers.filter(p => p.name).length;
      
      if (filledSlots >= 2) {
        toast({ 
          title: "Ошибка", 
          description: "В этой команде уже есть оба игрока. Мест нет.", 
          variant: "destructive" 
        });
        return;
      }

      // Находим первый пустой слот
      const updatedTeams = teams.map(team => {
        if (team.id === selectedTeamId) {
          const newPlayers = [...existingPlayers];
          
          if (newPlayers.length === 0) {
            // Если игроков нет, добавляем двух (текущий игрок и пустой)
            newPlayers.push({ id: generateId(), name: user.username });
            newPlayers.push({ id: generateId(), name: "" });
          } 
          else if (newPlayers.length === 1) {
            if (!newPlayers[0].name) {
              newPlayers[0] = { id: generateId(), name: user.username };
            } else {
              newPlayers.push({ id: generateId(), name: user.username });
            }
          } 
          else if (newPlayers.length === 2) {
            if (!newPlayers[0].name) {
              newPlayers[0] = { id: generateId(), name: user.username };
            } else if (!newPlayers[1].name) {
              newPlayers[1] = { id: generateId(), name: user.username };
            }
          }
          
          return {
            ...team,
            players: newPlayers
          };
        }
        return team;
      });

      updateTeams(updatedTeams);
      
      const updatedTeam = updatedTeams.find(t => t.id === selectedTeamId);
      const playerPosition = updatedTeam?.players.findIndex(p => p.name === user.username) ?? -1;
      const positionText = playerPosition === 0 ? "первый" : playerPosition === 1 ? "второй" : "";
      
      toast({ 
        title: "Игрок добавлен", 
        description: `Вы добавлены в команду "${team.name}" как ${positionText} игрок` 
      });
    } else {
      // Для админа - добавляем двух игроков из полей ввода
      if (!player1Name.trim() || !player2Name.trim()) {
        toast({ title: "Ошибка", description: "Введите ники обоих игроков", variant: "destructive" });
        return;
      }

      // Проверяем уникальность ников
      if (!isNicknameUnique(player1Name)) {
        toast({ 
          title: "Ошибка", 
          description: `Игрок с ником ${player1Name} уже существует`, 
          variant: "destructive" 
        });
        return;
      }

      if (player1Name !== player2Name && !isNicknameUnique(player2Name)) {
        toast({ 
          title: "Ошибка", 
          description: `Игрок с ником ${player2Name} уже существует`, 
          variant: "destructive" 
        });
        return;
      }

      // Проверяем, не заняты ли игроки в других командах
      if (isPlayerInAnyTeam(player1Name, selectedTeamId)) {
        toast({ 
          title: "Ошибка", 
          description: `Игрок ${player1Name} уже состоит в другой команде`, 
          variant: "destructive" 
        });
        return;
      }

      if (isPlayerInAnyTeam(player2Name, selectedTeamId)) {
        toast({ 
          title: "Ошибка", 
          description: `Игрок ${player2Name} уже состоит в другой команде`, 
          variant: "destructive" 
        });
        return;
      }
      
      const team = teams.find(t => t.id === selectedTeamId);
      const updatedTeams = teams.map(team => {
        if (team.id === selectedTeamId) {
          return {
            ...team,
            players: [
              { id: generateId(), name: player1Name },
              { id: generateId(), name: player2Name }
            ]
          };
        }
        return team;
      });

      updateTeams(updatedTeams);
      setPlayer1Name("");
      setPlayer2Name("");
      toast({ title: "Игроки добавлены", description: `Состав команды "${team?.name}" обновлен.` });
    }
  };

  const generateBracket = () => {
    if (!isAdmin) {
      toast({ title: "Доступ запрещен", description: "Только администратор может создавать сетку", variant: "destructive" });
      return;
    }
    
    if (teams.length < 2) {
      toast({ title: "Ошибка", description: "Нужно минимум 2 команды", variant: "destructive" });
      return;
    }
    
    const newMatches = JSON.parse(JSON.stringify(INITIAL_BRACKET)) as Match[];
    let matchIdx = 0;
    for (let i = 0; i < teams.length; i += 2) {
      if (matchIdx < 4) {
        newMatches[matchIdx].teamAId = teams[i]?.id || null;
        newMatches[matchIdx].teamBId = teams[i+1]?.id || null;
        matchIdx++;
      }
    }
    
    updateMatches(newMatches);
    toast({ title: "Сетка сгенерирована", description: "Турнир готов к началу!" });
  };

  const clearData = () => {
    if (!isAdmin) {
      toast({ title: "Доступ запрещен", description: "Только администратор может сбрасывать турнир", variant: "destructive" });
      return;
    }
    
    if (confirm("Вы уверены? Это удалит все команды и сетку турнира.")) {
      clearAllData();
    }
  };

  const updateMatchScore = useCallback((matchId: string, updates: Partial<Match>) => {
    if (!isAdmin) {
      toast({ title: "Доступ запрещен", description: "Только администратор может изменять счет", variant: "destructive" });
      return;
    }
    
    // Шаг 1: обновляем сам матч и определяем победителя
    const newMatches = matches.map(match => {
      if (match.id !== matchId) return match;
      const updatedMatch = { ...match, ...updates };
      
      if (updatedMatch.scoreA > updatedMatch.scoreB) {
        updatedMatch.winnerId = updatedMatch.teamAId;
      } else if (updatedMatch.scoreB > updatedMatch.scoreA) {
        updatedMatch.winnerId = updatedMatch.teamBId;
      } else {
        updatedMatch.winnerId = null;
      }
      return updatedMatch;
    });

    // Шаг 2: для каждого матча с победителем — пробрасываем его в следующий матч
    const updatedMatches = newMatches.map(m => ({ ...m }));
    
    updatedMatches.forEach(m => {
      if (!m.nextMatchId || !m.winnerId) return;
      const nextMatch = updatedMatches.find(nm => nm.id === m.nextMatchId);
      if (!nextMatch) return;

      // Определяем слот: чётный matchIndex → teamA, нечётный → teamB
      if (m.matchIndex % 2 === 0) {
        nextMatch.teamAId = m.winnerId;
      } else {
        nextMatch.teamBId = m.winnerId;
      }
    });

    updateMatches(updatedMatches);
    clearMatchDraft(matchId);
  }, [matches, updateMatches, clearMatchDraft, toast, isAdmin]);

  // ─── Сохранение результата карты из пик/бана ───────────────────────────
  // Вызывается из PickBan когда admin вводит счёт + стат за одну карту.
  // После последней карты матч считается завершённым и победитель пробрасывается в сетку.
  const handleSaveMapScore = useCallback((
    matchId: string,
    mapIndex: number,
    scoreA: number,
    scoreB: number,
    mapKey: string,
    playerStats: Record<string, { kills: number; deaths: number; assists: number }>
  ) => {
    if (!isAdmin) return;

    const match = matches.find(m => m.id === matchId);
    if (!match) return;

    // Текущий набор карт матча (из пик/бана)
    const maps: string[] = match.maps && match.maps.length > 0 ? match.maps : [mapKey];

    // Строим обновлённый массив результатов по картам
    const prevResults: MapResult[] = match.mapResults
      ? [...match.mapResults]
      : maps.map(m => ({ map: m, scoreA: 0, scoreB: 0, stats: {} }));

    // Убеждаемся, что массив достаточной длины
    while (prevResults.length <= mapIndex) {
      prevResults.push({ map: maps[prevResults.length] || mapKey, scoreA: 0, scoreB: 0, stats: {} });
    }

    // Обновляем нужный индекс
    prevResults[mapIndex] = { map: mapKey, scoreA, scoreB, stats: playerStats };

    // Определяем, завершён ли матч (все нужные карты сыграны)
    // Логика: если scoreA или scoreB достигли 2 побед на картах — матч окончен.
    // Иначе — ждём следующую карту (decider).
    const countWins = (results: MapResult[]) => {
      let wA = 0, wB = 0;
      results.forEach(r => {
        if (r.scoreA > r.scoreB) wA++;
        else if (r.scoreB > r.scoreA) wB++;
      });
      return { wA, wB };
    };

    const filledResults = prevResults.filter((_, i) => i <= mapIndex);
    const { wA, wB } = countWins(filledResults);

    // Матч завершён когда одна из команд выиграла 2 карты ИЛИ все 3 карты сыграны
    const totalMaps = maps.length;
    const isMatchDone = wA === 2 || wB === 2 || mapIndex + 1 >= totalMaps;

    // Суммарная статистика по всем сыгранным картам
    const calcTotalStats = (results: MapResult[]): MatchStats => {
      const total: MatchStats = {};
      results.forEach(mr => {
        Object.entries(mr.stats).forEach(([pid, ps]) => {
          if (!total[pid]) total[pid] = { kills: 0, deaths: 0, assists: 0 };
          total[pid].kills  += ps.kills  || 0;
          total[pid].deaths += ps.deaths || 0;
          total[pid].assists = (total[pid].assists || 0) + (ps.assists || 0);
        });
      });
      return total;
    };

    const totalStats = calcTotalStats(filledResults);

    // Итоговый счёт матча (число побед на картах)
    const finalScoreA = wA;
    const finalScoreB = wB;

    // Победитель
    let winnerId: string | null = match.winnerId;
    if (isMatchDone) {
      if (wA > wB) winnerId = match.teamAId;
      else if (wB > wA) winnerId = match.teamBId;
      else winnerId = null; // ничья — не должна случаться в BO3
    }

    // Строим обновлённый массив матчей
    const newMatches = matches.map(m => {
      if (m.id !== matchId) return m;
      return {
        ...m,
        scoreA: isMatchDone ? finalScoreA : m.scoreA,
        scoreB: isMatchDone ? finalScoreB : m.scoreB,
        stats: totalStats,
        mapResults: prevResults,
        winnerId: isMatchDone ? winnerId : m.winnerId,
      };
    });

    // Если матч завершён — пробрасываем победителя в следующий матч сетки
    if (isMatchDone && winnerId) {
      const updatedMatches = newMatches.map(m => ({ ...m }));
      updatedMatches.forEach(m => {
        if (m.id !== matchId) return;
        if (!m.nextMatchId || !winnerId) return;
        const nextMatch = updatedMatches.find(nm => nm.id === m.nextMatchId);
        if (!nextMatch) return;
        if (m.matchIndex % 2 === 0) {
          nextMatch.teamAId = winnerId;
        } else {
          nextMatch.teamBId = winnerId;
        }
      });
      updateMatches(updatedMatches);
      const winTeam = teams.find(t => t.id === winnerId);
      toast({
        title: "🏆 Матч завершён!",
        description: winTeam
          ? `${winTeam.name} выигрывает ${finalScoreA}:${finalScoreB} и проходит дальше!`
          : "Победитель определён",
      });
    } else {
      updateMatches(newMatches);
      toast({
        title: "Карта сохранена",
        description: `Счёт карты ${mapIndex + 1}: ${scoreA}:${scoreB}`,
      });
    }
  }, [matches, teams, updateMatches, toast, isAdmin]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background p-6 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Загрузка данных...</p>
        </div>
      </div>
    );
  }

  const userTeam = getUserTeam();

  return (
    <div className="min-h-screen bg-background p-6 space-y-8">
      <header className="flex items-center justify-between border-b border-border pb-6">
        <div className="flex items-center gap-3">
          <div className="bg-primary/20 p-3 rounded-lg">
            <Trophy className="w-12 h-12 text-primary" />
          </div>
          <div>
            <h1 className="text-3xl font-display font-bold uppercase tracking-widest text-foreground">
              CS2 Турнирчик <span className="text-primary">Астемирчик</span>
            </h1>
            <p className="text-muted-foreground text-sm font-sans tracking-wide">  пушки-какашки</p>
          </div>
        </div>
        {isAdmin && (
          <Button variant="outline" size="sm" onClick={clearData} className="text-destructive hover:bg-destructive/10 hover:text-destructive border-destructive/20">
            Сбросить турнир
          </Button>
        )}
      </header>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="bg-card/50 border border-border grid w-full" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
          <TabsTrigger value="tournament" className="flex items-center gap-2">
            <Trophy className="w-4 h-4" /> Турнир
          </TabsTrigger>
          <TabsTrigger value="pickban" className="flex items-center gap-2">
            <Wand2 className="w-4 h-4" /> Пики/Баны
          </TabsTrigger>
          <TabsTrigger value="players" className="flex items-center gap-2">
            <Users2 className="w-4 h-4" /> Игроки
          </TabsTrigger>
          <TabsTrigger value="stats" className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4" /> Статистика
          </TabsTrigger>
          <TabsTrigger value="history" className="flex items-center gap-2">
            <Swords className="w-4 h-4" /> История
          </TabsTrigger>
        </TabsList>

        <TabsContent value="tournament" className="space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="space-y-6">
              <Card className="border-primary/20 bg-card/50 backdrop-blur">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-xl">
                    <Users className="w-5 h-5 text-primary" />
                    Управление командами
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-6">
                  {/* Форма создания новой команды */}
                  {(!isAdmin && userTeam) ? (
                    <div className="space-y-3 p-4 rounded-lg bg-primary/5 border border-primary/20">
                      <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Ваша команда</h3>
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg flex items-center justify-center font-bold text-lg" style={{ backgroundColor: userTeam.color + '30', color: userTeam.color }}>
                          {userTeam.name[0]?.toUpperCase()}
                        </div>
                        <div>
                          <div className="font-bold" style={{ color: userTeam.color }}>{userTeam.name}</div>
                          <div className="text-xs text-muted-foreground">{userTeam.players.filter(p => p.name).length}/2 игроков</div>
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground">Чтобы создать другую команду, удалите текущую.</p>
                    </div>
                  ) : (
                  <div className="space-y-3 p-4 rounded-lg bg-background/50 border border-border">
                    <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Новая команда</h3>
                    <div className="space-y-2">
                      <div className="flex gap-2">
                        <Input 
                          placeholder="Название команды" 
                          value={newTeamName}
                          onChange={(e) => setNewTeamName(e.target.value)}
                          className="bg-background"
                          data-testid="input-team-name"
                        />
                        <Input 
                          type="color" 
                          value={newTeamColor}
                          onChange={(e) => setNewTeamColor(e.target.value)}
                          className="w-14 p-1 cursor-pointer bg-background"
                          data-testid="input-team-color"
                        />
                      </div>
                      <Button onClick={handleAddTeam} className="w-full" data-testid="button-add-team">
                        <Plus className="w-4 h-4 mr-2" /> Добавить команду
                      </Button>
                    </div>
                  </div>
                  )}

                  {/* Форма вступления в команду */}
                  <div className="space-y-3 p-4 rounded-lg bg-background/50 border border-border">
                    <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Вступить в команду</h3>
                    <div className="space-y-3">
                      <Select 
                        value={selectedTeamId} 
                        onValueChange={setSelectedTeamId}
                      >
                        <SelectTrigger className="bg-background">
                          <SelectValue placeholder="Выберите команду" />
                        </SelectTrigger>
                        <SelectContent>
                          {teams
                            .filter(team => {
                              // Для обычных игроков показываем только команды со свободными местами
                              if (isAdmin) return true;
                              const filledSlots = team.players.filter(p => p.name).length;
                              return filledSlots < 2;
                            })
                            .map(team => {
                              const filledSlots = team.players.filter(p => p.name).length;
                              const isUserInThisTeam = team.players.some(p => p.name === user?.username);
                              
                              return (
                                <SelectItem key={team.id} value={team.id} disabled={isUserInThisTeam}>
                                  <div className="flex items-center gap-2">
                                    <div className="w-3 h-3 rounded-full" style={{ backgroundColor: team.color }}></div>
                                    <span>{team.name}</span>
                                    <Badge variant="outline" className="ml-2">
                                      {filledSlots}/2 игроков
                                    </Badge>
                                    {isUserInThisTeam && (
                                      <Badge className="bg-green-500">Вы здесь</Badge>
                                    )}
                                  </div>
                                </SelectItem>
                              );
                            })}
                        </SelectContent>
                      </Select>
                      
                      {isAdmin ? (
                        // Для админа - форма добавления игроков
                        <>
                          <div className="grid grid-cols-2 gap-2">
                            <Input 
                              placeholder="Ник Игрок 1" 
                              value={player1Name}
                              onChange={(e) => setPlayer1Name(e.target.value)}
                              className="bg-background"
                            />
                            <Input 
                              placeholder="Ник Игрок 2" 
                              value={player2Name}
                              onChange={(e) => setPlayer2Name(e.target.value)}
                              className="bg-background"
                            />
                          </div>
                          <Button onClick={handleAddPlayers} variant="secondary" className="w-full">
                            <Users className="w-4 h-4 mr-2" /> Назначить игроков
                          </Button>
                        </>
                      ) : (
                        // Для обычного игрока - кнопка вступления
                        (() => {
                          const playerTeam = getUserPlayerTeam(); // уже занял слот
                          const creatorTeam = teams.find(t => t.createdBy === user?.username && !playerTeam);
                          if (playerTeam) {
                            return (
                              <div className="p-4 bg-yellow-500/10 border border-yellow-500/20 rounded-lg text-center space-y-3">
                                <p className="text-yellow-500 font-semibold">Вы уже в команде «{playerTeam.name}»</p>
                                <p className="text-xs text-muted-foreground">Чтобы сменить команду, сначала покиньте текущую</p>
                                <Button variant="outline" size="sm"
                                  className="w-full text-destructive hover:bg-destructive/10 border-destructive/30"
                                  onClick={() => handleLeaveTeam(playerTeam.id)}>
                                  <Trash2 className="w-3 h-3 mr-2" /> Покинуть команду
                                </Button>
                              </div>
                            );
                          }
                          return (
                            <>
                              {creatorTeam && (
                                <div className="p-3 bg-primary/5 border border-primary/20 rounded-lg text-xs text-primary flex items-center gap-2">
                                  <Crown className="w-3 h-3 flex-shrink-0" />
                                  Вы создали «{creatorTeam.name}» — выберите её ниже, чтобы вступить как игрок
                                </div>
                              )}
                              <div className="p-4 bg-primary/5 border border-primary/20 rounded-lg">
                                <p className="text-sm text-muted-foreground mb-2">Вы войдёте как:</p>
                                <div className="flex items-center gap-3">
                                  <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold text-lg">
                                    {user?.username?.charAt(0).toUpperCase() || "?"}
                                  </div>
                                  <p className="font-bold text-lg text-primary">{user?.username}</p>
                                </div>
                              </div>
                              {selectedTeamId && (
                                <div className="text-sm space-y-2 p-3 bg-background/50 rounded-lg">
                                  <p className="font-semibold">Состав команды:</p>
                                  {teams.find(t => t.id === selectedTeamId)?.players.map((p, idx) => (
                                    <div key={idx} className="flex items-center justify-between">
                                      <span>Игрок {idx + 1}:</span>
                                      <span className={p.name ? "text-foreground" : "text-muted-foreground italic"}>
                                        {p.name || "свободно"}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                              <Button onClick={handleAddPlayers} variant="secondary" className="w-full"
                                disabled={!selectedTeamId || (teams.find(t => t.id === selectedTeamId)?.players.filter(p => p.name).length ?? 0) >= 2}>
                                <Users className="w-4 h-4 mr-2" /> Вступить в команду
                              </Button>
                            </>
                          );
                        })()
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="border-border bg-card/50 backdrop-blur">
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle className="text-lg">Список команд ({teams.length})</CardTitle>
                  {isAdmin && (
                    <Button size="sm" onClick={generateBracket} data-testid="button-generate-bracket">
                      Создать сетку
                    </Button>
                  )}
                </CardHeader>
                <CardContent>
                  <div className="space-y-3 max-h-[300px] overflow-y-auto pr-2">
                    {teams.length === 0 && (
                      <div className="text-center p-4 text-muted-foreground border border-dashed rounded-lg">
                        Команд пока нет
                      </div>
                    )}
                    {teams.map(team => {
                      const isUserInThisTeam = team.players.some(p => p.name === user?.username);
                      const filledSlots = team.players.filter(p => p.name).length;
                      
                      return (
                        <div key={team.id} className="flex items-start justify-between p-3 rounded-lg border border-border bg-background/50 group">
                          <div className="flex-1 flex flex-col">
                            <div className="flex items-center gap-2">
                              <div className="w-2 h-2 rounded-full" style={{ backgroundColor: team.color }}></div>
                              <span className="font-bold text-lg">{team.name}</span>
                              {isUserInThisTeam && <Badge className="bg-green-500 text-xs">Вы здесь</Badge>}
                              {filledSlots >= 2 && <Badge variant="outline" className="text-xs">Полная</Badge>}
                            </div>
                            <div className="ml-4 mt-2 space-y-1 text-sm text-muted-foreground">
                              {team.players.length > 0 ? (
                                team.players.map((p, index) => (
                                  <div key={p.id} className="flex items-center gap-2">
                                    <Crosshair className="w-3 h-3 flex-shrink-0" />
                                    <span className={p.name ? "" : "italic opacity-50"}>
                                      {p.name || `Свободно`}
                                    </span>
                                    {p.isCaptain && (
                                      <span className="flex items-center gap-1 text-xs px-1.5 py-0.5 bg-yellow-500/20 text-yellow-500 rounded-full">
                                        <Crown className="w-3 h-3" /> Капитан
                                      </span>
                                    )}
                                    {p.name && p.name === user?.username && (
                                      <span className="text-xs px-1.5 py-0.5 bg-primary/20 text-primary rounded-full">(вы)</span>
                                    )}
                                    {isAdmin && p.name && !p.isCaptain && (
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-6 px-2 text-xs"
                                        onClick={() => handleSetCaptain(team.id, p.id)}
                                      >
                                        <Crown className="w-3 h-3 mr-1" /> Назначить капитаном
                                      </Button>
                                    )}
                                    {!isAdmin && p.name && !p.isCaptain && team.players.find(cp => cp.isCaptain)?.name === user?.username && (
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-6 px-2 text-xs text-yellow-500 hover:text-yellow-500 hover:bg-yellow-500/10"
                                        onClick={() => handleTransferCaptain(team.id, p.id)}
                                      >
                                        <Crown className="w-3 h-3 mr-1" /> Передать
                                      </Button>
                                    )}
                                  </div>
                                ))
                              ) : (
                                <span className="italic opacity-50 flex items-center gap-2">
                                  <Crosshair className="w-3 h-3" /> Нет игроков
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex gap-1">
                            {/* Кнопка редактирования - для админа или создателя команды */}
                            {(isAdmin || team.createdBy === user?.username) && (
                              <>
                                <Button 
                                  size="sm" 
                                  variant="ghost" 
                                  onClick={() => handleEditTeam(team.id)}
                                  className="text-blue-500 hover:bg-blue-500/10 hover:text-blue-500"
                                >
                                  <Edit2 className="w-4 h-4" />
                                </Button>
                                <Button 
                                  size="sm" 
                                  variant="ghost" 
                                  onClick={() => handleDeleteTeam(team.id)}
                                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            </div>

            <div className="lg:col-span-2 overflow-x-auto pb-4">
              <div className="min-w-[900px] rounded-xl border border-border/50 p-8 backdrop-blur"
                style={{ background: 'linear-gradient(135deg, hsl(var(--card)/0.4) 0%, hsl(var(--background)/0.6) 100%)' }}>
                <h2 className="text-2xl font-display font-bold mb-10 text-center tracking-widest text-primary flex items-center justify-center gap-3">
                  <Flame className="w-5 h-5" /> СЕТКА ПЛЕЙ-ОФФ <Flame className="w-5 h-5" />
                </h2>

                {/* Round labels */}
                <div className="flex mb-4" style={{ paddingLeft: 0 }}>
                  <div className="w-56 flex flex-col text-center text-xs font-bold tracking-widest text-muted-foreground uppercase">Четвертьфинал</div>
                  <div className="flex-1" />
                  <div
                    className="w-16 flex flex-col text-center text-xs font-bold tracking-widest text-muted-foreground uppercase"
                    style={{ opacity: 0 }}
                  >
                    Полуфинал
                  </div>
                  <div className="flex-1" />
                  <div className="w-6 flex flex-col text-center text-xs font-bold tracking-widest text-muted-foreground uppercase"></div>
                </div>
                
                <div className="relative flex items-center gap-0">
                  {/* Round 1 */}
                  <div className="flex flex-col justify-around w-56 shrink-0" style={{ gap: '4rem' }}>
                    {matches.filter(m => m.round === 1).map(match => (
                      <MatchCard key={match.id} match={match} teams={teams}
                        draftsRef={matchDraftsRef}
                        initDraft={initDraftFromMatch}
                        onUpdate={(updates) => updateMatchScore(match.id, updates)} isAdmin={isAdmin} isUser={isUser} />
                    ))}
                  </div>

                  {/* SVG connector: R1 → R2 */}
                  <svg className="shrink-0 overflow-visible" width="80" height="100%" style={{ height: 'auto', alignSelf: 'stretch', minHeight: 320, opacity: 0 }}>
                    {/* Top pair: match 0 → semi 0 top */}
                    <path d="M0,80 C40,80 40,160 80,160" fill="none" stroke="url(#cg1)" strokeWidth="1.5" strokeDasharray="4,3" />
                    {/* Bottom pair: match 1 → semi 0 bottom */}
                    <path d="M0,240 C40,240 40,160 80,160" fill="none" stroke="url(#cg1)" strokeWidth="1.5" strokeDasharray="4,3" />
                    {/* Top pair: match 2 → semi 1 top */}
                    <path d="M0,400 C40,400 40,480 80,480" fill="none" stroke="url(#cg1)" strokeWidth="1.5" strokeDasharray="4,3" />
                    {/* Bottom pair: match 3 → semi 1 bottom */}
                    <path d="M0,560 C40,560 40,480 80,480" fill="none" stroke="url(#cg1)" strokeWidth="1.5" strokeDasharray="4,3" />
                    <defs>
                      <linearGradient id="cg1" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity="0.5"/>
                        <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity="0.15"/>
                      </linearGradient>
                    </defs>
                  </svg>

                  {/* Round 2 */}
                  <div className="flex flex-col justify-around w-56 shrink-0" style={{ gap: '7rem' }}>
                    {matches.filter(m => m.round === 2).map(match => (
                      <MatchCard key={match.id} match={match} teams={teams}
                        draftsRef={matchDraftsRef}
                        initDraft={initDraftFromMatch}
                        onUpdate={(updates) => updateMatchScore(match.id, updates)} isAdmin={isAdmin} isUser={isUser} />
                    ))}
                  </div>

                  {/* SVG connector: R2 → Final */}
                  <svg className="shrink-0 overflow-visible" width="80" height="100%" style={{ height: 'auto', alignSelf: 'stretch', minHeight: 320, opacity: 0 }}>
                    {/* Semi 1 (top) → Final center */}
                    <path d="M0,40 C40,40 40,160 80,160" fill="none" stroke="url(#cg2)" strokeWidth="1.5" strokeDasharray="4,3" />
                    {/* Semi 2 (bottom) → Final center */}
                    <path d="M0,280 C40,280 40,160 80,160" fill="none" stroke="url(#cg2)" strokeWidth="1.5" strokeDasharray="4,3" />
                    <defs>
                      <linearGradient id="cg2" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity="0.5"/>
                        <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity="0.15"/>
                      </linearGradient>
                    </defs>
                  </svg>

                  {/* Final */}
                  <div className="flex flex-col justify-around w-56 shrink-0">
                    {matches.filter(m => m.round === 3).map(match => (
                      <div key={match.id} className="relative">
                        <div className="absolute -top-7 left-1/2 -translate-x-1/2 flex items-center gap-1.5 whitespace-nowrap">
                          <Trophy
                            className="w-3.5 h-3.5 text-yellow-500"
                            style={{
                              width: '70px',
                              height: '70px',
                              marginTop: '44px',
                              marginBottom: '44px',
                              marginLeft: '40px',
                            }}
                          />
                          <span
                            className="text-yellow-500 font-display font-black tracking-widest uppercase"
                            style={{
                              color: 'transparent',
                              backgroundImage:
                                'linear-gradient(10deg, rgba(242, 145, 7, 1) 41%, rgba(255, 235, 107, 1) 61%)',
                              backgroundClip: 'text',
                              WebkitBackgroundClip: 'text',
                              fontSize: '22px',
                              verticalAlign: 'bottom',
                              position: 'absolute',
                              top: '-14px',
                              left: '2px',
                            }}
                          >
                            Финал
                          </span>
                        </div>
                        <div className="ring-1 ring-yellow-500/30 shadow-[0_0_20px_rgba(234,179,8,0.1)] rounded-lg">
                          <MatchCard match={match} teams={teams} isFinal
                            draftsRef={matchDraftsRef}
                            initDraft={initDraftFromMatch}
                            onUpdate={(updates) => updateMatchScore(match.id, updates)} isAdmin={isAdmin} isUser={isUser} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="pickban" className="space-y-6">
          {teams.length < 2 ? (
            <Card className="border-border bg-card/50">
              <CardContent className="py-8 text-center text-muted-foreground">
                Создайте минимум 2 команды для начала пиков/банов
              </CardContent>
            </Card>
          ) : (
            <PickBan 
              teams={teams}
              matches={matches}
              pickbanStates={pickbanStates}
              matchStates={pickBanMatchStates}
              setMatchStates={setPickBanMatchStates}
              onMapsSelected={(matchId, maps) => {
                const updatedMatches = matches.map(m => 
                  m.id === matchId ? { ...m, maps } : m
                );
                updateMatches(updatedMatches);
              }}
              onSaveMapScore={handleSaveMapScore}
            />
          )}
        </TabsContent>

        <TabsContent value="players" className="space-y-6">
          {selectedPlayerProfile ? (
            <PlayerProfile 
              profile={selectedPlayerProfile}
              onBack={() => setSelectedPlayerProfile(null)}
            />
          ) : (
            <Players 
              teams={teams}
              matches={matches}
              onPlayerClick={(profile) => setSelectedPlayerProfile(profile)}
            />
          )}
        </TabsContent>

        <TabsContent value="stats" className="space-y-6">
          <StatisticsView playerStats={aggregatePlayerStats()} />
        </TabsContent>

        <TabsContent value="history" className="space-y-6">
          <MatchHistoryView matches={matches} teams={teams} />
        </TabsContent>
      </Tabs>

      {/* Диалог редактирования команды */}
      <Dialog open={!!editingTeamId} onOpenChange={(open) => !open && setEditingTeamId(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Редактировать команду</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Название команды</Label>
              <Input 
                value={editingTeamName}
                onChange={(e) => setEditingTeamName(e.target.value)}
                placeholder="Введите название команды"
              />
            </div>
            <div className="space-y-2">
              <Label>Цвет команды</Label>
              <div className="flex gap-2">
                <Input 
                  type="color" 
                  value={editingTeamColor}
                  onChange={(e) => setEditingTeamColor(e.target.value)}
                  className="w-20 h-10 p-1 cursor-pointer"
                />
                <div 
                  className="flex-1 h-10 rounded-md border"
                  style={{ backgroundColor: editingTeamColor }}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingTeamId(null)}>Отмена</Button>
            <Button onClick={handleSaveEdit}>Сохранить</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatisticsView({ playerStats }: { playerStats: PlayerProfile[] }) {
  const topByKD = [...playerStats].sort((a, b) => b.kd - a.kd);
  const topByKills = [...playerStats].sort((a, b) => b.totalKills - a.totalKills);

  if (playerStats.length === 0) {
    return (
      <Card className="border-border bg-card/50 backdrop-blur">
        <CardContent className="pt-8">
          <div className="text-center py-12 text-muted-foreground">
            <BarChart3 className="w-12 h-12 mx-auto mb-4 opacity-50" />
            <p>Нет статистики. Играйте матчи и вводите результаты!</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
      <Card className="border-primary/20 bg-card/50 backdrop-blur">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Zap className="w-5 h-5 text-primary" />
            Топ по K/D
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {topByKD.slice(0, 10).map((player, idx) => (
              <div key={player.playerId} className="flex items-center justify-between p-3 rounded-lg border border-border/50 bg-background/50 hover:bg-background/80 transition-colors">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className="w-6 h-6 rounded-full bg-primary/20 flex items-center justify-center flex-shrink-0 font-display font-bold text-sm">
                    {idx + 1}
                  </div>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: player.teamColor }}></div>
                      <span className="font-semibold truncate">{player.playerName}</span>
                      {player.isCaptain && (
                        <Crown className="w-3 h-3 text-yellow-500" />
                      )}
                    </div>
                    <span className="text-xs text-muted-foreground">{player.teamName} • {player.matchesPlayed} матчей</span>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1 flex-shrink-0">
                  <span className="font-display font-bold text-lg text-primary">{player.kd}</span>
                  <span className="text-xs text-muted-foreground">{player.totalKills}K / {player.totalDeaths}D</span>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="border-primary/20 bg-card/50 backdrop-blur">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-primary" />
            Топ по Килам
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {topByKills.slice(0, 10).map((player, idx) => (
              <div key={player.playerId} className="flex items-center justify-between p-3 rounded-lg border border-border/50 bg-background/50 hover:bg-background/80 transition-colors">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className="w-6 h-6 rounded-full bg-primary/20 flex items-center justify-center flex-shrink-0 font-display font-bold text-sm">
                    {idx + 1}
                  </div>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: player.teamColor }}></div>
                      <span className="font-semibold truncate">{player.playerName}</span>
                      {player.isCaptain && (
                        <Crown className="w-3 h-3 text-yellow-500" />
                      )}
                    </div>
                    <span className="text-xs text-muted-foreground">{player.teamName} • {player.matchesPlayed} матчей</span>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1 flex-shrink-0">
                  <span className="font-display font-bold text-lg text-primary">{player.totalKills}</span>
                  <span className="text-xs text-muted-foreground">K/D {player.kd}</span>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// Компонент барабанного выбора числа (скролл-лестница)
function ScrollPicker({ value, onChange, min = 0, max = 13, label, color }: {
  value: number; onChange: (v: number) => void; min?: number; max?: number; label?: string; color?: string;
}) {
  const items = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  const itemH = 44;
  const visibleCount = 5;
  const containerH = itemH * visibleCount;

  const scrollRef = React.useRef<HTMLDivElement>(null);
  const isDragging = React.useRef(false);
  const dragStartY = React.useRef(0);
  const dragStartScrollTop = React.useRef(0);
  const [dragging, setDragging] = React.useState(false);

  // Scroll to selected value when value changes externally
  React.useEffect(() => {
    if (!scrollRef.current || isDragging.current) return;
    const idx = value - min;
    scrollRef.current.scrollTo({ top: idx * itemH, behavior: 'smooth' });
  }, [value, min]);

  const handleScroll = () => {
    if (!scrollRef.current || isDragging.current) return;
    const idx = Math.round(scrollRef.current.scrollTop / itemH);
    const clamped = Math.max(0, Math.min(items.length - 1, idx));
    if (items[clamped] !== value) onChange(items[clamped]);
  };

  const onMouseDown = (e: React.MouseEvent) => {
    if (!scrollRef.current) return;
    isDragging.current = true;
    setDragging(true);
    dragStartY.current = e.clientY;
    dragStartScrollTop.current = scrollRef.current.scrollTop;
    e.preventDefault();
  };

  React.useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!isDragging.current || !scrollRef.current) return;
      const delta = dragStartY.current - e.clientY;
      scrollRef.current.scrollTop = dragStartScrollTop.current + delta;
    };
    const onMouseUp = () => {
      if (!isDragging.current || !scrollRef.current) return;
      isDragging.current = false;
      setDragging(false);
      // Snap to nearest item
      const idx = Math.round(scrollRef.current.scrollTop / itemH);
      const clamped = Math.max(0, Math.min(items.length - 1, idx));
      scrollRef.current.scrollTo({ top: clamped * itemH, behavior: 'smooth' });
      onChange(items[clamped]);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [items, onChange]);

  return (
    <div className="flex flex-col items-center gap-1 select-none">
      {label && <div className="text-xs font-bold mb-1" style={{ color }}>{label}</div>}
      <div
        className="relative rounded-xl overflow-hidden border border-border bg-background shadow-inner"
        style={{ width: 72, height: containerH, cursor: dragging ? 'grabbing' : 'grab' }}
        onMouseDown={onMouseDown}
      >
        {/* Highlight selected row */}
        <div className="absolute inset-x-0 pointer-events-none z-10"
          style={{
            top: itemH * 2, height: itemH,
            background: 'linear-gradient(135deg, rgba(234,88,12,0.18), rgba(234,88,12,0.08))',
            borderTop: '1px solid rgba(234,88,12,0.35)',
            borderBottom: '1px solid rgba(234,88,12,0.35)'
          }} />
        {/* Top fade */}
        <div className="absolute inset-x-0 top-0 pointer-events-none z-10 h-16"
          style={{ background: 'linear-gradient(to bottom, hsl(var(--background)) 0%, transparent 100%)' }} />
        {/* Bottom fade */}
        <div className="absolute inset-x-0 bottom-0 pointer-events-none z-10 h-16"
          style={{ background: 'linear-gradient(to top, hsl(var(--background)) 0%, transparent 100%)' }} />
        {/* Scrollable list */}
        <style>{`.sp-inner::-webkit-scrollbar { display: none; }`}</style>
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="sp-inner h-full overflow-y-scroll"
          style={{
            scrollSnapType: 'y mandatory',
            paddingTop: itemH * 2,
            paddingBottom: itemH * 2,
            msOverflowStyle: 'none',
            scrollbarWidth: 'none',
          } as React.CSSProperties}
        >
          {items.map(n => (
            <div
              key={n}
              onClick={() => { onChange(n); scrollRef.current?.scrollTo({ top: (n - min) * itemH, behavior: 'smooth' }); }}
              className="flex items-center justify-center font-display font-bold transition-all"
              style={{
                height: itemH,
                scrollSnapAlign: 'center',
                fontSize: n === value ? 28 : 18,
                color: n === value ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
                opacity: Math.abs(n - value) > 2 ? 0.3 : Math.abs(n - value) > 1 ? 0.6 : 1,
                transition: 'font-size 0.15s, opacity 0.15s',
                cursor: 'pointer',
              }}
            >
              {n}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// SVG соединительные линии для сетки
function BracketLines({ round1Matches, round2Matches }: { round1Matches: number; round2Matches: number }) {
  // Визуальная разметка: карточки матча ~80px высота, gap между ними
  return (
    <svg className="absolute inset-0 w-full h-full pointer-events-none z-0" preserveAspectRatio="none">
      <defs>
        <linearGradient id="lineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity="0.6" />
          <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity="0.2" />
        </linearGradient>
      </defs>
    </svg>
  );
}


const MAP_DISPLAY_NAMES: Record<string, string> = {
  "de_nuke": "NUKE", "de_inferno": "INFERNO", "de_dust2_wingman": "DUST 2",
  "de_mirage_wingman": "MIRAGE", "de_anubis_wingman": "ANUBIS",
  "de_overpass": "OVERPASS", "de_lake": "LAKE"
};

// Строка игрока — изолирована в memo чтобы не перерендеривать соседей
const PlayerStatRow = memo(function PlayerStatRow({ player, stat, teamColor, onChange, mapKey }: {
  player: Player;
  stat: { kills: number; deaths: number };
  teamColor: string;
  mapKey: string;
  onChange: (playerId: string, field: 'kills' | 'deaths', val: string) => void;
}) {
  const [localKills, setLocalKills] = useState(String(stat.kills));
  const [localDeaths, setLocalDeaths] = useState(String(stat.deaths));

  // Синхронизируем локальный стейт с внешними данными при смене карты (mapKey)
  // Используем ref чтобы отслеживать предыдущий mapKey и не сбрасывать при обычных ре-рендерах
  const prevMapKeyRef = React.useRef(mapKey);
  useEffect(() => {
    if (prevMapKeyRef.current !== mapKey) {
      // Карта сменилась — загружаем данные для новой карты
      prevMapKeyRef.current = mapKey;
      setLocalKills(String(stat.kills));
      setLocalDeaths(String(stat.deaths));
    }
  }, [mapKey, stat.kills, stat.deaths]);

  const kd = useMemo(() => {
    const k = parseInt(localKills) || 0;
    const d = parseInt(localDeaths) || 0;
    return d === 0 ? k : (k / d).toFixed(2);
  }, [localKills, localDeaths]);

  return (
    <TableRow className="border-border/50">
      <TableCell className="py-2 font-medium">
        <div className="flex items-center gap-1.5">
          <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: teamColor }} />
          <span>{player.name}</span>
          {player.isCaptain && <Crown className="w-3 h-3 text-yellow-500" />}
        </div>
      </TableCell>
      <TableCell className="py-1">
        <Input type="number" min="0" className="h-7 text-center bg-background text-sm"
          value={localKills}
          onChange={e => {
            setLocalKills(e.target.value);
            onChange(player.id, 'kills', e.target.value);
          }} />
      </TableCell>
      <TableCell className="py-1">
        <Input type="number" min="0" className="h-7 text-center bg-background text-sm"
          value={localDeaths}
          onChange={e => {
            setLocalDeaths(e.target.value);
            onChange(player.id, 'deaths', e.target.value);
          }} />
      </TableCell>
      <TableCell className="py-2 text-center text-primary font-display text-sm">{kd}</TableCell>
    </TableRow>
  );
});

const PlayerStatsTable = memo(function PlayerStatsTable({ 
  team, players, stats, onChange, mapKey
}: { 
  team: Team; players: Player[]; stats: MatchStats; mapKey: string;
  onChange: (playerId: string, field: 'kills'|'deaths', val: string) => void;
}) {
  const named = useMemo(() => players.filter(p => p.name), [players]);
  if (!named.length) return null;
  return (
    <div className="space-y-1">
      <div className="text-xs font-semibold flex items-center gap-1.5 mb-2" style={{ color: team.color }}>
        <div className="w-2 h-2 rounded-full" style={{ backgroundColor: team.color }} />
        {team.name}
      </div>
      <div className="border border-border rounded-lg overflow-hidden bg-background/50">
        <Table>
          <TableHeader>
            <TableRow className="border-border hover:bg-transparent">
              <TableHead className="py-2">Игрок</TableHead>
              <TableHead className="w-20 text-center py-2">Kills</TableHead>
              <TableHead className="w-20 text-center py-2">Deaths</TableHead>
              <TableHead className="w-16 text-center py-2">K/D</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {named.map(player => (
              <PlayerStatRow
                key={player.id}
                player={player}
                stat={stats[player.id] || { kills: 0, deaths: 0 }}
                teamColor={team.color}
                mapKey={mapKey}
                onChange={onChange}
              />
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
});

const MatchCard = memo(function MatchCard({ match, teams, onUpdate, draftsRef, initDraft, isFinal = false, isAdmin, isUser }: { 
  match: Match; teams: Team[]; onUpdate: (updates: Partial<Match>) => void;
  draftsRef: React.MutableRefObject<Record<string, MapResult[]>>;
  initDraft: (match: Match) => MapResult[];
  isFinal?: boolean; isAdmin: boolean; isUser?: boolean;
}) {
  const teamA = teams.find(t => t.id === match.teamAId);
  const teamB = teams.find(t => t.id === match.teamBId);
  
  const [isOpen, setIsOpen] = useState(false);
  const [isViewOpen, setIsViewOpen] = useState(false); // read-only просмотр для игрока
  const [activeMapIdx, setActiveMapIdx] = useState(0);
  const [selectedViewMapIdx, setSelectedViewMapIdx] = useState<number | null>(null);

  const maps = match.maps && match.maps.length > 0 ? match.maps : [];
  const hasMaps = maps.length > 0;

  // Читаем актуальный черновик из ref (не из пропса — он всегда свежий)
  const readDraft = (): MapResult[] => {
    return draftsRef.current[match.id] ?? initDraft(match);
  };

  const [mapResults, setMapResults] = useState<MapResult[]>(readDraft);

  // При открытии — всегда читаем из ref (там самые свежие данные)
  useEffect(() => {
    if (isOpen) {
      setMapResults(readDraft());
      setActiveMapIdx(0);
    }
  }, [isOpen]);

  // Флаш данных в ref при размонтировании (закрытие диалога или смена вкладки)
  const mapResultsRef = React.useRef(mapResults);
  mapResultsRef.current = mapResults;
  useEffect(() => {
    return () => {
      // Сохраняем актуальные данные в ref перед анмаунтом
      if (mapResultsRef.current && mapResultsRef.current.length > 0) {
        draftsRef.current[match.id] = mapResultsRef.current;
      }
    };
  }, []);

  // Синхронизируем если карты поменялись (новый пик/бан)
  // ВАЖНО: сохраняем уже введённые данные, перезаписываем только новые карты
  useEffect(() => {
    if (!hasMaps) return;
    const current = readDraft();
    const needsSync = maps.some((mapName, i) => current[i]?.map !== mapName);
    if (needsSync) {
      const synced = maps.map((mapName, i) => {
        if (current[i]?.map === mapName) return current[i]; // карта та же — данные сохраняем
        return match.mapResults?.[i] ?? { map: mapName, scoreA: 0, scoreB: 0, stats: {} };
      });
      draftsRef.current[match.id] = synced;
      if (isOpen) setMapResults(synced);
    }
  }, [match.maps?.join(',')]);

  // Записываем каждое изменение прямо в ref — без задержки, без flush-on-close
  const updateMapStat = useCallback((mapIdx: number, playerId: string, field: 'kills'|'deaths', val: string) => {
    const num = parseInt(val) || 0;
    setMapResults(prev => {
      const next = prev.map((mr, i) => {
        if (i !== mapIdx) return mr;
        return { ...mr, stats: { ...mr.stats, [playerId]: { ...(mr.stats[playerId] || { kills:0, deaths:0 }), [field]: num } } };
      });
      // Пишем в ref сразу — данные не потеряются при закрытии
      draftsRef.current[match.id] = next;
      return next;
    });
  }, [match.id, draftsRef]);

  const updateMapScore = useCallback((mapIdx: number, side: 'A'|'B', val: number) => {
    setMapResults(prev => {
      const next = prev.map((mr, i) => {
        if (i !== mapIdx) return mr;
        return { ...mr, [side === 'A' ? 'scoreA' : 'scoreB']: val };
      });
      draftsRef.current[match.id] = next;
      return next;
    });
  }, [match.id, draftsRef]);

  // Итоговый счёт: сколько карт выиграла каждая команда
  const calcFinalScore = (results: MapResult[]) => {
    let a = 0, b = 0;
    results.forEach(mr => {
      if (mr.scoreA > mr.scoreB) a++;
      else if (mr.scoreB > mr.scoreA) b++;
    });
    return { scoreA: a, scoreB: b };
  };

  // Суммарная статистика по всем картам
  const calcTotalStats = (results: MapResult[]): MatchStats => {
    const total: MatchStats = {};
    results.forEach(mr => {
      Object.entries(mr.stats).forEach(([pid, ps]) => {
        if (!total[pid]) total[pid] = { kills: 0, deaths: 0 };
        total[pid].kills += ps.kills;
        total[pid].deaths += ps.deaths;
      });
    });
    return total;
  };

  // Индикатор несохранённых изменений (*)
  const hasUnsavedChanges = useMemo(() => {
    const results = mapResults;

    if (!hasMaps) {
      const current = results[0];
      if (!current) return false;
      return current.scoreA !== match.scoreA || current.scoreB !== match.scoreB;
    }

    const saved = match.mapResults;

    // Если сохранённых данных нет — считаем несохранёнными любые непустые значения
    if (!saved || saved.length === 0) {
      return results.some(r => 
        r.scoreA !== 0 || 
        r.scoreB !== 0 || 
        (r.stats && Object.keys(r.stats).length > 0)
      );
    }

    if (saved.length !== results.length) return true;

    for (let i = 0; i < saved.length; i++) {
      const a = saved[i];
      const b = results[i];
      if (!b) return true;
      if (a.map !== b.map || a.scoreA !== b.scoreA || a.scoreB !== b.scoreB) return true;

      const aStats = a.stats || {};
      const bStats = b.stats || {};
      const keys = new Set([...Object.keys(aStats), ...Object.keys(bStats)]);
      for (const key of Array.from(keys)) {
        const sa = aStats[key] || { kills: 0, deaths: 0 };
        const sb = bStats[key] || { kills: 0, deaths: 0 };
        if (sa.kills !== sb.kills || sa.deaths !== sb.deaths) return true;
      }
    }

    return false;
  }, [mapResults, hasMaps, match.mapResults, match.scoreA, match.scoreB]);

  // Нужно ли показывать децайдер?
  const showDecider = (results: MapResult[]): boolean => {
    if (maps.length < 3) return false;
    const { scoreA, scoreB } = calcFinalScore(results.slice(0, 2));
    return scoreA !== 2 && scoreB !== 2; // не 2:0 и не 0:2
  };

  const handleSave = () => {
    const visibleResults = hasMaps && maps.length === 3 && !showDecider(mapResults)
      ? mapResults.slice(0, 2)
      : mapResults;

    const { scoreA, scoreB } = hasMaps ? calcFinalScore(visibleResults) : 
      { scoreA: mapResults[0].scoreA, scoreB: mapResults[0].scoreB };

    const totalStats = calcTotalStats(visibleResults);

    onUpdate({
      scoreA, scoreB,
      stats: totalStats,
      mapResults: visibleResults,
    });
    setIsOpen(false);
  };

  // Метки вкладок карт
  const getMapTabs = () => {
    if (!hasMaps) return [{ label: "Матч", idx: 0 }];
    const tabs = [
      { label: `Карта 1${maps[0] ? `: ${MAP_DISPLAY_NAMES[maps[0]] ?? maps[0]}` : ''}`, idx: 0 },
      { label: `Карта 2${maps[1] ? `: ${MAP_DISPLAY_NAMES[maps[1]] ?? maps[1]}` : ''}`, idx: 1 },
    ];
    if (maps[2] && showDecider(mapResults)) {
      tabs.push({ label: `Децайдер: ${MAP_DISPLAY_NAMES[maps[2]] ?? maps[2]}`, idx: 2 });
    }
    return tabs;
  };

  const mapTabs = getMapTabs();
  const safeActiveIdx = Math.min(activeMapIdx, mapTabs.length - 1);
  const currentResult = mapResults[safeActiveIdx] ?? mapResults[0];

  // ── Хелперы для read-only просмотра ──────────────────────────────────
  const MAP_EMOJI_CARD: Record<string, string> = {
    "de_nuke": "☢️", "de_inferno": "🔥", "de_dust2_wingman": "🏜️",
    "de_mirage_wingman": "🕌", "de_anubis_wingman": "⚱️",
    "de_overpass": "🌉", "de_lake": "🌊"
  };

  const kdColorCard = (k: number, d: number) => {
    const r = d === 0 ? k : k / d;
    if (r >= 1.5) return 'text-emerald-400';
    if (r >= 1.0) return 'text-green-500';
    if (r >= 0.7) return 'text-yellow-500';
    return 'text-red-400';
  };

  const calcViewMVP = () => {
    if (!teamA || !teamB || !match.mapResults?.length) return null;
    let best: { player: Player; team: Team; kills: number; deaths: number; ratio: number } | null = null;
    for (const team of [teamA, teamB]) {
      for (const p of team.players) {
        if (!p.name) continue;
        let k = 0, d = 0;
        match.mapResults!.forEach(mr => { const s = mr.stats[p.id]; if (s) { k += s.kills; d += s.deaths; } });
        if (k === 0 && d === 0) continue;
        const ratio = d === 0 ? k : k / d;
        if (!best || ratio > best.ratio) best = { player: p, team, kills: k, deaths: d, ratio };
      }
    }
    return best;
  };

  const isMatchDone = !!match.winnerId;
  const hasViewData = isMatchDone && (match.mapResults?.length || match.scoreA || match.scoreB);
  const canUserView = isUser && !isAdmin && isMatchDone && hasViewData;

  const viewMVP = canUserView ? calcViewMVP() : null;

  // ── Read-Only View Dialog (для игрока) ───────────────────────────────
  const ReadOnlyViewDialog = () => {
    if (!canUserView || !teamA || !teamB) return null;
    const hasMapResults = !!(match.mapResults && match.mapResults.length > 0);
    const isWinA = match.winnerId === match.teamAId;
    const isWinB = match.winnerId === match.teamBId;
    const winTeam = isWinA ? teamA : isWinB ? teamB : null;
    const isFinalMatch = match.round === 3;

    return (
      <>
        {/* Кнопка просмотра — hover-оверлей на карточке */}
        <div className="absolute inset-0 bg-background/80 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none group-hover:pointer-events-auto">
          <button
            onClick={() => { setIsViewOpen(true); setSelectedViewMapIdx(null); }}
            className="flex items-center gap-2 px-4 py-2 bg-card border border-border rounded-lg shadow-xl text-sm font-semibold hover:border-primary/40 transition-colors"
          >
            <BarChart3 className="w-4 h-4 text-primary" /> Статистика матча
          </button>
        </div>

        {/* Модал просмотра */}
        {isViewOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
            onClick={() => setIsViewOpen(false)}
          >
            <div
              className="bg-card border border-border rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
              onClick={e => e.stopPropagation()}
            >
              {/* Цветная полоска победителя */}
              <div className="h-1 flex">
                <div className="flex-1" style={{ backgroundColor: teamA.color, opacity: isWinA ? 1 : 0.25 }} />
                <div className="flex-1" style={{ backgroundColor: teamB.color, opacity: isWinB ? 1 : 0.25 }} />
              </div>

              {/* Header */}
              <div className="px-6 pt-5 pb-4 border-b border-border flex-shrink-0">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border uppercase tracking-wider
                        ${isFinalMatch ? 'border-yellow-500/40 text-yellow-500 bg-yellow-500/10' : 'border-primary/30 text-primary bg-primary/10'}`}>
                        {isFinalMatch ? '🏆 Финал' : match.round === 2 ? 'Полуфинал' : 'Четвертьфинал'}
                      </span>
                      {winTeam && (
                        <span className="text-[10px] font-bold text-yellow-500 flex items-center gap-1">
                          <Trophy className="w-3 h-3" /> {winTeam.name}
                        </span>
                      )}
                    </div>
                    <h2 className="font-display font-black text-xl uppercase tracking-wider">
                      <span style={{ color: isWinA ? teamA.color : undefined }}>{teamA.name}</span>
                      <span className="text-muted-foreground/40 mx-2 text-base">vs</span>
                      <span style={{ color: isWinB ? teamB.color : undefined }}>{teamB.name}</span>
                    </h2>
                  </div>
                  {/* Итоговый счёт */}
                  <div className="flex items-center gap-2 font-display font-black text-5xl tabular-nums flex-shrink-0">
                    <span style={{ color: isWinA ? teamA.color : 'hsl(var(--muted-foreground)/0.3)' }}>{match.scoreA}</span>
                    <span className="text-muted-foreground/25 text-3xl">:</span>
                    <span style={{ color: isWinB ? teamB.color : 'hsl(var(--muted-foreground)/0.3)' }}>{match.scoreB}</span>
                  </div>
                  <button onClick={() => setIsViewOpen(false)} className="text-muted-foreground hover:text-foreground p-1 flex-shrink-0 transition-colors">✕</button>
                </div>
              </div>

              {/* Scrollable body */}
              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">

                {/* MVP */}
                {viewMVP && (
                  <div className="flex items-center gap-4 p-4 rounded-2xl border"
                    style={{ borderColor: `${viewMVP.team.color}30`, background: `${viewMVP.team.color}08` }}>
                    <div className="text-3xl leading-none">⭐</div>
                    <div className="flex-1 min-w-0">
                      <div className="text-[10px] text-muted-foreground uppercase tracking-[0.15em] font-bold mb-1">MVP матча</div>
                      <div className="flex items-center gap-2">
                        <span className="font-black text-lg" style={{ color: viewMVP.team.color }}>{viewMVP.player.name}</span>
                        {viewMVP.player.isCaptain && <Crown className="w-4 h-4 text-yellow-500" />}
                        <span className="text-xs text-muted-foreground">· {viewMVP.team.name}</span>
                      </div>
                    </div>
                    <div className="text-right space-y-0.5 flex-shrink-0">
                      <div className="font-display font-bold text-sm text-green-400">🔫 {viewMVP.kills}</div>
                      <div className="font-display font-bold text-sm text-red-400">💀 {viewMVP.deaths}</div>
                      <div className={`font-display font-black text-sm ${kdColorCard(viewMVP.kills, viewMVP.deaths)}`}>
                        {viewMVP.deaths === 0 ? viewMVP.kills : (viewMVP.kills / viewMVP.deaths).toFixed(2)} K/D
                      </div>
                    </div>
                  </div>
                )}

                {/* Карты */}
                {hasMapResults && (
                  <div className="space-y-3">
                    <p className="text-[10px] font-black uppercase tracking-[0.15em] text-muted-foreground">Карты матча</p>
                    <div className="flex flex-wrap gap-2">
                      {match.mapResults!.map((mr, idx) => {
                        const wA = mr.scoreA > mr.scoreB, wB = mr.scoreB > mr.scoreA;
                        const mapWinner = wA ? teamA : wB ? teamB : null;
                        const isDecider = idx === match.mapResults!.length - 1 && match.mapResults!.length === 3;
                        const isSel = selectedViewMapIdx === idx;
                        const emoji = MAP_EMOJI_CARD[mr.map] ?? '🗺️';
                        const mapName = MAP_DISPLAY_NAMES[mr.map] ?? mr.map ?? `G${idx + 1}`;

                        return (
                          <button
                            key={idx}
                            onClick={() => setSelectedViewMapIdx(isSel ? null : idx)}
                            className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition-all duration-150 hover:scale-[1.02] active:scale-[0.98]"
                            style={{
                              borderColor: isSel ? (mapWinner ? `${mapWinner.color}50` : 'hsl(var(--primary)/0.4)') : 'hsl(var(--border))',
                              background: isSel ? (mapWinner ? `${mapWinner.color}10` : 'hsl(var(--primary)/0.05)') : 'hsl(var(--background)/0.5)',
                              boxShadow: isSel ? `0 2px 12px ${mapWinner ? mapWinner.color : 'hsl(var(--primary))'}20` : undefined,
                            }}
                          >
                            <span className="text-lg leading-none">{emoji}</span>
                            <div className="text-left leading-tight">
                              <div className={`font-display font-black tracking-wide text-xs ${isSel ? 'text-foreground' : 'text-muted-foreground'}`}>
                                {mapName}
                              </div>
                              {isDecider && <div className="text-[9px] text-muted-foreground/50 uppercase tracking-wide">Децайдер</div>}
                            </div>
                            <div className="font-display font-black tabular-nums text-sm flex items-center gap-0.5">
                              <span style={{ color: wA ? teamA.color : 'hsl(var(--muted-foreground)/0.35)' }}>{mr.scoreA}</span>
                              <span className="text-muted-foreground/30 text-xs mx-0.5">:</span>
                              <span style={{ color: wB ? teamB.color : 'hsl(var(--muted-foreground)/0.35)' }}>{mr.scoreB}</span>
                            </div>
                            {mapWinner && <div className="w-2 h-2 rounded-full" style={{ backgroundColor: mapWinner.color }} />}
                            <span className="text-muted-foreground/25 text-[9px]">{isSel ? '▲' : '▼'}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Детализация выбранной карты */}
                    {selectedViewMapIdx !== null && (() => {
                      const mr = match.mapResults![selectedViewMapIdx];
                      if (!mr) return null;
                      const wA = mr.scoreA > mr.scoreB, wB = mr.scoreB > mr.scoreA;
                      const mapWinner = wA ? teamA : wB ? teamB : null;
                      const isDecider = selectedViewMapIdx === match.mapResults!.length - 1 && match.mapResults!.length === 3;
                      return (
                        <div className="rounded-2xl border overflow-hidden"
                          style={{ borderColor: mapWinner ? `${mapWinner.color}25` : 'hsl(var(--border))' }}>
                          <div className="flex items-center justify-between px-4 py-3 border-b border-border/40"
                            style={{ background: mapWinner ? `${mapWinner.color}08` : 'hsl(var(--background)/0.4)' }}>
                            <div className="flex items-center gap-3">
                              <span className="text-2xl leading-none">{MAP_EMOJI_CARD[mr.map] ?? '🗺️'}</span>
                              <div>
                                <div className="font-display font-black tracking-wide text-sm">{MAP_DISPLAY_NAMES[mr.map] ?? mr.map}</div>
                                <div className="text-[10px] text-muted-foreground uppercase tracking-wide mt-0.5">
                                  {isDecider ? 'Децайдер' : `Карта ${selectedViewMapIdx + 1}`}
                                  {mapWinner && <span style={{ color: mapWinner.color }}> · Победа {mapWinner.name}</span>}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-baseline gap-2 font-display font-black text-4xl tabular-nums">
                              <span style={{ color: wA ? teamA.color : 'hsl(var(--muted-foreground)/0.3)' }}>{mr.scoreA}</span>
                              <span className="text-muted-foreground/25 text-2xl font-bold">:</span>
                              <span style={{ color: wB ? teamB.color : 'hsl(var(--muted-foreground)/0.3)' }}>{mr.scoreB}</span>
                            </div>
                          </div>
                          {Object.keys(mr.stats).length > 0 ? (
                            <div className="divide-y divide-border/25">
                              {[{ team: teamA, won: wA }, { team: teamB, won: wB }].map(({ team, won }) => {
                                const named = team.players.filter(p => p.name && mr.stats[p.id]);
                                if (!named.length) return null;
                                return (
                                  <div key={team.id} className="px-4 py-3">
                                    <div className="flex items-center gap-2 mb-2.5">
                                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: team.color }} />
                                      <span className="text-xs font-black tracking-wide" style={{ color: team.color }}>{team.name}</span>
                                      {won && <span className="text-[10px] text-yellow-500 font-bold">✓ победа</span>}
                                    </div>
                                    <div className="space-y-1">
                                      {named.map(p => {
                                        const s = mr.stats[p.id];
                                        const kd = s.deaths === 0 ? s.kills : (s.kills / s.deaths).toFixed(2);
                                        return (
                                          <div key={p.id}
                                            className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-background/50 hover:bg-background/80 transition-colors">
                                            <div className="flex items-center gap-2 text-sm">
                                              {p.isCaptain && <Crown className="w-3 h-3 text-yellow-500" />}
                                              <span className="font-medium text-muted-foreground">{p.name}</span>
                                            </div>
                                            <div className="flex items-center gap-3 font-display font-bold text-xs tabular-nums">
                                              <span className="text-green-400">🔫{s.kills}</span>
                                              <span className="text-red-400">💀{s.deaths}</span>
                                              {s.assists !== undefined && s.assists > 0 && (
                                                <span className="text-blue-400">🤝{s.assists}</span>
                                              )}
                                              <span className={`font-black text-sm min-w-[34px] text-right ${kdColorCard(s.kills, s.deaths)}`}>
                                                {kd}
                                              </span>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="px-4 py-5 text-center text-xs text-muted-foreground">Статистика по этой карте не введена</div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* Итоговая таблица */}
                {(() => {
                  const allPlayers = [...(teamA?.players || []), ...(teamB?.players || [])].filter(p => p.name);
                  const hasStats = match.mapResults?.some(mr => Object.keys(mr.stats).length > 0) || Object.keys(match.stats || {}).length > 0;
                  if (!hasStats) return (
                    <div className="text-center py-6 text-sm text-muted-foreground">Статистика для этого матча ещё не введена</div>
                  );
                  return (
                    <div className="space-y-2">
                      <p className="text-[10px] font-black uppercase tracking-[0.15em] text-muted-foreground">Итог матча</p>
                      <div className="rounded-2xl border border-border/60 overflow-hidden bg-card/50">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-border/40 bg-background/30">
                              <th className="py-2.5 px-4 text-left text-xs font-bold text-muted-foreground">Игрок</th>
                              <th className="py-2.5 px-2 text-left text-xs font-bold text-muted-foreground hidden sm:table-cell">Команда</th>
                              <th className="py-2.5 px-3 text-center text-sm">🔫</th>
                              <th className="py-2.5 px-3 text-center text-sm">💀</th>
                              <th className="py-2.5 px-3 text-center text-sm hidden sm:table-cell">🤝</th>
                              <th className="py-2.5 px-4 text-center text-xs font-bold text-muted-foreground">K/D</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/20">
                            {[{ team: teamA, isWin: isWinA }, { team: teamB, isWin: isWinB }].flatMap(({ team, isWin }) =>
                              team.players.filter(p => p.name).map(p => {
                                let k = 0, d = 0, a = 0;
                                if (match.mapResults?.length) {
                                  match.mapResults.forEach(mr => { const s = mr.stats[p.id]; if (s) { k += s.kills; d += s.deaths; a += s.assists || 0; } });
                                } else {
                                  const s = match.stats?.[p.id]; if (s) { k = s.kills; d = s.deaths; }
                                }
                                if (k === 0 && d === 0) return null;
                                const kd = d === 0 ? k : (k / d).toFixed(2);
                                const isMVP = viewMVP?.player.id === p.id;
                                return (
                                  <tr key={p.id} className={`transition-colors ${isMVP ? 'bg-yellow-500/5' : 'hover:bg-background/50'}`}>
                                    <td className="py-2.5 px-4">
                                      <div className="flex items-center gap-2">
                                        {isMVP && <span className="text-yellow-400 text-sm">⭐</span>}
                                        {p.isCaptain && <Crown className="w-3.5 h-3.5 text-yellow-500 flex-shrink-0" />}
                                        <span className="font-semibold text-sm">{p.name}</span>
                                      </div>
                                    </td>
                                    <td className="py-2.5 px-2 hidden sm:table-cell">
                                      <div className="flex items-center gap-1.5">
                                        <div className="w-2 h-2 rounded-full" style={{ backgroundColor: team.color }} />
                                        <span className="text-xs font-medium" style={{ color: isWin ? team.color : 'hsl(var(--muted-foreground))' }}>
                                          {team.name}
                                        </span>
                                        {isWin && <Trophy className="w-3 h-3 text-yellow-500" />}
                                      </div>
                                    </td>
                                    <td className="py-2.5 px-3 text-center font-display font-black text-green-400 tabular-nums">{k}</td>
                                    <td className="py-2.5 px-3 text-center font-display font-black text-red-400 tabular-nums">{d}</td>
                                    <td className="py-2.5 px-3 text-center font-display font-black text-blue-400 tabular-nums hidden sm:table-cell">{a || '—'}</td>
                                    <td className={`py-2.5 px-4 text-center font-display font-black text-sm tabular-nums ${kdColorCard(k, d)}`}>{kd}</td>
                                  </tr>
                                );
                              }).filter(Boolean)
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Footer */}
              <div className="px-6 py-4 border-t border-border flex-shrink-0 flex justify-end">
                <Button onClick={() => setIsViewOpen(false)}>Закрыть</Button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  };

  return (
    <div className="relative group">
      <div className={`bg-background border flex flex-col rounded-lg overflow-hidden shadow-lg transition-all
        ${match.winnerId ? 'border-primary/50 shadow-primary/10' : 'border-border'}`}>
        
        <div className={`p-3 flex items-center justify-between border-b border-border/50
          ${match.winnerId === teamA?.id ? 'bg-primary/10' : ''}`}>
          <div className="flex items-center gap-2 overflow-hidden">
            {teamA && <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: teamA.color }}></div>}
            <span className={`font-semibold truncate ${!teamA ? 'text-muted-foreground italic' : ''}`}>
              {teamA ? teamA.name : 'TBD'}
            </span>
            {match.winnerId === teamA?.id && <Trophy className="w-3 h-3 text-yellow-500 flex-shrink-0" />}
          </div>
          <span className="font-display font-bold text-lg w-6 text-center">{match.scoreA}</span>
        </div>

        <div className={`p-3 flex items-center justify-between
          ${match.winnerId === teamB?.id ? 'bg-primary/10' : ''}`}>
          <div className="flex items-center gap-2 overflow-hidden">
            {teamB && <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: teamB.color }}></div>}
            <span className={`font-semibold truncate ${!teamB ? 'text-muted-foreground italic' : ''}`}>
              {teamB ? teamB.name : 'TBD'}
            </span>
            {match.winnerId === teamB?.id && <Trophy className="w-3 h-3 text-yellow-500 flex-shrink-0" />}
          </div>
          <span className="font-display font-bold text-lg w-6 text-center">{match.scoreB}</span>
        </div>

        {(teamA && teamB) && isAdmin && (
          <div className="absolute inset-0 bg-background/80 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
            <Dialog open={isOpen} onOpenChange={setIsOpen}>
              <DialogTrigger asChild>
                <Button variant="secondary" className="shadow-xl" data-testid={`button-match-${match.id}`}>
                  <Swords className="w-4 h-4 mr-2 text-primary" /> Ввести счет{hasUnsavedChanges ? " *" : ""}
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-3xl bg-card border-border max-h-[90vh] overflow-y-auto">                <DialogHeader>
                  <DialogTitle className="font-display text-xl text-center uppercase tracking-wider">
                    {teamA?.name} <span className="text-primary mx-2">VS</span> {teamB?.name}
                  </DialogTitle>
                </DialogHeader>

                <div className="py-4 space-y-5">
                  {/* Итоговый счёт (автоматически или ручной без карт) */}
                  {hasMaps ? (
                    <div className="flex items-center justify-center gap-6 p-4 bg-background/50 rounded-lg border border-border">
                      <div className="text-center">
                        <div className="text-xs text-muted-foreground mb-1" style={{ color: teamA.color }}>{teamA.name}</div>
                        <div className="text-4xl font-display font-bold text-primary">
                          {calcFinalScore(showDecider(mapResults) ? mapResults : mapResults.slice(0, maps.length === 3 && !showDecider(mapResults) ? 2 : undefined)).scoreA}
                        </div>
                      </div>
                      <div className="text-2xl text-muted-foreground font-bold">:</div>
                      <div className="text-center">
                        <div className="text-xs text-muted-foreground mb-1" style={{ color: teamB.color }}>{teamB.name}</div>
                        <div className="text-4xl font-display font-bold text-primary">
                          {calcFinalScore(showDecider(mapResults) ? mapResults : mapResults.slice(0, maps.length === 3 && !showDecider(mapResults) ? 2 : undefined)).scoreB}
                        </div>
                      </div>
                      <div className="text-xs text-muted-foreground ml-2">авто</div>
                    </div>
                  ) : (
                    <div className="flex justify-center items-center gap-8">
                      <ScrollPicker value={currentResult.scoreA} onChange={v => updateMapScore(0, 'A', v)}
                        min={0} max={13} label={teamA?.name} color={teamA?.color} />
                      <div className="text-3xl font-bold text-muted-foreground pb-6">:</div>
                      <ScrollPicker value={currentResult.scoreB} onChange={v => updateMapScore(0, 'B', v)}
                        min={0} max={13} label={teamB?.name} color={teamB?.color} />
                    </div>
                  )}

                  {/* Вкладки карт */}
                  {hasMaps && (
                    <div className="flex gap-1 border-b border-border pb-0">
                      {mapTabs.map(tab => (
                        <button
                          key={tab.idx}
                          onClick={() => setActiveMapIdx(tab.idx)}
                          className={`px-3 py-2 text-xs font-semibold rounded-t-lg border border-b-0 transition-colors
                            ${safeActiveIdx === tab.idx 
                              ? 'bg-card border-border text-foreground' 
                              : 'bg-background/50 border-transparent text-muted-foreground hover:text-foreground'}`}
                        >
                          {tab.label}
                          {tab.idx < 2 && mapResults[tab.idx] && (
                            <span className="ml-1.5 text-muted-foreground">
                              {mapResults[tab.idx].scoreA}:{mapResults[tab.idx].scoreB}
                            </span>
                          )}
                          {tab.idx === 2 && mapResults[2] && (
                            <span className="ml-1.5 text-muted-foreground">
                              {mapResults[2].scoreA}:{mapResults[2].scoreB}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Счёт текущей карты (если карты есть) */}
                  {hasMaps && (
                    <div className="flex justify-center items-center gap-8">
                      <ScrollPicker key={`sp-A-${safeActiveIdx}`} value={currentResult.scoreA} onChange={v => updateMapScore(safeActiveIdx, 'A', v)}
                        min={0} max={30} label={teamA?.name} color={teamA?.color} />
                      <div className="text-3xl font-bold text-muted-foreground pb-6">:</div>
                      <ScrollPicker key={`sp-B-${safeActiveIdx}`} value={currentResult.scoreB} onChange={v => updateMapScore(safeActiveIdx, 'B', v)}
                        min={0} max={30} label={teamB?.name} color={teamB?.color} />
                    </div>
                  )}

                  {/* Статистика игроков текущей карты */}
                  <div className="space-y-3">
                    {teamA && teamA.players.filter(p => p.name).length > 0 && (
                      <PlayerStatsTable
                        key={`pst-A-${safeActiveIdx}`}
                        team={teamA}
                        players={teamA.players}
                        stats={currentResult.stats}
                        mapKey={`${match.id}:${safeActiveIdx}`}
                        onChange={(pid, field, val) => updateMapStat(safeActiveIdx, pid, field, val)}
                      />
                    )}
                    {teamB && teamB.players.filter(p => p.name).length > 0 && (
                      <PlayerStatsTable
                        key={`pst-B-${safeActiveIdx}`}
                        team={teamB}
                        players={teamB.players}
                        stats={currentResult.stats}
                        mapKey={`${match.id}:${safeActiveIdx}`}
                        onChange={(pid, field, val) => updateMapStat(safeActiveIdx, pid, field, val)}
                      />
                    )}
                    {(!teamA?.players.filter(p=>p.name).length && !teamB?.players.filter(p=>p.name).length) && (
                      <div className="text-center py-4 text-muted-foreground">
                        <Users className="w-8 h-8 mx-auto mb-2 opacity-50" />
                        <p>В командах нет игроков</p>
                      </div>
                    )}
                  </div>
                </div>

                <DialogFooter>
                  <Button variant="outline" onClick={() => setIsOpen(false)}>Отмена</Button>
                  <Button onClick={handleSave} className="gap-2">
                    <Save className="w-4 h-4" /> Сохранить результаты
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        )}

        {/* Read-only view overlay for players on completed matches */}
        {canUserView && <ReadOnlyViewDialog />}

        {/* Small "click to view" hint on completed match card for users */}
        {canUserView && (
          <div className="px-3 py-1.5 border-t border-border/40 bg-background/30 flex items-center justify-center gap-1.5 opacity-60 group-hover:opacity-0 transition-opacity pointer-events-none">
            <BarChart3 className="w-3 h-3 text-primary" />
            <span className="text-[10px] text-muted-foreground font-medium">Нажмите для просмотра</span>
          </div>
        )}
      </div>
    </div>
  );
});


function MatchHistoryView({ matches, teams }: { matches: Match[]; teams: Team[] }) {
  const [filterTeam, setFilterTeam] = useState<string>("all");
  const [expandedMatch, setExpandedMatch] = useState<string | null>(null);
  const [selectedMapKey, setSelectedMapKey] = useState<string | null>(null);

  const playedMatches = useMemo(() => matches.filter(m => m.winnerId !== null), [matches]);

  const roundFull: Record<number, string> = { 1: "Четвертьфинал", 2: "Полуфинал", 3: "Финал" };

  const filteredMatches = useMemo(() => playedMatches.filter(m =>
    filterTeam === "all" || m.teamAId === filterTeam || m.teamBId === filterTeam
  ), [playedMatches, filterTeam]);

  const MAP_NAMES_DISPLAY: Record<string, string> = {
    "de_nuke": "NUKE", "de_inferno": "INFERNO", "de_dust2_wingman": "DUST2",
    "de_mirage_wingman": "MIRAGE", "de_anubis_wingman": "ANUBIS",
    "de_overpass": "OVERPASS", "de_lake": "LAKE"
  };
  const MAP_EMOJI: Record<string, string> = {
    "de_nuke": "☢️", "de_inferno": "🔥", "de_dust2_wingman": "🏜️",
    "de_mirage_wingman": "🕌", "de_anubis_wingman": "⚱️",
    "de_overpass": "🌉", "de_lake": "🌊"
  };

  const calcPlayerTotal = (playerId: string, mapResults: MapResult[] | undefined, fallbackStats: MatchStats) => {
    if (mapResults && mapResults.length > 0) {
      let k = 0, d = 0;
      mapResults.forEach(mr => { const s = mr.stats[playerId]; if (s) { k += s.kills; d += s.deaths; } });
      return { kills: k, deaths: d };
    }
    return fallbackStats[playerId] || null;
  };

  const calcMVP = (match: Match, teamA: Team, teamB: Team) => {
    let best: { player: Player; team: Team; kills: number; deaths: number; ratio: number } | null = null;
    for (const team of [teamA, teamB]) {
      for (const p of team.players) {
        if (!p.name) continue;
        const s = calcPlayerTotal(p.id, match.mapResults, match.stats);
        if (!s || (s.kills === 0 && s.deaths === 0)) continue;
        const ratio = s.deaths === 0 ? s.kills : s.kills / s.deaths;
        if (!best || ratio > best.ratio) best = { player: p, team, kills: s.kills, deaths: s.deaths, ratio };
      }
    }
    return best;
  };

  const kdColor = (kills: number, deaths: number) => {
    const r = deaths === 0 ? kills : kills / deaths;
    if (r >= 1.5) return 'text-emerald-400';
    if (r >= 1.0) return 'text-green-500';
    if (r >= 0.7) return 'text-yellow-500';
    return 'text-red-400';
  };

  if (playedMatches.length === 0) {
    return (
      <Card className="border-border bg-card/50">
        <CardContent className="pt-8">
          <div className="text-center py-12 text-muted-foreground">
            <Swords className="w-12 h-12 mx-auto mb-4 opacity-30" />
            <p className="font-display tracking-widest uppercase text-sm">Матчи ещё не сыграны</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {/* Фильтр */}
      <div className="flex items-center gap-3 flex-wrap">
        <Select value={filterTeam} onValueChange={v => { setFilterTeam(v); setExpandedMatch(null); setSelectedMapKey(null); }}>
          <SelectTrigger className="w-52 bg-card border-border">
            <SelectValue placeholder="Все команды" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Все команды</SelectItem>
            {teams.map(t => (
              <SelectItem key={t.id} value={t.id}>
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: t.color }} />
                  {t.name}
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-xs text-muted-foreground">
          {filteredMatches.length} {filteredMatches.length === 1 ? 'матч' : filteredMatches.length < 5 ? 'матча' : 'матчей'}
        </span>
      </div>

      {/* Сетка 2 колонки на десктопе */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {filteredMatches.map(match => {
          const teamA = teams.find(t => t.id === match.teamAId);
          const teamB = teams.find(t => t.id === match.teamBId);
          if (!teamA || !teamB) return null;

          const isWinA = match.winnerId === match.teamAId;
          const isWinB = match.winnerId === match.teamBId;
          const isExpanded = expandedMatch === match.id;
          const mvp = calcMVP(match, teamA, teamB);
          const hasMapResults = match.mapResults && match.mapResults.length > 0;
          const hasAnyStats = hasMapResults
            ? match.mapResults!.some(mr => Object.keys(mr.stats).length > 0)
            : Object.keys(match.stats || {}).length > 0;
          const isFinal = match.round === 3;

          return (
            <div
              key={match.id}
              className={`rounded-2xl border overflow-hidden transition-all duration-200 bg-card
                ${isExpanded ? 'border-primary/40 shadow-xl shadow-primary/5 lg:col-span-2' : 'border-border hover:border-border/60 hover:shadow-lg hover:shadow-black/10'}
                ${isFinal ? 'ring-1 ring-yellow-500/20' : ''}`}
            >
              {/* Полоски цветов команд вверху */}
              <div className="h-1.5 flex">
                <div className="flex-1 transition-all duration-300"
                  style={{ backgroundColor: teamA.color, opacity: isWinA ? 1 : 0.25 }} />
                <div className="w-px bg-background/50" />
                <div className="flex-1 transition-all duration-300"
                  style={{ backgroundColor: teamB.color, opacity: isWinB ? 1 : 0.25 }} />
              </div>

              {/* Кликабельная шапка */}
              <button
                className="w-full text-left px-5 py-4 group"
                onClick={() => { setExpandedMatch(isExpanded ? null : match.id); setSelectedMapKey(null); }}
              >
                {/* Бейдж раунда + количество карт */}
                <div className="flex items-center gap-2 mb-4">
                  <span className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full border
                    ${isFinal
                      ? 'border-yellow-500/40 text-yellow-500 bg-yellow-500/10'
                      : 'border-primary/30 text-primary bg-primary/8'}`}>
                    {isFinal && '🏆 '}{roundFull[match.round] ?? `Раунд ${match.round}`}
                  </span>
                  {hasMapResults && (
                    <span className="text-xs text-muted-foreground">
                      {match.mapResults!.map((mr, i) => {
                        const e = MAP_EMOJI[mr.map] ?? '🗺️';
                        return <span key={i} title={MAP_NAMES_DISPLAY[mr.map] ?? mr.map}>{e}</span>;
                      })}
                    </span>
                  )}
                  <span className="ml-auto text-muted-foreground/40 text-xs group-hover:text-muted-foreground/70 transition-colors">
                    {isExpanded ? '▲' : '▼'}
                  </span>
                </div>

                {/* Крупный счёт по центру */}
                <div className="flex items-center gap-4">
                  {/* Команда A */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <div className="w-3.5 h-3.5 rounded-full flex-shrink-0 ring-2 ring-background"
                        style={{ backgroundColor: teamA.color }} />
                      <span className={`font-bold text-sm md:text-base truncate transition-colors
                        ${isWinA ? 'text-foreground' : 'text-muted-foreground/60'}`}
                        style={isWinA ? { color: teamA.color } : undefined}>
                        {teamA.name}
                      </span>
                      {isWinA && <Trophy className="w-4 h-4 text-yellow-500 flex-shrink-0" />}
                    </div>
                  </div>

                  {/* Счёт */}
                  <div className="flex items-center gap-2 flex-shrink-0 select-none">
                    <span className={`font-display font-black text-5xl tabular-nums leading-none transition-colors
                      ${isWinA ? 'text-foreground' : 'text-muted-foreground/30'}`}>
                      {match.scoreA}
                    </span>
                    <span className="text-muted-foreground/30 font-bold text-2xl">:</span>
                    <span className={`font-display font-black text-5xl tabular-nums leading-none transition-colors
                      ${isWinB ? 'text-foreground' : 'text-muted-foreground/30'}`}>
                      {match.scoreB}
                    </span>
                  </div>

                  {/* Команда B */}
                  <div className="flex-1 min-w-0 text-right">
                    <div className="flex items-center gap-2 justify-end">
                      {isWinB && <Trophy className="w-4 h-4 text-yellow-500 flex-shrink-0" />}
                      <span className={`font-bold text-sm md:text-base truncate transition-colors
                        ${isWinB ? 'text-foreground' : 'text-muted-foreground/60'}`}
                        style={isWinB ? { color: teamB.color } : undefined}>
                        {teamB.name}
                      </span>
                      <div className="w-3.5 h-3.5 rounded-full flex-shrink-0 ring-2 ring-background"
                        style={{ backgroundColor: teamB.color }} />
                    </div>
                  </div>
                </div>

                {/* MVP превью (когда свёрнут) */}
                {mvp && !isExpanded && (
                  <div className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span>⭐</span>
                    <span className="font-semibold" style={{ color: mvp.team.color }}>{mvp.player.name}</span>
                    <span className="font-display text-primary ml-1">
                      {mvp.kills}K / {mvp.deaths}D
                    </span>
                    <span className={`ml-1 font-bold ${kdColor(mvp.kills, mvp.deaths)}`}>
                      ({mvp.deaths === 0 ? mvp.kills : (mvp.kills / mvp.deaths).toFixed(2)})
                    </span>
                  </div>
                )}
              </button>

              {/* Развёрнутый блок */}
              {isExpanded && (
                <div className="border-t border-border/40 bg-background/20 px-5 pb-5 pt-4 space-y-5">

                  {/* MVP карточка */}
                  {mvp && (
                    <div className="flex items-center gap-4 p-4 rounded-2xl border"
                      style={{ borderColor: `${mvp.team.color}25`, background: `${mvp.team.color}08` }}>
                      <div className="text-3xl leading-none">⭐</div>
                      <div className="flex-1 min-w-0">
                        <div className="text-[10px] text-muted-foreground uppercase tracking-[0.15em] font-bold mb-1">MVP матча</div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-black text-lg leading-tight" style={{ color: mvp.team.color }}>
                            {mvp.player.name}
                          </span>
                          {mvp.player.isCaptain && <Crown className="w-4 h-4 text-yellow-500" />}
                          <span className="text-xs text-muted-foreground">· {mvp.team.name}</span>
                        </div>
                      </div>
                      <div className="text-right flex-shrink-0 space-y-0.5">
                        <div className="font-display font-bold text-sm text-green-400">🔫 {mvp.kills}</div>
                        <div className="font-display font-bold text-sm text-red-400">💀 {mvp.deaths}</div>
                        <div className={`font-display font-black text-sm ${kdColor(mvp.kills, mvp.deaths)}`}>
                          {mvp.deaths === 0 ? mvp.kills : (mvp.kills / mvp.deaths).toFixed(2)} K/D
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Кликабельные карты-бейджи */}
                  {hasMapResults && (
                    <div className="space-y-3">
                      <p className="text-[10px] font-black uppercase tracking-[0.15em] text-muted-foreground">Карты матча</p>

                      <div className="flex flex-wrap gap-2">
                        {match.mapResults!.map((mr, idx) => {
                          const wA = mr.scoreA > mr.scoreB, wB = mr.scoreB > mr.scoreA;
                          const winner = wA ? teamA : wB ? teamB : null;
                          const isDecider = idx === match.mapResults!.length - 1 && match.mapResults!.length === 3;
                          const mapKey = `${match.id}:${idx}`;
                          const isSel = selectedMapKey === mapKey;
                          const emoji = MAP_EMOJI[mr.map] ?? '🗺️';
                          const name = MAP_NAMES_DISPLAY[mr.map] ?? mr.map ?? `G${idx + 1}`;

                          return (
                            <button
                              key={idx}
                              onClick={() => setSelectedMapKey(isSel ? null : mapKey)}
                              className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-semibold
                                transition-all duration-150 hover:scale-[1.02] active:scale-[0.98]"
                              style={{
                                borderColor: isSel
                                  ? (winner ? `${winner.color}50` : 'hsl(var(--primary)/0.4)')
                                  : 'hsl(var(--border))',
                                background: isSel
                                  ? (winner ? `${winner.color}10` : 'hsl(var(--primary)/0.05)')
                                  : 'hsl(var(--background)/0.5)',
                                boxShadow: isSel ? `0 2px 12px ${winner ? winner.color : 'hsl(var(--primary))'}20` : undefined,
                              }}
                            >
                              <span className="text-lg leading-none">{emoji}</span>
                              <div className="text-left leading-tight">
                                <div className={`font-display font-black tracking-wide text-xs ${isSel ? 'text-foreground' : 'text-muted-foreground'}`}>
                                  {name}
                                </div>
                                {isDecider && (
                                  <div className="text-[9px] text-muted-foreground/50 uppercase tracking-wide">Децайдер</div>
                                )}
                              </div>
                              <div className="font-display font-black tabular-nums text-sm flex items-center gap-0.5">
                                <span style={{ color: wA ? teamA.color : 'hsl(var(--muted-foreground)/0.35)' }}>{mr.scoreA}</span>
                                <span className="text-muted-foreground/30 text-xs mx-0.5">:</span>
                                <span style={{ color: wB ? teamB.color : 'hsl(var(--muted-foreground)/0.35)' }}>{mr.scoreB}</span>
                              </div>
                              {winner && (
                                <div className="w-2 h-2 rounded-full" style={{ backgroundColor: winner.color }} />
                              )}
                              <span className="text-muted-foreground/25 text-[9px]">{isSel ? '▲' : '▼'}</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Детализация выбранной карты */}
                      {selectedMapKey?.startsWith(`${match.id}:`) && (() => {
                        const mapIdx = parseInt(selectedMapKey.split(':')[1]);
                        const mr = match.mapResults![mapIdx];
                        if (!mr) return null;
                        const wA = mr.scoreA > mr.scoreB, wB = mr.scoreB > mr.scoreA;
                        const winner = wA ? teamA : wB ? teamB : null;
                        const emoji = MAP_EMOJI[mr.map] ?? '🗺️';
                        const name = MAP_NAMES_DISPLAY[mr.map] ?? mr.map ?? `Карта ${mapIdx + 1}`;
                        const isDecider = mapIdx === match.mapResults!.length - 1 && match.mapResults!.length === 3;

                        return (
                          <div className="rounded-2xl border overflow-hidden"
                            style={{ borderColor: winner ? `${winner.color}25` : 'hsl(var(--border))' }}>

                            {/* Заголовок карты */}
                            <div className="flex items-center justify-between px-4 py-3 border-b border-border/40"
                              style={{ background: winner ? `${winner.color}08` : 'hsl(var(--background)/0.4)' }}>
                              <div className="flex items-center gap-3">
                                <span className="text-2xl leading-none">{emoji}</span>
                                <div>
                                  <div className="font-display font-black tracking-wide text-sm">{name}</div>
                                  <div className="text-[10px] text-muted-foreground uppercase tracking-wide mt-0.5">
                                    {isDecider ? 'Децайдер' : `Карта ${mapIdx + 1}`}
                                    {winner && <span style={{ color: winner.color }}> · Победа {winner.name}</span>}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-baseline gap-2 font-display font-black text-4xl tabular-nums">
                                <span style={{ color: wA ? teamA.color : 'hsl(var(--muted-foreground)/0.3)' }}>{mr.scoreA}</span>
                                <span className="text-muted-foreground/25 text-2xl font-bold">:</span>
                                <span style={{ color: wB ? teamB.color : 'hsl(var(--muted-foreground)/0.3)' }}>{mr.scoreB}</span>
                              </div>
                            </div>

                            {/* Статистика игроков на карте */}
                            {Object.keys(mr.stats).length > 0 ? (
                              <div className="divide-y divide-border/25">
                                {[
                                  { team: teamA, won: wA },
                                  { team: teamB, won: wB }
                                ].map(({ team, won }) => {
                                  const named = team.players.filter(p => p.name && mr.stats[p.id]);
                                  if (!named.length) return null;
                                  return (
                                    <div key={team.id} className="px-4 py-3">
                                      <div className="flex items-center gap-2 mb-2.5">
                                        <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: team.color }} />
                                        <span className="text-xs font-black tracking-wide" style={{ color: team.color }}>
                                          {team.name}
                                        </span>
                                        {won && (
                                          <span className="text-[10px] text-yellow-500 font-bold">✓ победа</span>
                                        )}
                                      </div>
                                      <div className="space-y-1">
                                        {named.map(p => {
                                          const s = mr.stats[p.id];
                                          const kd = s.deaths === 0 ? s.kills : (s.kills / s.deaths).toFixed(2);
                                          return (
                                            <div key={p.id}
                                              className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-background/50 hover:bg-background/80 transition-colors">
                                              <div className="flex items-center gap-2 text-sm">
                                                {p.isCaptain && <Crown className="w-3 h-3 text-yellow-500" />}
                                                <span className="text-muted-foreground font-medium">{p.name}</span>
                                              </div>
                                              <div className="flex items-center gap-3 font-display font-bold text-xs tabular-nums">
                                                <span className="text-green-400">🔫{s.kills}</span>
                                                <span className="text-red-400">💀{s.deaths}</span>
                                                <span className={`font-black text-sm min-w-[34px] text-right ${kdColor(s.kills, s.deaths)}`}>
                                                  {kd}
                                                </span>
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="px-4 py-5 text-center text-xs text-muted-foreground">
                                Статистика по этой карте не введена
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Итоговая таблица матча */}
                  {hasAnyStats && (
                    <div className="space-y-2">
                      <p className="text-[10px] font-black uppercase tracking-[0.15em] text-muted-foreground">Итог матча</p>
                      <div className="rounded-2xl border border-border/60 overflow-hidden bg-card/50">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-border/40 bg-background/30">
                              <th className="py-2.5 px-4 text-left text-xs font-bold text-muted-foreground">Игрок</th>
                              <th className="py-2.5 px-2 text-left text-xs font-bold text-muted-foreground hidden sm:table-cell">Команда</th>
                              <th className="py-2.5 px-3 text-center text-sm">🔫</th>
                              <th className="py-2.5 px-3 text-center text-sm">💀</th>
                              <th className="py-2.5 px-4 text-center text-xs font-bold text-muted-foreground">K/D</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/20">
                            {[{ team: teamA, isWin: isWinA }, { team: teamB, isWin: isWinB }].flatMap(({ team, isWin }) =>
                              team.players.filter(p => p.name).map(p => {
                                const s = calcPlayerTotal(p.id, match.mapResults, match.stats);
                                if (!s) return null;
                                const kd = s.deaths === 0 ? s.kills : (s.kills / s.deaths).toFixed(2);
                                const isMVP = mvp?.player.id === p.id;
                                return (
                                  <tr key={p.id}
                                    className={`transition-colors ${isMVP ? 'bg-yellow-500/5' : 'hover:bg-background/50'}`}>
                                    <td className="py-2.5 px-4">
                                      <div className="flex items-center gap-2">
                                        {isMVP && <span className="text-yellow-400 text-sm">⭐</span>}
                                        {p.isCaptain && <Crown className="w-3.5 h-3.5 text-yellow-500 flex-shrink-0" />}
                                        <span className="font-semibold text-sm">{p.name}</span>
                                      </div>
                                    </td>
                                    <td className="py-2.5 px-2 hidden sm:table-cell">
                                      <div className="flex items-center gap-1.5">
                                        <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: team.color }} />
                                        <span className="text-xs font-medium truncate max-w-[90px]"
                                          style={{ color: isWin ? team.color : 'hsl(var(--muted-foreground))' }}>
                                          {team.name}
                                        </span>
                                        {isWin && <Trophy className="w-3 h-3 text-yellow-500 flex-shrink-0" />}
                                      </div>
                                    </td>
                                    <td className="py-2.5 px-3 text-center font-display font-black text-green-400 tabular-nums">
                                      {s.kills}
                                    </td>
                                    <td className="py-2.5 px-3 text-center font-display font-black text-red-400 tabular-nums">
                                      {s.deaths}
                                    </td>
                                    <td className={`py-2.5 px-4 text-center font-display font-black text-sm tabular-nums ${kdColor(s.kills, s.deaths)}`}>
                                      {kd}
                                    </td>
                                  </tr>
                                );
                              }).filter(Boolean)
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {!hasAnyStats && !hasMapResults && (
                    <div className="text-center py-6 text-sm text-muted-foreground">
                      Статистика не была введена для этого матча
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
