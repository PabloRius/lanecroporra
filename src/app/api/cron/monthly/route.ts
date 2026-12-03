import { adminDb, serverConfigured } from "@/server/admin";
import { authorize } from "@/server/authorize";
import { sendEmails } from "@/server/email";
import { buildMonthlyDigests } from "@/server/monthly";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function run(req: Request) {
  if (!serverConfigured()) {
    return NextResponse.json({ error: "Falta FIREBASE_SERVICE_ACCOUNT." }, { status: 503 });
  }
  const auth = await authorize(req);
  if (!auth.ok) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const url = new URL(req.url);
  const dryRun = url.searchParams.get("dryRun") === "1";
  const lines: string[] = [];

  // Modo prueba: solo al email del admin que lo pide (nunca desde el cron)
  let testTo: string | undefined;
  if (url.searchParams.get("test") === "1") {
    if (auth.who === "cron") {
      return NextResponse.json({ error: "El modo prueba es solo para admins" }, { status: 400 });
    }
    testTo = (await adminDb().collection("users").doc(auth.who).get()).data()?.email;
    if (!testTo) return NextResponse.json({ error: "Tu usuario no tiene email" }, { status: 400 });
  }

  // upcoming=1: lo que saldría el próximo día 1 (lo acumulado este mes)
  const today = new Date();
  const now =
    url.searchParams.get("upcoming") === "1"
      ? new Date(today.getFullYear(), today.getMonth() + 1, 1)
      : today;

  const { messages, groups } = await buildMonthlyDigests(adminDb(), {
    now,
    baseUrl: process.env.PUBLIC_BASE_URL || url.origin,
    log: (m) => lines.push(m),
    testTo,
    testUid: testTo ? auth.who : undefined,
  });
  const sent = dryRun ? 0 : await sendEmails(messages, (m) => lines.push(m));
  console.log(`[monthly] por ${auth.who}\n` + lines.join("\n"));
  return NextResponse.json({
    dryRun,
    test: !!testTo,
    groups,
    prepared: messages.length,
    sent,
    log: lines,
  });
}

// Si algo falla, devolver el motivo (lo ve el admin en el panel y queda en los logs)
async function handle(req: Request) {
  try {
    return await run(req);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[${new URL(req.url).pathname}]`, err);
    return NextResponse.json({ error: `Error en el servidor: ${message}` }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
