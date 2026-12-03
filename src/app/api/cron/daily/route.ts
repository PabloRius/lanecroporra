import { adminDb, serverConfigured } from "@/server/admin";
import { authorize } from "@/server/authorize";
import { runDaily } from "@/server/daily";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function handle(req: Request) {
  if (!serverConfigured()) {
    return NextResponse.json(
      { error: "Falta FIREBASE_SERVICE_ACCOUNT en las variables de entorno." },
      { status: 503 }
    );
  }
  const auth = await authorize(req);
  if (!auth.ok) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const url = new URL(req.url);
  const dryRun = url.searchParams.get("dryRun") === "1";
  const lines: string[] = [];
  const summary = await runDaily(adminDb(), { dryRun, log: (m) => lines.push(m) });
  console.log(`[daily] por ${auth.who}\n` + lines.join("\n"));
  return NextResponse.json({ ...summary, log: lines });
}

export const GET = handle; // Vercel Cron
export const POST = handle; // botón del panel de admin
