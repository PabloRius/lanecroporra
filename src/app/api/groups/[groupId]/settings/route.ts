import { adminAuth, adminDb } from "@/server/admin";
import { applyGroupSettings, SettingsError } from "@/server/settings";

export const dynamic = "force-dynamic";

/**
 * Cambia tamaño de lista y reglas de edad de un grupo.
 * Body: { maxBets, rules, dryRun? }. Requiere el token de Firebase de un admin del grupo.
 */
export async function POST(req: Request, { params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  let uid: string;
  try {
    uid = (await adminAuth().verifyIdToken(token)).uid;
  } catch {
    return Response.json({ error: "Inicia sesión de nuevo." }, { status: 401 });
  }
  try {
    const body = await req.json().catch(() => ({}));
    const result = await applyGroupSettings(adminDb(), {
      groupId,
      actorUid: uid,
      settings: { maxBets: body.maxBets, rules: body.rules },
      dryRun: !!body.dryRun,
    });
    return Response.json(result);
  } catch (err) {
    if (err instanceof SettingsError) return Response.json({ error: err.message }, { status: err.status });
    console.error(err);
    return Response.json({ error: "No se pudieron guardar las reglas." }, { status: 500 });
  }
}
