import React, { useState, useEffect } from "react";
import RouterHelper from "./components/RouterHelper";
import SetupScreen from "./components/SetupScreen";
import LoginScreen from "./components/LoginScreen";
import PanelScreen from "./components/PanelScreen";
import { SetupStatus } from "./types";
import { RefreshCw, LayoutDashboard } from "lucide-react";

export default function App() {
  const [isInitialized, setIsInitialized] = useState<boolean | null>(null);
  const [isTotpEnabled, setIsTotpEnabled] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [csrfToken, setCsrfToken] = useState("");

  const [secret, setSecret] = useState("admin");
  const [page, setPage] = useState<"setup" | "login" | "panel">("login");
  const [loading, setLoading] = useState(true);

  // 1. Initial State Handshake
  const runHandshake = async () => {
    try {
      const res = await fetch("/api/handshake");
      const data = await res.json();
      
      setIsInitialized(data.initialized);
      setCsrfToken(data.csrf_token);
      
      // Setup default routing based on initialization state & url path
      const pathname = window.location.pathname;
      const segments = pathname.split("/").filter(Boolean);
      
      const pathSecret = segments[0] || "admin";
      let pathPage = (segments[1] as "setup" | "login" | "panel") || null;
      
      setSecret(pathSecret);

      if (!data.initialized) {
        // If not initialized, force route to setup
        setPage("setup");
      } else {
        setIsTotpEnabled(true);
        if (data.authenticated) {
          setIsAuthenticated(true);
          setPage(pathPage || "panel");
        } else {
          setIsAuthenticated(false);
          setPage(pathPage === "setup" ? "setup" : "login");
        }
      }
    } catch (err) {
      console.error("Handshake fail:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runHandshake();
  }, []);

  // Sync state pages with browser forward/back buttons
  useEffect(() => {
    const handlePopState = () => {
      const segments = window.location.pathname.split("/").filter(Boolean);
      if (segments.length >= 2) {
        setSecret(segments[0]);
        const matchedPage = segments[1] as "setup" | "login" | "panel";
        if (["setup", "login", "panel"].includes(matchedPage)) {
          setPage(matchedPage);
        }
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const handleSetupComplete = () => {
    setIsInitialized(true);
    setIsTotpEnabled(true);
    setPage("login");
  };

  const handleLoginComplete = (token: string) => {
    setCsrfToken(token);
    setIsAuthenticated(true);
    setPage("panel");
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/logout", { method: "POST" });
    } catch (e) {
      console.error(e);
    }
    setIsAuthenticated(false);
    setPage("login");
  };

  const handleSessionExpired = () => {
    setIsAuthenticated(false);
    setPage("login");
    alert("会话已失效（30分钟无操作或4小时绝对过期），请重新登录您的超级口令！");
  };

  if (loading || isInitialized === null) {
    return (
      <div className="min-h-screen bg-[#0b0f19] flex items-center justify-center">
        <div className="text-center space-y-4 font-mono text-slate-400">
          <RefreshCw size={28} className="animate-spin text-emerald-400 mx-auto" />
          <p className="text-xs">量化极轨安全防火底座初始化中...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex flex-col justify-start relative">
      
      {/* Dynamic Sandbox Utility Router Navigation Panel */}
      <RouterHelper
        currentSecret={secret}
        setSecret={setSecret}
        currentPage={page}
        setPage={setPage}
        isInitialized={isInitialized}
      />

      {/* Main Sandbox Window Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 flex flex-col justify-center">
        {page === "setup" && (
          <SetupScreen
            currentSecret={secret}
            onSetupSuccess={handleSetupComplete}
          />
        )}

        {page === "login" && (
          <LoginScreen
            isTotpEnabled={isTotpEnabled}
            onLoginSuccess={handleLoginComplete}
            onGoToSetup={() => setPage("setup")}
          />
        )}

        {page === "panel" && (
          isAuthenticated ? (
            <PanelScreen
              csrfToken={csrfToken}
              onLogout={handleLogout}
              onSessionExpired={handleSessionExpired}
            />
          ) : (
            <div className="min-h-[70vh] flex items-center justify-center">
              <div className="max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-4 shadow-2xl">
                <LayoutDashboard size={40} className="mx-auto text-slate-600 animate-pulse-soft" />
                <h2 className="text-sm font-bold text-slate-200">阻断：无该安全面授通道会话</h2>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  目前尚未在此量化密文路径下建立授权连接，无法直接读取底层面板，请提前核对口令并登入通道。
                </p>
                <button
                  onClick={() => setPage("login")}
                  className="bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold px-4 py-2 rounded text-xs transition uppercase cursor-pointer"
                >
                  去登录
                </button>
               </div>
            </div>
          )
        )}
      </main>

      {/* Subtle security layout disclaimer */}
      <footer className="py-4 text-center text-[10px] text-slate-605 font-mono select-none">
        QUANT EXTRASECURE SYSTEM GATEWAY &bull; SECURE WORKSPACE &bull; LOCAL TIME UTC: 2026
      </footer>

    </div>
  );
}
