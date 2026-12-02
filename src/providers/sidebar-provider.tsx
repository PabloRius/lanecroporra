"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"; // Asumiendo que tienes estos componentes
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getGroupSummary, GroupSummary } from "@/lib/firestore/groups";
import { removeGroupFromUser } from "@/lib/firestore/users";
import { useAuth } from "@/providers/auth-provider";
import {
  Crown,
  Home,
  Loader2,
  Plus,
  User as UserIcon,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

interface SidebarContextValue {
  toggle: () => void;
  setOpen: () => void;
  setClose: () => void;
  reloadGroups: () => Promise<void>;
}

const SidebarContext = createContext<SidebarContextValue>({
  toggle: () => {},
  setOpen: () => {},
  setClose: () => {},
  reloadGroups: async () => {},
});

export function SidebarProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState<boolean>(true);
  const { currentUser, userDoc, loading, reloadUserDoc } = useAuth();
  const [groups, setGroups] = useState<GroupSummary[] | undefined>(undefined);

  const params = useParams();
  const router = useRouter();
  const currentGroupId = params.groupId as string;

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
    setGroups(fetched.filter((g): g is GroupSummary => g !== null));
  }, [currentUser, userDoc]);

  const reloadGroups = useCallback(async () => {
    // Recargar el usuario dispara fetchData con la lista de grupos al día
    await reloadUserDoc();
  }, [reloadUserDoc]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const setClose = () => setIsOpen(false);
  const setOpen = () => setIsOpen(true);
  const toggle = () => setIsOpen((prev) => !prev);

  if (loading || groups === undefined) {
    return (
      <div className="flex h-screen w-full justify-center items-center">
        <Loader2 className="animate-spin" />
      </div>
    );
  }

  // El layout del dashboard ya redirige a /login si no hay sesión
  if (!currentUser || !userDoc) {
    return null;
  }

  const handleGroupSelect = (groupId: string) => {
    router.push(`/dashboard/${groupId}`);
    if (window.innerWidth < 1024) setClose();
  };

  return (
    <SidebarContext.Provider
      value={{ toggle, setOpen, setClose, reloadGroups }}
    >
      <div className="flex min-h-screen bg-background relative overflow-hidden">
        {/* Overlay para móviles */}
        {isOpen && (
          <div
            className="fixed inset-0 bg-black/50 z-40 lg:hidden"
            onClick={() => setClose()}
          />
        )}

        {/* Sidebar Principal */}
        <aside
          className={`
            ${isOpen ? "translate-x-0" : "-translate-x-full"}
            lg:translate-x-0 transition-transform duration-300 ease-in-out
            fixed lg:relative z-50 lg:z-auto
            w-80 h-dvh flex flex-col
            border-r border-border bg-card
          `}
        >
          {/* Header del Sidebar */}
          <div className="p-4 border-b border-border shrink-0">
            <div className="flex items-center justify-between mb-4">
              <h1 className="text-xl font-bold">Mis Grupos</h1>
              <Button
                variant="ghost"
                size="sm"
                className="lg:hidden"
                onClick={() => setClose()}
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
            <Link
              href="/dashboard/create-group"
              onClick={() => window.innerWidth < 1024 && setClose()}
            >
              <Button size="sm" className="w-full">
                <Plus className="w-4 h-4 mr-2" />
                Nuevo Grupo
              </Button>
            </Link>
          </div>

          {/* Lista de Grupos (Área Scrolleable) */}
          <div className="flex-1 overflow-y-auto custom-scrollbar">
            {groups.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground italic text-sm">
                No te has unido a ningún grupo todavía.
              </div>
            ) : (
              groups.map((group) => {
                const isActive = currentGroupId === group.id;
                const isCreator = group.creatorId === currentUser.uid;

                return (
                  <div
                    key={group.id}
                    className={`p-4 border-b border-border cursor-pointer hover:bg-muted/50 transition-colors relative ${
                      isActive ? "bg-muted border-r-4 border-r-primary" : ""
                    }`}
                    onClick={() => handleGroupSelect(group.id)}
                  >
                    <div className="flex items-center justify-between mb-1 gap-2">
                      <h3 className="font-semibold text-sm truncate">
                        {group.name}
                      </h3>
                      {isCreator && (
                        <Badge
                          variant="outline"
                          className="text-[10px] px-1 py-0 h-4 bg-primary/5 text-primary border-primary/20 flex gap-0.5 items-center"
                        >
                          <Crown className="w-2.5 h-2.5" />
                          Creador
                        </Badge>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground line-clamp-1 mb-2">
                      {group.description}
                    </p>
                    <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                      <div className="flex items-center gap-1">
                        <Users className="w-3 h-3" />
                        {group.memberCount}{" "}
                        {group.memberCount === 1 ? "miembro" : "miembros"}
                      </div>
                      <span
                        className={`capitalize font-bold ${
                          group.status === "activo" ? "text-green-500" : ""
                        }`}
                      >
                        {group.status}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer del Sidebar (Información de Usuario) */}
          <div className="p-4 border-t border-border bg-muted/20 shrink-0">
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-3 mb-2">
                <Avatar className="h-9 w-9 border border-border">
                  <AvatarImage src={userDoc.photoURL} />
                  <AvatarFallback className="text-xs bg-primary/10">
                    {userDoc.displayName?.substring(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold truncate">
                    {userDoc.displayName}
                  </p>
                  <p className="text-[10px] text-muted-foreground truncate uppercase tracking-tighter">
                    {userDoc.tier || "Free Tier"}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Link href="/" className="w-full">
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full text-[11px] h-8"
                  >
                    <Home className="w-3 h-3 mr-1.5" /> Inicio
                  </Button>
                </Link>
                <Link
                  href="/profile"
                  className="w-full"
                  onClick={() => window.innerWidth < 1024 && setClose()}
                >
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full text-[11px] h-8"
                  >
                    <UserIcon className="w-3 h-3 mr-1.5" /> Perfil
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </aside>

        {/* Área de Contenido Principal */}
        {/* pb-24: que el botón flotante no tape el final del contenido */}
        <main className="flex-1 h-dvh overflow-y-auto overflow-x-hidden relative pb-24">
          {children}
        </main>
      </div>
    </SidebarContext.Provider>
  );
}

export function useSidebar() {
  return useContext(SidebarContext);
}
