export interface FieldMeta {
  type: "bool" | "int" | "float" | "slider" | "select";
  label: string;
  scope: "global" | "account";
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
}

export interface Account {
  id: string;
  name: string;
  has_binance: boolean;
  has_okx: boolean;
  trading_enabled: boolean;
}

export interface ExchangeCredentials {
  has_credentials: boolean;
  masked?: {
    api_key: string;
    secret: string;
  };
}

export interface SessionInfo {
  idle_remaining_sec: number;
  absolute_remaining_sec: number;
  fresh_totp: boolean;
  totp_enabled: boolean;
}

export interface AdminState {
  config: Record<string, any>;
  fields_meta: Record<string, FieldMeta>;
  global_config: Record<string, any>;
  accounts_config: Record<string, Record<string, any>>;
  config_defaults: Record<string, any>;
  position_scale: {
    mode: "manual" | "proportional";
    scale: number;
    effective_balance: number;
  };
  compound: {
    current_stake: number;
    dynamic_balance: number;
    enabled: boolean;
  };
  exchanges: Record<string, ExchangeCredentials>;
  accounts: Account[];
  active_account: string;
  session: SessionInfo;
}

export interface SetupStatus {
  initialized: boolean;
  totp_enabled: boolean;
}
