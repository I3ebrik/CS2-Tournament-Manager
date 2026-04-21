import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft, Trophy, Crown, Target, Swords, Gauge } from "lucide-react";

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

const achievementsMap: Record<string, { icon: string; desc: string }> = {
  "Дебют": { icon: "👤", desc: "Сыгран хотя бы один матч" },
  "Стабильный": { icon: "🧩", desc: "Хорошая игровая дистанция" },
  "Фрагер": { icon: "🎯", desc: "Высокий объем фрагов" },
  "Точность": { icon: "⚡", desc: "Уверенный K/D" },
  "Капитан": { icon: "👑", desc: "Ведет команду" },
};

export default function PlayerProfile({
  profile,
  onBack,
}: {
  profile: PlayerProfile | null;
  onBack: () => void;
}) {
  if (!profile) return null;

  const avgKills = profile.matchesPlayed > 0 ? profile.totalKills / profile.matchesPlayed : 0;
  const avgDeaths = profile.matchesPlayed > 0 ? profile.totalDeaths / profile.matchesPlayed : 0;
  const killShare = profile.totalKills + profile.totalDeaths > 0
    ? (profile.totalKills / (profile.totalKills + profile.totalDeaths)) * 100
    : 0;
  const kdNormalized = Math.min(100, Math.round((profile.kd / 2.5) * 100));

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-right-1/2 duration-300">
      <Button variant="ghost" size="sm" onClick={onBack} className="gap-2">
        <ArrowLeft className="w-4 h-4" /> Назад к игрокам
      </Button>

      <Card className="profile-hero-card border-border">
        <CardContent className="pt-7">
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-4 min-w-0">
              <div
                className="profile-avatar-frame h-20 w-20 rounded-2xl flex items-center justify-center text-4xl font-display font-black shrink-0"
                style={{ backgroundColor: `${profile.teamColor}26`, color: profile.teamColor }}
              >
                {profile.playerName[0]?.toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="truncate text-3xl font-display font-black tracking-wide">{profile.playerName}</h1>
                  {profile.isCaptain && (
                    <Badge variant="outline" className="gap-1 text-yellow-500 border-yellow-500/35 bg-yellow-500/10">
                      <Crown className="h-3.5 w-3.5" /> Капитан
                    </Badge>
                  )}
                </div>
                <p className="mt-1 text-sm text-muted-foreground flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: profile.teamColor }} />
                  {profile.teamName}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="profile-metric-card">
                <div className="label">K/D</div>
                <div className="value text-primary">{profile.kd}</div>
              </div>
              <div className="profile-metric-card">
                <div className="label">Убийства</div>
                <div className="value">{profile.totalKills}</div>
              </div>
              <div className="profile-metric-card">
                <div className="label">Смерти</div>
                <div className="value">{profile.totalDeaths}</div>
              </div>
              <div className="profile-metric-card">
                <div className="label">Матчи</div>
                <div className="value">{profile.matchesPlayed}</div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="border-border bg-card/50 backdrop-blur xl:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Trophy className="w-5 h-5 text-primary" />
              Достижения
            </CardTitle>
          </CardHeader>
          <CardContent>
            {profile.achievements.length === 0 ? (
              <p className="text-muted-foreground text-center py-10">Пока без достижений. Сыграйте больше матчей для прогресса.</p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {profile.achievements.map((achievement) => {
                  const info = achievementsMap[achievement] || { icon: "🏅", desc: achievement };
                  return (
                    <div
                      key={achievement}
                      className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 flex items-start gap-3"
                    >
                      <div className="text-2xl leading-none">{info.icon}</div>
                      <div>
                        <div className="font-semibold">{achievement}</div>
                        <div className="text-sm text-muted-foreground">{info.desc}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-border bg-card/50 backdrop-blur">
          <CardHeader>
            <CardTitle className="text-lg">Форма игрока</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2 rounded-xl border border-border/60 bg-background/45 p-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground flex items-center gap-1.5"><Gauge className="h-3.5 w-3.5" /> Стабильность K/D</span>
                <span className="font-bold">{profile.kd.toFixed(2)}</span>
              </div>
              <div className="h-2 rounded-full bg-border/70 overflow-hidden">
                <div className="h-full rounded-full bg-primary" style={{ width: `${kdNormalized}%` }} />
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-border/60 bg-background/45 p-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground flex items-center gap-1.5"><Target className="h-3.5 w-3.5" /> Средние киллы</span>
                <span className="font-bold">{avgKills.toFixed(1)}</span>
              </div>
              <div className="h-2 rounded-full bg-border/70 overflow-hidden">
                <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, Math.round(avgKills * 8))}%` }} />
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-border/60 bg-background/45 p-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground flex items-center gap-1.5"><Swords className="h-3.5 w-3.5" /> Kill Share</span>
                <span className="font-bold">{killShare.toFixed(0)}%</span>
              </div>
              <div className="h-2 rounded-full bg-border/70 overflow-hidden">
                <div className="h-full rounded-full bg-violet-500" style={{ width: `${Math.round(killShare)}%` }} />
              </div>
            </div>

            <div className="rounded-xl border border-border/60 bg-background/45 p-3 text-sm">
              <div className="text-muted-foreground mb-1">Средние смерти за матч</div>
              <div className="font-display font-bold text-lg">{avgDeaths.toFixed(1)}</div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
