/**
 * Tipos de email y preferencias de cada usuario.
 *
 * users/{uid}.emailPrefs = { deaths: false, ... } guarda solo lo que el
 * usuario ha cambiado: lo que falta cuenta como activado.
 * users/{uid}.emailOptOut = true es el interruptor general ("ningún email").
 *
 * Sin imports con alias: también lo usan los scripts con `node`.
 */
export const EMAIL_KINDS = ["deaths", "reminders", "season", "monthly"] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];
export type EmailPrefs = Partial<Record<EmailKind, boolean>>;

export const EMAIL_KIND_INFO: Record<EmailKind, { label: string; description: string }> = {
  deaths: {
    label: "Fallecimientos",
    description: "Cuando se confirma la muerte de alguien que está en una lista de tus grupos.",
  },
  reminders: {
    label: "Recordatorios de cierre",
    description: "Una semana y un día antes de que cierren las listas, si la tuya está vacía o a medias.",
  },
  season: {
    label: "Nueva temporada",
    description: "Un aviso al año, cuando abren las listas, si todavía no juegas esa temporada.",
  },
  monthly: {
    label: "Resumen mensual",
    description: "Los meses en que alguien de tus grupos suma puntos, con la clasificación.",
  },
};

export function isEmailKind(k: unknown): k is EmailKind {
  return typeof k === "string" && (EMAIL_KINDS as readonly string[]).includes(k);
}

type UserLike = { email?: unknown; emailOptOut?: unknown; emailPrefs?: unknown; status?: unknown } | null | undefined;

/** ¿Hay que mandarle a este usuario un email de este tipo? */
export function wantsEmail(user: UserLike, kind: EmailKind): boolean {
  if (!user || typeof user.email !== "string" || !user.email.includes("@")) return false;
  if (user.emailOptOut === true || user.status === "banned") return false;
  const prefs = (user.emailPrefs ?? {}) as EmailPrefs;
  return prefs[kind] !== false;
}

/** Preferencias completas (para pintar los interruptores). */
export function resolvePrefs(user: UserLike): Record<EmailKind, boolean> {
  const prefs = (user?.emailPrefs ?? {}) as EmailPrefs;
  return Object.fromEntries(EMAIL_KINDS.map((k) => [k, prefs[k] !== false])) as Record<EmailKind, boolean>;
}

/** Limpia lo que llega del cliente: solo claves conocidas y booleanos. */
export function sanitizePrefs(input: unknown): EmailPrefs {
  const out: EmailPrefs = {};
  if (!input || typeof input !== "object") return out;
  for (const k of EMAIL_KINDS) {
    const v = (input as Record<string, unknown>)[k];
    if (typeof v === "boolean") out[k] = v;
  }
  return out;
}

// ---------------------------------------------------------------- push
/**
 * Avisos push (app instalada o navegador). Misma lógica que los emails:
 * users/{uid}.pushPrefs guarda solo lo cambiado y pushOptOut lo apaga todo.
 * Además hace falta tener al menos un dispositivo suscrito (pushSubs).
 * El resumen mensual no va por push: es largo y para eso está el email.
 */
export const PUSH_KINDS = ["deaths", "reminders", "season"] as const;
export type PushKind = (typeof PUSH_KINDS)[number];
export type PushPrefs = Partial<Record<PushKind, boolean>>;

export function isPushKind(k: unknown): k is PushKind {
  return typeof k === "string" && (PUSH_KINDS as readonly string[]).includes(k);
}

type PushUserLike = { pushOptOut?: unknown; pushPrefs?: unknown; status?: unknown } | null | undefined;

/** ¿Quiere avisos push de este tipo? (no mira si tiene dispositivos) */
export function wantsPush(user: PushUserLike, kind: PushKind): boolean {
  if (!user || user.pushOptOut === true || user.status === "banned") return false;
  return ((user.pushPrefs ?? {}) as PushPrefs)[kind] !== false;
}

export function resolvePushPrefs(user: PushUserLike): Record<PushKind, boolean> {
  const prefs = (user?.pushPrefs ?? {}) as PushPrefs;
  return Object.fromEntries(PUSH_KINDS.map((k) => [k, prefs[k] !== false])) as Record<PushKind, boolean>;
}

export function sanitizePushPrefs(input: unknown): PushPrefs {
  const out: PushPrefs = {};
  if (!input || typeof input !== "object") return out;
  for (const k of PUSH_KINDS) {
    const v = (input as Record<string, unknown>)[k];
    if (typeof v === "boolean") out[k] = v;
  }
  return out;
}
