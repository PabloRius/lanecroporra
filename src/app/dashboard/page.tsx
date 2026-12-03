"use client";

import { Welcome } from "@/components/onboarding/welcome";
import { useAuth } from "@/providers/auth-provider";
import { useSidebar } from "@/providers/sidebar-provider";
import { Menu } from "lucide-react";
import Link from "next/link";

export default function DashboardPage() {
  const { setOpen, groupsCount } = useSidebar();
  const { userDoc } = useAuth();

  // Sin grupos la app no sirve de nada: bienvenida guiada
  if (groupsCount === 0) return <Welcome name={userDoc?.displayName} />;

  return (
    <div className="paper flex min-h-full flex-col items-center justify-center p-6 text-center">
      <p className="kicker">Sección de grupos</p>
      <h1 className="mt-2 text-4xl font-black sm:text-5xl">Elige tu porra</h1>
      <p className="mt-3 max-w-sm text-muted-foreground">
        Abre uno de tus grupos para ver la clasificación y tu lista, o crea uno
        nuevo para esta temporada.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          onClick={setOpen}
          className="inline-flex h-10 items-center gap-2 rounded-sm border-2 border-ink px-4 text-sm font-semibold hover:bg-accent lg:hidden"
        >
          <Menu className="h-4 w-4" /> Ver mis grupos
        </button>
        <Link
          href="/dashboard/create-group"
          className="inline-flex h-10 items-center rounded-sm bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90"
        >
          Crear grupo
        </Link>
      </div>
    </div>
  );
}
