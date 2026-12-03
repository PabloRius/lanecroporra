import { adminDb, serverConfigured } from "@/server/admin";
import { buildAdminDigest } from "@/server/admin-digest";
import { authorize } from "@/server/authorize";
import { sendEmails } from "@/server/email";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Vista previa del resumen de admin (últimos 7 días) desde el panel.
 * Se manda solo al admin que lo pide. El envío programado lo hace la tarea diaria.
 */
async function run(req: Request) {
  if (!serverConfigured()) return NextResponse.json({ error: "Falta FIREBASE_SERVICE_ACCOUNT." }, { status: 503 });
  const auth = await authorize(req);
  if (!auth.ok || auth.who === "cron") return NextResponse.json({ error: "Solo admins" }, { status: 401 });

  const db = adminDb();
  const to = (await db.collection("users").doc(auth.who).get()).data()?.email as string | undefined;
  if (!to) return NextResponse.json({ error: "Tu usuario no tiene email" }, { status: 400 });

  const url = new URL(req.url);
  const now = new Date();
  const digest = await buildAdminDigest(
    db,
    { since: new Date(now.getTime() - 7 * 86400000), until: now, kind: "semanal", label: "los últimos 7 días (prueba)" },
    process.env.PUBLIC_BASE_URL || url.origin
  );
  const lines: string[] = [];
  const sent = await sendEmails(
    [{ to, subject: `[Prueba] ${digest.subject}`, html: digest.html, text: digest.text }],
    (m) => lines.push(m)
  );
  return NextResponse.json({ sent, stats: digest.stats, log: lines });
}

export async function POST(req: Request) {
  try {
    return await run(req);
  } catch (err) {
    console.error("[admin-digest]", err);
    return NextResponse.json({ error: `Error en el servidor: ${(err as Error).message}` }, { status: 500 });
  }
}
