"use client";

import { lastSeen } from "@/components/group/news-dialog";
import { StatusBadge } from "@/components/status-badge";
import { getGroupSummary, GroupSummary } from "@/lib/firestore/groups";
import { removeGroupFromUser } from "@/lib/firestore/users";
import { cn } from "@/lib/utils";
import { useAuth } from "@/providers/auth-provider";
import { Crown, Loader2, Plus, Users, X } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

interface SidebarContextValue {
  /** nº de grupos del usuario (para la bienvenida de quien no tiene ninguno) */
  groupsCount: number;
  setOpen: () => void;
  setClose: () => void;
  reloadGroups: () => Promise<void>;
}

const SidebarContext = createContext<SidebarContextValue>({
  groupsCount: 0,
  setOpen: () => {},
  setClose: () => {},
  reloadGroups: async () => {},
});

export function SidebarProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const { currentUser, userDoc, loading, reloadUserDoc } = useAuth();
  const [groups, setGroups] = useState<GroupSummary[] | undefined>(undefined);
  const params = useParams();
  const currentGroupId = params.groupId as string | undefined;

  const fetchData = useCallback(async () => {
    if (!currentUser || !userDoc) {
      setGroups([]);
      return;
    }
    const fetched = await Promise.all(
      userDoc.groups.map(async (groupId: string) => {
        try {
          const summary = await getGroupSummary(groupId, currentUser.uid);
          // El grupo se borró o te expulsaron: lo quitamos de tu lista
          if (!summary) await removeGroupFromUser(currentUser.uid, groupId);
          return summary;
        } catch (err) {
          const code = (err as { code?: string })?.code;
          if (code === "permission-denied") {
            await removeGroupFromUser(currentUser.uid, groupId).catch(() => {});
          } else {
            console.error("Error cargando grupo", groupId, err);
          }
          return null;
        }
      })
    );
    setGroups(
      fetched
        .filter((g): g is GroupSummary => g !== null)
        .sort((a, b) => b.season - a.season || a.name.localeCompare(b.name))
    );
  }, [currentUser, userDoc]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Cerrar el cajón al cambiar de grupo en móvil
  useEffect(() => setIsOpen(false), [currentGroupId]);

  const reloadGroups = useCallback(async () => {
    await reloadUserDoc(); // dispara fetchData con la lista de grupos al día
  }, [reloadUserDoc]);

  if (loading || groups === undefined) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 className="animate-spin" />
      </div>
    );
  }
  if (!currentUser || !userDoc) return null;

  return (
    <SidebarContext.Provider
      value={{
        groupsCount: groups.length,
        setOpen: () => setIsOpen(true),
        setClose: () => setIsOpen(false),
        reloadGroups,
      }}
    >
      <div className="relative flex h-[calc(100dvh-3.5rem)] overflow-hidden print:block print:h-auto print:overflow-visible">
        {isOpen && (
          <div
            className="fixed inset-0 top-14 z-40 bg-black/50 lg:hidden"
            onClick={() => setIsOpen(false)}
          />
        )}

        <aside
          className={cn(
            "fixed bottom-0 top-14 z-50 flex w-[19rem] print:hidden max-w-[85vw] flex-col border-r-2 border-ink bg-sidebar transition-transform duration-200 lg:static lg:z-auto lg:translate-x-0",
            isOpen ? "translate-x-0" : "-translate-x-full"
          )}
        >
          <div className="flex items-center justify-between border-b border-ink px-4 py-3">
            <h2 className="text-lg font-black">Mis grupos</h2>
            <button
              className="grid h-8 w-8 place-items-center rounded-sm hover:bg-accent lg:hidden"
              onClick={() => setIsOpen(false)}
              aria-label="Cerrar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto">
            {groups.length === 0 ? (
              <div className="p-5 text-sm">
                <p className="italic text-muted-foreground">
                  Todavía no estás en ningún grupo.
                </p>
                <Link
                  href="/dashboard/create-group"
                  className="mt-2 inline-block font-semibold underline underline-offset-4"
                >
                  Crea el tuyo en un minuto →
                </Link>
              </div>
            ) : (
              groups.map((group) => {
                const active = currentGroupId === group.id;
                const seen = lastSeen(group.id);
                const hasNews =
                  !active &&
                  !!group.lastEventAt &&
                  (seen === null || group.lastEventAt.getTime() > seen);
                return (
                  <Link
                    key={group.id}
                    href={`/dashboard/${group.id}`}
                    className={cn(
                      "block border-b border-border px-4 py-3 hover:bg-accent",
                      active && "bg-accent shadow-[inset_4px_0_0_var(--blood)]"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-serif text-[15px] font-bold leading-tight">
                        {hasNews && (
                          <span
                            className="mr-1.5 inline-block h-2 w-2 rounded-full bg-blood align-middle"
                            aria-label="Novedades"
                          />
                        )}
                        {group.name}
                      </span>
                      {group.creatorId === currentUser.uid && (
                        <Crown
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground"
                          aria-label="Creador"
                        />
                      )}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <StatusBadge group={group} />
                      <span className="kicker flex items-center gap-1">
                        <Users className="h-3 w-3" />
                        {group.memberCount} · {group.season}
                      </span>
                    </div>
                  </Link>
                );
              })
            )}
          </nav>

          <div className="border-t border-ink p-3">
            <Link
              href="/dashboard/create-group"
              className="flex h-10 w-full items-center justify-center gap-2 rounded-sm bg-primary text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              Nuevo grupo
            </Link>
          </div>
        </aside>

        <main className="relative flex-1 overflow-y-auto overflow-x-hidden print:overflow-visible">
          {children}
        </main>
      </div>
    </SidebarContext.Provider>
  );
}

export function useSidebar() {
  return useContext(SidebarContext);
}
