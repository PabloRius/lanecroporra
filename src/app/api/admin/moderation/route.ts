import { adminDb, serverConfigured } from "@/server/admin";
import { authorize } from "@/server/authorize";
import { banUser, ModerationError, resolveGroup, sanctionGroup, unbanUser, warnGroup } from "@/server/moderation";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Moderación (solo admins globales):
 * { action: "warn", groupId, reason?, days? } · { action: "resolve", groupId }
 * { action: "sanction", groupId } · { action: "ban", uid, reason? } · { action: "unban", uid }
 */
export async function POST(req: Request) {
  if (!serverConfigured()) return NextResponse.json({ error: "No configurado" }, { status: 503 });
  const auth = await authorize(req);
  if (!auth.ok || auth.who === "cron") return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const db = adminDb();
  const baseUrl = process.env.PUBLIC_BASE_URL || new URL(req.url).origin;
  const log = (m: string) => console.log("[moderation]", m);
  try {
    switch (body.action) {
      case "warn":
        return NextResponse.json({ ok: true, ...(await warnGroup(db, { groupId: body.groupId, reason: body.reason, days: body.days, by: auth.who }, { baseUrl, log })) });
      case "resolve":
        await resolveGroup(db, { groupId: body.groupId, by: auth.who });
        return NextResponse.json({ ok: true });
      case "sanction":
        return NextResponse.json({ ok: true, ...(await sanctionGroup(db, { groupId: body.groupId, by: auth.who }, { baseUrl, log })) });
      case "ban":
        await banUser(db, { uid: body.uid, reason: body.reason, by: auth.who });
        return NextResponse.json({ ok: true });
      case "unban":
        await unbanUser(db, body.uid);
        return NextResponse.json({ ok: true });
      default:
        return NextResponse.json({ error: "Acción desconocida" }, { status: 400 });
    }
  } catch (err) {
    if (err instanceof ModerationError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[moderation]", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Error en el servidor" }, { status: 500 });
  }
}
