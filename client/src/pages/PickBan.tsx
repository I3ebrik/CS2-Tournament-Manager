import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Timer, ChevronRight, RotateCcw } from "lucide-react";

type Team = { id: string; name: string; color: string; players: any[] };

type PickBanState = {
  teamAId: string;
  teamBId: string;
  phase: "teamA_ban1" | "teamB_ban1" | "teamA_ban2" | "teamB_ban2" | "teamA_pick" | "teamB_pick" | "teamA_pick3" | "completed";
  bannedMaps: string[];
  pickedMaps: string[];
  timeRemaining: number;
  history: string[];
};

const MAPS = [
  "de_nuke",
  "de_inferno", 
  "de_dust2_wingman",
  "de_mirage_wingman",
  "de_train_wingman",
  "de_anubis_wingman",
  "gd_rialto",
  "de_overpass",
  "de_vertigo",
  "de_lake"
];

const MAP_EMOJIS: Record<string, string> = {
  "de_nuke": "☢️",
  "de_inferno": "🔥",
  "de_dust2_wingman": "🏜️",
  "de_mirage_wingman": "🏜️",
  "de_train_wingman": "🚂",
  "de_anubis_wingman": "🏛️",
  "gd_rialto": "🌊",
  "de_overpass": "🌉",
  "de_vertigo": "🏢",
  "de_lake": "🌲"
};

export default function PickBan({ teams, selectedTeamA, selectedTeamB, onTeamAChange, onTeamBChange }: { 
  teams: Team[];
  selectedTeamA: string;
  selectedTeamB: string;
  onTeamAChange: (id: string) => void;
  onTeamBChange: (id: string) => void;
}) {
  const [state, setState] = useState<PickBanState>({
    teamAId: selectedTeamA,
    teamBId: selectedTeamB,
    phase: "teamA_ban1",
    bannedMaps: [],
    pickedMaps: [],
    timeRemaining: 30,
    history: []
  });

  const [isLoaded, setIsLoaded] = useState(false);

  // Update state when selected teams change
  useEffect(() => {
    if (selectedTeamA && selectedTeamB) {
      const key = `cs2-pickban-${selectedTeamA}-${selectedTeamB}`;
      const saved = localStorage.getItem(key);
      if (saved) {
        setState(JSON.parse(saved));
      } else {
        setState(prev => ({
          ...prev,
          teamAId: selectedTeamA,
          teamBId: selectedTeamB,
          phase: "teamA_ban1",
          bannedMaps: [],
          pickedMaps: [],
          timeRemaining: 30,
          history: []
        }));
      }
    }
    setIsLoaded(true);
  }, [selectedTeamA, selectedTeamB]);

  // Save state
  useEffect(() => {
    if (isLoaded && selectedTeamA && selectedTeamB) {
      const key = `cs2-pickban-${selectedTeamA}-${selectedTeamB}`;
      localStorage.setItem(key, JSON.stringify(state));
    }
  }, [state, isLoaded, selectedTeamA, selectedTeamB]);

  // Timer
  useEffect(() => {
    if (state.phase === "completed") return;
    const timer = setInterval(() => {
      setState(prev => {
        if (prev.timeRemaining <= 1) {
          return advancePhase(prev);
        }
        return { ...prev, timeRemaining: prev.timeRemaining - 1 };
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [state.phase]);

  const advancePhase = (current: PickBanState): PickBanState => {
    const nextPhase: Record<string, PickBanState["phase"]> = {
      "teamA_ban1": "teamB_ban1",
      "teamB_ban1": "teamA_ban2",
      "teamA_ban2": "teamB_ban2",
      "teamB_ban2": "teamA_pick",
      "teamA_pick": "teamB_pick",
      "teamB_pick": current.pickedMaps.length === 2 ? "teamA_pick3" : "completed",
      "teamA_pick3": "completed"
    };

    return {
      ...current,
      phase: nextPhase[current.phase] as PickBanState["phase"],
      timeRemaining: 30
    };
  };

  const handleMapAction = (mapName: string) => {
    if (state.phase === "completed") return;
    if (state.bannedMaps.includes(mapName) || state.pickedMaps.includes(mapName)) return;

    const isBanPhase = state.phase.includes("ban");
    const action = isBanPhase ? "забанила" : "выбрала";
    const teamName = (state.phase.includes("teamA") ? teams.find(t => t.id === selectedTeamA)?.name : teams.find(t => t.id === selectedTeamB)?.name) || "Команда";
    const historyMsg = `${teamName} ${action} ${mapName}`;

    const newState = {
      ...state,
      bannedMaps: isBanPhase ? [...state.bannedMaps, mapName] : state.bannedMaps,
      pickedMaps: !isBanPhase ? [...state.pickedMaps, mapName] : state.pickedMaps,
      history: [...state.history, historyMsg],
      timeRemaining: 30
    };

    newState.phase = advancePhase(newState).phase;
    setState(newState);
  };

  const handleReset = () => {
    setState({
      teamAId: selectedTeamA,
      teamBId: selectedTeamB,
      phase: "teamA_ban1",
      bannedMaps: [],
      pickedMaps: [],
      timeRemaining: 30,
      history: []
    });
  };

  const getPhaseLabel = (): string => {
    const teamAName = teams.find(t => t.id === selectedTeamA)?.name || "Команда А";
    const teamBName = teams.find(t => t.id === selectedTeamB)?.name || "Команда Б";
    
    const phaseLabels: Record<PickBanState["phase"], string> = {
      "teamA_ban1": `${teamAName} — БАН 1`,
      "teamB_ban1": `${teamBName} — БАН 1`,
      "teamA_ban2": `${teamAName} — БАН 2`,
      "teamB_ban2": `${teamBName} — БАН 2`,
      "teamA_pick": `${teamAName} — ПИК 1`,
      "teamB_pick": `${teamBName} — ПИК 2`,
      "teamA_pick3": `${teamAName} — ПИК 3 (Финал)`,
      "completed": "ЗАВЕРШЕНО"
    };
    return phaseLabels[state.phase];
  };

  const getPhaseTeamColor = (): string => {
    if (state.phase.includes("teamA")) return teams.find(t => t.id === selectedTeamA)?.color || "#ea580c";
    if (state.phase.includes("teamB")) return teams.find(t => t.id === selectedTeamB)?.color || "#ea580c";
    return "#ea580c";
  };

  const availableMaps = MAPS.filter(m => !state.bannedMaps.includes(m) && !state.pickedMaps.includes(m));
  const isBanPhase = state.phase.includes("ban");
  const teamAName = teams.find(t => t.id === selectedTeamA)?.name || "Команда А";
  const teamBName = teams.find(t => t.id === selectedTeamB)?.name || "Команда Б";

  return (
    <div className="space-y-6">
      {/* Team Selection */}
      <Card className="border-border bg-card/50 backdrop-blur">
        <CardHeader>
          <CardTitle className="text-lg">Выбор команд для пик/бана</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-sm text-muted-foreground mb-2 block">Команда А</label>
              <Select value={selectedTeamA} onValueChange={onTeamAChange}>
                <SelectTrigger className="bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {teams.map(team => (
                    <SelectItem key={team.id} value={team.id}>
                      <div className="flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full" style={{ backgroundColor: team.color }}></div>
                        {team.name}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm text-muted-foreground mb-2 block">Команда Б</label>
              <Select value={selectedTeamB} onValueChange={onTeamBChange}>
                <SelectTrigger className="bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {teams.map(team => (
                    <SelectItem key={team.id} value={team.id}>
                      <div className="flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full" style={{ backgroundColor: team.color }}></div>
                        {team.name}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Main Pick/Ban Arena */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Maps Grid (Left + Center) */}
        <div className="lg:col-span-2 space-y-6">
          {/* Phase Indicator */}
          <Card className="border-primary/30 bg-gradient-to-r from-background to-background via-primary/5">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm text-muted-foreground uppercase tracking-widest mb-2">Текущий ход</div>
                  <h2 className="text-3xl font-display font-bold uppercase tracking-wider" style={{ color: getPhaseTeamColor() }}>
                    {getPhaseLabel()}
                  </h2>
                  <p className="text-sm text-muted-foreground mt-2">
                    {isBanPhase ? "Выберите карту для БАНа" : "Выберите карту для ПИКа"}
                  </p>
                </div>
                
                {/* Timer */}
                {state.phase !== "completed" && (
                  <div className="flex flex-col items-center">
                    <Timer className="w-6 h-6 text-primary mb-2" />
                    <div className="text-4xl font-display font-bold text-primary w-20 text-center">
                      {state.timeRemaining}
                    </div>
                    <div className="text-xs text-muted-foreground mt-2">сек</div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Maps Grid */}
          <Card className="border-border bg-card/50 backdrop-blur">
            <CardHeader>
              <CardTitle className="text-lg">Пул карт ({availableMaps.length}/10)</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {MAPS.map(map => {
                  const isBanned = state.bannedMaps.includes(map);
                  const isPicked = state.pickedMaps.includes(map);
                  const isAvailable = !isBanned && !isPicked;

                  return (
                    <button
                      key={map}
                      onClick={() => handleMapAction(map)}
                      disabled={!isAvailable || state.phase === "completed"}
                      className={`p-4 rounded-lg border-2 font-semibold uppercase tracking-wider transition-all ${
                        isBanned
                          ? "bg-muted/50 border-muted/30 text-muted-foreground line-through opacity-50 cursor-not-allowed"
                          : isPicked
                          ? "bg-primary/20 border-primary text-primary shadow-lg shadow-primary/20 cursor-default"
                          : isAvailable && state.phase !== "completed"
                          ? "bg-background border-border hover:border-primary/50 hover:shadow-md cursor-pointer"
                          : "bg-background border-border opacity-50 cursor-not-allowed"
                      }`}
                    >
                      <div className="text-2xl mb-2">{MAP_EMOJIS[map]}</div>
                      <div className="text-xs">{map}</div>
                      {isBanned && <div className="text-xs mt-1">БАН</div>}
                      {isPicked && <div className="text-xs mt-1">✓ ПИК</div>}
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* History Panel (Right) */}
        <div className="space-y-6">
          <Card className="border-border bg-card/50 backdrop-blur sticky top-6 max-h-96">
            <CardHeader>
              <CardTitle className="text-lg flex items-center justify-between">
                История
                <Button size="sm" variant="ghost" onClick={handleReset} className="h-6 w-6 p-0">
                  <RotateCcw className="w-4 h-4" />
                </Button>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {state.history.length === 0 ? (
                  <p className="text-sm text-muted-foreground italic">История пока пуста</p>
                ) : (
                  state.history.map((entry, idx) => (
                    <div key={idx} className="flex items-start gap-3 p-2 bg-background/50 rounded text-sm">
                      <div className="text-primary font-bold flex-shrink-0 w-6">{idx + 1}</div>
                      <div className="text-foreground">{entry}</div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>

          {/* Summary */}
          <Card className="border-border bg-card/50 backdrop-blur">
            <CardHeader>
              <CardTitle className="text-lg">Итого</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <div className="text-xs text-muted-foreground uppercase mb-2">Забанено ({state.bannedMaps.length}/4)</div>
                <div className="space-y-1">
                  {state.bannedMaps.map(map => (
                    <Badge key={map} variant="secondary" className="block text-center py-1">
                      {map}
                    </Badge>
                  ))}
                  {state.bannedMaps.length === 0 && <p className="text-xs text-muted-foreground italic">—</p>}
                </div>
              </div>
              
              <div>
                <div className="text-xs text-muted-foreground uppercase mb-2">Выбрано ({state.pickedMaps.length}/3)</div>
                <div className="space-y-1">
                  {state.pickedMaps.map((map, idx) => (
                    <Badge key={map} className="block text-center py-1 bg-primary/20 text-primary border-primary/30">
                      Game {idx + 1}: {map}
                    </Badge>
                  ))}
                  {state.pickedMaps.length === 0 && <p className="text-xs text-muted-foreground italic">—</p>}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Phase Info */}
      {state.phase === "completed" && (
        <Card className="border-primary/30 bg-primary/10 backdrop-blur">
          <CardContent className="pt-6">
            <div className="text-center">
              <h3 className="text-2xl font-display font-bold text-primary mb-4">Пик/Бан завершен!</h3>
              <div className="space-y-3">
                {state.pickedMaps.map((map, idx) => (
                  <div key={map} className="flex items-center justify-center gap-3 p-3 bg-background/50 rounded-lg">
                    <span className="text-xl">{MAP_EMOJIS[map]}</span>
                    <span className="font-semibold">Game {idx + 1}</span>
                    <span className="text-muted-foreground">{map}</span>
                  </div>
                ))}
              </div>
              <Button onClick={handleReset} className="mt-6" size="lg">
                Начать заново
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
