import { adminDb, serverConfigured } from "@/server/admin";
import { authorize } from "@/server/authorize";
import { sendEmails } from "@/server/email";
import { buildMonthlyDigests } from "@/server/monthly";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function handle(req: Request) {
  if (!serverConfigured()) {
    return NextResponse.json({ error: "Falta FIREBASE_SERVICE_ACCOUNT." }, { status: 503 });
  }
  const auth = await authorize(req);
  if (!auth.ok) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const url = new URL(req.url);
  const dryRun = url.searchParams.get("dryRun") === "1";
  const lines: string[] = [];
  const { messages, groups } = await buildMonthlyDigests(adminDb(), {
    baseUrl: process.env.PUBLIC_BASE_URL || url.origin,
    log: (m) => lines.push(m),
  });
  const sent = dryRun ? 0 : await sendEmails(messages, (m) => lines.push(m));
  console.log(`[monthly] por ${auth.who}\n` + lines.join("\n"));
  return NextResponse.json({ dryRun, groups, prepared: messages.length, sent, log: lines });
}

export const GET = handle;
export const POST = handle;
