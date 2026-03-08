import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Search, ChevronRight, Trophy, Zap, Target } from "lucide-react";
import { useLocation } from "wouter";

type Player = { id: string; name: string };
type Team = { id: string; name: string; color: string; players: Player[] };
type Match = { 
  id: string;
  stats: Record<string, { kills: number; deaths: number }>;
  teamAId: string | null;
  teamBId: string | null;
  winnerId: string | null;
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

export default function Players({ 
  teams, 
  matches,
  onPlayerClick 
}: { 
  teams: Team[];
  matches: Match[];
  onPlayerClick: (profile: PlayerProfile) => void;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"kd" | "kills" | "matches">("kd");
  const [allProfiles, setAllProfiles] = useState<PlayerProfile[]>([]);

  // Generate player profiles
  useEffect(() => {
    const profiles = generatePlayerProfiles();
    setAllProfiles(profiles);
  }, [teams, matches]);

  const generatePlayerProfiles = (): PlayerProfile[] => {
    const statsMap = new Map<string, { playerId: string; playerName: string; teamId: string; kills: number; deaths: number; matches: number }>();
    
    // Initialize all players
    teams.forEach(team => {
      team.players.forEach(player => {
        statsMap.set(player.id, {
          playerId: player.id,
          playerName: player.name,
          teamId: team.id,
          kills: 0,
          deaths: 0,
          matches: 0
        });
      });
    });

    // Aggregate match stats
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

    // Convert to profiles
    const result: PlayerProfile[] = Array.from(statsMap.values())
      .map(stat => {
        const team = teams.find(t => t.id === stat.teamId);
        const achievements: string[] = [];
        
        // Award achievements
        if (stat.matches >= 5) achievements.push("Участник");
        if (stat.kills > 50) achievements.push("Снайпер");
        if (stat.matches >= 10) achievements.push("Ветеран");
        if (stat.deaths > 0 && stat.kills / stat.deaths > 3) achievements.push("Лучший");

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
          achievements
        };
      })
      .filter(p => p.matchesPlayed > 0);

    return result;
  };

  // Filter and sort
  const filtered = allProfiles
    .filter(p => p.playerName.toLowerCase().includes(searchQuery.toLowerCase()))
    .sort((a, b) => {
      switch (sortBy) {
        case "kd": return b.kd - a.kd;
        case "kills": return b.totalKills - a.totalKills;
        case "matches": return b.matchesPlayed - a.matchesPlayed;
        default: return 0;
      }
    });

  return (
    <div className="space-y-6">
      {/* Search and Filter */}
      <div className="flex flex-col md:flex-row gap-4">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Поиск игроков..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 bg-card/50"
          />
        </div>
        <Select value={sortBy} onValueChange={(v) => setSortBy(v as any)}>
          <SelectTrigger className="w-full md:w-48 bg-card/50">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="kd">Сортировка по K/D</SelectItem>
            <SelectItem value="kills">Сортировка по Килам</SelectItem>
            <SelectItem value="matches">Сортировка по Матчам</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Players Grid */}
      {filtered.length === 0 ? (
        <Card className="border-border bg-card/50">
          <CardContent className="py-12 text-center text-muted-foreground">
            {allProfiles.length === 0 
              ? "Нет игроков с сыгранными матчами"
              : "Игроки не найдены"}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(profile => (
            <PlayerCard 
              key={profile.playerId} 
              profile={profile}
              onClick={() => onPlayerClick(profile)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function PlayerCard({ 
  profile, 
  onClick 
}: { 
  profile: PlayerProfile;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="text-left group"
    >
      <Card className="border-border bg-card/50 backdrop-blur hover:border-primary/50 hover:shadow-lg hover:shadow-primary/10 transition-all h-full">
        <CardContent className="pt-6">
          {/* Avatar Placeholder */}
          <div className="w-full aspect-square bg-gradient-to-br from-primary/20 to-primary/5 rounded-lg mb-4 flex items-center justify-center text-3xl font-display font-bold">
            {profile.playerName[0]?.toUpperCase()}
          </div>

          {/* Player Name */}
          <h3 className="text-xl font-bold mb-1 truncate">{profile.playerName}</h3>
          
          {/* Team */}
          <div className="flex items-center gap-2 mb-4">
            <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: profile.teamColor }}></div>
            <p className="text-sm text-muted-foreground truncate">{profile.teamName}</p>
          </div>

          {/* Main Stats */}
          <div className="grid grid-cols-3 gap-2 mb-4 p-3 bg-background/50 rounded-lg">
            <div className="text-center">
              <div className="text-lg font-display font-bold text-primary">{profile.kd}</div>
              <div className="text-xs text-muted-foreground">K/D</div>
            </div>
            <div className="text-center">
              <div className="text-lg font-display font-bold">{profile.totalKills}</div>
              <div className="text-xs text-muted-foreground">Киллы</div>
            </div>
            <div className="text-center">
              <div className="text-lg font-display font-bold">{profile.matchesPlayed}</div>
              <div className="text-xs text-muted-foreground">Матчи</div>
            </div>
          </div>

          {/* Achievements */}
          {profile.achievements.length > 0 && (
            <div className="flex flex-wrap gap-1 mb-4">
              {profile.achievements.slice(0, 2).map(ach => (
                <Badge key={ach} variant="secondary" className="text-xs">
                  {ach}
                </Badge>
              ))}
            </div>
          )}

          {/* View Button */}
          <Button size="sm" variant="secondary" className="w-full group-hover:bg-primary group-hover:text-primary-foreground">
            <ChevronRight className="w-4 h-4" />
          </Button>
        </CardContent>
      </Card>
    </button>
  );
}
