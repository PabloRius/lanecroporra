import { adminAuth, adminDb } from "./admin.ts";

/**
 * Permite la llamada si viene de Vercel Cron (Authorization: Bearer CRON_SECRET)
 * o de un admin global con sesión (token de Firebase).
 */
export async function authorize(req: Request): Promise<{ ok: boolean; who: string }> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const secret = process.env.CRON_SECRET;
  if (secret && token === secret) return { ok: true, who: "cron" };
  if (!token) return { ok: false, who: "" };
  try {
    const decoded = await adminAuth().verifyIdToken(token);
    const user = await adminDb().collection("users").doc(decoded.uid).get();
    const role = user.data()?.role;
    if (role === "admin" || role === "creator") return { ok: true, who: decoded.uid };
  } catch {
    /* token no válido */
  }
  return { ok: false, who: "" };
}
