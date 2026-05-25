import React, { useState, useEffect, useRef } from "react";
import { 
  Shield, 
  UserPlus, 
  Trash2, 
  Edit2, 
  Check, 
  X, 
  Power, 
  HelpCircle, 
  DollarSign, 
  Percent, 
  Activity, 
  CheckCircle, 
  AlertTriangle, 
  LogOut, 
  RefreshCw, 
  Key, 
  Lock, 
  Sliders, 
  SlidersHorizontal,
  ChevronDown,
  Info
} from "lucide-react";
import { AdminState, Account, FieldMeta } from "../types";

interface PanelScreenProps {
  csrfToken: string;
  onLogout: () => void;
  onSessionExpired: () => void;
}

interface Toast {
  id: string;
  type: "success" | "error";
  text: string;
}

export default function PanelScreen({ csrfToken, onLogout, onSessionExpired }: PanelScreenProps) {
  const [state, setState] = useState<AdminState | null>(null);
  const [loading, setLoading] = useState(true);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);

  // 1. Account management states
  const [showCreateAccount, setShowCreateAccount] = useState(false);
  const [newAccountName, setNewAccountName] = useState("");
  const [editingAccId, setEditingAccId] = useState<string | null>(null);
  const [editingAccVal, setEditingAccVal] = useState("");

  // 2. Exchange credentials local states
  const [binanceKey, setBinanceKey] = useState("");
  const [binanceSecret, setBinanceSecret] = useState("");
  const [okxKey, setOkxKey] = useState("");
  const [okxSecret, setOkxSecret] = useState("");
  const [okxPass, setOkxPass] = useState("");

  // 3. Config fields local states
  const [localConfig, setLocalConfig] = useState<Record<string, any>>({});

  // 4. TOTP verification modal states
  const [showTotpModal, setShowTotpModal] = useState(false);
  const [totpInput, setTotpInput] = useState("");
  const [totpError, setTotpError] = useState("");
  const [totpCallback, setTotpCallback] = useState<(() => Promise<void>) | null>(null);

  const totpInputRef = useRef<HTMLInputElement>(null);

  // Poll current system status from the back-end
  const fetchState = async () => {
    try {
      const res = await fetch("/api/state", {
        headers: {
          "Authorization": `Bearer ${csrfToken}`
        }
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json();
      if (res.ok) {
        setState(data);
        setLocalConfig(data.config);
      }
    } catch (err) {
      showToast("error", "获取后台全局参数状态失败");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchState();
  }, [csrfToken]);

  // Session Tick-Down Counter
  useEffect(() => {
    if (!state) return;
    const interval = setInterval(() => {
      setState((prev) => {
        if (!prev) return prev;
        const idle = Math.max(0, prev.session.idle_remaining_sec - 1);
        const abs = Math.max(0, prev.session.absolute_remaining_sec - 1);
        
        if (idle === 0 || abs === 0) {
          clearInterval(interval);
          setTimeout(() => onSessionExpired(), 100);
        }

        return {
          ...prev,
          session: {
            ...prev.session,
            idle_remaining_sec: idle,
            absolute_remaining_sec: abs,
          },
        };
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [state?.session?.idle_remaining_sec, state?.session?.absolute_remaining_sec]);

  // Toast System helpers
  const showToast = (type: "success" | "error", text: string) => {
    const id = Date.now().toString() + Math.random();
    setToasts((prev) => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  // Helper to execute post/delete and catch TOTP popup triggers
  const executeAction = async (
    url: string, 
    method: "POST" | "DELETE" | "PATCH", 
    body: any, 
    successMsg: string,
    onSuccess?: () => void
  ) => {
    setLoading(true);
    try {
      const fetchOpts: RequestInit = {
        method,
        headers: {
          "Content-Type": "application/json",
          "X-Admin-CSRF": csrfToken,
        },
      };
      if (body) {
        fetchOpts.body = JSON.stringify(body);
      }

      const res = await fetch(url, fetchOpts);

      // Handle TOTP required popups
      if (res.status === 403) {
        const errorData = await res.json().catch(() => ({}));
        if (errorData.error === "totp_required") {
          // Open TOTP modal and record callback to retry
          setTotpInput("");
          setTotpError("");
          setShowTotpModal(true);
          setTotpCallback(() => async () => {
            await executeAction(url, method, body, successMsg, onSuccess);
          });
          setLoading(false);
          // Wait 100ms then auto-focus
          setTimeout(() => totpInputRef.current?.focus(), 150);
          return;
        }
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "后端写端对端操作失败");
      }

      // Action succeeded!
      showToast("success", successMsg);
      if (data.consistency_warnings) {
        setWarnings(data.consistency_warnings);
      } else {
        setWarnings([]);
      }

      if (onSuccess) onSuccess();
      await fetchState();
    } catch (err: any) {
      showToast("error", err.message || "请求量化接口时报错");
    } finally {
      setLoading(false);
    }
  };

  // 1. Submit Config parameters Update
  const handleSaveParameters = async (changesToSubmit?: Record<string, any>) => {
    const body = {
      account_id: state?.active_account,
      changes: changesToSubmit || localConfig
    };
    await executeAction("/api/config", "POST", body, "💾 管理员策略配置及风险限额写入成功！");
  };

  // 2. Clear Exchange Credentials
  const handleClearCredentials = async (exchange: "binance" | "okx") => {
    if (confirm(`⚠️ 确定要清空 ${exchange.toUpperCase()} API 授信秘钥吗？此操作将自动下线关联的实盘交易！`)) {
      await executeAction(`/api/credentials/${exchange}`, "DELETE", null, `🗑️ 已清除 ${exchange.toUpperCase()} API 授信，相关实盘已下线`);
    }
  };

  // 3. Save Exchange Credentials
  const handleSaveCredentials = async (exchange: "binance" | "okx") => {
    let body = {};
    if (exchange === "binance") {
      if (!binanceKey || !binanceSecret) {
        showToast("error", "请完整填写 Binance API Key & Secret");
        return;
      }
      body = { exchange, api_key: binanceKey, secret: binanceSecret };
    } else {
      if (!okxKey || !okxSecret) {
        showToast("error", "请完整选择并填入 OKX 校验秘钥信息！");
        return;
      }
      body = { exchange, api_key: okxKey, secret: okxSecret, passphrase: okxPass };
    }

    await executeAction("/api/credentials", "POST", body, `🔑 ${exchange.toUpperCase()} 授信令牌部署成功！`, () => {
      // Clear editors
      if (exchange === "binance") {
        setBinanceKey("");
        setBinanceSecret("");
      } else {
        setOkxKey("");
        setOkxSecret("");
        setOkxPass("");
      }
    });
  };

  // 4. Create Account
  const handleCreateAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAccountName.trim()) return;
    await executeAction("/api/accounts", "POST", { name: newAccountName }, `👤 账户层级 "${newAccountName}" 注册完毕`, () => {
      setNewAccountName("");
      setShowCreateAccount(false);
    });
  };

  // 5. Delete Account
  const handleDeleteAccount = async (id: string, name: string) => {
    if (id === "acc_main") {
      showToast("error", "不可对基底主账户执行注销操作！");
      return;
    }
    if (confirm(`🚫 严重警示：您正在注销账户 "${name}"。该账户的参数和配置将永久清除，确定继续吗？`)) {
      await executeAction(`/api/accounts/${id}`, "DELETE", null, `🗑️ 账户 "${name}" 的策略配置卡片已全面彻底移除销毁`);
    }
  };

  // 6. Rename Account
  const handleSaveRename = async (id: string) => {
    if (!editingAccVal.trim()) return;
    await executeAction(`/api/accounts/${id}`, "PATCH", { name: editingAccVal }, `✏️ 账户别名更新为: "${editingAccVal}"`, () => {
      setEditingAccId(null);
    });
  };

  // 7. Toggle Account Trade Status (trading_enabled)
  const handleToggleTrading = async (id: string, currentVal: boolean) => {
    await executeAction(`/api/accounts/${id}/trading`, "POST", { trading_enabled: !currentVal }, !currentVal ? "🟩 交易队列连接已接通" : "🟥 账户强制离线暂停");
  };

  // 8. Change Active Account card
  const handleActivateAccount = async (id: string) => {
    if (state?.active_account === id) return;
    await executeAction(`/api/accounts/${id}/activate`, "POST", null, "🔄 活跃配置切换成功");
  };

  // 9. TOTP automatic submission modal helper
  const handleTotpSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setTotpError("");

    if (totpInput.length !== 6) {
      setTotpError("请输入 6 位纯数字验证码");
      return;
    }

    try {
      const response = await fetch("/api/verify-totp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Admin-CSRF": csrfToken,
        },
        body: JSON.stringify({ totp_code: totpInput }),
      });

      const resData = await response.json();
      if (!response.ok) {
        throw new Error(resData.message || "TOTP 验证错误");
      }

      // Success! Close modal and carry out previous action callback
      setShowTotpModal(false);
      showToast("success", "MFA/TOTP 安全二次授信校验通过！");
      if (totpCallback) {
        const cb = totpCallback;
        setTotpCallback(null);
        await cb();
      }
    } catch (err: any) {
      setTotpError(err.message || "TOTP 安全验证失败，请核对数字序列");
    }
  };

  // Trigger auto submit if code reaches 6 digits
  useEffect(() => {
    if (totpInput.length === 6 && showTotpModal) {
      handleTotpSubmit();
    }
  }, [totpInput]);

  // Standard interactive slider & numeric change controller
  const handleConfigFieldChange = (key: string, value: any, type: string) => {
    let parsedVal = value;
    if (type === "float" || type === "slider") {
      parsedVal = parseFloat(value);
      if (isNaN(parsedVal)) parsedVal = value;
    } else if (type === "int") {
      parsedVal = parseInt(value, 10);
      if (isNaN(parsedVal)) parsedVal = value;
    } else if (type === "bool") {
      parsedVal = value === "true" || value === true;
    }
    
    const updated = {
      ...localConfig,
      [key]: parsedVal
    };
    setLocalConfig(updated);
  };

  // Formatter for session seconds (MM:SS / HH:MM:SS)
  const formatTime = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    
    if (h > 0) {
      return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
    }
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  if (!state) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center">
        <div className="text-center space-y-3 font-mono text-xs text-slate-400">
          <RefreshCw size={24} className="animate-spin text-emerald-400 mx-auto" />
          <p>正在读取核心量化配置架构与授信状态数据...</p>
        </div>
      </div>
    );
  }

  // Detect proportional rules
  const isProportional = localConfig.POSITION_MODE === "proportional";
  const activeAccountObj = state.accounts.find(a => a.id === state.active_account);

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6 animate-fade-in text-xs">
      
      {/* 1. TOP HEADER & STATUS BAR */}
      <header className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-950 border border-emerald-800 flex items-center justify-center shrink-0">
            <Shield className="text-emerald-400" size={20} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-display text-white font-bold tracking-tight">量化控制管理员底座</h1>
              <span className="bg-slate-800 text-slate-400 text-[9px] px-1.5 py-0.5 rounded uppercase font-mono">SPA V1.4</span>
            </div>
            <p className="text-[10px] text-slate-500 mt-0.5">
              量化控制、杠杆与 API 实盘账户权限控制节点 &bull; 活跃账户: <span className="text-emerald-400 font-semibold">{activeAccountObj?.name || state.active_account}</span>
            </p>
          </div>
        </div>

        {/* Counts & Session */}
        <div className="flex items-center gap-4 bg-slate-950/80 px-4 py-2.5 rounded-lg border border-slate-850 font-mono text-[11px] w-full md:w-auto justify-around">
          <div className="text-center border-r border-slate-800 pr-4 shrink-0">
            <span className="text-slate-500 text-[9px] block uppercase font-bold">空闲会话倒计时</span>
            <span className={`font-semibold ${state.session.idle_remaining_sec < 300 ? "text-amber-400 animate-pulse font-bold" : "text-slate-300"}`}>
              {formatTime(state.session.idle_remaining_sec)}
            </span>
          </div>
          
          <div className="text-center border-r border-slate-800 pr-4 shrink-0">
            <span className="text-slate-500 text-[9px] block uppercase font-bold">绝对会话期限</span>
            <span className="text-slate-300 font-semibold">{formatTime(state.session.absolute_remaining_sec)}</span>
          </div>

          <div className="text-center shadow-sm shrink-0">
            <button
              onClick={onLogout}
              className="hover:text-red-400 text-slate-400 transition flex items-center gap-1.5 bg-slate-900 hover:bg-red-950/20 px-2 py-1 rounded border border-slate-800 cursor-pointer"
            >
              <LogOut size={11} />
              退出后台
            </button>
          </div>
        </div>
      </header>

      {/* 1.5 CONSISTENCY WARNING OVERLAYS */}
      {warnings.length > 0 && (
        <div id="consistency-alert" className="bg-amber-950/40 border border-amber-850 rounded-xl p-4 flex items-start gap-3 text-amber-200 animate-fade-in">
          <AlertTriangle size={18} className="text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h4 className="font-semibold text-xs">检测到后台配置规则一致性告警：</h4>
            <ul className="list-disc pl-4 space-y-1 text-[11px] text-amber-300/90">
              {warnings.map((warn, i) => (
                <li key={i}>{warn}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* TWO PANEL SPLIT */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* LEFT COLUMN: MULTI-ACCOUNT MANAGEMENT & DANGEROUS SWITCHES */}
        <div className="lg:col-span-4 space-y-6">
          
          {/* A. MULTI-ACCOUNT WORKSPACE */}
          <section className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3 shadow-lg">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-1.5 text-slate-300 font-semibold">
                <SlidersHorizontal size={14} className="text-emerald-400" />
                <span>实盘量化账户分区</span>
              </div>
              <button 
                onClick={() => setShowCreateAccount(!showCreateAccount)}
                className="text-[10px] bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold px-2 py-1 rounded border border-slate-750 flex items-center gap-1 cursor-pointer transition"
              >
                <UserPlus size={10} />
                创建账户
              </button>
            </div>

            {/* Prompt for account creation */}
            {showCreateAccount && (
              <form onSubmit={handleCreateAccountSubmit} className="bg-slate-950 p-3 rounded-lg border border-slate-850 space-y-2 animate-fade-in">
                <span className="text-[9px] text-slate-500 uppercase font-bold block">新建账户别名</span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={newAccountName}
                    onChange={(e) => setNewAccountName(e.target.value)}
                    placeholder="例如：主账户2号 / 趋势策略号"
                    className="flex-1 bg-slate-900 border border-slate-800 rounded px-2 py-1.5 text-[11px] text-white outline-none focus:border-emerald-600 font-medium"
                  />
                  <button type="submit" className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3 py-1 rounded text-[10px] cursor-pointer">
                    保存
                  </button>
                  <button type="button" onClick={() => setShowCreateAccount(false)} className="bg-slate-850 hover:bg-slate-800 text-slate-400 px-2 py-1 rounded text-[10px]">
                    取消
                  </button>
                </div>
              </form>
            )}

            {/* Account List Grid */}
            <div className="space-y-2">
              {state.accounts.map((acc) => {
                const isActive = state.active_account === acc.id;
                return (
                  <div 
                    key={acc.id}
                    onClick={() => handleActivateAccount(acc.id)}
                    className={`p-3 rounded-lg border transition-all duration-200 cursor-pointer text-xs relative ${
                      isActive 
                        ? "bg-slate-950 border-emerald-500 shadow-inner ring-1 ring-emerald-500/20" 
                        : "bg-slate-950/40 border-slate-850 hover:bg-slate-950/60 hover:border-slate-800"
                    }`}
                  >
                    {/* Active Glow tag */}
                    {isActive && (
                      <span className="absolute top-0 right-12 translate-y-[-50%] bg-emerald-500 text-slate-950 text-[8px] font-extrabold px-1.5 py-0.2 rounded uppercase tracking-wider">
                        Active 活跃
                      </span>
                    )}

                    <div className="flex items-start justify-between">
                      {/* Name editor or static view */}
                      <div className="space-y-1 max-w-[70%]">
                        {editingAccId === acc.id ? (
                          <div className="flex items-center gap-1.5" onClick={e => e.stopPropagation()}>
                            <input
                              type="text"
                              value={editingAccVal}
                              onChange={(e) => setEditingAccVal(e.target.value)}
                              className="bg-slate-900 border border-slate-700 text-white font-medium px-2 py-0.5 rounded outline-none text-[11px]"
                              autoFocus
                            />
                            <button onClick={() => handleSaveRename(acc.id)} className="p-1 bg-emerald-950 hover:bg-emerald-900 text-emerald-400 rounded border border-emerald-800">
                              <Check size={10} />
                            </button>
                            <button onClick={() => setEditingAccId(null)} className="p-1 bg-slate-800 hover:bg-slate-700 text-slate-400 rounded">
                              <X size={10} />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-200 text-xs truncate max-w-[130px] block font-display">
                              {acc.name}
                            </span>
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingAccId(acc.id);
                                setEditingAccVal(acc.name);
                              }}
                              className="text-slate-500 hover:text-white p-0.5 rounded"
                              title="重命名账户"
                            >
                              <Edit2 size={10} />
                            </button>
                          </div>
                        )}

                        {/* Badges exchange API validation */}
                        <div className="flex gap-1.5">
                          <span className={`text-[9px] px-1.5 py-0.2 rounded font-mono ${acc.has_binance ? "bg-emerald-950/60 text-emerald-400 border border-emerald-900/30" : "bg-slate-900 text-slate-600"}`}>
                            Binance API
                          </span>
                          <span className={`text-[9px] px-1.5 py-0.2 rounded font-mono ${acc.has_okx ? "bg-emerald-950/60 text-emerald-400 border border-emerald-900/30" : "bg-slate-900 text-slate-600"}`}>
                            OKX API
                          </span>
                        </div>
                      </div>

                      {/* Trade slider/switch & delete guards */}
                      <div className="flex flex-col items-end gap-2" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center gap-2">
                          <span className={`text-[9px] font-mono font-bold ${acc.trading_enabled ? "text-emerald-400" : "text-slate-500"}`}>
                            {acc.trading_enabled ? "量化就绪" : "暂停挂接"}
                          </span>
                          <label className="relative inline-flex items-center cursor-pointer">
                            <input
                              type="checkbox"
                              checked={acc.trading_enabled}
                              onChange={() => handleToggleTrading(acc.id, acc.trading_enabled)}
                              className="sr-only ios-toggle"
                            />
                            <div className="w-8 h-4 bg-slate-800 border border-slate-700 rounded-full transition ios-toggle-bg"></div>
                            <div className="absolute left-0.5 top-0.5 w-3 h-3 bg-slate-500 rounded-full transition-transform duration-200 ios-toggle-dot"></div>
                          </label>
                        </div>

                        {acc.id !== "acc_main" && (
                          <button
                            onClick={() => handleDeleteAccount(acc.id, acc.name)}
                            className="text-slate-600 hover:text-red-400 p-1 bg-slate-900/50 hover:bg-red-950/10 rounded transition border border-slate-850 hover:border-red-900/30"
                            title="注销本账户"
                          >
                            <Trash2 size={10} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* B. DANGEROUS LIVE CONTROLS (醒目红绿开关) */}
          <section className="bg-slate-900 border border-red-950/60 rounded-xl p-4 space-y-4 shadow-lg ring-1 ring-red-950/20">
            <div className="flex items-center gap-1.5 text-red-400 font-bold uppercase tracking-wider border-b border-slate-800 pb-2">
              <AlertTriangle size={15} />
              <span>危险控制区 · 实盘通道开关</span>
            </div>

            <div className="space-y-4">
              
              {/* BINANCE LIVE MODE */}
              <div className="bg-slate-950 p-3 rounded-lg border border-slate-850 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-white font-bold block font-display">Binance 实盘通道</span>
                    <span className="text-[10px] text-slate-500">直接对接币安交易接口真金实弹下单</span>
                  </div>
                  {/* Status Indicator pulse */}
                  <span className={`w-2.5 h-2.5 rounded-full ${localConfig.LIVE_MODE ? "bg-green-500 animate-pulse" : "bg-red-500"}`}></span>
                </div>

                <button
                  onClick={() => {
                    const nextVal = !localConfig.LIVE_MODE;
                    if (nextVal && !state.exchanges.binance.has_credentials) {
                      showToast("error", "未检测到 Binance API 授信，禁止开启实盘运行！");
                      return;
                    }
                    if (confirm(`⚠️ 二次安全警告：你正在${nextVal ? "【开启】" : "【关闭】"} Binance 实盘通道！此操作关系您账户中的真金实弹，确认更改吗？`)) {
                      handleSaveParameters({ ...localConfig, LIVE_MODE: nextVal });
                    }
                  }}
                  className={`w-full py-2.5 rounded-lg text-xs font-bold tracking-widest transition duration-200 cursor-pointer shadow flex items-center justify-center gap-2 ${
                    localConfig.LIVE_MODE 
                      ? "bg-emerald-600 hover:bg-emerald-500 text-white hover:shadow-emerald-950/20" 
                      : "bg-red-600 hover:bg-red-500 text-white hover:shadow-red-950/20"
                  }`}
                >
                  <Power size={13} />
                  {localConfig.LIVE_MODE ? "【BINANCE 实盘：已打通 / ON】" : "【BINANCE 模拟：测试中 / OFF】"}
                </button>
              </div>

              {/* OKX LIVE MODE */}
              <div className="bg-slate-950 p-3 rounded-lg border border-slate-850 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-white font-bold block font-display">OKX 实盘通道</span>
                    <span className="text-[10px] text-slate-500">对接 OKX 量化高频接口部署真仓单</span>
                  </div>
                  <span className={`w-2.5 h-2.5 rounded-full ${localConfig.OKX_LIVE_MODE ? "bg-green-500 animate-pulse" : "bg-red-500"}`}></span>
                </div>

                <button
                  onClick={() => {
                    const nextVal = !localConfig.OKX_LIVE_MODE;
                    if (nextVal && !state.exchanges.okx.has_credentials) {
                      showToast("error", "未检索到对 OKX 的 API 凭据授权，开启失败！");
                      return;
                    }
                    if (confirm(`⚠️ 二次安全验证：您确认要${nextVal ? "【建立及释放】OKX 真仓实盘交易" : "【撤销及关闭】OKX 实盘通路结构"}吗？`)) {
                      handleSaveParameters({ ...localConfig, OKX_LIVE_MODE: nextVal });
                    }
                  }}
                  className={`w-full py-2.5 rounded-lg text-xs font-bold tracking-widest transition duration-200 cursor-pointer shadow flex items-center justify-center gap-2 ${
                    localConfig.OKX_LIVE_MODE 
                      ? "bg-emerald-600 hover:bg-emerald-500 text-white hover:shadow-emerald-950/20" 
                      : "bg-red-600 hover:bg-red-500 text-white hover:shadow-red-950/20"
                  }`}
                >
                  <Power size={13} />
                  {localConfig.OKX_LIVE_MODE ? "【OKX 实盘：已激活 / ON】" : "【OKX 模拟：不运行 / OFF】"}
                </button>
              </div>

              {/* PRIMARY EXCHANGE SELECT */}
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                  首选下单物理路由通道 (PRIMARY_EXCHANGE)
                </label>
                <div className="relative">
                  <select
                    value={localConfig.PRIMARY_EXCHANGE || "binance"}
                    onChange={(e) => handleConfigFieldChange("PRIMARY_EXCHANGE", e.target.value, "select")}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg py-2.5 px-3 text-xs text-emerald-400 font-semibold focus:outline-none focus:border-red-600 transition font-mono cursor-pointer appearance-none"
                  >
                    <option value="binance">Binance (币安专线单主执)</option>
                    <option value="okx">OKX (OKX高频队列主执)</option>
                    <option value="both">Both (双交易所并发多空锁仓)</option>
                    <option value="auto">Auto (双引擎负载动态均衡路由)</option>
                  </select>
                  <ChevronDown size={14} className="absolute right-3 top-3 text-slate-500 pointer-events-none" />
                </div>
              </div>

            </div>
          </section>

        </div>

        {/* RIGHT COLUMN: API CREDENTIALS & QUANT MODEL STRATEGY PARAMETERS */}
        <div className="lg:col-span-8 space-y-6">
          
          {/* C. API CREDENTIALS MANAGEMENT */}
          <section className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-4 shadow-lg">
            <div className="flex items-center gap-1.5 text-slate-300 font-semibold border-b border-slate-800 pb-2">
              <Key size={14} className="text-emerald-400" />
              <span>API 授信凭证及通行密匙配置 (密码掩码加密)</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              
              {/* Binance API Credentials Box */}
              <div className="bg-slate-950 rounded-xl p-4.5 border border-slate-900 space-y-3 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-100 block font-display">Binance API 凭证部署</span>
                    <span className={`text-[9px] px-1.5 py-0.2 rounded font-semibold ${state.exchanges.binance.has_credentials ? "bg-emerald-950/65 text-emerald-400" : "bg-red-950/40 text-red-400"}`}>
                      {state.exchanges.binance.has_credentials ? "● API 秘钥保存正常" : "● 无可用 API 授信"}
                    </span>
                  </div>

                  {state.exchanges.binance.has_credentials && (
                    <div className="bg-slate-900/50 p-2 rounded border border-slate-800 mt-2 font-mono text-[10px] text-slate-400 space-y-1">
                      <div className="flex justify-between">
                        <span>凭据 API Key 掩码:</span>
                        <span className="text-emerald-400 font-bold">{state.exchanges.binance.masked?.api_key}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Secret 授信掩码:</span>
                        <span className="text-slate-500">{state.exchanges.binance.masked?.secret}</span>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2 mt-3">
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={binanceKey}
                      onChange={(e) => setBinanceKey(e.target.value)}
                      placeholder="更新 / 登记 Binance API Key..."
                      className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-2 text-[11px] text-white focus:outline-none focus:border-emerald-600 transition font-mono"
                    />
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={binanceSecret}
                      onChange={(e) => setBinanceSecret(e.target.value)}
                      placeholder="更新 / 登记 Binance Secret API..."
                      className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-2 text-[11px] text-white focus:outline-none focus:border-emerald-600 transition font-mono"
                    />
                  </div>
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    onClick={() => handleSaveCredentials("binance")}
                    className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white hover:shadow text-[10px] font-bold py-1.8 rounded cursor-pointer transition"
                  >
                    💾 保存并授权
                  </button>
                  {state.exchanges.binance.has_credentials && (
                    <button
                      onClick={() => handleClearCredentials("binance")}
                      className="px-2.5 py-1.5 text-slate-400 hover:text-red-400 bg-slate-900 hover:bg-red-950/20 border border-slate-800 hover:border-red-950 rounded cursor-pointer transition"
                      title="清除秘钥"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>

              {/* OKX API Credentials Box */}
              <div className="bg-slate-950 rounded-xl p-4.5 border border-slate-900 space-y-3 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-100 block font-display">OKX API 凭据部署</span>
                    <span className={`text-[9px] px-1.5 py-0.2 rounded font-semibold ${state.exchanges.okx.has_credentials ? "bg-emerald-950/65 text-emerald-400" : "bg-red-950/40 text-red-400"}`}>
                      {state.exchanges.okx.has_credentials ? "● API 秘钥保存正常" : "● 无可用 API 授信"}
                    </span>
                  </div>

                  {state.exchanges.okx.has_credentials && (
                    <div className="bg-slate-900/50 p-2 rounded border border-slate-800 mt-2 font-mono text-[10px] text-slate-400 space-y-1">
                      <div className="flex justify-between">
                        <span>凭据 API Key 掩码:</span>
                        <span className="text-emerald-400 font-bold">{state.exchanges.okx.masked?.api_key}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Secret 授信掩码:</span>
                        <span className="text-slate-500">{state.exchanges.okx.masked?.secret}</span>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2 mt-3">
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={okxKey}
                      onChange={(e) => setOkxKey(e.target.value)}
                      placeholder="更新 / 登记 OKX API Key..."
                      className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-2 text-[11px] text-white focus:outline-none focus:border-emerald-600 transition font-mono"
                    />
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={okxSecret}
                      onChange={(e) => setOkxSecret(e.target.value)}
                      placeholder="更新 / 登记 OKX Api Secret..."
                      className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-2 text-[11px] text-white focus:outline-none focus:border-emerald-600 transition font-mono"
                    />
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={okxPass}
                      onChange={(e) => setOkxPass(e.target.value)}
                      placeholder="更新 / 登记 OKX Passphrase 口令..."
                      className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-2 text-[11px] text-white focus:outline-none focus:border-emerald-600 transition font-mono"
                    />
                  </div>
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    onClick={() => handleSaveCredentials("okx")}
                    className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white hover:shadow text-[10px] font-bold py-1.8 rounded cursor-pointer transition"
                  >
                    💾 保存并授权
                  </button>
                  {state.exchanges.okx.has_credentials && (
                    <button
                      onClick={() => handleClearCredentials("okx")}
                      className="px-2.5 py-1.5 text-slate-400 hover:text-red-400 bg-slate-900 hover:bg-red-950/20 border border-slate-800 hover:border-red-950 rounded cursor-pointer transition"
                      title="清除秘钥"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>

            </div>
          </section>

          {/* D. STRATEGY ADJUSTMENTS: GLOBAL & ACTIVE ACCOUNT CONFIGS */}
          <section className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-6 shadow-lg">
            
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-1.5 text-slate-300 font-semibold">
                <Sliders size={14} className="text-emerald-400" />
                <span>策略量化机制与风控阀值重构</span>
              </div>
              <div className="text-[10px] text-slate-400 font-mono bg-slate-950 px-2 py-0.5 rounded border border-slate-850">
                当前账户配置集: <strong className="text-emerald-400">{activeAccountObj?.name}</strong>
              </div>
            </div>

            <div className="space-y-6">

              {/* D1. TP/SL 割肉止盈机制 */}
              <div className="bg-slate-950 rounded-xl p-4 border border-slate-900 space-y-4">
                <span className="text-slate-200 font-semibold block uppercase font-display border-b border-slate-900 pb-1 flex items-center gap-1.5">
                  <Activity size={12} className="text-emerald-400 animate-pulse" />
                  TP/SL 阶段化收益覆盖与止损锁仓
                </span>

                <div className="space-y-4">
                  {/* Slider Row - TP1_PCT */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                    <div className="md:col-span-4 font-medium text-slate-300">
                      <span>止盈第一段目标 (TP1_PCT):</span>
                    </div>
                    <div className="md:col-span-6 flex items-center gap-4">
                      <input
                        type="range"
                        min={0.1}
                        max={20.0}
                        step={0.1}
                        value={localConfig.TP1_PCT || 3.0}
                        onChange={(e) => handleConfigFieldChange("TP1_PCT", e.target.value, "slider")}
                        className="flex-1 accent-emerald-500 h-1 rounded bg-slate-800 focus:outline-none"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <div className="flex items-center bg-slate-900 border border-slate-800 px-2 py-1 rounded">
                        <input
                          type="number"
                          step={0.1}
                          min={0.1}
                          value={localConfig.TP1_PCT || 3.0}
                          onChange={(e) => handleConfigFieldChange("TP1_PCT", e.target.value, "float")}
                          className="w-full bg-transparent text-right outline-none text-[11px] font-semibold text-emerald-400 font-mono"
                        />
                        <span className="text-slate-600 pl-1">%</span>
                      </div>
                    </div>
                  </div>

                  {/* Slider Row - TP2_PCT */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                    <div className="md:col-span-4 font-medium text-slate-300">
                      <span>止盈第二段目标 (TP2_PCT):</span>
                    </div>
                    <div className="md:col-span-6 flex items-center gap-4">
                      <input
                        type="range"
                        min={0.1}
                        max={50.0}
                        step={0.1}
                        value={localConfig.TP2_PCT || 8.0}
                        onChange={(e) => handleConfigFieldChange("TP2_PCT", e.target.value, "slider")}
                        className="flex-1 accent-emerald-500 h-1 bg-slate-800 rounded focus:outline-none"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <div className="flex items-center bg-slate-900 border border-slate-800 px-2 py-1 rounded">
                        <input
                          type="number"
                          step={0.1}
                          min={0.1}
                          value={localConfig.TP2_PCT || 8.0}
                          onChange={(e) => handleConfigFieldChange("TP2_PCT", e.target.value, "float")}
                          className="w-full bg-transparent text-right outline-none text-[11px] font-semibold text-emerald-400 font-mono"
                        />
                        <span className="text-slate-600 pl-1">%</span>
                      </div>
                    </div>
                  </div>

                  {/* Slider Row - TP1_CLOSE_RATIO */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                    <div className="md:col-span-4 font-medium text-slate-300">
                      <span>一段止盈减仓出仓率 (TP1_CLOSE_RATIO):</span>
                    </div>
                    <div className="md:col-span-6 flex items-center gap-4">
                      <input
                        type="range"
                        min={0.0}
                        max={1.0}
                        step={0.05}
                        value={localConfig.TP1_CLOSE_RATIO === undefined ? 0.5 : localConfig.TP1_CLOSE_RATIO}
                        onChange={(e) => handleConfigFieldChange("TP1_CLOSE_RATIO", e.target.value, "slider")}
                        className="flex-1 accent-emerald-500 h-1 bg-slate-800 rounded focus:outline-none"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <div className="flex items-center bg-slate-900 border border-slate-800 px-2 py-1 rounded">
                        <input
                          type="number"
                          step={0.05}
                          min={0}
                          max={1}
                          value={localConfig.TP1_CLOSE_RATIO === undefined ? 0.5 : localConfig.TP1_CLOSE_RATIO}
                          onChange={(e) => handleConfigFieldChange("TP1_CLOSE_RATIO", e.target.value, "float")}
                          className="w-full bg-transparent text-right outline-none text-[11px] font-semibold text-emerald-400 font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Slider Row - HARD_STOP_LOSS_PCT */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                    <div className="md:col-span-4 font-medium text-slate-300">
                      <span>强平割肉硬损强切 (HARD_STOP_LOSS_PCT):</span>
                    </div>
                    <div className="md:col-span-6 flex items-center gap-4">
                      <input
                        type="range"
                        min={0.1}
                        max={20.0}
                        step={0.1}
                        value={localConfig.HARD_STOP_LOSS_PCT || 4.5}
                        onChange={(e) => handleConfigFieldChange("HARD_STOP_LOSS_PCT", e.target.value, "slider")}
                        className="flex-1 accent-emerald-500 h-1 bg-slate-800 rounded focus:outline-none"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <div className="flex items-center bg-slate-900 border border-slate-800 px-2 py-1 rounded">
                        <input
                          type="number"
                          step={0.1}
                          min={0.1}
                          value={localConfig.HARD_STOP_LOSS_PCT || 4.5}
                          onChange={(e) => handleConfigFieldChange("HARD_STOP_LOSS_PCT", e.target.value, "float")}
                          className="w-full bg-transparent text-right outline-none text-[11px] font-semibold text-emerald-400 font-mono"
                        />
                        <span className="text-slate-600 pl-1">%</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* D2. RISK CONTROL 风控防火墙阀值 */}
              <div className="bg-slate-950 rounded-xl p-4 border border-slate-900 space-y-4">
                <span className="text-slate-200 font-semibold block uppercase font-display border-b border-slate-900 pb-1 flex items-center gap-1.5">
                  <Shield size={12} className="text-emerald-400" />
                  风控防火墙机制与限频阀值
                </span>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* MAX_DAILY_LOSS */}
                  <div className="space-y-1">
                    <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                      单均单日亏损熔断极限 (MAX_DAILY_LOSS)
                    </label>
                    <div className="flex items-center bg-slate-900 border border-slate-800 px-2.5 py-1.5 rounded-lg">
                      <input
                        type="number"
                        value={localConfig.MAX_DAILY_LOSS || 150}
                        onChange={(e) => handleConfigFieldChange("MAX_DAILY_LOSS", e.target.value, "float")}
                        className="w-full bg-transparent outline-none font-semibold text-emerald-400 font-mono text-xs"
                      />
                      <span className="text-slate-500 pl-1 font-mono">USDT</span>
                    </div>
                  </div>

                  {/* MAX_DAILY_TRADES */}
                  <div className="space-y-1">
                    <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                      单日最大开单撮合频率 (MAX_DAILY_TRADES)
                    </label>
                    <div className="flex items-center bg-slate-900 border border-slate-800 px-2.5 py-1.5 rounded-lg animate-fade-in">
                      <input
                        type="number"
                        value={localConfig.MAX_DAILY_TRADES || 8}
                        onChange={(e) => handleConfigFieldChange("MAX_DAILY_TRADES", e.target.value, "int")}
                        className="w-full bg-transparent outline-none font-semibold text-emerald-400 font-mono text-xs"
                      />
                      <span className="text-slate-500 pl-1 font-mono">次</span>
                    </div>
                  </div>

                  {/* MAX_POSITION_PCT */}
                  <div className="space-y-1">
                    <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                      单币多空整体持仓占比限额 (MAX_POSITION_PCT)
                    </label>
                    <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 px-2 py-1 rounded-lg">
                      <input
                        type="range"
                        min={1}
                        max={100}
                        value={localConfig.MAX_POSITION_PCT || 40}
                        onChange={(e) => handleConfigFieldChange("MAX_POSITION_PCT", e.target.value, "slider")}
                        className="flex-1 accent-emerald-500"
                      />
                      <span className="w-10 text-right font-semibold text-emerald-400 font-mono">{localConfig.MAX_POSITION_PCT || 40}%</span>
                    </div>
                  </div>

                  {/* CONSECUTIVE_LOSS_PAUSE */}
                  <div className="space-y-1">
                    <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                      连损策略强制闭锁阀值 (CONSECUTIVE_LOSS_PAUSE)
                    </label>
                    <div className="flex items-center bg-slate-900 border border-slate-800 px-2.5 py-1.5 rounded-lg">
                      <input
                        type="number"
                        value={localConfig.CONSECUTIVE_LOSS_PAUSE || 4}
                        onChange={(e) => handleConfigFieldChange("CONSECUTIVE_LOSS_PAUSE", e.target.value, "int")}
                        className="w-full bg-transparent outline-none font-semibold text-emerald-400 font-mono text-xs"
                      />
                      <span className="text-slate-500 pl-1 font-mono">连亏停止</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* D3. POSITION MODES & SIZES 仓位与资产标尺 */}
              <div className="bg-slate-950 rounded-xl p-4 border border-slate-900 space-y-4">
                
                <span className="text-slate-200 font-semibold block uppercase font-display border-b border-slate-900 pb-1 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <DollarSign size={12} className="text-emerald-400" />
                    量化底池出资标尺与倍率机制
                  </span>
                </span>

                <div className="p-3 bg-indigo-950/20 border border-indigo-900/30 rounded-lg text-[11px] text-indigo-300 leading-relaxed flex items-start gap-2">
                  <Info size={14} className="text-indigo-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold block">仓位规则同步说明:</span>
                    当选用 <strong>proportional (比例分成模式)</strong> 时，物理下单金额 (DEFAULT_STAKE) 会转换为自动计算。计算逻辑：每 1000 USDT底池余额出资 30 USDT 保证金比例，金额调整置为只读，由系统自动安全分配。
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  
                  {/* POSITION_MODE */}
                  <div className="space-y-1">
                    <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                      实开仓位计算模型选项 (POSITION_MODE)
                    </label>
                    <div className="relative">
                      <select
                        value={localConfig.POSITION_MODE || "manual"}
                        onChange={(e) => handleConfigFieldChange("POSITION_MODE", e.target.value, "select")}
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg py-2 px-3 text-xs text-emerald-400 font-semibold focus:outline-none focus:border-emerald-600 transition font-mono cursor-pointer"
                      >
                        <option value="manual">Manual (定值定量手动控制)</option>
                        <option value="proportional">Proportional (底池余额比例计算)</option>
                      </select>
                    </div>
                  </div>

                  {/* DEFAULT_STAKE */}
                  <div className="space-y-1">
                    <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider flex justify-between">
                      <span>单次保证金规模 (DEFAULT_STAKE)</span>
                      {isProportional && <span className="text-[9px] text-indigo-400 animate-pulse font-mono font-bold">[AUTO-ONLY]</span>}
                    </label>
                    <div className={`flex items-center px-2.5 py-1.5 rounded-lg border ${isProportional ? "bg-slate-950/80 border-slate-850" : "bg-slate-900 border-slate-800"}`}>
                      <input
                        type="number"
                        disabled={isProportional}
                        value={isProportional ? parseFloat(((localConfig.ACCOUNT_BALANCE || 500) * 0.03).toFixed(2)) : (localConfig.DEFAULT_STAKE || 30.0)}
                        onChange={(e) => handleConfigFieldChange("DEFAULT_STAKE", e.target.value, "float")}
                        className={`w-full bg-transparent outline-none font-semibold font-mono text-xs ${isProportional ? "text-slate-650 cursor-not-allowed font-medium" : "text-emerald-400"}`}
                      />
                      <span className="text-slate-500 pl-1 font-mono">USDT</span>
                    </div>
                  </div>

                  {/* LEVERAGE */}
                  <div className="space-y-1">
                    <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                      永续杠杆倍率比例 (LEVERAGE)
                    </label>
                    <div className="flex items-center bg-slate-900 border border-slate-800 px-2.5 py-1.5 rounded-lg">
                      <input
                        type="number"
                        value={localConfig.LEVERAGE || 10}
                        onChange={(e) => handleConfigFieldChange("LEVERAGE", e.target.value, "int")}
                        className="w-full bg-transparent outline-none font-semibold text-emerald-400 font-mono text-xs"
                      />
                      <span className="text-slate-500 pl-1 font-mono">倍</span>
                    </div>
                  </div>

                  {/* ACCOUNT_BALANCE */}
                  <div className="space-y-1">
                    <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                      物理可用划转保证金底池 (ACCOUNT_BALANCE)
                    </label>
                    <div className="flex items-center bg-slate-900 border border-slate-800 px-2.5 py-1.5 rounded-lg">
                      <input
                        type="number"
                        value={localConfig.ACCOUNT_BALANCE || 500.0}
                        onChange={(e) => handleConfigFieldChange("ACCOUNT_BALANCE", e.target.value, "float")}
                        className="w-full bg-transparent outline-none font-semibold text-emerald-400 font-mono text-xs"
                      />
                      <span className="text-slate-500 pl-1 font-mono">USDT</span>
                    </div>
                  </div>

                </div>

                {/* DYNAMIC SCALE DISPLAY */}
                <div className="bg-slate-900 p-2.5 rounded border border-slate-850 flex items-center justify-between text-[11px] font-mono select-none">
                  <span className="text-slate-400">📊 当前底池安全分配系数 (Position Scale Mode):</span>
                  <span className="text-emerald-400 font-bold bg-slate-950 px-2 py-0.5 rounded border border-slate-800">
                    {state.position_scale.mode === "proportional" ? `Proportional Scale (x${state.position_scale.scale})` : "Manual Flat Scale (x1.00)"}
                  </span>
                </div>
              </div>

              {/* D4. AUTOMATIC COMPOUND 智能滚仓复利模式 */}
              <div className="bg-slate-950 rounded-xl p-4 border border-slate-900 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-900 pb-1">
                  <span className="text-slate-200 font-semibold block uppercase font-display flex items-center gap-1.5">
                    <Percent size={12} className="text-emerald-400" />
                    智能高频盈余滚进自动复利 (COMPOUND)
                  </span>

                  <div className="flex items-center gap-1.5">
                    <span className={`text-[9px] font-mono font-bold ${localConfig.COMPOUND_ENABLED ? "text-emerald-400 font-bold" : "text-slate-500"}`}>
                      {localConfig.COMPOUND_ENABLED ? "复利运作中" : "定值挂单"}
                    </span>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!!localConfig.COMPOUND_ENABLED}
                        onChange={(e) => handleConfigFieldChange("COMPOUND_ENABLED", e.target.checked, "bool")}
                        className="sr-only ios-toggle"
                      />
                      <div className="w-8 h-4 bg-slate-800 border border-slate-700 rounded-full transition ios-toggle-bg"></div>
                      <div className="absolute left-0.5 top-0.5 w-3 h-3 bg-slate-500 rounded-full transition-transform duration-200 ios-toggle-dot"></div>
                    </label>
                  </div>
                </div>

                {localConfig.COMPOUND_ENABLED && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 animate-fade-in">
                    {/* STEP */}
                    <div className="space-y-1">
                      <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                        盈利递增步长 (STEP)
                      </label>
                      <div className="flex items-center bg-slate-900 border border-slate-800 px-2.5 py-1 rounded-lg">
                        <input
                          type="number"
                          value={localConfig.STEP || 100.0}
                          onChange={(e) => handleConfigFieldChange("STEP", e.target.value, "float")}
                          className="w-full bg-transparent outline-none font-semibold text-emerald-400 font-mono text-xs"
                        />
                        <span className="text-slate-600 font-mono">U</span>
                      </div>
                    </div>

                    {/* INCREASE */}
                    <div className="space-y-1">
                      <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                        单均加仓增加值 (INCREASE)
                      </label>
                      <div className="flex items-center bg-slate-900 border border-slate-800 px-2.5 py-1 rounded-lg">
                        <input
                          type="number"
                          value={localConfig.INCREASE || 10.0}
                          onChange={(e) => handleConfigFieldChange("INCREASE", e.target.value, "float")}
                          className="w-full bg-transparent outline-none font-semibold text-emerald-400 font-mono text-xs"
                        />
                        <span className="text-slate-600 font-mono">U</span>
                      </div>
                    </div>

                    {/* MAX_STAKE */}
                    <div className="space-y-1">
                      <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                        复利单笔出仓最高上限 (MAX_STAKE)
                      </label>
                      <div className="flex items-center bg-slate-900 border border-slate-800 px-2.5 py-1 rounded-lg">
                        <input
                          type="number"
                          value={localConfig.MAX_STAKE || 150.0}
                          onChange={(e) => handleConfigFieldChange("MAX_STAKE", e.target.value, "float")}
                          className="w-full bg-transparent outline-none font-semibold text-emerald-400 font-mono text-xs"
                        />
                        <span className="text-slate-600 font-mono">U</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Compound Indicator stats */}
                <div className="bg-slate-900 p-2.5 rounded border border-slate-850 flex items-center justify-between text-[11px] font-mono select-none">
                  <span className="text-slate-400">🎯 模拟计算复利执行后下一单出资额 (Target Compound Stake):</span>
                  <span className="text-emerald-400 font-bold">
                    {localConfig.COMPOUND_ENABLED ? `${state.compound.current_stake} USDT` : "定值状态不复利"}
                  </span>
                </div>
              </div>

            </div>

            {/* SECTION SUBMIT SAVE PARAMETERS BUTTON */}
            <div className="flex items-center justify-end bg-slate-950 px-4 py-3 rounded-xl border border-slate-900">
              <button
                onClick={() => handleSaveParameters()}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-6 py-2.5 rounded-lg text-xs hover:shadow-lg transition flex items-center gap-2 cursor-pointer"
              >
                💾 提交并立即同步应用当前策略与风控
              </button>
            </div>
          </section>

        </div>

      </div>

      {/* 2. AUTOMATIC TOTP SECURE MODAL POPUP */}
      {showTotpModal && (
        <div id="totp-popup" className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden p-6 space-y-4 animate-fade-in">
            <div className="flex items-center gap-2 text-amber-400 font-bold">
              <Lock size={18} />
              <h3 className="font-display">系统安全二次双因素 TOTP 确认</h3>
            </div>
            
            <p className="text-[11px] text-slate-400 leading-relaxed">
              因执行高安全量化变更（如 API凭 credentials 更迭、实盘开闭、参数阀值设置等），请提供谷歌身份验证器输出的 <strong>6 位动态验证码</strong> 授信才可下放同步指令：
            </p>

            {totpError && (
              <div id="totp-popup-error" className="bg-red-950/40 border border-red-800/60 rounded-lg p-2 text-red-300 text-[11px] font-mono text-center">
                {totpError}
              </div>
            )}

            <form onSubmit={handleTotpSubmit} className="space-y-4">
              <input
                type="text"
                ref={totpInputRef}
                maxLength={6}
                value={totpInput}
                onChange={(e) => setTotpInput(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                className="w-full bg-slate-950 border border-slate-800 rounded-lg py-3 text-center text-xl font-bold font-mono tracking-[0.4em] pl-[0.4em] text-emerald-400 focus:outline-none focus:border-emerald-600 transition"
              />

              <div className="flex gap-2 pt-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setShowTotpModal(false);
                    setTotpCallback(null);
                  }}
                  className="w-1/3 border border-slate-800 hover:bg-slate-800 rounded text-slate-400 py-2 font-medium"
                >
                  取消更改
                </button>
                <button
                  type="submit"
                  className="w-2/3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded py-2 shadow cursor-pointer transition"
                >
                  验证并提交
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FLOAT ALERTS TOASTS OVERLAY */}
      <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm pointer-events-none">
        {toasts.map((toast) => (
          <div 
            key={toast.id}
            className={`p-3.5 rounded-lg border shadow-xl flex items-start gap-2.5 text-xs animate-fade-in pointer-events-auto ${
              toast.type === "success" 
                ? "bg-slate-900 border-emerald-800 text-emerald-200" 
                : "bg-slate-900 border-red-800 text-red-200"
            }`}
          >
            {toast.type === "success" ? (
              <CheckCircle size={16} className="text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle size={16} className="text-red-400 shrink-0" />
            )}
            <p className="font-semibold leading-relaxed">{toast.text}</p>
          </div>
        ))}
      </div>

    </div>
  );
}
