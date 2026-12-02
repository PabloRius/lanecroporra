"use client";

import { ResolveUserId } from "@/components/resolve-user-id";
import { formatDate, getTimeLeft } from "@/lib/dates";
import { joinGroup } from "@/lib/firestore/groups";
import { resolveInviteGroup } from "@/lib/firestore/invites";
import { listsOpen } from "@/lib/season";
import { GroupDoc } from "@/models/Group";
import { useAuth } from "@/providers/auth-provider";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

export default function InviteClientPage({ token }: { token: string }) {
  const { currentUser, loading: userLoading, reloadUserDoc } = useAuth();
  const router = useRouter();
  const [groupData, setGroupData] = useState<GroupDoc | null | undefined>(undefined);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (userLoading) return;
    if (!currentUser) {
      setGroupData(null);
      return;
    }
    resolveInviteGroup(token, currentUser.uid)
      .then(setGroupData)
      .catch((err) => {
        console.error(err);
        setGroupData(null);
      });
  }, [token, currentUser, userLoading]);

  const handleJoin = async () => {
    if (!currentUser || !groupData) return;
    setJoining(true);
    try {
      const { groupId } = await joinGroup(currentUser.uid, token);
      await reloadUserDoc();
      toast.success("¡Dentro! Ahora haz tu lista.");
      router.push(`/dashboard/${groupId}/edit-list`);
    } catch (err) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : "No se pudo unir al grupo");
      setJoining(false);
    }
  };

  if (userLoading || (currentUser && groupData === undefined)) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 className="animate-spin" />
      </div>
    );
  }

  return (
    <main className="paper flex flex-1 items-center justify-center px-4 py-12">
      <div className="esquela w-full max-w-lg bg-card px-6 py-10 text-center sm:px-10">
        <p className="kicker">Invitación</p>
        {!currentUser ? (
          <>
            <h1 className="mt-3 text-4xl font-black">Te han invitado a una porra</h1>
            <p className="mt-3 text-muted-foreground">
              Entra con tu cuenta para ver el grupo y unirte.
            </p>
            <Link
              href={`/login?returnUrl=${encodeURIComponent(`/invite/${token}`)}`}
              className="mt-8 inline-flex h-12 w-full items-center justify-center rounded-sm bg-primary font-semibold text-primary-foreground hover:opacity-90"
            >
              Iniciar sesión
            </Link>
          </>
        ) : !groupData ? (
          <>
            <h1 className="mt-3 text-4xl font-black">Enlace no válido</h1>
            <p className="mt-3 text-muted-foreground">
              Ha caducado o el grupo ya no existe. Pide uno nuevo a quien te lo
              mandó.
            </p>
            <Link href="/dashboard" className="mt-8 inline-block underline underline-offset-4">
              Ir a mis grupos
            </Link>
          </>
        ) : (
          <InviteBody
            group={groupData}
            token={token}
            uid={currentUser.uid}
            joining={joining}
            onJoin={handleJoin}
          />
        )}
      </div>
    </main>
  );
}

function InviteBody({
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
      <h1 className="mt-3 break-words text-4xl font-black leading-none">{group.name}</h1>
      {group.description && (
        <p className="mt-3 font-serif italic text-muted-foreground">{group.description}</p>
      )}
      <div className="mt-3 text-sm text-muted-foreground">
        Organiza <ResolveUserId userId={group.creatorId} inline />
      </div>

      <div className="rule-double my-6" />

      <dl className="grid grid-cols-2 gap-4 text-left">
        <div>
          <dt className="kicker">Temporada</dt>
          <dd className="num font-serif text-2xl font-black">{group.season}</dd>
        </div>
        <div>
          <dt className="kicker">Cierre de listas</dt>
          <dd className="font-serif text-lg font-bold">
            {open ? (days > 0 ? `${days} días` : `${t.hours} horas`) : "Cerrado"}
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
          Este enlace ha sido sustituido por uno nuevo. Pide el actual.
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
