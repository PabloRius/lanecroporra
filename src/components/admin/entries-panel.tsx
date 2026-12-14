"use client";

import { db } from "@/lib/firebase/clientApp";
import { collection, getDocs, query, where } from "firebase/firestore";
import { useEffect, useState } from "react";

type Row = { source: string; visits: number; signups: number; logins: number };

const LABEL: Record<string, string> = {
  direct: "Directo / WhatsApp",
  invite: "Enlace de invitación",
  email: "Nuestros emails",
  push: "Avisos push",
  app: "App instalada",
  google: "Google",
  bing: "Bing",
};

/** De dónde llega la gente (últimos N días), a partir de entryStats. */
export function EntriesPanel({ days = 30 }: { days?: number }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [campaigns, setCampaigns] = useState<Array<[string, number]>>([]);
  const [landing, setLanding] = useState<Array<[string, number]>>([]);
  const [installs, setInstalls] = useState(0);

  useEffect(() => {
    const from = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date(Date.now() - days * 86400000));
    getDocs(query(collection(db, "entryStats"), where("day", ">=", from)))
      .then((snap) => {
        const acc = new Map<string, Row>();
        const camp = new Map<string, number>();
        const land = new Map<string, number>();
        let inst = 0;
        const add = (kind: "visits" | "signups" | "logins", obj: Record<string, number> | undefined) => {
          for (const [s, n] of Object.entries(obj ?? {})) {
            const r = acc.get(s) ?? { source: s, visits: 0, signups: 0, logins: 0 };
            r[kind] += n;
            acc.set(s, r);
          }
        };
        for (const d of snap.docs) {
          const x = d.data();
          add("visits", x.visit);
          add("signups", x.signup);
          add("logins", x.login);
          for (const k of ["signup", "login"]) {
            for (const [c, n] of Object.entries((x.campaign?.[k] ?? {}) as Record<string, number>)) camp.set(c, (camp.get(c) ?? 0) + n);
          }
          for (const [l, n] of Object.entries((x.landing ?? {}) as Record<string, number>)) land.set(l, (land.get(l) ?? 0) + n);
          for (const n of Object.values((x.install ?? {}) as Record<string, number>)) inst += n;
        }
        setInstalls(inst);
        setRows([...acc.values()].sort((a, b) => b.signups + b.logins + b.visits / 10 - (a.signups + a.logins + a.visits / 10)));
        setCampaigns([...camp].sort((a, b) => b[1] - a[1]));
        setLanding([...land].sort((a, b) => b[1] - a[1]));
      })
      .catch(() => setRows([]));
  }, [days]);

  return (
    <section className="border-b-2 border-ink py-8">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <h2 className="text-2xl font-black">De dónde viene la gente</h2>
        <span className="kicker">Últimos {days} días</span>
      </div>
      {!rows ? (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no hay datos: se empiezan a registrar con esta versión.</p>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[1fr_18rem]">
          <table className="w-full text-sm">
            <thead>
              <tr className="kicker text-right">
                <th className="py-2 text-left font-normal">Origen</th>
                <th className="font-normal">Visitas</th>
                <th className="font-normal">Altas</th>
                <th className="font-normal">Vueltas</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.source} className="border-t border-ink/30 text-right">
                  <td className="py-2 text-left">{LABEL[r.source] ?? r.source}</td>
                  <td className="num">{r.visits}</td>
                  <td className="num font-bold">{r.signups}</td>
                  <td className="num">{r.logins}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="space-y-5 text-sm">
            <div>
              <p className="kicker mb-1">Instalaciones de la app</p>
              <p className="num text-2xl font-black">{installs}</p>
              <p className="text-xs text-muted-foreground">Solo cuenta las de Chrome/Edge/Android; en iPhone no se puede saber.</p>
            </div>
            <div>
              <p className="kicker mb-1">Entradas desde emails y avisos</p>
              {campaigns.length ? (
                <ul>{campaigns.map(([c, n]) => <li key={c} className="flex justify-between"><span>{c}</span><span className="num">{n}</span></li>)}</ul>
              ) : (
                <p className="text-muted-foreground">Ninguna todavía.</p>
              )}
            </div>
            <div>
              <p className="kicker mb-1">Página de llegada</p>
              <ul>{landing.map(([l, n]) => <li key={l} className="flex justify-between"><span>{l}</span><span className="num">{n}</span></li>)}</ul>
            </div>
            <p className="text-xs text-muted-foreground">
              Visitas: sesiones sin contar quién. Altas: cuentas nuevas. Vueltas: usuarios que ya existían y entran.
              WhatsApp no avisa de dónde viene el enlace, así que sale como «Directo» salvo los de invitación.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
