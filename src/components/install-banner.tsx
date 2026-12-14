"use client";

import { detectBrowser, installGuide, type Browser } from "@/lib/install-guide";
import { useInstall } from "@/lib/pwa";
import { ChevronDown, Download, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { InstallSteps } from "./install-steps";

const KEY = "necroporra:installBanner";
const QUIET_DAYS = 14;
const SKIP = ["/baja", "/legal"];

/**
 * En el móvil, una barra pequeña abajo: "instala la app", con los pasos de su
 * navegador (o el botón de instalar si el navegador lo ofrece). Se cierra y no
 * vuelve a salir en dos semanas.
 */
export function InstallBanner() {
  const pathname = usePathname();
  const install = useInstall();
  const [browser, setBrowser] = useState<Browser | null>(null);
  const [show, setShow] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const b = detectBrowser(navigator.userAgent, navigator.maxTouchPoints);
    setBrowser(b);
    let quiet = true;
    try {
      quiet = Date.now() - Number(localStorage.getItem(KEY) ?? 0) < QUIET_DAYS * 86400000;
    } catch {}
    if (b === "desktop" || quiet) return;
    const t = setTimeout(() => setShow(true), 4000);
    return () => clearTimeout(t);
  }, []);

  if (!show || !browser || install.installed || SKIP.some((p) => pathname?.startsWith(p))) return null;

  const close = () => {
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {}
    setShow(false);
  };
  const guide = installGuide(browser);

  return (
    <div
      role="region"
      aria-label="Instalar la app"
      className="fixed inset-x-2 bottom-2 z-50 mx-auto max-w-md rounded-sm border-2 border-ink bg-card text-sm shadow-[3px_3px_0_0_var(--color-ink,#1c1a17)]"
      style={{ marginBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="flex items-center gap-3 p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/icon-192.png" alt="" className="h-10 w-10 shrink-0 rounded-md" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-tight">Instala La Necroporra</p>
          <p className="text-xs leading-tight text-muted-foreground">Como una app, gratis y sin tienda. Con avisos cuando muera alguien.</p>
        </div>
        {install.canPrompt ? (
          <button
            onClick={async () => {
              if (await install.prompt()) close();
            }}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-sm bg-primary px-3 font-semibold text-primary-foreground"
          >
            <Download className="h-4 w-4" /> Instalar
          </button>
        ) : (
          <button
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-sm bg-primary px-3 font-semibold text-primary-foreground"
          >
            Cómo <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        )}
        <button onClick={close} aria-label="Cerrar" className="-mr-1 shrink-0 rounded-sm p-1 hover:bg-accent">
          <X className="h-4 w-4" />
        </button>
      </div>
      {open && !install.canPrompt && (
        <div className="border-t border-ink/30 px-3 pb-3 pt-2 text-muted-foreground">
          <p className="kicker mb-1">En {guide.where}</p>
          <InstallSteps guide={guide} />
        </div>
      )}
    </div>
  );
}
