import { useState, useEffect } from "react";
import { useToast } from "./use-toast";

type Player = { id: string; name: string; isCaptain?: boolean };
type Team = { id: string; name: string; color: string; players: Player[]; captainId?: string };
type PlayerStats = { kills: number; deaths: number };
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
  teamAId: string | null;
  teamBId: string | null;
  scoreA: number;
  scoreB: number;
  stats: MatchStats;
  winnerId: string | null;
  nextMatchId: string | null;
  maps?: string[];
  mapResults?: MapResult[];
};

// PickBanState imported from PickBan.tsx via Home.tsx — не дублируем тип здесь
export type PickBanState = import("../pages/PickBan").PickBanState;

export function useApi() {
  const { toast } = useToast();
  const [teams, setTeams] = useState<Team[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [pickbanStates, setPickbanStates] = useState<Record<string, PickBanState>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [lastUpdate, setLastUpdate] = useState(Date.now());

  // Загрузка данных с сервера
  const loadData = async () => {
    try {
      const response = await fetch('/api/data');
      const data = await response.json();
      setTeams(data.teams || []);
      setMatches(data.matches || []);
      setPickbanStates(data.pickbanStates || {});
    } catch (error) {
      console.error('Ошибка загрузки данных:', error);
      toast({
        title: "Ошибка",
        description: "Не удалось загрузить данные с сервера",
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  // Сохранение всех данных на сервере
  const saveData = async (newTeams: Team[], newMatches: Match[]) => {
    try {
      await fetch('/api/data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ teams: newTeams, matches: newMatches })
      });
      setLastUpdate(Date.now());
    } catch (error) {
      console.error('Ошибка сохранения данных:', error);
      toast({
        title: "Ошибка",
        description: "Не удалось сохранить данные на сервере",
        variant: "destructive"
      });
    }
  };

  // Обновление команд
  const updateTeams = async (newTeams: Team[]) => {
    setTeams(newTeams);
    await saveData(newTeams, matches);
  };

  // Обновление матчей
  const updateMatches = async (newMatches: Match[]) => {
    setMatches(newMatches);
    await saveData(teams, newMatches);
  };

  // Очистка всех данных
  const clearAllData = async () => {
    try {
      await fetch('/api/clear', { method: 'POST' });
      setTeams([]);
      setMatches([]);
      setLastUpdate(Date.now());
      toast({
        title: "Успешно",
        description: "Все данные удалены"
      });
    } catch (error) {
      console.error('Ошибка очистки данных:', error);
    }
  };

  // Загружаем данные при монтировании
  useEffect(() => {
    loadData();
    
    // Опрашиваем сервер каждые 2 секунды для синхронизации
    const interval = setInterval(loadData, 2000);
    return () => clearInterval(interval);
  }, []);

  return {
    teams,
    matches,
    pickbanStates,
    isLoading,
    lastUpdate,
    updateTeams,
    updateMatches,
    clearAllData,
    refresh: loadData
  };
}