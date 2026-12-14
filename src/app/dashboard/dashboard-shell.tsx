"use client";

import { AppPromo } from "@/components/app-promo";
import { ListNotices } from "@/components/list-notices";
import { ModerationNotices } from "@/components/moderation-notices";
import { useAuth } from "@/providers/auth-provider";
import { SidebarProvider } from "@/providers/sidebar-provider";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function DashboardShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const { currentUser, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !currentUser) router.replace("/login");
  }, [loading, currentUser, router]);

  if (loading || !currentUser) {
    return (
      <div className="flex flex-1 justify-center items-center">
        <Loader2 className="animate-spin" />
      </div>
    );
  }

  return (
    <SidebarProvider>
      {children}
      <ListNotices />
      <ModerationNotices />
      <AppPromo />
    </SidebarProvider>
  );
}
