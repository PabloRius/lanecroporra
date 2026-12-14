"use client";

import { AgeRulesEditor } from "@/components/group/age-rules-editor";
import { Input } from "@/components/ui/input";
import { RuleSet, validateRuleSet } from "@/lib/age-rules";
import { Textarea } from "@/components/ui/textarea";
import { deadlineFromInput, toDateInputValue } from "@/lib/dates";
import { createGroup } from "@/lib/firestore/groups";
import { seasonDeadlineCap, seasonEarliestClose, upcomingSeason } from "@/lib/season";
import { useAuth } from "@/providers/auth-provider";
import { useSidebar } from "@/providers/sidebar-provider";
import { ArrowLeft, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

export default function CreateGroup() {
  const router = useRouter();
  const { currentUser, userDoc } = useAuth();
  const { reloadGroups } = useSidebar();

  const season = upcomingSeason();
  const cap = seasonDeadlineCap(season);
  const minClose = seasonEarliestClose(season);
  const minInput = toDateInputValue(
    new Date(Math.max(minClose.getTime(), Date.now()))
  );
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [ruleSet, setRuleSet] = useState<RuleSet>({ maxBets: 10, rules: [] });
  const [deadline, setDeadline] = useState(toDateInputValue(cap));
  const [creating, setCreating] = useState(false);

  const deadlineDate = deadline ? deadlineFromInput(deadline, cap) : null;
  const deadlineError = !deadlineDate
    ? "Elige una fecha"
    : deadlineDate.getTime() <= Date.now()
    ? "Tiene que ser una fecha futura"
    : deadlineDate.getTime() > cap.getTime()
    ? `No puede pasar del 1 de febrero de ${season}`
    : deadlineDate.getTime() < minClose.getTime()
    ? `No puede ser antes del 1 de enero de ${season}`
    : null;
  const valid =
    name.trim().length > 0 && validateRuleSet(ruleSet).length === 0 && !deadlineError;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !valid || creating || !deadlineDate) return;
    setCreating(true);
    try {
      const { groupId } = await createGroup({
        name,
        description,
        creatorId: currentUser.uid,
        deadline: deadlineDate,
        settings: ruleSet,
      });
      await reloadGroups();
      router.push(`/dashboard/${groupId}`);
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "No se pudo crear el grupo");
      setCreating(false);
    }
  };

  if (userDoc?.groupBan) {
    return (
      <div className="paper min-h-full px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl">
          <Link href="/dashboard" className="kicker inline-flex items-center gap-1 hover:text-foreground">
            <ArrowLeft className="h-3 w-3" /> Mis grupos
          </Link>
          <h1 className="mt-3 text-4xl font-black sm:text-5xl">No puedes crear grupos</h1>
          <p className="mt-3 text-muted-foreground">
            Tu cuenta tiene bloqueada la creación de grupos
            {userDoc.groupBan.groupName ? ` por el nombre del grupo «${userDoc.groupBan.groupName}»` : ""}. Puedes seguir
            jugando en los grupos de otros. Si crees que es un error, escríbenos a través de la{" "}
            <Link href="/legal#privacidad" className="underline underline-offset-4">página legal</Link>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="paper min-h-full px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl">
        <Link
          href="/dashboard"
          className="kicker inline-flex items-center gap-1 hover:text-foreground"
        >
          <ArrowLeft className="h-3 w-3" /> Mis grupos
        </Link>
        <h1 className="mt-3 text-4xl font-black sm:text-5xl">Nuevo grupo</h1>
        <p className="mt-2 text-muted-foreground">
          Para la temporada <strong className="text-foreground">{season}</strong>. El
          grupo se reutiliza cada año con los mismos miembros.
        </p>

        <form onSubmit={handleCreate} className="mt-8 space-y-6 border-t-2 border-ink pt-6">
          <Field label="Nombre" hint="Lo verán todos los miembros y aparece en el enlace de invitación.">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              placeholder="La porra del pueblo"
              className="h-11 rounded-sm border-2 border-ink bg-card text-base"
              required
            />
          </Field>

          <Field label="Descripción" hint="Opcional. Normas de la casa, premio, castigo para el último…">
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={500}
              rows={3}
              className="resize-none rounded-sm border-2 border-ink bg-card text-base"
            />
          </Field>

          <div>
            <Field
              label="Cierre de listas"
              hint={deadlineError ?? `Entre el 1 de enero y el 1 de febrero de ${season}.`}
              error={!!deadlineError}
            >
              <Input
                type="date"
                value={deadline}
                min={minInput}
                max={toDateInputValue(cap)}
                onChange={(e) => setDeadline(e.target.value)}
                className="h-11 rounded-sm border-2 border-ink bg-card text-base"
              />
            </Field>
          </div>

          <div className="border-t border-ink pt-6">
            <AgeRulesEditor value={ruleSet} onChange={setRuleSet} season={season} />
            <p className="mt-3 text-xs text-muted-foreground">
              Podrás cambiar todo esto hasta dos semanas antes del cierre de listas.
            </p>
          </div>

          <button
            type="submit"
            disabled={!valid || creating}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-sm bg-primary text-base font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-40 sm:w-auto sm:px-8"
          >
            {creating && <Loader2 className="h-4 w-4 animate-spin" />}
            {creating ? "Creando..." : "Crear grupo"}
          </button>
        </form>
      </div>
    </div>
  );
}

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="kicker mb-2 block !text-foreground">{label}</span>
      {children}
      {hint && (
        <span className={`mt-1.5 block text-xs ${error ? "text-blood" : "text-muted-foreground"}`}>
          {hint}
        </span>
      )}
    </label>
  );
}
