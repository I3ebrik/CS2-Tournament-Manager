import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Trophy, Zap, Target, Award } from "lucide-react";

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

export default function PlayerProfile({ 
  profile, 
  onBack 
}: { 
  profile: PlayerProfile | null;
  onBack: () => void;
}) {
  if (!profile) return null;

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-right-1/2 duration-300">
      {/* Back Button */}
      <Button variant="ghost" size="sm" onClick={onBack} className="gap-2">
        <ArrowLeft className="w-4 h-4" /> Назад к списку
      </Button>

      {/* Profile Header */}
      <Card className="border-primary/30 bg-gradient-to-r from-background to-background via-primary/5">
        <CardContent className="pt-8">
          <div className="flex gap-8 items-start">
            {/* Avatar */}
            <div className="w-32 h-32 bg-gradient-to-br from-primary/30 to-primary/10 rounded-lg flex items-center justify-center text-6xl font-display font-bold flex-shrink-0">
              {profile.playerName[0]?.toUpperCase()}
            </div>

            {/* Info */}
            <div className="flex-1">
              <h1 className="text-4xl font-display font-bold mb-2">{profile.playerName}</h1>
              <div className="flex items-center gap-3 mb-6">
                <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: profile.teamColor }}></div>
                <span className="text-xl text-muted-foreground">{profile.teamName}</span>
              </div>

              {/* Main Stats */}
              <div className="grid grid-cols-4 gap-4">
                <div>
                  <div className="text-3xl font-display font-bold text-primary">{profile.kd}</div>
                  <div className="text-sm text-muted-foreground">K/D Ratio</div>
                </div>
                <div>
                  <div className="text-3xl font-display font-bold">{profile.totalKills}</div>
                  <div className="text-sm text-muted-foreground">Убийства</div>
                </div>
                <div>
                  <div className="text-3xl font-display font-bold">{profile.totalDeaths}</div>
                  <div className="text-sm text-muted-foreground">Смерти</div>
                </div>
                <div>
                  <div className="text-3xl font-display font-bold">{profile.matchesPlayed}</div>
                  <div className="text-sm text-muted-foreground">Матчей</div>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Achievements */}
        <Card className="border-border bg-card/50 backdrop-blur lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Trophy className="w-5 h-5 text-primary" />
              Достижения
            </CardTitle>
          </CardHeader>
          <CardContent>
            {profile.achievements.length === 0 ? (
              <p className="text-muted-foreground italic">Достижений пока нет</p>
            ) : (
              <div className="space-y-3">
                {profile.achievements.map(ach => {
                  const achievements: Record<string, { icon: string; desc: string }> = {
                    "Участник": { icon: "👤", desc: "Сыграно 5+ матчей" },
                    "Снайпер": { icon: "🎯", desc: "50+ убийств" },
                    "Ветеран": { icon: "🏅", desc: "Сыграно 10+ матчей" },
                    "Лучший": { icon: "⭐", desc: "K/D выше 3" }
                  };
                  const info = achievements[ach];
                  return (
                    <div key={ach} className="flex items-center gap-4 p-3 bg-primary/5 border border-primary/20 rounded-lg">
                      <div className="text-3xl">{info?.icon}</div>
                      <div>
                        <div className="font-semibold">{ach}</div>
                        <div className="text-sm text-muted-foreground">{info?.desc}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Quick Stats */}
        <Card className="border-border bg-card/50 backdrop-blur">
          <CardHeader>
            <CardTitle className="text-lg">Статистика</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="p-3 bg-background/50 rounded-lg">
              <div className="text-xs text-muted-foreground mb-1">Среднее за матч</div>
              <div className="text-2xl font-display font-bold text-primary">
                {(profile.totalKills / profile.matchesPlayed).toFixed(1)}K
              </div>
              <div className="text-xs text-muted-foreground mt-1">за матч</div>
            </div>
            
            <div className="p-3 bg-background/50 rounded-lg">
              <div className="text-xs text-muted-foreground mb-1">Процент выживания</div>
              <div className="text-2xl font-display font-bold">
                {profile.totalKills + profile.totalDeaths > 0 
                  ? ((profile.totalKills / (profile.totalKills + profile.totalDeaths)) * 100).toFixed(0)
                  : 0}%
              </div>
              <div className="text-xs text-muted-foreground mt-1">убийств от ДПМ</div>
            </div>

            <div className="p-3 bg-background/50 rounded-lg">
              <div className="text-xs text-muted-foreground mb-1">Всего матчей</div>
              <div className="text-2xl font-display font-bold">{profile.matchesPlayed}</div>
              <div className="text-xs text-muted-foreground mt-1">сыграно</div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
