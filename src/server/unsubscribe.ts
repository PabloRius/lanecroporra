import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// Firma del enlace de baja: así nadie puede dar de baja a otro cambiando el id.
// Si no hay un secreto propio, se deriva de la clave privada de la cuenta de
// servicio (siempre está en el servidor y nunca sale de él).
function secret() {
  const s = process.env.UNSUBSCRIBE_SECRET || process.env.CRON_SECRET;
  if (s) return s;
  const sa = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (sa) {
    try {
      const key = JSON.parse(sa).private_key as string;
      if (key) return createHash("sha256").update(`necroporra-baja:${key}`).digest("hex");
    } catch {
      /* JSON mal pegado: lo dirá adminDb() con un mensaje más claro */
    }
  }
  throw new Error("Falta UNSUBSCRIBE_SECRET (o CRON_SECRET) en las variables de entorno.");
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

const kindParam = (kind?: string) => (kind ? `&k=${encodeURIComponent(kind)}` : "");

/** Página de baja. Con `kind`, propone dejar solo ese tipo de email. */
export function unsubscribeUrl(baseUrl: string, uid: string, kind?: string) {
  return `${baseUrl}/baja?u=${encodeURIComponent(uid)}&t=${unsubscribeToken(uid)}${kindParam(kind)}`;
}

/** Endpoint para el botón "cancelar suscripción" del cliente de correo (RFC 8058). */
export function oneClickUrl(baseUrl: string, uid: string, kind?: string) {
  return `${baseUrl}/api/unsubscribe?u=${encodeURIComponent(uid)}&t=${unsubscribeToken(uid)}${kindParam(kind)}`;
}

/** Cabeceras de baja en un clic para un email de tipo `kind`. */
export function unsubscribeHeaders(baseUrl: string, uid: string, kind?: string): Record<string, string> {
  return {
    "List-Unsubscribe": `<${oneClickUrl(baseUrl, uid, kind)}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

/** Enlace a la app marcado con su origen, para saber qué emails (o avisos push) traen gente. */
export function trackedUrl(baseUrl: string, path: string, campaign: string, channel: "email" | "push" = "email") {
  const sep = path.includes("?") ? "&" : "?";
  return `${baseUrl}${path}${sep}utm_source=${channel}&utm_medium=${channel}&utm_campaign=${encodeURIComponent(campaign)}`;
}

/** "No avisar de esto": baja de un tipo de aviso push desde la notificación. */
export function pushMuteUrl(baseUrl: string, uid: string, kind: string) {
  return `${oneClickUrl(baseUrl, uid, kind)}&ch=push`;
}
