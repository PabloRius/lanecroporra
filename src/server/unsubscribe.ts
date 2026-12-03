import { createHmac, timingSafeEqual } from "node:crypto";

// Firma del enlace de baja: así nadie puede dar de baja a otro cambiando el id
function secret() {
  const s = process.env.UNSUBSCRIBE_SECRET || process.env.CRON_SECRET;
  if (!s) throw new Error("Falta UNSUBSCRIBE_SECRET (o CRON_SECRET)");
  return s;
}

export function unsubscribeToken(uid: string): string {
  return createHmac("sha256", secret()).update(`baja:${uid}`).digest("base64url").slice(0, 32);
}

export function validUnsubscribeToken(uid: string, token: string): boolean {
  if (!uid || !token) return false;
  const expected = Buffer.from(unsubscribeToken(uid));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function unsubscribeUrl(baseUrl: string, uid: string) {
  return `${baseUrl}/baja?u=${encodeURIComponent(uid)}&t=${unsubscribeToken(uid)}`;
}

/** Endpoint para el botón "cancelar suscripción" del cliente de correo (RFC 8058). */
export function oneClickUrl(baseUrl: string, uid: string) {
  return `${baseUrl}/api/unsubscribe?u=${encodeURIComponent(uid)}&t=${unsubscribeToken(uid)}`;
}
