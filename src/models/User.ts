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
}

/** Documento público profiles/{uid} */
export interface ProfileDoc {
  displayName: string;
  photoURL?: string | null;
}

export interface UserStats {
  totalPoints: number;
  victories: number;
  games: { active: number; finished: number };
}

export function isGlobalAdmin(user?: Pick<UserDoc, "role"> | null): boolean {
  return user?.role === "admin" || user?.role === "creator";
}
