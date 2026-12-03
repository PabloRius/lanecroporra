#!/usr/bin/env node
/**
 * Ejecuta a mano la tarea diaria (la misma que lanza Vercel Cron cada día):
 * cierres por plazo, detección de muertes con 48 h de confirmación, puntos,
 * esquelas, paso de temporada, popularidad y perfiles públicos.
 *
 *   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json npm run sync            # simulación
 *   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json npm run sync -- --apply  # aplica
 */
import { runDaily } from "../src/server/daily.ts";
import { initDb } from "./lib/admin.mjs";

const apply = process.argv.includes("--apply");
const db = initDb();
const summary = await runDaily(db, { dryRun: !apply, log: (m) => console.log(m) });

console.log(`
Pendientes de confirmar: ${summary.pending.join(", ") || "—"}
Confirmados: ${summary.confirmed.join(", ") || "—"}
Descartados: ${summary.rejected.join(", ") || "—"}
Puntuaciones que cambian: ${summary.pointChanges}
Esquelas nuevas: ${summary.newEvents}
Temporadas cerradas: ${summary.finalized.join(", ") || "—"}
Pasan de temporada: ${summary.rolled.join(", ") || "—"}
Perfiles públicos actualizados: ${summary.profiles}

${summary.writes} escrituras ${apply ? "aplicadas" : "pendientes (simulación; añade --apply para escribir)"}.`);
