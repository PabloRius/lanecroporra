#!/usr/bin/env node
/**
 * Prepara (y con --send envía) el resumen mensual por email.
 *   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json node scripts/monthly.mjs
 */
import { sendEmails } from "../src/server/email.ts";
import { buildMonthlyDigests } from "../src/server/monthly.ts";
import { initDb } from "./lib/admin.mjs";

const db = initDb();
const { messages, groups } = await buildMonthlyDigests(db, { log: console.log });
console.log(`${messages.length} emails para ${groups.length} grupos.`);
if (process.argv.includes("--send")) console.log(`Enviados: ${await sendEmails(messages, console.log)}`);
