import { adminAuth, adminDb, serverConfigured } from "@/server/admin";
import { AccountError, deleteAccount, exportAccount, updateAccount } from "@/server/account";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Para borrar la cuenta hay que haber iniciado sesión hace poco. */
const RECENT_LOGIN_S = 10 * 60;

async function who(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) throw new AccountError("Inicia sesión.", 401);
  try {
    return await adminAuth().verifyIdToken(token);
  } catch {
    throw new AccountError("La sesión ha caducado. Vuelve a entrar.", 401);
  }
}

function fail(err: unknown) {
  if (err instanceof AccountError) return NextResponse.json({ error: err.message }, { status: err.status });
  console.error("[me]", err);
  return NextResponse.json({ error: "Error en el servidor" }, { status: 500 });
}

/** Descargar mis datos */
export async function GET(req: Request) {
  if (!serverConfigured()) return NextResponse.json({ error: "No configurado" }, { status: 503 });
  try {
    const { uid } = await who(req);
    const data = await exportAccount(adminDb(), uid);
    return new NextResponse(JSON.stringify(data, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="necroporra-mis-datos.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return fail(err);
  }
}

/** Cambiar nombre y preferencias de email */
export async function PATCH(req: Request) {
  if (!serverConfigured()) return NextResponse.json({ error: "No configurado" }, { status: 503 });
  try {
    const { uid } = await who(req);
    const body = await req.json().catch(() => ({}));
    await updateAccount(adminDb(), uid, body);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fail(err);
  }
}

/** Borrar la cuenta y todos sus datos */
export async function DELETE(req: Request) {
  if (!serverConfigured()) return NextResponse.json({ error: "No configurado" }, { status: 503 });
  try {
    const decoded = await who(req);
    const body = await req.json().catch(() => ({}));
    if (body.confirm !== "BORRAR") throw new AccountError("Escribe BORRAR para confirmar.");
    if (Date.now() / 1000 - decoded.auth_time > RECENT_LOGIN_S) {
      return NextResponse.json({ error: "reauth", message: "Vuelve a iniciar sesión para confirmar." }, { status: 403 });
    }
    const result = await deleteAccount(adminDb(), decoded.uid, {
      deleteAuthUser: (uid) => adminAuth().deleteUser(uid),
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return fail(err);
  }
}
