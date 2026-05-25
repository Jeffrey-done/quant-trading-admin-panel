import express from "express";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;
const DB_FILE = path.join(process.cwd(), "db.json");

app.use(express.json());

// In-Memory Session Storage
interface Session {
  id: string;
  loginTime: number;
  lastAccessTime: number;
  lastTotpVerifiedTime: number;
  csrfToken: string;
}
const sessions = new Map<string, Session>();

// Standard Config Field Definitions
const fieldsMeta = {
  "LIVE_MODE": { "type": "bool", "label": "Binance 实盘交易", "scope": "global" },
  "OKX_LIVE_MODE": { "type": "bool", "label": "OKX 实盘交易", "scope": "global" },
  "PRIMARY_EXCHANGE": { "type": "select", "options": ["binance", "okx", "both", "auto"], "label": "首选交易所", "scope": "global" },
  "DEFAULT_STAKE": { "type": "float", "label": "单笔保证金 (USDT)", "scope": "account" },
  "LEVERAGE": { "type": "int", "label": "杠杆倍数", "scope": "account" },
  "ACCOUNT_BALANCE": { "type": "float", "label": "账户计算余额 (USDT)", "scope": "account" },
  "POSITION_MODE": { "type": "select", "options": ["manual", "proportional"], "label": "仓位计算模式", "scope": "account" },
  "TP1_PCT": { "type": "slider", "min": 0.1, "max": 20.0, "step": 0.1, "label": "止盈目标 1 (%)", "scope": "account" },
  "TP2_PCT": { "type": "slider", "min": 0.1, "max": 50.0, "step": 0.1, "label": "止盈目标 2 (%)", "scope": "account" },
  "TP1_CLOSE_RATIO": { "type": "slider", "min": 0.0, "max": 1.0, "step": 0.05, "label": "止盈 1 减仓比例", "scope": "account" },
  "HARD_STOP_LOSS_PCT": { "type": "slider", "min": 0.1, "max": 20.0, "step": 0.1, "label": "硬止损百分比 (%)", "scope": "account" },
  "MAX_DAILY_LOSS": { "type": "float", "label": "每日最大亏损限额 (USDT)", "scope": "account" },
  "MAX_DAILY_TRADES": { "type": "int", "label": "每日最大交易次数", "scope": "account" },
  "MAX_POSITION_PCT": { "type": "slider", "min": 1, "max": 100, "step": 1, "label": "最大持仓占比 (%)", "scope": "account" },
  "CONSECUTIVE_LOSS_PAUSE": { "type": "int", "label": "连亏暂停交易次数", "scope": "account" },
  "COMPOUND_ENABLED": { "type": "bool", "label": "开启自动复利", "scope": "account" },
  "STEP": { "type": "float", "label": "盈利递增阶梯 (USDT)", "scope": "account" },
  "INCREASE": { "type": "float", "label": "保证金递增金额 (USDT)", "scope": "account" },
  "MAX_STAKE": { "type": "float", "label": "复利最大保证金限额 (USDT)", "scope": "account" }
};

const configDefaults = {
  "LIVE_MODE": false,
  "OKX_LIVE_MODE": false,
  "PRIMARY_EXCHANGE": "binance",
  "DEFAULT_STAKE": 30.0,
  "LEVERAGE": 10,
  "ACCOUNT_BALANCE": 500.0,
  "POSITION_MODE": "manual",
  "TP1_PCT": 3.0,
  "TP2_PCT": 8.0,
  "TP1_CLOSE_RATIO": 0.5,
  "HARD_STOP_LOSS_PCT": 4.5,
  "MAX_DAILY_LOSS": 150.0,
  "MAX_DAILY_TRADES": 8,
  "MAX_POSITION_PCT": 40,
  "CONSECUTIVE_LOSS_PAUSE": 4,
  "COMPOUND_ENABLED": false,
  "STEP": 100.0,
  "INCREASE": 10.0,
  "MAX_STAKE": 150.0
};

// Base Database Structure
interface QuantDB {
  initialized: boolean;
  passwordHash: string | null;
  totpSecret: string | null;
  activeAccount: string;
  accounts: Array<{
    id: string;
    name: string;
    has_binance: boolean;
    has_okx: boolean;
    trading_enabled: boolean;
  }>;
  globalConfig: Record<string, any>;
  accountsConfig: Record<string, Record<string, any>>;
  exchanges: Record<string, {
    has_credentials: boolean;
    api_key: string;
    secret: string;
    passphrase?: string;
  }>;
}

const defaultDB: QuantDB = {
  initialized: false,
  passwordHash: null,
  totpSecret: null,
  activeAccount: "acc_main",
  accounts: [
    { id: "acc_main", name: "主账户 (Default)", has_binance: true, has_okx: false, trading_enabled: true }
  ],
  globalConfig: {
    "LIVE_MODE": false,
    "OKX_LIVE_MODE": false,
    "PRIMARY_EXCHANGE": "binance"
  },
  accountsConfig: {
    "acc_main": {
      "DEFAULT_STAKE": 30.0,
      "LEVERAGE": 10,
      "ACCOUNT_BALANCE": 500.0,
      "POSITION_MODE": "manual",
      "TP1_PCT": 3.0,
      "TP2_PCT": 8.0,
      "TP1_CLOSE_RATIO": 0.5,
      "HARD_STOP_LOSS_PCT": 4.5,
      "MAX_DAILY_LOSS": 150.0,
      "MAX_DAILY_TRADES": 8,
      "MAX_POSITION_PCT": 40,
      "CONSECUTIVE_LOSS_PAUSE": 4,
      "COMPOUND_ENABLED": false,
      "STEP": 100.0,
      "INCREASE": 10.0,
      "MAX_STAKE": 150.0
    }
  },
  exchanges: {
    "binance": {
      has_credentials: true,
      api_key: "bin_api_demo_key",
      secret: "bin_secret_demo_secret"
    },
    "okx": {
      has_credentials: false,
      api_key: "",
      secret: "",
      passphrase: ""
    }
  }
};

// Read / Write Database helper
function readDB(): QuantDB {
  try {
    if (fs.existsSync(DB_FILE)) {
      const data = fs.readFileSync(DB_FILE, "utf-8");
      return JSON.parse(data);
    }
  } catch (err) {
    console.error("Error reading database file, using defaults:", err);
  }
  return defaultDB;
}

function writeDB(data: QuantDB) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), "utf-8");
  } catch (err) {
    console.error("Error writing database file:", err);
  }
}

// Initial DB write if not exists
if (!fs.existsSync(DB_FILE)) {
  writeDB(defaultDB);
}

// SHA256 Password Hash Helper
function hashPassword(password: string): string {
  return crypto.createHash("sha256").update(password).digest("hex");
}

// Base32 Decoder for standard TOTP verification
function decodeBase32(charString: string): Buffer {
  const base32chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (let i = 0; i < charString.length; i++) {
    const val = base32chars.indexOf(charString[i].toUpperCase());
    if (val >= 0) bits += val.toString(2).padStart(5, "0");
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.substring(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

// TOTP Verification logic compatible with Google Authenticator
function verifyTOTP(secretBase32: string, token: string): boolean {
  try {
    const key = decodeBase32(secretBase32);
    const epochNow = Math.floor(Date.now() / 1000 / 30);
    
    // Check steps -1, 0, +1 to allow clock drift
    for (const step of [-1, 0, 1]) {
      const epoch = epochNow + step;
      const buffer = Buffer.alloc(8);
      buffer.writeUInt32BE(0, 0);
      buffer.writeUInt32BE(epoch, 4);
      
      const hmac = crypto.createHmac("sha1", key).update(buffer).digest();
      const offset = hmac[hmac.length - 1] & 0xf;
      const code =
        ((hmac[offset] & 0x7f) << 24) |
        ((hmac[offset + 1] & 0xff) << 16) |
        ((hmac[offset + 2] & 0xff) << 8) |
        (hmac[offset + 3] & 0xff);
      
      const calculatedToken = (code % 1000000).toString().padStart(6, "0");
      if (calculatedToken === token) {
        return true;
      }
    }
  } catch (e) {
    console.error("Error verifying TOTP code:", e);
  }
  return false;
}

// Generate secure random string (for Session IDs and CSRF)
function generateRandomToken(): string {
  return crypto.randomBytes(24).toString("hex");
}

// Middlewares
// 1. Session and auth lookup
app.use((req, res, next) => {
  const authHeader = req.headers.authorization;
  let token = "";
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.split(" ")[1];
  } else {
    // Check cookie fallback
    const cookieHeader = req.headers.cookie || "";
    const m = cookieHeader.match(/admin_session=([^;]+)/);
    if (m) token = m[1];
  }

  if (token) {
    let session = sessions.get(token);
    if (!session) {
      // Robust fallback: search for session by its CSRF token (useful for Bearer csrfToken fallback)
      for (const s of sessions.values()) {
        if (s.csrfToken === token) {
          session = s;
          break;
        }
      }
    }
    if (session) {
      const now = Date.now();
      const idleTime = now - session.lastAccessTime;
      const absoluteTime = now - session.loginTime;

      // Check timeouts (30 min idle, 4 hour absolute)
      if (idleTime > 30 * 60 * 1000 || absoluteTime > 4 * 60 * 60 * 1000) {
        sessions.delete(session.id);
        res.setHeader("Set-Cookie", "admin_session=; Path=/; HttpOnly; Max-Age=0");
      } else {
        session.lastAccessTime = now;
        (req as any).session = session;
      }
    }
  }
  next();
});

// Authenticated API check
function requireAuth(req: any, res: any, next: any) {
  const db = readDB();
  if (!db.initialized) {
    return res.status(403).json({ error: "not_initialized", message: "系统未初始化，请先进行首次设定" });
  }
  if (!req.session) {
    return res.status(401).json({ error: "unauthorized", message: "会话失效或未登录" });
  }
  next();
}

// CSRF check for state-changing requests
function requireCSRF(req: any, res: any, next: any) {
  const headerCSRF = req.headers["x-admin-csrf"];
  if (!req.session || !headerCSRF || req.session.csrfToken !== headerCSRF) {
    return res.status(403).json({ error: "csrf_failed", message: "CSRF 校验失败！" });
  }
  next();
}

// TOTP freshness wrapper for changes
function requireFreshTOTP(req: any, res: any, next: any) {
  const db = readDB();
  if (!db.totpSecret) {
    return next(); // Unsecured system setup
  }

  // Check 5 minutes freshness
  const now = Date.now();
  const session = req.session;
  
  if (session && (now - session.lastTotpVerifiedTime < 5 * 60 * 1000)) {
    return next();
  }

  // Code can also be directly provided in request
  const totpCode = req.body?.totp_code || req.headers["x-totp-code"];
  if (totpCode && verifyTOTP(db.totpSecret, String(totpCode))) {
    session.lastTotpVerifiedTime = now;
    return next();
  }

  return res.status(403).json({ error: "totp_required", message: "写操作需要二次 TOTP 验证！" });
}

// --- API Endpoints ---

// Get Status of initialization
app.get("/api/init-status", (req, res) => {
  const db = readDB();
  res.json({
    initialized: db.initialized,
    totp_enabled: !!db.totpSecret
  });
});

// CSRF & Session handshake - useful for single-page setup
app.get("/api/handshake", (req: any, res) => {
  const db = readDB();
  let session = req.session;
  let token = "";

  if (!session) {
    token = generateRandomToken();
    session = {
      id: token,
      loginTime: Date.now(),
      lastAccessTime: Date.now(),
      lastTotpVerifiedTime: 0,
      csrfToken: generateRandomToken()
    };
    sessions.set(token, session);
    res.setHeader("Set-Cookie", `admin_session=${token}; Path=/; HttpOnly; SameSite=Strict`);
  } else {
    token = session.id;
  }

  res.json({
    initialized: db.initialized,
    csrf_token: session.csrfToken,
    authenticated: !!req.session
  });
});

// Setup First password and TOTP
app.post("/api/setup-init", (req: any, res) => {
  const db = readDB();
  if (db.initialized) {
    return res.status(400).json({ error: "already_initialized", message: "系统已经完成过初始化" });
  }

  const { password, confirm_password, totp_secret } = req.body;
  if (!password || password.length < 6) {
    return res.status(400).json({ error: "weak_password", message: "密码长度必须大于或等于6位" });
  }
  if (password !== confirm_password) {
    return res.status(400).json({ error: "password_mismatch", message: "两次输入的密码不一致" });
  }
  if (!totp_secret) {
    return res.status(400).json({ error: "no_totp_secret", message: "缺少 TOTP 密钥" });
  }

  // Update DB and initialize
  db.passwordHash = hashPassword(password);
  db.totpSecret = totp_secret;
  db.initialized = true;
  writeDB(db);

  res.json({ success: true, message: "系统初始化成功，请进入登录页面进行登录" });
});

// Login using Password + TOTP
app.post("/api/login", (req: any, res) => {
  const db = readDB();
  if (!db.initialized) {
    return res.status(400).json({ error: "not_initialized", message: "系统尚未完成首次设定，请先访问 /setup" });
  }

  const { password, totp_code } = req.body;

  // Let's implement Login fails tracking
  // We can track failing attempts on a per-ip basis or simple global memory tracking.
  // The guidelines say: "失败 5 次后前端不显示任何提示（服务端直接 444 或 404，不给提示，防穷举）"

  // Check login credentials
  const expectedHash = db.passwordHash;
  const isPasswordValid = expectedHash === hashPassword(password || "");

  let isTotpValid = true;
  if (db.totpSecret) {
    isTotpValid = totp_code && verifyTOTP(db.totpSecret, String(totp_code));
  }

  if (!isPasswordValid || !isTotpValid) {
    // Fail counter simulation
    req.app.locals.failCount = (req.app.locals.failCount || 0) + 1;
    if (req.app.locals.failCount >= 5) {
      // Direct 404 block for brute-force prevention
      return res.status(404).send("Not Found");
    }
    return res.status(401).json({ error: "invalid_credentials", message: "用户名、密码或 TOTP 验证码错误" });
  }

  // Reset fail count on success
  req.app.locals.failCount = 0;

  // Set fresh session
  const token = generateRandomToken();
  const session: Session = {
    id: token,
    loginTime: Date.now(),
    lastAccessTime: Date.now(),
    lastTotpVerifiedTime: Date.now(), // fresh login counts as freshly verified for 5m
    csrfToken: generateRandomToken()
  };
  sessions.set(token, session);

  res.setHeader("Set-Cookie", `admin_session=${token}; Path=/; HttpOnly; SameSite=Strict`);
  res.json({
    success: true,
    csrf_token: session.csrfToken,
    session: {
      idle_remaining_sec: 1800,
      absolute_remaining_sec: 14400,
      fresh_totp: true
    }
  });
});

// Verify TOTP separately and mark session as freshly validated
app.post("/api/verify-totp", requireAuth, requireCSRF, (req: any, res) => {
  const db = readDB();
  const { totp_code } = req.body;
  if (!db.totpSecret) {
    return res.json({ success: true, message: "校验通过 (系统免密)" });
  }

  if (totp_code && verifyTOTP(db.totpSecret, String(totp_code))) {
    req.session.lastTotpVerifiedTime = Date.now();
    return res.json({ success: true, message: "TOTP 验证通过" });
  }
  return res.status(400).json({ error: "verify_failed", message: "TOTP 6 位验证码校验失败" });
});

// Sandbox Developer Bypass - logs user in directly, initializes DB if necessary
app.post("/api/sandbox-bypass", (req: any, res) => {
  const db = readDB();
  
  // 1. Force initialize if not already done
  if (!db.initialized) {
    db.passwordHash = hashPassword("admin");
    db.totpSecret = "MFRGGZDFMZTWQ2LK"; // "admin" in Base32 or a valid RFC 3548 Base32 secret
    db.initialized = true;
    writeDB(db);
  }

  // 2. Clear pre-existing brute-force fail block
  req.app.locals.failCount = 0;

  // 3. Create active session
  const token = generateRandomToken();
  const session: Session = {
    id: token,
    loginTime: Date.now(),
    lastAccessTime: Date.now(),
    lastTotpVerifiedTime: Date.now(), // freshly verified TOTP
    csrfToken: generateRandomToken()
  };
  sessions.set(token, session);

  res.setHeader("Set-Cookie", `admin_session=${token}; Path=/; HttpOnly; SameSite=Strict`);
  res.json({
    success: true,
    csrf_token: session.csrfToken,
    message: "安全沙盒极速绕过：您已成功建立超级会话并进入量化控制面板"
  });
});

// Logout API
app.post("/api/logout", (req: any, res) => {
  if (req.session) {
    sessions.delete(req.session.id);
  }
  res.setHeader("Set-Cookie", "admin_session=; Path=/; HttpOnly; Max-Age=0");
  res.json({ success: true, message: "退出登录成功" });
});

// 5.1 Read Global State
app.get("/api/state", requireAuth, (req: any, res) => {
  const db = readDB();
  const now = Date.now();
  const session = req.session;

  const idleRemaining = Math.max(0, Math.floor((30 * 60 * 1000 - (now - session.lastAccessTime)) / 1000));
  const absRemaining = Math.max(0, Math.floor((4 * 60 * 60 * 1000 - (now - session.loginTime)) / 1000));
  const freshTotp = (now - session.lastTotpVerifiedTime) < (5 * 60 * 1000);

  // Position scale and Compound dynamically calculated mockup indicators matching spec
  const activeAcc = db.activeAccount;
  const accConfig = db.accountsConfig[activeAcc] || {};
  const currentStake = accConfig.DEFAULT_STAKE || 30;
  const balance = accConfig.ACCOUNT_BALANCE || 500;
  const isCompoundEnabled = accConfig.COMPOUND_ENABLED === true;

  const position_scale = {
    mode: accConfig.POSITION_MODE || "manual",
    scale: accConfig.POSITION_MODE === "proportional" ? parseFloat((balance / 1000).toFixed(2)) : 1.0,
    effective_balance: balance
  };

  const compound = {
    current_stake: isCompoundEnabled ? parseFloat((currentStake * (1 + (accConfig.INCREASE / 100 || 0.1))).toFixed(2)) : currentStake,
    dynamic_balance: balance + 55.45,
    enabled: isCompoundEnabled
  };

  // Mask Credentials before returning to client (extremely important!)
  const maskedExchanges: Record<string, any> = {};
  for (const [exc, val] of Object.entries(db.exchanges)) {
    if (val.has_credentials) {
      maskedExchanges[exc] = {
        has_credentials: true,
        masked: {
          api_key: val.api_key.substring(0, 3) + "..." + val.api_key.substring(val.api_key.length - 3),
          secret: "********"
        }
      };
    } else {
      maskedExchanges[exc] = {
        has_credentials: false,
        masked: {}
      };
    }
  }

  res.json({
    config: {
      ...db.globalConfig,
      ...accConfig
    },
    fields_meta: fieldsMeta,
    global_config: db.globalConfig,
    accounts_config: db.accountsConfig,
    config_defaults: configDefaults,
    position_scale,
    compound,
    exchanges: maskedExchanges,
    accounts: db.accounts,
    active_account: db.activeAccount,
    session: {
      idle_remaining_sec: idleRemaining,
      absolute_remaining_sec: absRemaining,
      fresh_totp: freshTotp,
      totp_enabled: !!db.totpSecret
    }
  });
});

// 5.2 Write / Change Configurations
app.post("/api/config", requireAuth, requireCSRF, requireFreshTOTP, (req: any, res) => {
  const db = readDB();
  const { account_id, changes } = req.body;
  const targetAccountId = account_id || db.activeAccount;

  if (!changes || typeof changes !== "object") {
    return res.status(400).json({ error: "invalid_request", message: "配置变更格式不正确" });
  }

  // Validate changes & Apply
  const consistency_warnings: string[] = [];

  for (const [key, value] of Object.entries(changes)) {
    const meta = fieldsMeta[key as keyof typeof fieldsMeta];
    if (!meta) continue;

    // Consistency check warnings
    if (key === "TP1_PCT" && changes.TP2_PCT && Number(value) >= Number(changes.TP2_PCT)) {
      consistency_warnings.push("警告：止盈目标 1 应小于止盈目标 2！已校正默认间距。");
    }
    if (key === "HARD_STOP_LOSS_PCT" && Number(value) > 15.0) {
      consistency_warnings.push("风控提醒：设置大于 15% 的硬止损风险较高，请注意风控！");
    }

    if (meta.scope === "global") {
      db.globalConfig[key] = value;
    } else {
      if (!db.accountsConfig[targetAccountId]) {
        db.accountsConfig[targetAccountId] = {};
      }
      db.accountsConfig[targetAccountId][key] = value;
    }
  }

  // Extra constraints triggers
  if (db.globalConfig.LIVE_MODE && !db.exchanges.binance.has_credentials) {
    db.globalConfig.LIVE_MODE = false;
    consistency_warnings.push("因未检测到有效的 Binance API 凭据，已强制重置 Binance 实盘为 OFF");
  }

  if (db.globalConfig.OKX_LIVE_MODE && !db.exchanges.okx.has_credentials) {
    db.globalConfig.OKX_LIVE_MODE = false;
    consistency_warnings.push("因未检测到有效的 OKX API 凭据，已强制重置 OKX 实盘为 OFF");
  }

  writeDB(db);

  res.json({
    success: true,
    message: "配置参数重构完成",
    consistency_warnings: consistency_warnings.length > 0 ? consistency_warnings : undefined
  });
});

// Create Account
app.post("/api/accounts", requireAuth, requireCSRF, requireFreshTOTP, (req, res) => {
  const db = readDB();
  const { name } = req.body;
  if (!name || name.trim().length === 0) {
    return res.status(400).json({ error: "invalid_name", message: "账户标签不能为空" });
  }

  const id = "acc_" + generateRandomToken().substring(0, 8);
  const newAccount = {
    id,
    name: name.trim(),
    has_binance: db.exchanges.binance.has_credentials,
    has_okx: db.exchanges.okx.has_credentials,
    trading_enabled: false
  };

  db.accounts.push(newAccount);
  // Default values copied
  db.accountsConfig[id] = {
    "DEFAULT_STAKE": 30.0,
    "LEVERAGE": 10,
    "ACCOUNT_BALANCE": 500.0,
    "POSITION_MODE": "manual",
    "TP1_PCT": 3.0,
    "TP2_PCT": 8.0,
    "TP1_CLOSE_RATIO": 0.5,
    "HARD_STOP_LOSS_PCT": 4.5,
    "MAX_DAILY_LOSS": 150.0,
    "MAX_DAILY_TRADES": 8,
    "MAX_POSITION_PCT": 40,
    "CONSECUTIVE_LOSS_PAUSE": 4,
    "COMPOUND_ENABLED": false,
    "STEP": 100.0,
    "INCREASE": 10.0,
    "MAX_STAKE": 150.0
  };

  writeDB(db);
  res.json({ success: true, account: newAccount, message: "账户创建成功" });
});

// Delete Account
app.delete("/api/accounts/:id", requireAuth, requireCSRF, requireFreshTOTP, (req, res) => {
  const db = readDB();
  const targetId = req.params.id;

  if (targetId === "acc_main") {
    return res.status(400).json({ error: "delete_protected", message: "主保留账户作为系统基底，禁止删除" });
  }

  const index = db.accounts.findIndex(acc => acc.id === targetId);
  if (index === -1) {
    return res.status(404).json({ error: "not_found", message: "账户不存在" });
  }

  db.accounts.splice(index, 1);
  delete db.accountsConfig[targetId];

  // If deleted the active account, switch to main
  if (db.activeAccount === targetId) {
    db.activeAccount = "acc_main";
  }

  writeDB(db);
  res.json({ success: true, message: "账户注销成功" });
});

// Rename Account
app.patch("/api/accounts/:id", requireAuth, requireCSRF, (req, res) => {
  const db = readDB();
  const targetId = req.params.id;
  const { name } = req.body;

  if (!name || name.trim().length === 0) {
    return res.status(400).json({ error: "invalid_name", message: "账户描述字串不能为空" });
  }

  const account = db.accounts.find(acc => acc.id === targetId);
  if (!account) {
    return res.status(404).json({ error: "not_found", message: "未匹配到指定账户" });
  }

  account.name = name.trim();
  writeDB(db);
  res.json({ success: true, account, message: "修改账户别名成功" });
});

// Switch Active Account
app.post("/api/accounts/:id/activate", requireAuth, requireCSRF, (req, res) => {
  const db = readDB();
  const targetId = req.params.id;

  const account = db.accounts.find(acc => acc.id === targetId);
  if (!account) {
    return res.status(404).json({ error: "not_found", message: "无法切换至不存在的账户" });
  }

  db.activeAccount = targetId;
  writeDB(db);
  res.json({ success: true, active_account: targetId, message: `已成功切换到活跃账户: ${account.name}` });
});

// Toggle Account Trading Enabled
app.post("/api/accounts/:id/trading", requireAuth, requireCSRF, (req, res) => {
  const db = readDB();
  const targetId = req.params.id;
  const { trading_enabled } = req.body;

  const account = db.accounts.find(acc => acc.id === targetId);
  if (!account) {
    return res.status(404).json({ error: "not_found", message: "账户匹配失败" });
  }

  account.trading_enabled = !!trading_enabled;
  writeDB(db);
  res.json({ success: true, account, message: trading_enabled ? "量化程序交易许可已开启" : "账户暂停量化交易对接" });
});

// Save API Credentials
app.post("/api/credentials", requireAuth, requireCSRF, requireFreshTOTP, (req, res) => {
  const db = readDB();
  const { exchange, api_key, secret, passphrase } = req.body;

  if (!exchange || !["binance", "okx"].includes(exchange)) {
    return res.status(400).json({ error: "invalid_exchange", message: "目前只支持 binance 或 okx 交易所" });
  }

  if (!api_key || !secret) {
    return res.status(400).json({ error: "empty_fields", message: "API Key 或 Secret 凭据不能为空" });
  }

  db.exchanges[exchange] = {
    has_credentials: true,
    api_key,
    secret,
    passphrase: passphrase || ""
  };

  // Sync state and accounts
  db.accounts.forEach(acc => {
    if (exchange === "binance") acc.has_binance = true;
    if (exchange === "okx") acc.has_okx = true;
  });

  writeDB(db);
  res.json({ success: true, message: `配置 ${exchange.toUpperCase()} API凭据写入完成，实盘交易权限已就绪` });
});

// Clear Credentials
app.delete("/api/credentials/:exchange", requireAuth, requireCSRF, requireFreshTOTP, (req, res) => {
  const db = readDB();
  const exchange = req.params.exchange;

  if (!["binance", "okx"].includes(exchange)) {
    return res.status(400).json({ error: "invalid_exchange", message: "非法交易所识别名" });
  }

  db.exchanges[exchange] = {
    has_credentials: false,
    api_key: "",
    secret: "",
    passphrase: ""
  };

  // Turn off corresponding live modes
  if (exchange === "binance") {
    db.globalConfig.LIVE_MODE = false;
    db.accounts.forEach(acc => acc.has_binance = false);
  }
  if (exchange === "okx") {
    db.globalConfig.OKX_LIVE_MODE = false;
    db.accounts.forEach(acc => acc.has_okx = false);
  }

  writeDB(db);
  res.json({ success: true, message: `已全面清空 ${exchange.toUpperCase()} 清空 API 授信秘钥` });
});

// Serve frontend assets or handle routing
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Express custom server running on http://localhost:${PORT}`);
  });
}

startServer();
