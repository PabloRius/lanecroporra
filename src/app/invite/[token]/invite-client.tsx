"use client";

import { InAppBrowserNotice } from "@/components/in-app-browser-notice";
import { formatDate, getTimeLeft } from "@/lib/dates";
import { auth } from "@/lib/firebase/clientApp";
import { joinGroup } from "@/lib/firestore/groups";
import { resolveInvite, resolveInviteGroup } from "@/lib/firestore/invites";
import { listsOpen } from "@/lib/season";
import { GroupDoc } from "@/models/Group";
import { InviteDoc } from "@/models/Invite";
import { useAuth } from "@/providers/auth-provider";
import { GoogleAuthProvider, signInWithPopup } from "firebase/auth";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

/**
 * Página del enlace de invitación.
 * - Sin sesión: enseña de qué grupo se trata y un único botón
 *   «Entrar con Google y unirme» que hace las dos cosas.
 * - Con sesión: un botón para unirse (o ir al grupo si ya estás dentro).
 */
export default function InviteClientPage({ token }: { token: string }) {
  const { currentUser, loading: userLoading, reloadUserDoc } = useAuth();
  const router = useRouter();

  const [preview, setPreview] = useState<InviteDoc | null | undefined>(undefined);
  const [group, setGroup] = useState<GroupDoc | null | undefined>(undefined);
  const [joining, setJoining] = useState(false);
  const joinAfterLogin = useRef(false);

  // Vista previa pública (no necesita sesión)
  useEffect(() => {
    resolveInvite(token)
      .then(setPreview)
      .catch(() => setPreview(null));
  }, [token]);

  // Datos completos del grupo cuando hay sesión
  useEffect(() => {
    if (userLoading || !currentUser) return;
    resolveInviteGroup(token, currentUser.uid)
      .then(setGroup)
      .catch(() => setGroup(null));
  }, [token, currentUser, userLoading]);

  const join = async () => {
    if (!currentUser) return;
    setJoining(true);
    try {
      const { groupId, alreadyMember } = await joinGroup(currentUser.uid, token);
      await reloadUserDoc();
      if (alreadyMember) {
        router.push(`/dashboard/${groupId}`);
      } else {
        toast.success("¡Dentro! Ahora haz tu lista.");
        router.push(`/dashboard/${groupId}/edit-list`);
      }
    } catch (err) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : "No se pudo unir al grupo");
      setJoining(false);
    }
  };

  // Tras iniciar sesión desde aquí, unirse sin pedir otro clic
  useEffect(() => {
    if (!joinAfterLogin.current || !currentUser || !group) return;
    joinAfterLogin.current = false;
    if (group.members?.[currentUser.uid]) {
      router.push(`/dashboard/${group.id}`);
    } else if (group.inviteLink === token && listsOpen(group)) {
      join();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser, group]);

  const signInAndJoin = async () => {
    setJoining(true);
    joinAfterLogin.current = true;
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      await signInWithPopup(auth, provider);
    } catch (error) {
      joinAfterLogin.current = false;
      setJoining(false);
      const code = (error as { code?: string })?.code;
      if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
        toast.error(
          code === "auth/popup-blocked"
            ? "El navegador bloqueó la ventana de Google. Permite las ventanas emergentes."
            : "No se pudo iniciar sesión."
        );
      }
    }
  };

  const loading =
    preview === undefined || userLoading || (!!currentUser && group === undefined);

  return (
    <main className="paper flex flex-1 items-center justify-center px-4 py-12">
      <div className="esquela w-full max-w-lg bg-card px-6 py-10 text-center sm:px-10">
        {loading ? (
          <Loader2 className="mx-auto animate-spin" />
        ) : !preview || (currentUser && !group) ? (
          <>
            <p className="kicker">Invitación</p>
            <h1 className="mt-3 text-4xl font-black">Enlace no válido</h1>
            <p className="mt-3 text-muted-foreground">
              Ha caducado, lo han cambiado por uno nuevo o el grupo ya no existe.
              Pide el enlace actual a quien te invitó.
            </p>
            <Link href="/" className="mt-8 inline-block underline underline-offset-4">
              Ir a la portada
            </Link>
          </>
        ) : (
          <>
            <p className="kicker">
              {preview.createdByName ? `${preview.createdByName} te invita a` : "Te invitan a"}
            </p>
            <h1 className="mt-3 break-words text-4xl font-black leading-none sm:text-5xl">
              {group?.name ?? preview.groupName}
            </h1>
            {(group?.description ?? preview.groupDescription) && (
              <p className="mt-3 font-serif italic text-muted-foreground">
                {group?.description ?? preview.groupDescription}
              </p>
            )}

            <div className="rule-double my-6" />

            {!currentUser ? (
              <>
                <HowItWorks />
                <div className="mt-6">
                  <InAppBrowserNotice />
                </div>
                <button
                  onClick={signInAndJoin}
                  disabled={joining}
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-sm bg-primary font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
                >
                  {joining && <Loader2 className="h-4 w-4 animate-spin" />}
                  Entrar con Google y unirme
                </button>
                <p className="mt-3 text-xs text-muted-foreground">
                  Al unirte aceptas los{" "}
                  <a href="/legal" target="_blank" className="underline underline-offset-4">
                    términos y la privacidad
                  </a>
                  . Solo guardamos tu nombre, tu foto y tu email.
                </p>
              </>
            ) : (
              <MemberActions
                group={group!}
                token={token}
                uid={currentUser.uid}
                joining={joining}
                onJoin={join}
              />
            )}
          </>
        )}
      </div>
    </main>
  );
}

function HowItWorks() {
  return (
    <ol className="space-y-2 text-left text-sm">
      {[
        "Eliges famosos antes del cierre de listas.",
        "Nadie ve tu lista hasta que se cierran todas.",
        "Cada famoso de tu lista que fallezca durante el año, un punto.",
      ].map((t, i) => (
        <li key={t} className="flex gap-3">
          <span className="num font-serif font-black text-blood">{i + 1}</span>
          <span>{t}</span>
        </li>
      ))}
    </ol>
  );
}

function MemberActions({
  group,
  token,
  uid,
  joining,
  onJoin,
}: {
  group: GroupDoc;
  token: string;
  uid: string;
  joining: boolean;
  onJoin: () => void;
}) {
  const isMember = !!group.members?.[uid];
  const revoked = group.inviteLink !== token;
  const open = listsOpen(group);
  const t = getTimeLeft(group.deadline);
  const days = t.months * 30 + t.days;

  return (
    <>
      <dl className="grid grid-cols-2 gap-4 text-left">
        <div>
          <dt className="kicker">Temporada</dt>
          <dd className="num font-serif text-2xl font-black">{group.season}</dd>
        </div>
        <div>
          <dt className="kicker">Cierre de listas</dt>
          <dd className="font-serif text-lg font-bold">
            {open ? (days > 0 ? `Quedan ${days} días` : `Quedan ${t.hours} h`) : "Cerrado"}
          </dd>
          <dd className="text-xs text-muted-foreground">{formatDate(group.deadline)}</dd>
        </div>
      </dl>

      {isMember ? (
        <Link
          href={`/dashboard/${group.id}`}
          className="mt-8 inline-flex h-12 w-full items-center justify-center rounded-sm bg-primary font-semibold text-primary-foreground hover:opacity-90"
        >
          Ya estás dentro · ir al grupo
        </Link>
      ) : revoked ? (
        <p className="mt-8 text-blood">
          Este enlace se ha cambiado por uno nuevo. Pide el actual a quien te invitó.
        </p>
      ) : !open ? (
        <p className="mt-8 text-blood">
          El plazo de esta temporada ya terminó. Vuelve cuando abran la siguiente.
        </p>
      ) : (
        <button
          onClick={onJoin}
          disabled={joining}
          className="mt-8 inline-flex h-12 w-full items-center justify-center gap-2 rounded-sm bg-primary font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
        >
          {joining && <Loader2 className="h-4 w-4 animate-spin" />}
          {joining ? "Uniéndote..." : "Unirme y hacer mi lista"}
        </button>
      )}
    </>
  );
}
