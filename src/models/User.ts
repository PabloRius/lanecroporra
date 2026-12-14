export interface UserDoc {
  uid: string;
  email: string;
  photoURL?: string;
  displayName: string;
  createdAt: Date;
  groups: Array<string>;
  role?: "user" | "admin" | "creator";
  status: "active" | "inactive" | "banned";
  tier?: "free" | "pro";
  victories?: number;
  createdGroupsCount?: number;
  lastDeletedGroupId?: string;
  /** Interruptor general: no quiere ningún email */
  emailOptOut?: boolean;
  /** Tipos de email desactivados (lo que falta cuenta como activado). Ver lib/email-prefs */
  emailPrefs?: Partial<Record<"deaths" | "reminders" | "season" | "monthly", boolean>>;
  pushOptOut?: boolean;
  /** Avisos de moderación pendientes (por grupo; los escribe el servidor) */
  moderationNotices?: Record<string, { groupName: string; reason: string; deadline: { toDate(): Date } | Date; warnedAt?: unknown }>;
  /** Bloqueado para crear grupos (moderación) */
  groupBan?: { reason: string; groupName: string | null; at: unknown };
  pushPrefs?: Partial<Record<"deaths" | "reminders" | "season", boolean>>;
  /** Origen de su alta (lo escribe el servidor) */
  signupSource?: { source: string; medium: string; campaign: string | null; landing: string };
  /** Temporada para la que ya se le mandó el aviso de "nueva temporada" */
  seasonInviteSent?: number;
  /** Avisos de famosos quitados de tus listas (los escribe el servidor) */
  listNotices?: Array<{
    groupId: string;
    groupName: string;
    season: number;
    reason: "size" | "rules" | "close";
    names: string[];
  }>;
}

/** Documento público profiles/{uid} */
export interface ProfileDoc {
  displayName: string;
  photoURL?: string | null;
  /** Lo calcula el servidor a diario (perfil público) */
  career?: {
    totalPoints: number;
    wins: number;
    seasonsPlayed: number;
    achievements: Array<{ id: string; count: number; season: number }>;
    seasons: Array<{ groupName: string; season: number; points: number; rank: number; players: number; won: boolean; live: boolean }>;
    hits: Array<{ name: string; season: number; groupName: string; diedAt?: string | null }>;
    updatedAt: Date;
  };
}

export function isGlobalAdmin(user?: Pick<UserDoc, "role"> | null): boolean {
  return user?.role === "admin" || user?.role === "creator";
}
