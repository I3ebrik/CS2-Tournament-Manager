import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, Crosshair, Trophy, Users, ChevronRight } from "lucide-react";

type Player = { id: string; name: string };
type Team = { id: string; name: string; color: string; players: Player[] };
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
};

interface PlayersProps {
  teams: Team[];
  matches: Match[];
  onPlayerClick: (profile: PlayerProfile) => void;
}

export default function Players({ teams, matches, onPlayerClick }: PlayersProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState<"kd" | "kills" | "matches">("kd");

  // Собираем статистику всех игроков
  const getPlayerStats = (): PlayerProfile[] => {
    const statsMap = new Map<string, { 
      playerId: string; 
      playerName: string; 
      teamId: string; 
      teamName: string; 
      teamColor: string;
      kills: number; 
      deaths: number; 
      matches: number 
    }>();
    
    // Инициализируем всех игроков
    teams.forEach(team => {
      team.players.forEach(player => {
        statsMap.set(player.id, {
          playerId: player.id,
          playerName: player.name,
          teamId: team.id,
          teamName: team.name,
          teamColor: team.color,
          kills: 0,
          deaths: 0,
          matches: 0
        });
      });
    });

    // Собираем статистику из матчей
    matches.forEach(match => {
      Object.entries(match.stats).forEach(([playerId, stats]) => {
        const existing = statsMap.get(playerId);
        if (existing) {
          existing.kills += stats.kills;
          existing.deaths += stats.deaths;
          existing.matches += 1;
        }
      });
    });

    // Преобразуем в массив и вычисляем K/D
    const result: PlayerProfile[] = Array.from(statsMap.values())
      .map(stat => ({
        playerId: stat.playerId,
        playerName: stat.playerName,
        teamId: stat.teamId,
        teamName: stat.teamName,
        teamColor: stat.teamColor,
        totalKills: stat.kills,
        totalDeaths: stat.deaths,
        kd: stat.deaths === 0 ? stat.kills : parseFloat((stat.kills / stat.deaths).toFixed(2)),
        matchesPlayed: stat.matches,
        achievements: getAchievements(stat)
      }));

    return result;
  };

  const getAchievements = (stat: any): string[] => {
    const achievements: string[] = [];
    if (stat.matches >= 1) achievements.push("Участник");
    if (stat.kills > 10) achievements.push("Снайпер");
    if (stat.matches >= 3) achievements.push("Ветеран");
    if (stat.deaths > 0 && stat.kills / stat.deaths > 2) achievements.push("Профи");
    return achievements;
  };

  const allPlayers = getPlayerStats();
  
  // Фильтрация по поиску
  const filteredPlayers = allPlayers.filter(player => 
    player.playerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
    player.teamName.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Сортировка
  const sortedPlayers = [...filteredPlayers].sort((a, b) => {
    if (sortBy === "kd") return b.kd - a.kd;
    if (sortBy === "kills") return b.totalKills - a.totalKills;
    return b.matchesPlayed - a.matchesPlayed;
  });

  if (teams.length === 0) {
    return (
      <Card className="border-border bg-card/50 backdrop-blur">
        <CardContent className="pt-8">
          <div className="text-center py-12 text-muted-foreground">
            <Users className="w-12 h-12 mx-auto mb-4 opacity-50" />
            <p>Сначала создайте команды и добавьте игроков</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Поиск и сортировка */}
      <Card className="border-border bg-card/50 backdrop-blur">
        <CardContent className="pt-6">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Поиск по нику или команде..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select value={sortBy} onValueChange={(value: any) => setSortBy(value)}>
              <SelectTrigger className="w-full md:w-48">
                <SelectValue placeholder="Сортировка" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="kd">По K/D</SelectItem>
                <SelectItem value="kills">По убийствам</SelectItem>
                <SelectItem value="matches">По матчам</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Список игроков */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {sortedPlayers.length === 0 ? (
          <Card className="col-span-full border-border bg-card/50">
            <CardContent className="py-8 text-center text-muted-foreground">
              Игроки не найдены
            </CardContent>
          </Card>
        ) : (
          sortedPlayers.map((player) => (
            <Card 
              key={player.playerId} 
              className="border-border bg-card/50 backdrop-blur hover:border-primary/30 transition-all cursor-pointer group"
              onClick={() => onPlayerClick(player)}
            >
              <CardContent className="p-4">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div 
                      className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold text-lg"
                      style={{ backgroundColor: player.teamColor }}
                    >
                      {player.playerName.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <h3 className="font-bold text-lg">{player.playerName}</h3>
                      <p className="text-sm text-muted-foreground flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: player.teamColor }}></span>
                        {player.teamName}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-muted-foreground group-hover:text-primary transition-colors" />
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-lg bg-background/50">
                    <div className="text-xs text-muted-foreground">K/D</div>
                    <div className="font-display font-bold text-primary">{player.kd}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-background/50">
                    <div className="text-xs text-muted-foreground">Убийства</div>
                    <div className="font-display font-bold">{player.totalKills}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-background/50">
                    <div className="text-xs text-muted-foreground">Матчи</div>
                    <div className="font-display font-bold">{player.matchesPlayed}</div>
                  </div>
                </div>

                {player.achievements.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1">
                    {player.achievements.map((ach, idx) => (
                      <span 
                        key={idx} 
                        className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20"
                      >
                        {ach}
                      </span>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}