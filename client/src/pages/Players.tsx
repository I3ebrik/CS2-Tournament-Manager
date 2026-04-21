import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Search, Crosshair, Users, ChevronRight, Crown } from "lucide-react";

type Player = { id: string; name: string; isCaptain?: boolean };
type Team = { id: string; name: string; color: string; players: Player[] };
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
  teamAId: string | null;
  teamBId: string | null;
  scoreA: number;
  scoreB: number;
  stats: MatchStats;
  winnerId: string | null;
  nextMatchId: string | null;
  mapResults?: MapResult[];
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

type AggregatedPlayer = PlayerProfile & {
  totalAssists: number;
  playedMatchIds: Set<string>;
};

interface PlayersProps {
  teams: Team[];
  matches: Match[];
  onPlayerClick: (profile: PlayerProfile) => void;
}

const getAchievements = (stat: AggregatedPlayer): string[] => {
  const achievements: string[] = [];
  if (stat.matchesPlayed >= 1) achievements.push("Дебют");
  if (stat.matchesPlayed >= 5) achievements.push("Стабильный");
  if (stat.totalKills >= 30) achievements.push("Фрагер");
  if (stat.totalDeaths > 0 && stat.totalKills / stat.totalDeaths >= 1.4) achievements.push("Точность");
  if (stat.isCaptain) achievements.push("Капитан");
  return achievements;
};

export default function Players({ teams, matches, onPlayerClick }: PlayersProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState<"kd" | "kills" | "matches">("kd");

  const allPlayers = useMemo<AggregatedPlayer[]>(() => {
    const statsMap = new Map<string, AggregatedPlayer>();

    // Вкладка про игроков: скрываем пустые слоты состава.
    teams.forEach((team) => {
      team.players
        .filter((player) => player.name.trim().length > 0)
        .forEach((player) => {
          statsMap.set(player.id, {
            playerId: player.id,
            playerName: player.name,
            teamId: team.id,
            teamName: team.name,
            teamColor: team.color,
            totalKills: 0,
            totalDeaths: 0,
            totalAssists: 0,
            kd: 0,
            matchesPlayed: 0,
            achievements: [],
            isCaptain: player.isCaptain,
            playedMatchIds: new Set<string>(),
          });
        });
    });

    matches.forEach((match) => {
      if (match.mapResults && match.mapResults.length > 0) {
        match.mapResults.forEach((mapResult) => {
          Object.entries(mapResult.stats).forEach(([playerId, stats]) => {
            const existing = statsMap.get(playerId);
            if (!existing) return;
            existing.totalKills += stats.kills;
            existing.totalDeaths += stats.deaths;
            existing.totalAssists += stats.assists || 0;
            existing.playedMatchIds.add(match.id);
          });
        });
        return;
      }

      Object.entries(match.stats).forEach(([playerId, stats]) => {
        const existing = statsMap.get(playerId);
        if (!existing) return;
        existing.totalKills += stats.kills;
        existing.totalDeaths += stats.deaths;
        existing.totalAssists += stats.assists || 0;
        existing.playedMatchIds.add(match.id);
      });
    });

    return Array.from(statsMap.values()).map((stat) => {
      const kd = stat.totalDeaths === 0 ? stat.totalKills : parseFloat((stat.totalKills / stat.totalDeaths).toFixed(2));
      const matchesPlayed = stat.playedMatchIds.size;
      return {
        ...stat,
        kd,
        matchesPlayed,
        achievements: getAchievements({ ...stat, kd, matchesPlayed }),
      };
    });
  }, [teams, matches]);

  const filteredPlayers = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return allPlayers;
    return allPlayers.filter((player) => player.playerName.toLowerCase().includes(query));
  }, [allPlayers, searchTerm]);

  const sortedPlayers = useMemo(() => {
    return [...filteredPlayers].sort((a, b) => {
      if (sortBy === "kd") return b.kd - a.kd;
      if (sortBy === "kills") return b.totalKills - a.totalKills;
      return b.matchesPlayed - a.matchesPlayed;
    });
  }, [filteredPlayers, sortBy]);

  const activePlayers = allPlayers.filter((player) => player.matchesPlayed > 0).length;

  if (allPlayers.length === 0) {
    return (
      <Card className="border-border bg-card/50 backdrop-blur">
        <CardContent className="pt-8">
          <div className="text-center py-12 text-muted-foreground">
            <Users className="w-12 h-12 mx-auto mb-4 opacity-50" />
            <p>Пока нет добавленных игроков в составах.</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6 players-dashboard">
      <Card className="players-hero-card border-border backdrop-blur">
        <CardContent className="pt-6">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.16em] text-muted-foreground">
                <Crosshair className="h-3.5 w-3.5 text-primary" />
                Статистика игроков
              </div>
              <h2 className="mt-2 text-2xl font-display font-bold tracking-wide">Профили игроков</h2>
              <p className="mt-1 text-sm text-muted-foreground">Откройте карточку игрока, чтобы посмотреть детальную форму.</p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <div className="player-mini-stat">
                <div className="label">Игроков</div>
                <div className="value">{allPlayers.length}</div>
              </div>
              <div className="player-mini-stat">
                <div className="label">Активных</div>
                <div className="value">{activePlayers}</div>
              </div>
              <div className="player-mini-stat col-span-2 sm:col-span-1">
                <div className="label">Матчей</div>
                <div className="value">{matches.length}</div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="border-border bg-card/50 backdrop-blur">
        <CardContent className="pt-6">
          <div className="flex flex-col gap-4 md:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Поиск игрока по нику..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 h-11"
              />
            </div>
            <Select value={sortBy} onValueChange={(value: "kd" | "kills" | "matches") => setSortBy(value)}>
              <SelectTrigger className="h-11 w-full md:w-52">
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

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {sortedPlayers.length === 0 ? (
          <Card className="col-span-full border-border bg-card/50">
            <CardContent className="py-8 text-center text-muted-foreground">Игроки не найдены</CardContent>
          </Card>
        ) : (
          sortedPlayers.map((player, index) => (
            <Card
              key={player.playerId}
              className="player-list-card border-border bg-card/60 backdrop-blur cursor-pointer group"
              onClick={() => onPlayerClick(player)}
            >
              <CardContent className="p-4">
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="player-rank-pill">#{index + 1}</div>
                    <div
                      className="h-11 w-11 rounded-xl flex items-center justify-center text-white font-black text-lg shrink-0"
                      style={{ backgroundColor: player.teamColor }}
                    >
                      {player.playerName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="truncate text-base font-black">{player.playerName}</h3>
                        {player.isCaptain && <Crown className="h-3.5 w-3.5 text-yellow-500 shrink-0" />}
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground truncate">{player.teamName}</p>
                    </div>
                  </div>
                  <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors shrink-0" />
                </div>

                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="player-stat-card">
                    <div className="label">K/D</div>
                    <div className="value text-primary">{player.kd}</div>
                  </div>
                  <div className="player-stat-card">
                    <div className="label">K</div>
                    <div className="value">{player.totalKills}</div>
                  </div>
                  <div className="player-stat-card">
                    <div className="label">D</div>
                    <div className="value">{player.totalDeaths}</div>
                  </div>
                  <div className="player-stat-card">
                    <div className="label">Матч.</div>
                    <div className="value">{player.matchesPlayed}</div>
                  </div>
                </div>

                {player.achievements.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {player.achievements.map((achievement) => (
                      <Badge key={`${player.playerId}-${achievement}`} variant="outline" className="text-[11px] px-2 py-0.5">
                        {achievement}
                      </Badge>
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
