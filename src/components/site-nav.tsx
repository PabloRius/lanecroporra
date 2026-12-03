"use client";

import { cn } from "@/lib/utils";
import { isGlobalAdmin } from "@/models/User";
import { useAuth } from "@/providers/auth-provider";
import { LayoutGrid, Shield, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ModeToggle } from "./mode-toggle";

/** Cabecera fija tipo cabecera de periódico. */
export function SiteNav() {
  const { currentUser, userDoc, loading } = useAuth();
  const pathname = usePathname();

  const links = [
    { href: "/dashboard", label: "Mis grupos", icon: LayoutGrid },
    { href: "/profile", label: "Perfil", icon: User },
    ...(isGlobalAdmin(userDoc)
      ? [{ href: "/admin", label: "Admin", icon: Shield }]
      : []),
  ];

  return (
    <header className="sticky top-0 z-40 h-14 print:hidden shrink-0 border-b-2 border-ink bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4">
        <Link href="/" className="group flex items-baseline gap-2">
          <span className="font-serif text-xl font-black tracking-tight sm:text-2xl">
            La Necroporra
          </span>
          <span className="text-blood transition-transform group-hover:rotate-12">
            †
          </span>
        </Link>

        <nav className="flex items-center gap-1">
          {!loading && currentUser
            ? links.map(({ href, label, icon: Icon }) => {
                const active = pathname.startsWith(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-label={label}
                    className={cn(
                      "flex h-9 items-center gap-2 rounded-sm px-2.5 text-sm hover:bg-accent sm:px-3",
                      active && "bg-primary text-primary-foreground hover:bg-primary"
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="hidden sm:inline">{label}</span>
                  </Link>
                );
              })
            : !loading && (
                <Link
                  href="/login"
                  className="flex h-9 items-center rounded-sm bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90"
                >
                  Entrar
                </Link>
              )}
          <ModeToggle />
        </nav>
      </div>
    </header>
  );
}
