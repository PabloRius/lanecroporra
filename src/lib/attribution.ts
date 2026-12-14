/**
 * De dónde llega la gente a la app (cliente).
 *
 * Al abrir la app se anota el origen de la visita en sessionStorage (solo dura
 * la pestaña): parámetros utm_* de nuestros emails, enlace de invitación,
 * buscador, red social... Se manda al servidor una vez por sesión como visita
 * anónima y, al iniciar sesión, como alta o entrada de ese usuario.
 * No se usan cookies ni identificadores propios.
 */
export type Entry = {
  source: string;
  medium: string;
  campaign: string | null;
  referrer: string | null;
  landing: string;
};

const ENTRY_KEY = "necroporra:entry";
const VISIT_KEY = "necroporra:visitSent";
const TRACKED_KEY = "necroporra:trackedUid";

const SEARCH = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|qwant|yandex|startpage|brave)\./;
const SOCIAL: Array<[RegExp, string]> = [
  [/whatsapp|wa\.me/, "whatsapp"],
  [/(^|\.)t\.co$|twitter|(^|\.)x\.com$/, "x"],
  [/instagram/, "instagram"],
  [/facebook|fb\.com/, "facebook"],
  [/tiktok/, "tiktok"],
  [/linkedin|lnkd\.in/, "linkedin"],
  [/reddit/, "reddit"],
  [/telegram|t\.me/, "telegram"],
];

const clean = (s: string | null | undefined, max = 60) =>
  s ? s.toLowerCase().replace(/[^a-z0-9._-]/g, "-").slice(0, max) || null : null;

/** Tipo de página de entrada, sin datos (el token de invitación no se guarda). */
export function landingKind(path: string): string {
  if (path === "/") return "home";
  const first = path.split("/")[1] ?? "";
  return ["invite", "blog", "como-jugar", "dashboard", "profile", "u", "legal", "baja"].includes(first) ? first : "other";
}

export function classifyEntry(url: URL, referrer: string): Entry {
  const p = url.searchParams;
  const landing = landingKind(url.pathname);
  let refHost: string | null = null;
  try {
    refHost = referrer ? new URL(referrer).hostname.replace(/^www\./, "") : null;
  } catch {
    refHost = null;
  }
  if (refHost && refHost === url.hostname.replace(/^www\./, "")) refHost = null;

  const utm = clean(p.get("utm_source"));
  if (utm) {
    return { source: utm, medium: clean(p.get("utm_medium")) ?? "unknown", campaign: clean(p.get("utm_campaign")), referrer: refHost, landing };
  }
  if (landing === "invite") return { source: "invite", medium: "link", campaign: null, referrer: refHost, landing };
  if (refHost) {
    if (SEARCH.test(refHost)) return { source: refHost.split(".").slice(-2)[0], medium: "organic", campaign: null, referrer: refHost, landing };
    const social = SOCIAL.find(([re]) => re.test(refHost!));
    if (social) return { source: social[1], medium: "social", campaign: null, referrer: refHost, landing };
    return { source: clean(refHost)!, medium: "referral", campaign: null, referrer: refHost, landing };
  }
  return { source: "direct", medium: "none", campaign: null, referrer: null, landing };
}

function store(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/** Guarda el origen de esta sesión (solo la primera página cuenta). */
export function captureEntry(): Entry | null {
  const s = store();
  if (!s) return null;
  const saved = s.getItem(ENTRY_KEY);
  if (saved) {
    try {
      return JSON.parse(saved) as Entry;
    } catch {
      /* se rehace */
    }
  }
  const entry = classifyEntry(new URL(window.location.href), document.referrer);
  s.setItem(ENTRY_KEY, JSON.stringify(entry));
  return entry;
}

async function post(body: unknown, token?: string) {
  await fetch("/api/track", {
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
}

/** Visita anónima: una por sesión. */
export function trackVisit() {
  const s = store();
  const entry = captureEntry();
  if (!s || !entry || s.getItem(VISIT_KEY)) return;
  s.setItem(VISIT_KEY, "1");
  post({ kind: "visit", entry }).catch(() => s.removeItem(VISIT_KEY));
}

/** Alta o vuelta de un usuario con sesión: una por sesión y usuario. */
export function trackLogin(uid: string, getToken: () => Promise<string>, isNew: boolean) {
  const s = store();
  const entry = captureEntry();
  if (!s || !entry || s.getItem(TRACKED_KEY) === uid) return;
  s.setItem(TRACKED_KEY, uid);
  getToken()
    .then((token) => post({ kind: isNew ? "signup" : "login", entry }, token))
    .catch(() => s.removeItem(TRACKED_KEY));
}
