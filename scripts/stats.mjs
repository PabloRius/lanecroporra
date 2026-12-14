#!/usr/bin/env node
/**
 * Estado de la app y embudo de uso. SOLO LECTURA: no escribe nada.
 * No imprime emails ni nombres de personas, solo cifras y nombres de grupo.
 *
 *   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json npm run stats
 *   ... --days=21     (ventana de "últimos días", por defecto 14)
 */
import { initDb, toDate } from "./lib/admin.mjs";
import { effectiveStatus, seasonFromDeadline } from "../src/lib/season.ts";

const daysArg = process.argv.find((a) => a.startsWith("--days="));
const DAYS = daysArg ? Number(daysArg.split("=")[1]) : 14;
const DAY = 86400_000;
const now = new Date();
const db = initDb();

const day = (d) => (d ? d.toISOString().slice(0, 10) : "?");
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "—");
const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};
const hours = (ms) => (ms == null ? "—" : ms < DAY ? `${Math.round(ms / 3600_000)} h` : `${(ms / DAY).toFixed(1)} días`);
const bump = (m, k, n = 1) => m.set(k, (m.get(k) ?? 0) + n);

const [usersSnap, groupsSnap, invitesSnap, profilesSnap, entryStatsSnap] = await Promise.all([
  db.collection("users").get(),
  db.collection("groups").get(),
  db.collection("invites").get(),
  db.collection("profiles").get(),
  db.collection("entryStats").get(),
]);

// ---------------------------------------------------------------- usuarios
const users = new Map();
for (const u of usersSnap.docs) {
  const d = u.data();
  users.set(u.id, {
    createdAt: toDate(d.createdAt),
    groups: Array.isArray(d.groups) ? d.groups : [],
    displayName: d.displayName,
    optOut: !!d.emailOptOut,
    notices: d.listNotices?.length ?? 0,
    status: d.status,
    signupSource: d.signupSource ?? null,
  });
}
const profileIds = new Set(profilesSnap.docs.map((p) => p.id));

// ---------------------------------------------------------------- grupos
const groupIds = new Set(groupsSnap.docs.map((g) => g.id));
const groups = [];
const membership = new Map(); // uid -> [{groupId, joinedAt, bets, updatedAt, open, maxBets}]
const invitesByGroup = new Map();
for (const i of invitesSnap.docs) bump(invitesByGroup, i.data().groupId);

for (const g of groupsSnap.docs) {
  const d = g.data();
  const [members, lists] = await Promise.all([g.ref.collection("members").get(), g.ref.collection("lists").get()]);
  const deadline = toDate(d.deadline);
  const season = typeof d.season === "number" ? d.season : deadline ? seasonFromDeadline(deadline) : null;
  const status = deadline ? effectiveStatus({ status: d.status, deadline, season, closedAt: toDate(d.closedAt) }, now) : d.status;
  const open = status === "draft";
  const maxBets = d.settings?.maxBets ?? null;
  const listByUid = new Map(lists.docs.map((l) => [l.id, l.data()]));

  const row = {
    id: g.id,
    name: d.name ?? "(sin nombre)",
    createdAt: toDate(d.createdAt),
    deadline,
    status,
    open,
    maxBets,
    rules: d.settings?.rules?.length ?? 0,
    members: members.size,
    withBets: 0,
    full: 0,
    ghosts: 0,
    invites: invitesByGroup.get(g.id) ?? 0,
    hasInviteLink: !!d.inviteLink,
    lastJoin: null,
    lastListEdit: null,
  };
  for (const m of members.docs) {
    const md = m.data();
    const list = listByUid.get(m.id);
    const bets = list?.bets?.length ?? 0;
    const updatedAt = toDate(list?.updatedAt);
    const joinedAt = toDate(md.joinedAt);
    if (bets > 0) row.withBets += 1;
    if (maxBets && bets >= maxBets) row.full += 1;
    if (list?.ghosts?.length) row.ghosts += 1;
    if (joinedAt && (!row.lastJoin || joinedAt > row.lastJoin)) row.lastJoin = joinedAt;
    if (updatedAt && (!row.lastListEdit || updatedAt > row.lastListEdit)) row.lastListEdit = updatedAt;
    if (!membership.has(m.id)) membership.set(m.id, []);
    membership.get(m.id).push({ groupId: g.id, joinedAt, bets, updatedAt, open, maxBets, viaInvite: !!md.inviteId, role: md.role });
  }
  groups.push(row);
}

// ---------------------------------------------------------------- embudo
const recent = (d) => d && now - d < DAYS * DAY;
const allUids = [...users.keys()];
const newUids = allUids.filter((u) => recent(users.get(u).createdAt));

function funnel(uids) {
  let inGroup = 0, anyBets = 0, fullList = 0, onlyEmpty = 0, partial = 0;
  for (const u of uids) {
    const ms = membership.get(u) ?? [];
    if (!ms.length) continue;
    inGroup += 1;
    if (ms.some((m) => m.bets > 0)) anyBets += 1;
    else onlyEmpty += 1;
    if (ms.some((m) => m.maxBets && m.bets >= m.maxBets)) fullList += 1;
    else if (ms.some((m) => m.bets > 0)) partial += 1;
  }
  return { total: uids.length, inGroup, anyBets, fullList, onlyEmpty, partial };
}
const fAll = funnel(allUids);
const fNew = funnel(newUids);

// tiempos
const signupToGroup = [];
const joinToFirstEdit = [];
for (const u of allUids) {
  const created = users.get(u).createdAt;
  const ms = (membership.get(u) ?? []).filter((m) => m.joinedAt);
  if (created && ms.length) signupToGroup.push(Math.min(...ms.map((m) => m.joinedAt - created)));
  for (const m of ms) if (m.bets > 0 && m.updatedAt) joinToFirstEdit.push(m.updatedAt - m.joinedAt);
}

// ---------------------------------------------------------------- incoherencias
const issues = [];
let staleRefs = 0, notMember = 0, noProfile = 0, noName = 0, noUserDoc = 0;
for (const [uid, u] of users) {
  for (const gid of u.groups) {
    if (!groupIds.has(gid)) staleRefs += 1;
    else if (!(membership.get(uid) ?? []).some((m) => m.groupId === gid)) notMember += 1;
  }
  if (!profileIds.has(uid)) noProfile += 1;
  if (!u.displayName) noName += 1;
}
for (const uid of membership.keys()) if (!users.has(uid)) noUserDoc += 1;
if (staleRefs) issues.push(`${staleRefs} referencias en users.groups a grupos que ya no existen`);
if (notMember) issues.push(`${notMember} referencias en users.groups a grupos donde la persona NO es miembro (posible unión a medias)`);
if (noUserDoc) issues.push(`${noUserDoc} miembros de grupos sin documento users/ (registro a medias)`);
if (noProfile) issues.push(`${noProfile} usuarios sin documento profiles/ (perfil público no creado)`);
if (noName) issues.push(`${noName} usuarios sin nombre visible`);

// ---------------------------------------------------------------- salida
const line = (s = "") => console.log(s);
line(`LA NECROPORRA · estado a ${now.toISOString().slice(0, 16).replace("T", " ")} UTC · ventana ${DAYS} días`);
line("=".repeat(72));
line(`Usuarios: ${users.size} (${newUids.length} nuevos en ${DAYS} días) · perfiles: ${profilesSnap.size} · sin email mensual: ${[...users.values()].filter((u) => u.optOut).length}`);
line(`Grupos: ${groups.length} · listas abiertas: ${groups.filter((g) => g.open).length} · invitaciones (enlaces): ${invitesSnap.size}`);

line("\nAltas por día:");
const byDay = new Map();
for (const u of newUids) bump(byDay, day(users.get(u).createdAt));
const groupsByDay = new Map();
for (const g of groups) if (recent(g.createdAt)) bump(groupsByDay, day(g.createdAt));
for (let i = DAYS - 1; i >= 0; i--) {
  const k = day(new Date(now - i * DAY));
  const n = byDay.get(k) ?? 0;
  line(`  ${k}  ${String(n).padStart(3)} ${"█".repeat(Math.min(n, 60))}${groupsByDay.get(k) ? `   (+${groupsByDay.get(k)} grupos)` : ""}`);
}

const showFunnel = (label, f) => {
  line(`\nEmbudo · ${label} (${f.total})`);
  line(`  1. Registrados                 ${String(f.total).padStart(4)}`);
  line(`  2. En algún grupo              ${String(f.inGroup).padStart(4)}  ${pct(f.inGroup, f.total)}   ← ${f.total - f.inGroup} se registraron y no están en ningún grupo`);
  line(`  3. Con al menos 1 famoso       ${String(f.anyBets).padStart(4)}  ${pct(f.anyBets, f.inGroup)}   ← ${f.onlyEmpty} están en grupo con la lista vacía`);
  line(`  4. Con alguna lista completa   ${String(f.fullList).padStart(4)}  ${pct(f.fullList, f.anyBets)}   (${f.partial} con lista a medias)`);
};
showFunnel("todos", fAll);
showFunnel(`nuevos ${DAYS} días`, fNew);

line(`\nTiempos (mediana): registro → entrar en grupo ${hours(median(signupToGroup))} · entrar → guardar lista ${hours(median(joinToFirstEdit))}`);

line("\nGrupos por número de miembros:");
const bySize = new Map();
for (const g of groups) bump(bySize, g.members >= 10 ? "10+" : String(g.members));
for (const k of ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10+"]) if (bySize.get(k)) line(`  ${k.padStart(3)} miembros: ${bySize.get(k)}`);
const solo = groups.filter((g) => g.members === 1);
line(`  → ${solo.length} grupos con solo su creador (${solo.filter((g) => g.invites || g.hasInviteLink).length} de ellos con enlace de invitación creado)`);

line("\nGrupos con listas abiertas (más miembros primero):");
line("  miembros · con famosos · completas · enlaces · reglas · cierre      · último movimiento · nombre");
for (const g of groups.filter((g) => g.open).sort((a, b) => b.members - a.members)) {
  const last = [g.lastJoin, g.lastListEdit].filter(Boolean).sort((a, b) => b - a)[0];
  line(
    `  ${String(g.members).padStart(8)} · ${String(g.withBets).padStart(11)} · ${String(g.full).padStart(9)} · ${String(g.invites).padStart(7)} · ${String(g.rules).padStart(6)} · ${day(g.deadline)} · ${day(last).padEnd(17)} · ${g.name}`
  );
}

const deadlines = new Map();
for (const g of groups.filter((g) => g.open)) bump(deadlines, day(g.deadline));
line("\nFechas de cierre elegidas: " + [...deadlines].sort().map(([d, n]) => `${d} (${n})`).join(", "));
const sizes = new Map();
for (const g of groups) bump(sizes, g.maxBets ?? "?");
line("Tamaño de lista: " + [...sizes].sort((a, b) => b[1] - a[1]).map(([s, n]) => `${s} famosos (${n})`).join(", "));
line(`Grupos con reglas de edad: ${groups.filter((g) => g.rules).length} · listas con fantasmas: ${groups.reduce((n, g) => n + g.ghosts, 0)} · usuarios con avisos sin leer: ${[...users.values()].filter((u) => u.notices).length}`);

line("\nPosibles problemas:");
if (!issues.length) line("  (ninguna incoherencia en los datos)");
for (const i of issues) line(`  ⚠ ${i}`);

// ---------------------------------------------------------------- origen
// Altas desde el 14/12/2026 (08:41): users.signupSource. Antes no se
// registraba; para esas se deduce algo de cómo entraron a su primer grupo.
const sourceLabel = (src) =>
  src.source === "email"
    ? `email (${src.campaign ?? "?"})`
    : src.source === "push"
    ? `aviso push (${(src.campaign ?? "?").replace(/^push-/, "")})`
    : src.medium === "organic"
    ? `buscador: ${src.source}`
    : src.medium === "social"
    ? `red social: ${src.source}`
    : src.medium === "referral"
    ? `otra web: ${src.source}`
    : src.source === "invite"
    ? "enlace de invitación"
    : src.source === "direct"
    ? "directo (o WhatsApp/apps sin referencia)"
    : src.source;
const guess = (uid) => {
  const ms = (membership.get(uid) ?? []).sort((a, b) => (a.joinedAt ?? 0) - (b.joinedAt ?? 0));
  if (!ms.length) return "sin dato · no está en ningún grupo";
  return ms[0].viaInvite ? "sin dato · entró a su grupo con invitación" : "sin dato · creó su propio grupo";
};
line(`\nDe dónde vienen las altas (nuevos ${DAYS} días):`);
const origins = new Map();
const landings = new Map();
for (const uid of newUids) {
  const src = users.get(uid).signupSource;
  bump(origins, src ? sourceLabel(src) : guess(uid));
  if (src) bump(landings, src.landing ?? "?");
}
for (const [k, n] of [...origins].sort((a, b) => b[1] - a[1])) line(`  ${String(n).padStart(4)}  ${k}`);
if (landings.size) line("  Página por la que entraron: " + [...landings].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(" · "));
line("  (\"sin dato\": se registraron antes de que existiera el registro de origen)");

const recentDays = entryStatsSnap.docs.map((d) => d.data()).filter((d) => d.day >= day(new Date(now - DAYS * DAY))).sort((a, b) => (a.day < b.day ? -1 : 1));
if (recentDays.length) {
  line("\nVisitas / altas / vueltas por origen (contadores diarios):");
  const tot = new Map();
  for (const d of recentDays) {
    for (const [kind, i] of [["visit", 0], ["signup", 1], ["login", 2]]) {
      for (const [src, n] of Object.entries(d[kind] ?? {})) {
        const r = tot.get(src) ?? [0, 0, 0];
        r[i] += n;
        tot.set(src, r);
      }
    }
  }
  line("  visitas · altas · vueltas · origen");
  for (const [src, [v, sgn, l]] of [...tot].sort((a, b) => b[1][1] - a[1][1] || b[1][0] - a[1][0])) {
    line(`  ${String(v).padStart(7)} · ${String(sgn).padStart(5)} · ${String(l).padStart(7)} · ${src}`);
  }
  const installs = recentDays.reduce((n, d) => n + Object.values(d.install ?? {}).reduce((a, b) => a + b, 0), 0);
  if (installs) line(`  Instalaciones de la app: ${installs}`);
}
