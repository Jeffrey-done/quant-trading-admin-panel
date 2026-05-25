import React, { useState, useEffect } from "react";
import { KeyRound, ShieldAlert, Sparkles, Check, ChevronRight, RefreshCw, Smartphone } from "lucide-react";

interface SetupScreenProps {
  currentSecret: string;
  onSetupSuccess: () => void;
}

export default function SetupScreen({ currentSecret, onSetupSuccess }: SetupScreenProps) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [totpSecret, setTotpSecret] = useState("");
  const [totpCode, setTotpCode] = useState("");
  
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [loading, setLoading] = useState(false);

  // Generate a random Base32 secret on mount
  useEffect(() => {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let generated = "";
    for (let i = 0; i < 16; i++) {
      generated += chars[Math.floor(Math.random() * chars.length)];
    }
    setTotpSecret(generated);
  }, []);

  const handleNextStep1 = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    if (!password || password.length < 6) {
      setErrorMsg("密码强度过低：长度必须大于或等于 6 位！");
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg("两次输入的密码不一致，请重新检查！");
      return;
    }
    setStep(2);
  };

  const handleNextStep2 = () => {
    setErrorMsg("");
    setStep(3);
  };

  const handleVerifyAndInitialize = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    if (!totpCode || totpCode.length !== 6 || /\D/.test(totpCode)) {
      setErrorMsg("请输入 6 位完整的数字 TOTP 手机动态验证码！");
      return;
    }

    setLoading(true);
    try {
      // First, let's verify TOTP via server or submit direct setup request
      const response = await fetch("/api/setup-init", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          password,
          confirm_password: confirmPassword,
          totp_secret: totpSecret,
          totp_code: totpCode
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "初始化失败");
      }

      setSuccessMsg("🎉 初始化配置写入就绪！5秒后自动重定向至安全登录端点...");
      setTimeout(() => {
        onSetupSuccess();
      }, 4000);
    } catch (err: any) {
      setErrorMsg(err.message || "网络请求报错，请重试！");
    } finally {
      setLoading(false);
    }
  };

  // Format otpauth URL for Google Authenticator / Microsoft Authenticator scan
  const otpauthUrl = `otpauth://totp/QuantTrading:admin?secret=${totpSecret}&issuer=QuantTrading`;
  const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&color=020617&bgcolor=f8fafc&data=${encodeURIComponent(otpauthUrl)}`;

  const handleRegenSecret = () => {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let generated = "";
    for (let i = 0; i < 16; i++) {
      generated += chars[Math.floor(Math.random() * chars.length)];
    }
    setTotpSecret(generated);
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center p-4">
      <div id="setup-card" className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden transition-all duration-300 animate-fade-in">
        {/* Top Branding Panel */}
        <div className="bg-slate-950 p-6 border-b border-slate-800 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 text-emerald-400 font-sans font-bold tracking-wide">
              <Sparkles size={16} />
              <span>QUANT TRADING SYSTEM</span>
            </div>
            <h1 className="text-xl font-display text-white font-bold tracking-tight mt-1">
              首次管理员安全初始化设定
            </h1>
          </div>
          <span className="font-mono bg-emerald-950 text-emerald-400 text-[10px] px-2 py-1 rounded border border-emerald-800 uppercase font-semibold">
            Setup L1
          </span>
        </div>

        {/* Setup Progress Header */}
        <div className="bg-slate-950/60 px-6 py-3 border-b border-slate-850 flex items-center justify-between text-[11px] text-slate-400 font-mono">
          <div className="flex items-center gap-1.5">
            <span className={`w-5 h-5 rounded-full flex items-center justify-center font-bold relative ${step >= 1 ? "bg-emerald-600 text-white" : "bg-slate-800 text-slate-500"}`}>
              {step > 1 ? <Check size={10} /> : "1"}
            </span>
            <span className={step === 1 ? "text-emerald-400 font-bold" : ""}>超级账户密码</span>
          </div>
          <ChevronRight size={12} className="text-slate-750" />
          <div className="flex items-center gap-1.5">
            <span className={`w-5 h-5 rounded-full flex items-center justify-center font-bold ${step >= 2 ? "bg-emerald-600 text-white" : "bg-slate-800 text-slate-500"}`}>
              {step > 2 ? <Check size={10} /> : "2"}
            </span>
            <span className={step === 2 ? "text-emerald-400 font-bold" : ""}>绑定 TOTP 令牌</span>
          </div>
          <ChevronRight size={12} className="text-slate-750" />
          <div className="flex items-center gap-1.5">
            <span className={`w-5 h-5 rounded-full flex items-center justify-center font-bold ${step >= 3 ? "bg-emerald-600 text-white" : "bg-slate-800 text-slate-500"}`}>
              3
            </span>
            <span className={step === 3 ? "text-emerald-400 font-bold" : ""}>安全确认验证</span>
          </div>
        </div>

        <div className="p-6">
          {errorMsg && (
            <div id="setup-error" className="mb-4 bg-red-950/40 border border-red-800/60 rounded-lg p-3 text-red-200 text-xs flex items-start gap-2 animate-fade-in">
              <ShieldAlert size={16} className="text-red-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold block">初始化阻断:</span>
                <p className="text-red-300/90">{errorMsg}</p>
              </div>
            </div>
          )}

          {successMsg && (
            <div id="setup-success" className="mb-4 bg-emerald-950/40 border border-emerald-800/60 rounded-lg p-3 text-emerald-200 text-xs flex items-start gap-2 animate-fade-in">
              <Check size={16} className="text-emerald-400 shrink-0 mt-0.5 animate-bounce" />
              <div>
                <span className="font-semibold block">成功:</span>
                <p className="text-emerald-300/90">{successMsg}</p>
              </div>
            </div>
          )}

          {/* STEP 1: Sets up password */}
          {step === 1 && (
            <form onSubmit={handleNextStep1} id="setup-step1-form" className="space-y-4">
              <p className="text-xs text-slate-400 leading-relaxed">
                本程序用于配置系统的管理员密码。密码具有最高策略控制、API 密钥凭证清写权限，请务必妥善保管。
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                  密码 / ACCESS PASSWORD
                </label>
                <div className="relative">
                  <KeyRound size={16} className="absolute left-3 top-3 text-slate-500" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    placeholder="请输入管理员超级口令 (至少6位)"
                    autoComplete="new-password"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg py-2.5 pl-10 pr-4 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-600 transition font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                  确认密码 / RE-ENTER PASSWORD
                </label>
                <div className="relative">
                  <KeyRound size={16} className="absolute left-3 top-3 text-slate-500" />
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    placeholder="再次输入上述口令核对"
                    autoComplete="new-password"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg py-2.5 pl-10 pr-4 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-600 transition font-mono"
                  />
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  className="w-full bg-slate-100 hover:bg-white text-slate-950 hover:shadow-lg transition text-xs font-semibold py-2.5 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  继续绑定安全双因素认证 TOTP
                  <ChevronRight size={14} />
                </button>
              </div>
            </form>
          )}

          {/* STEP 2: Scans TOTP QR code */}
          {step === 2 && (
            <div id="setup-step2-panel" className="space-y-4">
              <p className="text-xs text-slate-400 leading-relaxed text-center">
                双因素认证 (MFA / 2FA) 提供强大的账户入侵防范保护。请在手机中打开 <strong>Google Authenticator (谷歌身份验证器)</strong> 或 <strong>Microsoft Authenticator</strong>，扫描下方二维码添加此口令。
              </p>

              <div className="flex flex-col items-center justify-center bg-slate-950 py-5 rounded-lg border border-slate-850">
                <div className="bg-white p-3.5 rounded-xl border-2 border-emerald-500 shadow-md">
                  <img
                    src={qrCodeUrl}
                    alt="Scan TOTP QR Code"
                    className="w-44 h-44 border-0 block"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="mt-4 flex items-center gap-2 px-4 py-1.5 bg-slate-900 rounded border border-slate-800 w-11/12 justify-between">
                  <div className="font-mono text-center">
                    <span className="text-[10px] text-slate-500 block uppercase font-bold text-left">手动输入密钥:</span>
                    <span id="totp-secret-txt" className="text-emerald-400 text-xs tracking-wider select-all font-semibold uppercase">{totpSecret}</span>
                  </div>
                  <button
                    onClick={handleRegenSecret}
                    className="p-1.5 hover:bg-slate-800 hover:text-white rounded text-slate-400 transition"
                    title="重新生成验证密钥"
                  >
                    <RefreshCw size={12} />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2.5 p-3 bg-amber-950/25 border border-amber-800/40 rounded-lg text-amber-200">
                <Smartphone size={16} className="text-amber-400 shrink-0" />
                <span className="text-[11px] leading-relaxed">
                  <strong>安全警示：</strong>TOTP 密钥仅在此步骤展示，一经初始化将通过底层加密技术封装并对所有人保密，后台不会返回明文。
                </span>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleNextStep2}
                  className="w-full bg-slate-100 hover:bg-white text-slate-950 hover:shadow-lg transition text-xs font-semibold py-2.5 rounded-lg flex items-center justify-center gap-1 cursor-pointer"
                >
                  已在手机中添加成功，进入验证
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: Verification */}
          {step === 3 && (
            <form onSubmit={handleVerifyAndInitialize} id="setup-step3-form" className="space-y-4">
              <p className="text-xs text-slate-400 leading-relaxed text-center">
                请输入已绑定的身份验证器自动更新的 <strong>6 位动态数字口令</strong> 进行有效性验证，以确保之后可以正常进入管理后台。
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5 text-center">
                  手机 6 位动态验证码 / SIX-DIGIT TOTP CODE
                </label>
                <div className="flex justify-center">
                  <input
                    type="text"
                    maxLength={6}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                    required
                    placeholder="000000"
                    className="w-48 bg-slate-950 border-2 border-slate-800 rounded-xl py-3 text-center text-2xl font-bold font-mono tracking-[0.5em] pl-[0.5em] text-emerald-400 placeholder-slate-750 focus:outline-none focus:border-emerald-600 transition shadow-inner"
                    autoFocus
                  />
                </div>
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="w-1/3 border border-slate-800 hover:bg-slate-850 hover:text-white transition text-xs font-semibold py-2.5 rounded-lg text-slate-400"
                >
                  回看二维码
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-2/3 bg-emerald-600 hover:bg-emerald-500 text-white hover:shadow-lg hover:shadow-emerald-950/20 active:translate-y-px transition text-xs font-bold py-2.5 rounded-lg flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {loading ? (
                    <>
                      <RefreshCw size={12} className="animate-spin" />
                      正在验证加密配置...
                    </>
                  ) : (
                    "确认验证并完成首次设定"
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
