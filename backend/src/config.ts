/**
 * Environment configuration. Everything is validated once at boot so a misconfigured deployment fails
 * immediately instead of on the first request.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const backendDir = path.resolve(here, '..');

export type DbDriver = 'supabase' | 'file';

export interface Config {
  port: number;
  nodeEnv: string;
  appOrigins: string[];
  publicSiteUrl: string;
  trustProxy: boolean;
  dbDriver: DbDriver;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  dataFile: string;
  cookieName: string;
  cookieSameSite: 'lax' | 'strict' | 'none';
  cookieSecure: boolean;
  sessionDays: number;
  smtpUrl: string;
  mailFrom: string;
  googleClientId: string;
  geminiApiKey: string;
  geminiModel: string;
  rate: {
    actionsPerMinute: number;
    actionsAnonPer10Minutes: number;
    statusPer10Minutes: number;
    statusEmailPer10Minutes: number;
  };
}

const text = (value: string | undefined, fallback = '') => (value ?? '').trim() || fallback;
const boolean = (value: string | undefined, fallback: boolean) => {
  const v = (value ?? '').trim().toLowerCase();
  if (!v) return fallback;
  return v === '1' || v === 'true' || v === 'yes' || v === 'on';
};
const integer = (value: string | undefined, fallback: number) => {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

function loadConfig(): Config {
  const nodeEnv = text(process.env.NODE_ENV, 'development');
  const supabaseUrl = text(process.env.SUPABASE_URL);
  const supabaseServiceRoleKey = text(process.env.SUPABASE_SERVICE_ROLE_KEY);

  const requestedDriver = text(process.env.DB_DRIVER).toLowerCase();
  const dbDriver: DbDriver = requestedDriver === 'supabase' || requestedDriver === 'file'
    ? (requestedDriver as DbDriver)
    : (supabaseUrl && supabaseServiceRoleKey ? 'supabase' : 'file');

  if (dbDriver === 'supabase' && (!supabaseUrl || !supabaseServiceRoleKey)) {
    throw new Error(
      'DB_DRIVER=supabase requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. ' +
        'Copy .env.example to .env and fill both in (or set DB_DRIVER=file for local development).',
    );
  }
  if (nodeEnv === 'production' && dbDriver !== 'supabase') {
    throw new Error('Production requires DB_DRIVER=supabase with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for persistent event data.');
  }

  const configuredMailFrom = text(process.env.MAIL_FROM);

  // SMTP_URL wins over Gmail; Google shows App Passwords in four groups, so strip spaces.
  const gmailUser = text(process.env.GMAIL_USER);
  const gmailAppPassword = text(process.env.GMAIL_APP_PASSWORD).replace(/\s+/g, '');
  const smtpUrl = text(process.env.SMTP_URL) || (gmailUser && gmailAppPassword
    ? `smtps://${encodeURIComponent(gmailUser)}:${encodeURIComponent(gmailAppPassword)}@smtp.gmail.com:465`
    : '');
  const mailFrom = configuredMailFrom || (gmailUser ? `Eventopia <${gmailUser}>` : 'Eventopia <no-reply@eventopia.test>');

  const publicSiteUrl = text(process.env.PUBLIC_SITE_URL, 'http://localhost:5173').replace(/\/+$/, '');
  const sameSiteRaw = text(process.env.COOKIE_SAME_SITE, 'lax').toLowerCase();
  const cookieSameSite = sameSiteRaw === 'none' || sameSiteRaw === 'strict' ? sameSiteRaw : 'lax';

  const secureRaw = text(process.env.COOKIE_SECURE, 'auto').toLowerCase();
  const cookieSecure = secureRaw === 'auto'
    ? publicSiteUrl.startsWith('https://') || nodeEnv === 'production'
    : boolean(process.env.COOKIE_SECURE, false);

  if (cookieSameSite === 'none' && !cookieSecure) {
    throw new Error('COOKIE_SAME_SITE=none requires Secure cookies. Set COOKIE_SECURE=true (HTTPS only).');
  }

  return {
    port: integer(process.env.PORT, 8787),
    nodeEnv,
    appOrigins: text(process.env.APP_ORIGIN, 'http://localhost:5173')
      .split(',')
      .map((origin) => origin.trim().replace(/\/+$/, ''))
      .filter(Boolean),
    publicSiteUrl,
    trustProxy: boolean(process.env.TRUST_PROXY, false),
    dbDriver,
    supabaseUrl,
    supabaseServiceRoleKey,
    dataFile: path.resolve(backendDir, text(process.env.DATA_FILE, '.data/dev.json')),
    cookieName: text(process.env.COOKIE_NAME, 'eventopia_session'),
    cookieSameSite,
    cookieSecure,
    sessionDays: integer(process.env.SESSION_DAYS, 30),
    smtpUrl,
    mailFrom,
    googleClientId: text(process.env.GOOGLE_CLIENT_ID),
    geminiApiKey: text(process.env.GEMINI_API_KEY),
    geminiModel: text(process.env.GEMINI_MODEL, 'gemini-3.5-flash-lite'),
    // Abuse limits. They are generous for a shared demo/venue network; tune without a redeploy of the code.
    rate: {
      actionsPerMinute: integer(process.env.RATE_ACTIONS_PER_MINUTE, 300),
      actionsAnonPer10Minutes: integer(process.env.RATE_ACTIONS_ANON_PER_10_MINUTES, 60),
      statusPer10Minutes: integer(process.env.RATE_STATUS_PER_10_MINUTES, 20),
      statusEmailPer10Minutes: integer(process.env.RATE_STATUS_EMAIL_PER_10_MINUTES, 6),
    },
  };
}

export const config: Config = loadConfig();
