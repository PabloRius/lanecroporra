import { adminAuth, adminDb, serverConfigured } from "@/server/admin";
import { recordEntry } from "@/server/entries";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Registro del origen de las entradas (ver lib/attribution.ts).
 * - kind "visit" | "install": anónimas, solo suman contadores del día.
 * - kind "signup" | "login": con token de Firebase, guarda la entrada del usuario.
 */
export async function POST(req: Request) {
  if (!serverConfigured()) return NextResponse.json({ ok: false }, { status: 503 });
  try {
    const body = await req.json().catch(() => null);
    const kind = body?.kind;
    if (!["visit", "install", "signup", "login"].includes(kind)) return NextResponse.json({ ok: false }, { status: 400 });

    let uid: string | null = null;
    if (kind === "signup" || kind === "login") {
      const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
      if (!token) return NextResponse.json({ ok: false }, { status: 401 });
      uid = (await adminAuth().verifyIdToken(token)).uid;
    }
    await recordEntry(adminDb(), { kind, uid, entry: body.entry, now: new Date() });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[track]", err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
