import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Trophy, Users, Crosshair, Plus, Swords, Save, BarChart3, Zap, Wand2, Users2, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import PickBan from "./PickBan";
import Players from "./Players";
import PlayerProfile from "./PlayerProfile";

// Types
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

const INITIAL_BRACKET: Match[] = [
  { id: "m1", round: 1, matchIndex: 0, teamAId: null, teamBId: null, scoreA: 0, scoreB: 0, stats: {}, winnerId: null, nextMatchId: "m5" },
  { id: "m2", round: 1, matchIndex: 1, teamAId: null, teamBId: null, scoreA: 0, scoreB: 0, stats: {}, winnerId: null, nextMatchId: "m5" },
  { id: "m3", round: 1, matchIndex: 2, teamAId: null, teamBId: null, scoreA: 0, scoreB: 0, stats: {}, winnerId: null, nextMatchId: "m6" },
  { id: "m4", round: 1, matchIndex: 3, teamAId: null, teamBId: null, scoreA: 0, scoreB: 0, stats: {}, winnerId: null, nextMatchId: "m6" },
  { id: "m5", round: 2, matchIndex: 0, teamAId: null, teamBId: null, scoreA: 0, scoreB: 0, stats: {}, winnerId: null, nextMatchId: "m7" },
  { id: "m6", round: 2, matchIndex: 1, teamAId: null, teamBId: null, scoreA: 0, scoreB: 0, stats: {}, winnerId: null, nextMatchId: "m7" },
  { id: "m7", round: 3, matchIndex: 0, teamAId: null, teamBId: null, scoreA: 0, scoreB: 0, stats: {}, winnerId: null, nextMatchId: null },
];

export default function Home() {
  const { toast } = useToast();
  
  const [teams, setTeams] = useState<Team[]>([]);
  const [matches, setMatches] = useState<Match[]>(INITIAL_BRACKET);
  const [isLoaded, setIsLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState("tournament");
  const [selectedPlayerProfile, setSelectedPlayerProfile] = useState<PlayerProfile | null>(null);
  const [selectedPickBanTeamA, setSelectedPickBanTeamA] = useState<string>("");
  const [selectedPickBanTeamB, setSelectedPickBanTeamB] = useState<string>("");

  const [newTeamName, setNewTeamName] = useState("");
  const [newTeamColor, setNewTeamColor] = useState("#ea580c");
  const [selectedTeamId, setSelectedTeamId] = useState<string>("");
  const [player1Name, setPlayer1Name] = useState("");
  const [player2Name, setPlayer2Name] = useState("");

  useEffect(() => {
    const savedTeams = localStorage.getItem("cs2-teams");
    const savedMatches = localStorage.getItem("cs2-matches");
    if (savedTeams) setTeams(JSON.parse(savedTeams));
    if (savedMatches) setMatches(JSON.parse(savedMatches));
    setIsLoaded(true);
  }, []);

  useEffect(() => {
    if (isLoaded) {
      localStorage.setItem("cs2-teams", JSON.stringify(teams));
      localStorage.setItem("cs2-matches", JSON.stringify(matches));
    }
  }, [teams, matches, isLoaded]);

  // Initialize pick/ban teams
  useEffect(() => {
    if (teams.length >= 2 && !selectedPickBanTeamA) {
      setSelectedPickBanTeamA(teams[0].id);
      setSelectedPickBanTeamB(teams[1].id);
    }
  }, [teams, selectedPickBanTeamA]);

  const aggregatePlayerStats = (): PlayerProfile[] => {
    const statsMap = new Map<string, { playerId: string; playerName: string; teamId: string; kills: number; deaths: number; matches: number }>();
    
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

    const result: PlayerProfile[] = Array.from(statsMap.values())
      .filter(stat => stat.matches > 0)
      .map(stat => {
        const team = teams.find(t => t.id === stat.teamId);
        const achievements: string[] = [];
        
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
      });

    return result;
  };

  const handleAddTeam = () => {
    if (!newTeamName.trim()) return;
    const newTeam: Team = {
      id: crypto.randomUUID(),
      name: newTeamName,
      color: newTeamColor,
      players: []
    };
    setTeams([...teams, newTeam]);
    setNewTeamName("");
    toast({ title: "Команда добавлена", description: `Команда ${newTeamName} успешно создана.` });
  };

  const handleDeleteTeam = (teamId: string) => {
    const team = teams.find(t => t.id === teamId);
    if (!team) return;
    
    if (confirm(`Вы уверены? Это удалит команду "${team.name}" со всеми игроками и статистикой.`)) {
      setTeams(teams.filter(t => t.id !== teamId));
      toast({ title: "Команда удалена", description: `Команда ${team.name} удалена.` });
    }
  };

  const handleAddPlayers = () => {
    if (!selectedTeamId || !player1Name.trim() || !player2Name.trim()) return;
    
    setTeams(teams.map(team => {
      if (team.id === selectedTeamId) {
        return {
          ...team,
          players: [
            { id: crypto.randomUUID(), name: player1Name },
            { id: crypto.randomUUID(), name: player2Name }
          ]
        };
      }
      return team;
    }));
    
    setPlayer1Name("");
    setPlayer2Name("");
    toast({ title: "Игроки добавлены", description: "Состав команды обновлен." });
  };

  const generateBracket = () => {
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
    
    setMatches(newMatches);
    toast({ title: "Сетка сгенерирована", description: "Турнир готов к началу!" });
  };

  const clearData = () => {
    if (confirm("Вы уверены? Это удалит все команды и сетку турнира.")) {
      setTeams([]);
      setMatches(INITIAL_BRACKET);
      localStorage.removeItem("cs2-teams");
      localStorage.removeItem("cs2-matches");
    }
  };

  const updateMatchScore = (matchId: string, updates: Partial<Match>) => {
    setMatches(prevMatches => {
      const newMatches = [...prevMatches];
      const matchIdx = newMatches.findIndex(m => m.id === matchId);
      if (matchIdx === -1) return prevMatches;

      const match = newMatches[matchIdx];
      const updatedMatch = { ...match, ...updates };
      
      if (updatedMatch.scoreA > updatedMatch.scoreB) {
        updatedMatch.winnerId = updatedMatch.teamAId;
      } else if (updatedMatch.scoreB > updatedMatch.scoreA) {
        updatedMatch.winnerId = updatedMatch.teamBId;
      } else {
        updatedMatch.winnerId = null;
      }

      newMatches[matchIdx] = updatedMatch;

      if (updatedMatch.winnerId && updatedMatch.nextMatchId) {
        const nextMatchIdx = newMatches.findIndex(m => m.id === updatedMatch.nextMatchId);
        if (nextMatchIdx !== -1) {
          const nextMatch = { ...newMatches[nextMatchIdx] };
          if (match.matchIndex % 2 === 0) {
            nextMatch.teamAId = updatedMatch.winnerId;
          } else {
            nextMatch.teamBId = updatedMatch.winnerId;
          }
          newMatches[nextMatchIdx] = nextMatch;
        }
      }

      return newMatches;
    });
  };

  return (
    <div className="min-h-screen bg-background p-6 space-y-8">
      <header className="flex items-center justify-between border-b border-border pb-6">
        <div className="flex items-center gap-3">
          <div className="bg-primary/20 p-3 rounded-lg">
            <Trophy className="w-8 h-8 text-primary" />
          </div>
          <div>
            <h1 className="text-3xl font-display font-bold uppercase tracking-widest text-foreground">
              CS2 Wingman <span className="text-primary">Clash</span>
            </h1>
            <p className="text-muted-foreground text-sm font-sans tracking-wide">Турнирная панель управления</p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={clearData} className="text-destructive hover:bg-destructive/10 hover:text-destructive border-destructive/20">
          Сбросить турнир
        </Button>
      </header>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="bg-card/50 border border-border grid w-full grid-cols-4">
          <TabsTrigger value="tournament" className="flex items-center gap-2">
            <Trophy className="w-4 h-4" /> Турнир
          </TabsTrigger>
          <TabsTrigger value="pickban" className="flex items-center gap-2">
            <Wand2 className="w-4 h-4" /> Пик/Бан
          </TabsTrigger>
          <TabsTrigger value="players" className="flex items-center gap-2">
            <Users2 className="w-4 h-4" /> Игроки
          </TabsTrigger>
          <TabsTrigger value="stats" className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4" /> Статистика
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

                  <div className="space-y-3 p-4 rounded-lg bg-background/50 border border-border">
                    <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Состав (2v2)</h3>
                    <div className="space-y-3">
                      <Select value={selectedTeamId} onValueChange={setSelectedTeamId}>
                        <SelectTrigger className="bg-background">
                          <SelectValue placeholder="Выберите команду" />
                        </SelectTrigger>
                        <SelectContent>
                          {teams.map(team => (
                            <SelectItem key={team.id} value={team.id}>
                              <div className="flex items-center gap-2">
                                <div className="w-3 h-3 rounded-full" style={{ backgroundColor: team.color }}></div>
                                {team.name}
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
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
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="border-border bg-card/50 backdrop-blur">
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle className="text-lg">Список команд ({teams.length})</CardTitle>
                  <Button size="sm" onClick={generateBracket} data-testid="button-generate-bracket">
                    Создать сетку
                  </Button>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3 max-h-[300px] overflow-y-auto pr-2">
                    {teams.length === 0 && (
                      <div className="text-center p-4 text-muted-foreground border border-dashed rounded-lg">
                        Команд пока нет
                      </div>
                    )}
                    {teams.map(team => (
                      <div key={team.id} className="flex items-center justify-between p-3 rounded-lg border border-border bg-background/50 group">
                        <div className="flex-1 flex flex-col">
                          <div className="flex items-center gap-2">
                            <div className="w-2 h-2 rounded-full" style={{ backgroundColor: team.color }}></div>
                            <span className="font-bold text-lg">{team.name}</span>
                          </div>
                          <div className="ml-4 mt-2 flex gap-4 text-sm text-muted-foreground">
                            {team.players.length > 0 ? (
                              team.players.map((p) => (
                                <div key={p.id} className="flex items-center gap-1">
                                  <Crosshair className="w-3 h-3" />
                                  {p.name}
                                </div>
                              ))
                            ) : (
                              <span className="italic opacity-50">Нет игроков</span>
                            )}
                          </div>
                        </div>
                        <Button 
                          size="sm" 
                          variant="ghost" 
                          onClick={() => handleDeleteTeam(team.id)}
                          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>

            <div className="lg:col-span-2 overflow-x-auto pb-4">
              <div className="min-w-[800px] bg-card/30 rounded-xl border border-border/50 p-8 backdrop-blur">
                <h2 className="text-2xl font-display font-bold mb-8 text-center tracking-widest text-primary">СЕТКА ПЛЕЙ-ОФФ</h2>
                
                <div className="flex justify-between relative">
                  <div className="flex flex-col justify-around gap-8 w-64 z-10">
                    {matches.filter(m => m.round === 1).map(match => (
                      <MatchCard 
                        key={match.id} 
                        match={match} 
                        teams={teams} 
                        onUpdate={(updates) => updateMatchScore(match.id, updates)} 
                      />
                    ))}
                  </div>
                  
                  <div className="flex flex-col justify-around gap-8 w-64 z-10">
                    {matches.filter(m => m.round === 2).map(match => (
                      <MatchCard 
                        key={match.id} 
                        match={match} 
                        teams={teams} 
                        onUpdate={(updates) => updateMatchScore(match.id, updates)} 
                      />
                    ))}
                  </div>

                  <div className="flex flex-col justify-around gap-8 w-64 z-10">
                    {matches.filter(m => m.round === 3).map(match => (
                      <MatchCard 
                        key={match.id} 
                        match={match} 
                        teams={teams} 
                        isFinal
                        onUpdate={(updates) => updateMatchScore(match.id, updates)} 
                      />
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
                Создайте минимум 2 команды для начала пик/бана
              </CardContent>
            </Card>
          ) : (
            <PickBan 
              teams={teams}
              selectedTeamA={selectedPickBanTeamA}
              selectedTeamB={selectedPickBanTeamB}
              onTeamAChange={setSelectedPickBanTeamA}
              onTeamBChange={setSelectedPickBanTeamB}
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
      </Tabs>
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

function MatchCard({ match, teams, onUpdate, isFinal = false }: { match: Match, teams: Team[], onUpdate: (updates: Partial<Match>) => void, isFinal?: boolean }) {
  const teamA = teams.find(t => t.id === match.teamAId);
  const teamB = teams.find(t => t.id === match.teamBId);
  
  const [isOpen, setIsOpen] = useState(false);
  const [localScoreA, setLocalScoreA] = useState(match.scoreA.toString());
  const [localScoreB, setLocalScoreB] = useState(match.scoreB.toString());
  const [localStats, setLocalStats] = useState<MatchStats>(match.stats || {});

  useEffect(() => {
    if (isOpen) {
      setLocalScoreA(match.scoreA.toString());
      setLocalScoreB(match.scoreB.toString());
      setLocalStats(match.stats || {});
    }
  }, [isOpen, match]);

  const handleStatChange = (playerId: string, field: 'kills' | 'deaths', value: string) => {
    const numValue = parseInt(value) || 0;
    setLocalStats(prev => ({
      ...prev,
      [playerId]: {
        ...(prev[playerId] || { kills: 0, deaths: 0 }),
        [field]: numValue
      }
    }));
  };

  const handleSave = () => {
    onUpdate({
      scoreA: parseInt(localScoreA) || 0,
      scoreB: parseInt(localScoreB) || 0,
      stats: localStats
    });
    setIsOpen(false);
  };

  return (
    <div className="relative group">
      {isFinal && (
        <div className="absolute -top-6 left-1/2 -translate-x-1/2 text-primary font-display font-bold tracking-widest flex items-center gap-2">
          <Trophy className="w-4 h-4" /> ФИНАЛ
        </div>
      )}
      
      <div className={`bg-background border flex flex-col rounded-lg overflow-hidden shadow-lg transition-all
        ${match.winnerId ? 'border-primary/50 shadow-primary/10' : 'border-border'}`}>
        
        <div className={`p-3 flex items-center justify-between border-b border-border/50
          ${match.winnerId === teamA?.id ? 'bg-primary/10' : ''}`}>
          <div className="flex items-center gap-2 overflow-hidden">
            {teamA && <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: teamA.color }}></div>}
            <span className={`font-semibold truncate ${!teamA ? 'text-muted-foreground italic' : ''}`}>
              {teamA ? teamA.name : 'TBD'}
            </span>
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
          </div>
          <span className="font-display font-bold text-lg w-6 text-center">{match.scoreB}</span>
        </div>

        {(teamA || teamB) && (
          <div className="absolute inset-0 bg-background/80 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
            <Dialog open={isOpen} onOpenChange={setIsOpen}>
              <DialogTrigger asChild>
                <Button variant="secondary" className="shadow-xl" data-testid={`button-match-${match.id}`}>
                  <Swords className="w-4 h-4 mr-2 text-primary" /> Ввести счет
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl bg-card border-border">
                <DialogHeader>
                  <DialogTitle className="font-display text-2xl text-center uppercase tracking-wider">
                    Матч: {teamA?.name || 'TBD'} <span className="text-primary mx-2">VS</span> {teamB?.name || 'TBD'}
                  </DialogTitle>
                </DialogHeader>

                <div className="py-6 space-y-8">
                  <div className="flex justify-center items-center gap-8">
                    <div className="space-y-2 text-center">
                      <Label className="text-lg font-bold" style={{ color: teamA?.color }}>{teamA?.name || 'Команда А'}</Label>
                      <Input 
                        type="number" 
                        value={localScoreA} 
                        onChange={e => setLocalScoreA(e.target.value)}
                        className="text-center text-3xl font-display h-16 w-24 bg-background border-primary/30 mx-auto"
                      />
                    </div>
                    <div className="text-2xl font-bold text-muted-foreground">:</div>
                    <div className="space-y-2 text-center">
                      <Label className="text-lg font-bold" style={{ color: teamB?.color }}>{teamB?.name || 'Команда Б'}</Label>
                      <Input 
                        type="number" 
                        value={localScoreB} 
                        onChange={e => setLocalScoreB(e.target.value)}
                        className="text-center text-3xl font-display h-16 w-24 bg-background border-primary/30 mx-auto"
                      />
                    </div>
                  </div>

                  <div className="space-y-4">
                    <h3 className="font-bold text-sm uppercase text-muted-foreground tracking-wider">Статистика игроков</h3>
                    <div className="border border-border rounded-lg overflow-hidden bg-background/50">
                      <Table>
                        <TableHeader>
                          <TableRow className="border-border hover:bg-transparent">
                            <TableHead>Игрок</TableHead>
                            <TableHead className="w-24 text-center">K (Убийства)</TableHead>
                            <TableHead className="w-24 text-center">D (Смерти)</TableHead>
                            <TableHead className="w-24 text-center">K/D</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {teamA?.players.map(player => {
                            const stats = localStats[player.id] || { kills: 0, deaths: 0 };
                            const kd = stats.deaths === 0 ? stats.kills : (stats.kills / stats.deaths).toFixed(2);
                            return (
                              <TableRow key={player.id} className="border-border/50 bg-background/30">
                                <TableCell className="font-medium">
                                  <div className="flex items-center gap-2">
                                    <div className="w-2 h-2 rounded-full" style={{ backgroundColor: teamA.color }}></div>
                                    {player.name}
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <Input type="number" min="0" className="h-8 text-center" value={stats.kills} onChange={e => handleStatChange(player.id, 'kills', e.target.value)} />
                                </TableCell>
                                <TableCell>
                                  <Input type="number" min="0" className="h-8 text-center" value={stats.deaths} onChange={e => handleStatChange(player.id, 'deaths', e.target.value)} />
                                </TableCell>
                                <TableCell className="text-center text-muted-foreground font-display">{kd}</TableCell>
                              </TableRow>
                            );
                          })}
                          
                          {teamB?.players.map(player => {
                            const stats = localStats[player.id] || { kills: 0, deaths: 0 };
                            const kd = stats.deaths === 0 ? stats.kills : (stats.kills / stats.deaths).toFixed(2);
                            return (
                              <TableRow key={player.id} className="border-border/50">
                                <TableCell className="font-medium">
                                  <div className="flex items-center gap-2">
                                    <div className="w-2 h-2 rounded-full" style={{ backgroundColor: teamB.color }}></div>
                                    {player.name}
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <Input type="number" min="0" className="h-8 text-center" value={stats.kills} onChange={e => handleStatChange(player.id, 'kills', e.target.value)} />
                                </TableCell>
                                <TableCell>
                                  <Input type="number" min="0" className="h-8 text-center" value={stats.deaths} onChange={e => handleStatChange(player.id, 'deaths', e.target.value)} />
                                </TableCell>
                                <TableCell className="text-center text-muted-foreground font-display">{kd}</TableCell>
                              </TableRow>
                            );
                          })}

                          {(!teamA?.players.length && !teamB?.players.length) && (
                            <TableRow>
                              <TableCell colSpan={4} className="text-center text-muted-foreground py-6">
                                Игроки не назначены
                              </TableCell>
                            </TableRow>
                          )}
                        </TableBody>
                      </Table>
                    </div>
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
      </div>
    </div>
  );
}
