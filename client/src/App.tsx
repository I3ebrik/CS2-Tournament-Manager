import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import Home from "@/pages/Home";
import { Auth, useAuth } from "./components/Auth";
import { Button } from "@/components/ui/button";
import { LogOut } from "lucide-react";

function Router({ isAdmin, isUser }: { isAdmin: boolean; isUser: boolean }) {
  return (
    <Switch>
      <Route path="/">
        <Home isAdmin={isAdmin} isUser={isUser} />
      </Route>
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  const { user, isAuthOpen, setIsAuthOpen, login, logout, isAdmin, isUser } = useAuth();

  console.log("App рендер:", { user, isAdmin, isUser });

  if (!user) {
    return (
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Auth 
            isOpen={isAuthOpen} 
            onOpenChange={setIsAuthOpen} 
            onLogin={login}
          />
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <div className="min-h-screen bg-background">
          <div className="fixed top-4 right-4 z-50 flex items-center gap-3">
            <div className="bg-card/80 backdrop-blur px-3 py-1.5 rounded-full border border-border text-sm shadow-lg">
              <span className="text-muted-foreground">Вы вошли как </span>
              <span className="font-bold" style={{ color: isAdmin ? "#ea580c" : "#3b82f6" }}>
                {user.username}
              </span>
              <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                {isAdmin ? "Админ" : "Игрок"}
              </span>
            </div>
            <Button 
              variant="outline" 
              size="sm" 
              onClick={logout}
              className="gap-2 shadow-lg bg-background/80 backdrop-blur"
            >
              <LogOut className="w-4 h-4" /> Выйти
            </Button>
          </div>
          
          <Router isAdmin={isAdmin} isUser={isUser} />
        </div>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;