import { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Shield, Users } from "lucide-react";

type UserRole = "admin" | "user";

interface AuthProps {
  onLogin: (role: UserRole, username: string) => void;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}

const ADMIN_PASSWORD = "1233";
const USER_PASSWORD = "123";

export function Auth({ onLogin, isOpen, onOpenChange }: AuthProps) {
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [error, setError] = useState("");
  const [selectedRole, setSelectedRole] = useState<UserRole>("admin");

  const handleLogin = () => {
    setError("");
    
    if (!username.trim()) {
      setError("Введите имя");
      return;
    }

    // Проверяем пароль в зависимости от выбранной роли
    if (selectedRole === "admin" && password === ADMIN_PASSWORD) {
      onLogin("admin", username);
      onOpenChange(false);
    } else if (selectedRole === "user" && password === USER_PASSWORD) {
      onLogin("user", username);
      onOpenChange(false);
    } else {
      setError("Неверный пароль для выбранной роли");
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleLogin();
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" onPointerDownOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="text-2xl font-display text-center">Вход в турнир</DialogTitle>
        </DialogHeader>
        <div className="space-y-6 py-4">
          {/* Выбор роли */}
          <div className="grid grid-cols-2 gap-4">
            <Card 
              className={`cursor-pointer transition-all duration-200 ${
                selectedRole === "admin" 
                  ? 'border-primary ring-2 ring-primary/20 bg-primary/5' 
                  : 'border-border hover:border-primary/50 hover:bg-card/80'
              }`}
              onClick={() => setSelectedRole("admin")}
            >
              <CardContent className="p-4 text-center">
                <Shield className={`w-8 h-8 mx-auto mb-2 ${
                  selectedRole === "admin" ? 'text-primary' : 'text-muted-foreground'
                }`} />
                <p className={`text-sm font-semibold ${
                  selectedRole === "admin" ? 'text-primary' : ''
                }`}>Админ</p>
                <p className="text-xs text-muted-foreground mt-1">Полный доступ</p>
              </CardContent>
            </Card>

            <Card 
              className={`cursor-pointer transition-all duration-200 ${
                selectedRole === "user" 
                  ? 'border-primary ring-2 ring-primary/20 bg-primary/5' 
                  : 'border-border hover:border-primary/50 hover:bg-card/80'
              }`}
              onClick={() => setSelectedRole("user")}
            >
              <CardContent className="p-4 text-center">
                <Users className={`w-8 h-8 mx-auto mb-2 ${
                  selectedRole === "user" ? 'text-primary' : 'text-muted-foreground'
                }`} />
                <p className={`text-sm font-semibold ${
                  selectedRole === "user" ? 'text-primary' : ''
                }`}>Игрок</p>
                <p className="text-xs text-muted-foreground mt-1">Только команды</p>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="username">Ваш ник в игре</Label>
              <Input
                id="username"
                placeholder="Введите ваш ник"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                onKeyPress={handleKeyPress}
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">
                Пароль {selectedRole === "admin" ? "(админ)" : "(игрок)"}
              </Label>
              <Input
                id="password"
                type="password"
                placeholder="Введите пароль"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyPress={handleKeyPress}
              />
            </div>
            {error && <p className="text-sm text-red-500">{error}</p>}
          </div>

          <Button onClick={handleLogin} className="w-full">
            Войти как {selectedRole === "admin" ? "Админ" : "Игрок"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function useAuth() {
  const [user, setUser] = useState<{ role: "admin" | "user"; username: string } | null>(null);
  const [isAuthOpen, setIsAuthOpen] = useState(false);

  useEffect(() => {
    const savedUser = localStorage.getItem("cs2-user");
    if (savedUser) {
      try {
        const parsedUser = JSON.parse(savedUser);
        console.log("Загружен пользователь:", parsedUser);
        setUser(parsedUser);
      } catch {
        localStorage.removeItem("cs2-user");
        setIsAuthOpen(true);
      }
    } else {
      setIsAuthOpen(true);
    }
  }, []);

  const login = (role: "admin" | "user", username: string) => {
    const userData = { role, username };
    console.log("Вход пользователя:", userData);
    setUser(userData);
    localStorage.setItem("cs2-user", JSON.stringify(userData));
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem("cs2-user");
    setIsAuthOpen(true);
  };

  return {
    user,
    isAuthOpen,
    setIsAuthOpen,
    login,
    logout,
    isAdmin: user?.role === "admin",
    isUser: user?.role === "user"
  };
}