"use client";

import { AuthCard } from "@/components/auth-card";
import { useAuth } from "@/providers/auth-provider";
import { Loader2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";

export default function LoginPageWrapped() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="animate-spin" />
        </div>
      }
    >
      <LoginPage />
    </Suspense>
  );
}

function LoginPage() {
  const { currentUser } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnUrl = searchParams.get("returnUrl");

  useEffect(() => {
    if (!currentUser) return;
    // Solo rutas internas: evita redirecciones abiertas a otros dominios
    const safe =
      returnUrl && returnUrl.startsWith("/") && !returnUrl.startsWith("//")
        ? returnUrl
        : "/dashboard";
    router.replace(safe);
  }, [currentUser, returnUrl, router]);

  return (
    <main className="paper flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <AuthCard />
      </div>
    </main>
  );
}
