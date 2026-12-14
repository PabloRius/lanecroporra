"use client";

import { PUSH_KINDS, resolvePushPrefs, type PushKind } from "@/lib/email-prefs";
import { disablePush, enablePush, pushState, useInstall, type PushState } from "@/lib/pwa";
import { cn } from "@/lib/utils";
import { UserDoc } from "@/models/User";
import type { User } from "firebase/auth";
import { BellRing, Check, Download, Loader2, Share, Smartphone, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

export const PUSH_KIND_INFO: Record<PushKind, { label: string; description: string }> = {
  deaths: { label: "Fallecimientos", description: "En cuanto se confirma la muerte de alguien de las listas de tus grupos." },
  reminders: { label: "Recordatorios de cierre", description: "Una semana y un día antes del cierre, si tu lista no está completa." },
  season: { label: "Nueva temporada", description: "Cuando abren las listas, si todavía no juegas esa temporada." },
};

type Device = { id: string; device: string; createdAt: string | null; current: boolean };

export function Switch({ checked, disabled, onChange, label }: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-6 w-11 shrink-0 rounded-full border-2 border-ink transition-colors disabled:opacity-40",
        checked ? "bg-ink" : "bg-card"
      )}
    >
      <span className={cn("absolute top-0.5 h-4 w-4 rounded-full transition-all", checked ? "left-[1.4rem] bg-card" : "left-0.5 bg-ink")} />
    </button>
  );
}

/** Instalar la app y avisos push: este dispositivo, tipos de aviso y dispositivos. */
export function PushSettings({ currentUser, user, reload }: { currentUser: User; user: UserDoc; reload: () => Promise<void> }) {
  const install = useInstall();
  const [state, setState] = useState<PushState | null>(null);
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const getToken = useCallback(() => currentUser.getIdToken(), [currentUser]);
  const prefs = resolvePushPrefs(user);
  const allOff = !!user.pushOptOut;

  const loadDevices = useCallback(async () => {
    try {
      const st = await pushState();
      setState(st);
      let endpoint = "";
      if (st === "on") {
        const reg = await navigator.serviceWorker.getRegistration("/");
        endpoint = (await reg?.pushManager.getSubscription())?.endpoint ?? "";
      }
      const res = await fetch(`/api/push?endpoint=${encodeURIComponent(endpoint)}`, {
        headers: { Authorization: `Bearer ${await getToken()}` },
      });
      setDevices(res.ok ? (await res.json()).devices : []);
    } catch {
      setDevices([]);
    }
  }, [getToken]);

  useEffect(() => {
    loadDevices();
  }, [loadDevices, install.installed]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo cambiar");
    } finally {
      setBusy(null);
    }
  };

  const toggleDevice = (on: boolean) =>
    run("device", async () => {
      if (on) {
        const st = await enablePush(getToken);
        if (st === "denied") toast.error("Has bloqueado las notificaciones. Actívalas en los ajustes del navegador.");
        else if (st === "on") toast.success("Avisos activados en este dispositivo");
      } else {
        await disablePush(getToken);
        toast.success("Avisos desactivados en este dispositivo");
      }
      await Promise.all([loadDevices(), reload()]);
    });

  const patch = (key: string, body: unknown, ok: string) =>
    run(key, async () => {
      const res = await fetch("/api/me", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${await getToken()}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "No se pudo guardar");
      await reload();
      toast.success(ok);
    });

  const remove = (d: Device) =>
    run(`rm-${d.id}`, async () => {
      if (d.current) await disablePush(getToken);
      else
        await fetch("/api/push", {
          method: "DELETE",
          headers: { Authorization: `Bearer ${await getToken()}`, "Content-Type": "application/json" },
          body: JSON.stringify({ id: d.id }),
        });
      await loadDevices();
      toast.success("Dispositivo quitado");
    });

  const test = () =>
    run("test", async () => {
      const res = await fetch("/api/push", {
        method: "POST",
        headers: { Authorization: `Bearer ${await getToken()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ test: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || "No ha llegado a ningún dispositivo");
      toast.success("Aviso de prueba enviado");
    });

  const hasDevices = (devices?.length ?? 0) > 0;

  return (
    <div id="avisos" className="scroll-mt-20 border-b border-ink py-6">
      <p className="kicker !text-foreground">App y avisos</p>
      <p className="mt-1 max-w-2xl text-xs text-muted-foreground">
        Instala La Necroporra en el móvil como una app más y te avisamos al momento cuando muera alguien de tus listas.
      </p>

      {/* Instalar */}
      <div className="mt-4 flex items-start gap-3 rounded-sm border-2 border-ink bg-card p-4">
        <Smartphone className="mt-0.5 h-5 w-5 shrink-0" />
        <div className="text-sm">
          {install.installed ? (
            <p className="flex items-center gap-1 font-medium">
              <Check className="h-4 w-4" /> Estás usando la app instalada.
            </p>
          ) : install.canPrompt ? (
            <>
              <p className="font-medium">Instálala en este dispositivo</p>
              <button
                onClick={() => run("install", async () => void (await install.prompt()))}
                className="mt-2 inline-flex h-9 items-center gap-2 rounded-sm bg-primary px-3 text-sm font-semibold text-primary-foreground"
              >
                <Download className="h-4 w-4" /> Instalar la app
              </button>
            </>
          ) : install.platform === "ios" ? (
            <>
              <p className="font-medium">Instálala en tu iPhone</p>
              <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-muted-foreground">
                <li>Abre lanecroporra.com en <strong className="text-foreground">Safari</strong>.</li>
                <li>
                  Toca <Share className="inline h-4 w-4 align-text-bottom" aria-label="Compartir" />{" "}
                  <strong className="text-foreground">Compartir</strong> y luego{" "}
                  <strong className="text-foreground">Añadir a pantalla de inicio</strong>.
                </li>
                <li>Abre la app desde el icono y activa aquí los avisos.</li>
              </ol>
              <p className="mt-1 text-xs text-muted-foreground">En iPhone los avisos solo funcionan desde la app instalada (iOS 16.4 o posterior).</p>
            </>
          ) : install.platform === "android" ? (
            <>
              <p className="font-medium">Instálala en tu móvil</p>
              <p className="text-muted-foreground">
                En el menú <strong className="text-foreground">⋮</strong> del navegador, toca{" "}
                <strong className="text-foreground">Instalar aplicación</strong> o <strong className="text-foreground">Añadir a pantalla de inicio</strong>.
              </p>
            </>
          ) : (
            <>
              <p className="font-medium">También en el ordenador</p>
              <p className="text-muted-foreground">
                En Chrome o Edge, pulsa el icono de instalar de la barra de direcciones. En el móvil, entra desde allí y la instalas igual.
              </p>
            </>
          )}
        </div>
      </div>

      {/* Este dispositivo */}
      <div className="mt-5 flex items-start justify-between gap-4">
        <div className="text-sm">
          <p className="flex items-center gap-1.5 font-medium">
            <BellRing className="h-4 w-4" /> Avisos en este dispositivo
          </p>
          <p className="text-xs text-muted-foreground">
            {state === null
              ? "Comprobando…"
              : state === "on"
                ? "Activados. Puedes elegir abajo de qué te avisamos."
                : state === "off"
                  ? "Desactivados."
                  : state === "denied"
                    ? "Has bloqueado las notificaciones de La Necroporra. Actívalas en los ajustes del navegador (o del móvil) y vuelve aquí."
                    : state === "needs-install"
                      ? "Primero instala la app (arriba) y actívalos desde ella."
                      : state === "unconfigured"
                        ? "Muy pronto."
                        : "Este navegador no admite avisos. Prueba con Chrome, Edge, Firefox o la app instalada."}
          </p>
        </div>
        {(state === "on" || state === "off") && (
          <Switch checked={state === "on"} disabled={busy !== null} label="Avisos en este dispositivo" onChange={toggleDevice} />
        )}
        {busy === "device" && <Loader2 className="h-5 w-5 animate-spin" />}
      </div>

      {/* Tipos */}
      <ul className={cn("mt-4 space-y-3", (!hasDevices || allOff) && "opacity-50")}>
        {PUSH_KINDS.map((k) => (
          <li key={k} className="flex items-start justify-between gap-4">
            <div className="text-sm">
              <p className="font-medium">{PUSH_KIND_INFO[k].label}</p>
              <p className="text-xs text-muted-foreground">{PUSH_KIND_INFO[k].description}</p>
            </div>
            <Switch
              checked={!allOff && prefs[k]}
              disabled={!hasDevices || busy !== null}
              label={`Avisos: ${PUSH_KIND_INFO[k].label}`}
              onChange={(on) =>
                patch(`push-${k}`, { pushPrefs: { [k]: on }, ...(on && allOff ? { pushOptOut: false } : {}) }, on ? "Activado" : "Desactivado")
              }
            />
          </li>
        ))}
      </ul>
      {!hasDevices && devices !== null && (
        <p className="mt-3 text-xs text-muted-foreground">Activa los avisos en algún dispositivo para elegir cuáles quieres.</p>
      )}

      {/* Dispositivos */}
      {hasDevices && (
        <div className="mt-5">
          <p className="kicker mb-2">Tus dispositivos con avisos</p>
          <ul className="divide-y divide-ink/20 border-y border-ink/20 text-sm">
            {devices!.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 py-2">
                <span>
                  {d.device}
                  {d.current && <span className="ml-2 kicker">este</span>}
                  {d.createdAt && (
                    <span className="block text-xs text-muted-foreground">
                      Desde el {new Date(d.createdAt).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}
                    </span>
                  )}
                </span>
                <button
                  onClick={() => remove(d)}
                  disabled={busy !== null}
                  aria-label={`Quitar ${d.device}`}
                  className="rounded-sm p-2 hover:bg-accent disabled:opacity-40"
                >
                  {busy === `rm-${d.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                </button>
              </li>
            ))}
          </ul>
          <button
            onClick={test}
            disabled={busy !== null}
            className="mt-3 inline-flex h-9 items-center gap-2 rounded-sm border-2 border-ink px-3 text-sm font-semibold hover:bg-accent disabled:opacity-40"
          >
            {busy === "test" ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />} Enviar un aviso de prueba
          </button>
        </div>
      )}
    </div>
  );
}
