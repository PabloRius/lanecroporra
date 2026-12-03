"use client";

import { cn } from "@/lib/utils";
import { Check } from "lucide-react";
import Link from "next/link";
import { InvitePanel } from "./invite-panel";

/**
 * Puesta en marcha de un grupo recién creado: crear ✓ → invitar → tu lista.
 * Cada paso se marca solo y la tarjeta desaparece cuando está todo hecho.
 */
export function SetupChecklist({
  groupId,
  groupName,
  inviteCode,
  uid,
  isAdmin,
  members,
  hasList,
  listsEditable,
  opensOn,
  onChanged,
}: {
  groupId: string;
  groupName: string;
  inviteCode?: string;
  uid: string;
  isAdmin: boolean;
  members: number;
  hasList: boolean;
  listsEditable: boolean;
  opensOn: string;
  onChanged: () => void | Promise<void>;
}) {
  const invited = members > 1;
  const current = !invited ? 2 : !hasList ? 3 : 0;
  if (!current) return null;

  const steps = [
    { n: 1, title: "Grupo creado", done: true, body: null },
    {
      n: 2,
      title: invited ? `Ya sois ${members}` : "Invita a tu gente",
      done: invited,
      body: (
        <>
          <p className="mb-3 text-sm text-muted-foreground">
            Una porra de uno no tiene gracia. Manda el enlace a tu grupo de
            WhatsApp: entran con Google, se unen con un toque y hacen su lista.
          </p>
          <InvitePanel
            groupId={groupId}
            groupName={groupName}
            code={inviteCode}
            uid={uid}
            isAdmin={isAdmin}
            onChanged={onChanged}
            variant="plain"
          />
        </>
      ),
    },
    {
      n: 3,
      title: "Haz tu lista",
      done: hasList,
      body: listsEditable ? (
        <>
          <p className="mb-3 text-sm text-muted-foreground">
            Elige a tus famosos. Nadie la verá hasta el cierre y puedes cambiarla
            cuantas veces quieras.
          </p>
          <Link
            href={`/dashboard/${groupId}/edit-list`}
            className="inline-flex h-10 items-center rounded-sm bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            Hacer mi lista
          </Link>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Las listas se abren el {opensOn}.</p>
      ),
    },
  ];

  return (
    <section className="esquela bg-card p-5 sm:p-6" aria-label="Puesta en marcha">
      <p className="kicker">Puesta en marcha</p>
      <h2 className="mt-1 text-2xl font-black sm:text-3xl">
        {current === 2 ? "Ahora, invita a tu gente" : "Último paso: tu lista"}
      </h2>

      <ol className="mt-5 space-y-4">
        {steps.map((s) => {
          const active = s.n === current;
          return (
            <li key={s.n} className="flex gap-4">
              <span
                className={cn(
                  "grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 font-serif font-black",
                  s.done
                    ? "border-ink bg-primary text-primary-foreground"
                    : active
                    ? "border-blood text-blood"
                    : "border-border text-muted-foreground"
                )}
              >
                {s.done ? <Check className="h-4 w-4" /> : s.n}
              </span>
              <div className="min-w-0 flex-1 pt-1">
                <p
                  className={cn(
                    "font-semibold",
                    s.done && "text-muted-foreground line-through decoration-1",
                    !s.done && !active && "text-muted-foreground"
                  )}
                >
                  {s.title}
                </p>
                {active && s.body && <div className="mt-2">{s.body}</div>}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
