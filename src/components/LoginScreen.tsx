import React, { useState } from "react";
import { KeyRound, ShieldAlert, Sparkles, LogIn, RefreshCw, Lock } from "lucide-react";

interface LoginScreenProps {
  onLoginSuccess: (csrfToken: string) => void;
  onGoToSetup: () => void;
  isTotpEnabled: boolean;
}

export default function LoginScreen({ onLoginSuccess, onGoToSetup, isTotpEnabled }: LoginScreenProps) {
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [localFailCount, setLocalFailCount] = useState(0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (localFailCount >= 5) {
      // Security mandate: stop showing anything or sending requests after 5 failures
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          password,
          totp_code: isTotpEnabled ? totpCode : undefined
        }),
      });

      // Handle 404 direct block
      if (response.status === 404) {
        setLocalFailCount(5);
        setLoading(false);
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        const nextFails = localFailCount + 1;
        setLocalFailCount(nextFails);
        throw new Error(data.message || "登录身份验证失败");
      }

      // Login success
      setLocalFailCount(0);
      onLoginSuccess(data.csrf_token);
    } catch (err: any) {
      setErrorMsg(err.message || "连接服务器失败");
    } finally {
      setLoading(false);
    }
  };

  // 5 Attempts locked-out UI (serves 404 / empty to match back-end lockout rule)
  if (localFailCount >= 5) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-slate-950 border border-slate-900 rounded-2xl p-8 text-center text-slate-500 shadow-2xl font-mono space-y-4 animate-pulse-soft">
          <Lock size={36} className="mx-auto text-slate-700" />
          <h2 className="text-sm font-semibold tracking-widest text-slate-600 uppercase">SYS_LINK_TERMINATED</h2>
          <p className="text-[11px] text-slate-700">404 - Not Found. File resources are unavailable due to server-side brute-force prevention.</p>
          <div className="text-[10px] text-slate-800">
            检测到连续登录失败。系统后台连接已被阻断，任何登录提示和接口回应已被彻底销毁。
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[80vh] flex items-center justify-center p-4">
      <div id="login-card" className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden transition-all duration-300 animate-fade-in">
        {/* Top Header */}
        <div className="bg-slate-950 p-6 border-b border-slate-800 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 text-emerald-400 font-sans font-bold tracking-wide">
              <Sparkles size={16} />
              <span>QUANT COREGATEWAY</span>
            </div>
            <h1 className="text-xl font-display text-white font-bold tracking-tight mt-1">
              量化控制中心管理员登录
            </h1>
          </div>
          <span className="font-mono bg-slate-850 text-slate-400 text-[10px] px-2 py-0.5 rounded uppercase font-semibold">
            Admin Portal
          </span>
        </div>

        <div className="p-6">
          {errorMsg && (
            <div id="login-error" className="mb-4 bg-red-950/40 border border-red-800/60 rounded-lg p-3 text-red-200 text-xs flex items-start gap-2 animate-fade-in">
              <ShieldAlert size={16} className="text-red-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold block">登录校验未通过:</span>
                <p className="text-red-300/90">{errorMsg}</p>
                <span className="text-[10px] text-red-400/80 block mt-1">剩余重试机会: {5 - localFailCount} 次</span>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} id="login-form" className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                超级安全口令 / SECURITY PASSWORD
              </label>
              <div className="relative">
                <KeyRound size={16} className="absolute left-3 top-3 text-slate-500" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  placeholder="请输入超级密钥..."
                  autoComplete="new-password"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg py-2.5 pl-10 pr-4 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-600 transition font-mono"
                />
              </div>
            </div>

            {isTotpEnabled && (
              <div id="login-totp-section">
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    谷歌 TOTP 6 位动态验证码
                  </label>
                  <span className="text-[10px] text-emerald-400 font-mono">2FA Active</span>
                </div>
                <input
                  type="text"
                  maxLength={6}
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                  required
                  placeholder="000000"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg py-2.5 text-center text-sm font-bold tracking-[0.3em] text-emerald-400 placeholder-slate-700 font-mono focus:outline-none focus:border-emerald-600 transition"
                />
              </div>
            )}

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white hover:shadow-lg hover:shadow-emerald-950/20 active:translate-y-px transition text-xs font-bold py-2.5 rounded-lg flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {loading ? (
                  <>
                    <RefreshCw size={12} className="animate-spin" />
                    安全通路接通中...
                  </>
                ) : (
                  <>
                    <LogIn size={14} />
                    确认登入密道后端
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Footer info & manual setup jump */}
        <div className="bg-slate-950 px-6 py-4 border-t border-slate-850 flex items-center justify-between text-[11px] text-slate-400">
          <span>未初始化此环境？</span>
          <button
            onClick={onGoToSetup}
            className="text-emerald-400 hover:text-emerald-300 font-semibold transition"
          >
            首次初始化引导 &rarr;
          </button>
        </div>
      </div>
    </div>
  );
}
