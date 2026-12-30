/**
 * Parámetros de la prueba gratis. Se leen del entorno para ajustarlos sin tocar código.
 * Los valores por defecto son un punto de partida y deben calibrarse con el costo real por crédito.
 */
export interface TrialConfig {
  /** Días de prueba, contados desde que la cuenta conecta su primer canal. */
  days: number;
  /** Días que tiene para conectar un canal antes de que la prueba venza sin haber arrancado. */
  connectWindowDays: number;
  /** Créditos que se regalan una sola vez. Es el tope real de consumo de la prueba. */
  credits: number;
  /** Usuarios permitidos durante la prueba. */
  maxAgents: number;
  /** Máximo de destinatarios por envío de campaña durante la prueba. */
  maxCampaignRecipients: number;
  /** Canales de campaña bloqueados en la prueba (los que cuestan dinero real por envío). */
  blockedChannels: string[];
}

export const DEFAULT_TRIAL_CONFIG: TrialConfig = {
  days: 7,
  connectWindowDays: 14,
  credits: 300,
  maxAgents: 1,
  maxCampaignRecipients: 10,
  blockedChannels: ['sms', 'llamada'],
};

export function readTrialConfig(config: { get<T = string>(key: string): T | undefined }): TrialConfig {
  const num = (key: string, fallback: number): number => {
    const raw = config.get<string>(key);
    if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  const blockedRaw = config.get<string>('TRIAL_BLOCKED_CHANNELS');
  return {
    days: num('TRIAL_DAYS', DEFAULT_TRIAL_CONFIG.days),
    connectWindowDays: num('TRIAL_CONNECT_WINDOW_DAYS', DEFAULT_TRIAL_CONFIG.connectWindowDays),
    credits: num('TRIAL_CREDITS', DEFAULT_TRIAL_CONFIG.credits),
    maxAgents: Math.max(1, num('TRIAL_MAX_AGENTS', DEFAULT_TRIAL_CONFIG.maxAgents)),
    maxCampaignRecipients: num('TRIAL_MAX_CAMPAIGN_RECIPIENTS', DEFAULT_TRIAL_CONFIG.maxCampaignRecipients),
    blockedChannels:
      blockedRaw === undefined || blockedRaw === null
        ? DEFAULT_TRIAL_CONFIG.blockedChannels
        : String(blockedRaw).split(',').map((c) => c.trim().toLowerCase()).filter(Boolean),
  };
}
