// Emails del proceso diario, origen de las entradas y derechos RGPD, contra el emulador.
// Ejecutar con: npm run test:jobs (va después de jobs.test.mjs y empieza con la base vacía)
import assert from "node:assert/strict";
import { before, test } from "node:test";

process.env.UNSUBSCRIBE_SECRET = "secreto-de-prueba";
const { initializeApp, getApps } = await import("firebase-admin/app");
const { getFirestore } = await import("firebase-admin/firestore");
const { runNotifications } = await import("../src/server/notify.ts");
const { recordEntry, entryTotals, entryRows, purgeOldEntries } = await import("../src/server/entries.ts");
const { deleteAccount, exportAccount, updateAccount, DELETED_NAME } = await import("../src/server/account.ts");
const { wantsEmail, resolvePrefs, sanitizePrefs } = await import("../src/lib/email-prefs.ts");
const { classifyEntry } = await import("../src/lib/attribution.ts");

if (!getApps().length) initializeApp({ projectId: "demo-necroporra" });
const db = getFirestore();
const at = (s) => new Date(s);
const get = async (p) => (await db.doc(p).get()).data();
const set = (p, d) => db.doc(p).set(d);
const DAY = 86400000;
const DEADLINE = at("2027-01-20T22:59:00Z");

/** Envío simulado: guarda los mensajes */
function mailbox(ok = true) {
  const sent = [];
  const send = async (m) => {
    if (ok) sent.push(...m);
    return ok ? m.length : 0;
  };
  return { sent, send, to: (email) => sent.filter((m) => m.to === email) };
}

before(async () => {
  // La base empieza vacía (los tests de jobs dejan sus datos)
  await fetch("http://127.0.0.1:8080/emulator/v1/projects/demo-necroporra/databases/(default)/documents", { method: "DELETE" });

  const user = (uid, extra = {}) =>
    set(`users/${uid}`, { uid, email: `${uid}@x.com`, displayName: `Persona ${uid}`, createdAt: at("2026-06-01"), groups: [], status: "active", ...extra });
  await user("a");
  await user("b");
  await user("c", { emailPrefs: { reminders: false } });
  await user("d"); // sin grupo
  await user("e", { emailOptOut: true }); // sin grupo y sin emails
  await user("f", { createdAt: at("2027-01-12T20:00:00Z") }); // recién llegado, sin grupo
  for (const u of ["a", "b", "c", "d", "e", "f"]) await set(`profiles/${u}`, { displayName: `Persona ${u}` });

  await set("groups/G", {
    name: "Los de siempre", status: "draft", season: 2027, deadline: DEADLINE,
    createdAt: at("2026-12-01"), creatorId: "a", settings: { maxBets: 5 }, activityLog: [],
  });
  for (const [uid, n] of [["a", 0], ["b", 5], ["c", 2]]) {
    await set(`groups/G/members/${uid}`, { role: uid === "a" ? "admin" : "member", joinedAt: at("2026-12-02"), points: 0, betCount: n });
    await set(`groups/G/lists/${uid}`, { bets: Array.from({ length: n }, (_, i) => ({ wikidataId: `Q${i}`, name: `F${i}` })) });
  }
});

// ------------------------------------------------------------------ preferencias
test("preferencias: lo que falta cuenta como activado y el interruptor general manda", () => {
  assert.equal(wantsEmail({ email: "x@x.com" }, "deaths"), true);
  assert.equal(wantsEmail({ email: "x@x.com", emailPrefs: { deaths: false } }, "deaths"), false);
  assert.equal(wantsEmail({ email: "x@x.com", emailPrefs: { deaths: false } }, "monthly"), true);
  assert.equal(wantsEmail({ email: "x@x.com", emailOptOut: true }, "monthly"), false);
  assert.equal(wantsEmail({ email: "" }, "monthly"), false);
  assert.equal(wantsEmail(null, "monthly"), false);
  assert.deepEqual(resolvePrefs({ emailPrefs: { season: false } }), { deaths: true, reminders: true, season: false, monthly: true });
  assert.deepEqual(sanitizePrefs({ deaths: false, hack: true, monthly: "no" }), { deaths: false });
});

// ------------------------------------------------------------------ origen de entradas
test("origen: utm de nuestros emails, invitación, buscador, red social y directo", () => {
  const c = (url, ref = "") => classifyEntry(new URL(url), ref);
  assert.deepEqual(
    c("https://www.lanecroporra.com/dashboard/G/edit-list?utm_source=email&utm_medium=email&utm_campaign=reminder-7"),
    { source: "email", medium: "email", campaign: "reminder-7", referrer: null, landing: "dashboard" }
  );
  assert.equal(c("https://www.lanecroporra.com/invite/abc123").source, "invite");
  assert.equal(c("https://www.lanecroporra.com/invite/abc123").landing, "invite");
  assert.equal(c("https://www.lanecroporra.com/blog/x", "https://www.google.es/").source, "google");
  assert.equal(c("https://www.lanecroporra.com/blog/x", "https://www.google.es/").medium, "organic");
  assert.equal(c("https://www.lanecroporra.com/", "https://l.instagram.com/").source, "instagram");
  assert.equal(c("https://www.lanecroporra.com/", "https://www.lanecroporra.com/blog").source, "direct");
  assert.equal(c("https://www.lanecroporra.com/", "https://www.pablogrius.com/es/").medium, "referral");
});

test("origen: contadores por día, fila por usuario y origen del alta solo la primera vez", async () => {
  const now = at("2026-12-14T10:00:00Z");
  const entry = { source: "email", medium: "email", campaign: "season", landing: "dashboard" };
  await recordEntry(db, { kind: "visit", uid: null, entry: { source: "invite", medium: "link", landing: "invite" }, now });
  await recordEntry(db, { kind: "visit", uid: null, entry: { source: "invite", medium: "link", landing: "invite" }, now });
  await recordEntry(db, { kind: "signup", uid: "d", entry, now });
  await recordEntry(db, { kind: "signup", uid: "d", entry: { source: "google", medium: "organic", landing: "home" }, now });
  await recordEntry(db, { kind: "login", uid: "a", entry: { source: "x.y/../hack", medium: "?", landing: "home" }, now });

  const day = await get("entryStats/2026-12-14");
  assert.equal(day.visit.invite, 2);
  assert.equal(day.signup.email, 1);
  assert.equal(day.campaign.signup.season, 1);
  assert.equal(day.landing.invite, 2);
  assert.ok(Object.keys(day.login).every((k) => /^[a-z0-9_-]+$/.test(k)), "claves saneadas");
  assert.equal((await get("users/d")).signupSource.source, "email", "se queda el primero");

  const rows = entryRows(await entryTotals(db, at("2026-12-01"), at("2026-12-31")));
  assert.deepEqual(rows.find((r) => r.source === "invite"), { source: "invite", visits: 2, signups: 0, logins: 0 });

  await db.collection("entries").add({ uid: "a", kind: "login", at: at("2024-01-01"), source: "direct" });
  assert.equal(await purgeOldEntries(db, now), 1, "más de 24 meses se borra");
  assert.equal((await db.collection("entries").where("uid", "==", "d").get()).size, 2);
});

// ------------------------------------------------------------------ recordatorios y nueva temporada
test("a 7 días del cierre: recordatorio a quien no tiene la lista completa (y quiere)", async () => {
  const box = mailbox();
  const s = await runNotifications(db, { now: new Date(DEADLINE.getTime() - 7.5 * DAY), send: box.send, baseUrl: "https://t" });
  assert.equal(s.reminders, 1);
  const [m] = box.to("a@x.com");
  assert.match(m.subject, /Los de siempre/);
  assert.match(m.html, /tu lista está vacía/);
  assert.match(m.html, /utm_campaign=reminder-7/);
  assert.match(m.headers["List-Unsubscribe"], /k=reminders/);
  assert.equal(box.to("b@x.com").length, 0, "lista completa");
  assert.equal(box.to("c@x.com").length, 0, "desactivó los recordatorios");
  assert.deepEqual((await get("groups/G")).remindersSent, { season: 2027, stages: ["7"] });
});

test("nueva temporada: solo a quien no juega, quiere emails y no es recién llegado; una vez", async () => {
  // (el test anterior ya mandó la de "d": corre en diciembre)
  assert.equal((await get("users/d")).seasonInviteSent, 2027);
  assert.equal((await get("users/e")).seasonInviteSent, undefined, "sin emails");
  assert.equal((await get("users/f")).seasonInviteSent, undefined, "recién llegado");
  assert.equal((await get("users/a")).seasonInviteSent, undefined, "ya juega");

  const box = mailbox();
  const s = await runNotifications(db, { now: new Date(DEADLINE.getTime() - 7 * DAY), send: box.send });
  assert.equal(s.reminders, 0, "el de 7 días ya salió");
  assert.equal(s.season, 0, "la de temporada también");
});

test("si el envío falla no se marca nada y se reintenta", async () => {
  await db.doc("users/f").update({ createdAt: at("2026-11-01") });
  const failing = mailbox(false);
  await runNotifications(db, { now: at("2027-01-05T06:00:00Z"), send: failing.send });
  assert.equal((await get("users/f")).seasonInviteSent, undefined);
  const ok = mailbox();
  await runNotifications(db, { now: at("2027-01-05T06:00:00Z"), send: ok.send });
  assert.equal(ok.to("f@x.com").length, 1);
  assert.match(ok.to("f@x.com")[0].subject, /temporada 2027/);
  assert.equal((await get("users/f")).seasonInviteSent, 2027);
});

test("tope diario y fuera de plazo no sale el aviso de temporada", async () => {
  await db.doc("users/d").update({ seasonInviteSent: 2026 });
  const capped = mailbox();
  await runNotifications(db, { now: at("2027-01-06T06:00:00Z"), send: capped.send, seasonCap: 0 });
  assert.equal(capped.to("d@x.com").length, 0);
  const late = mailbox();
  await runNotifications(db, { now: at("2027-01-25T06:00:00Z"), send: late.send });
  assert.equal(late.to("d@x.com").length, 0, "pasado el 20 de enero");
});

test("el día antes del cierre: segundo recordatorio, una sola vez", async () => {
  const box = mailbox();
  const now = new Date(DEADLINE.getTime() - 20 * 3600000);
  await runNotifications(db, { now, send: box.send });
  assert.equal(box.to("a@x.com").length, 1);
  assert.match(box.to("a@x.com")[0].subject, /mañana/);
  const again = mailbox();
  await runNotifications(db, { now: new Date(now.getTime() + 3600000), send: again.send });
  assert.equal(again.sent.length, 0);
});

// ------------------------------------------------------------------ fallecimientos
test("fallecimiento: a todos los del grupo que lo quieren, destacando a quien suma", async () => {
  await db.doc("users/c").update({ emailPrefs: { deaths: false } });
  const box = mailbox();
  await runNotifications(db, {
    now: at("2027-03-01T06:00:00Z"),
    send: box.send,
    baseUrl: "https://t",
    deaths: [{ groupId: "G", groupName: "Los de siempre", season: 2027, name: "Famoso Uno", age: 91, diedAt: "2027-02-26", owners: ["b"] }],
  });
  assert.match(box.to("b@x.com")[0].subject, /Famoso Uno: \+1 para ti/);
  assert.match(box.to("b@x.com")[0].html, /\+1 para ti/);
  assert.match(box.to("a@x.com")[0].html, /\+1 para Persona b/);
  assert.match(box.to("a@x.com")[0].headers["List-Unsubscribe"], /k=deaths/);
  assert.match(box.to("a@x.com")[0].html, /utm_campaign=death/);
  assert.equal(box.to("c@x.com").length, 0, "desactivó los de fallecimientos");
});

// ------------------------------------------------------------------ RGPD
test("cambiar nombre y preferencias: validado y reflejado en el perfil público", async () => {
  await updateAccount(db, "a", { displayName: "  Ana   López ", emailPrefs: { monthly: false, hack: true } });
  assert.equal((await get("users/a")).displayName, "Ana López");
  assert.equal((await get("profiles/a")).displayName, "Ana López");
  assert.deepEqual((await get("users/a")).emailPrefs, { monthly: false });
  await assert.rejects(updateAccount(db, "a", { displayName: "x" }), /entre 2 y 40/);
});

test("borrar la cuenta: se va de todo, hereda el admin y se anonimiza el historial", async () => {
  // a: admin y creador de G (con b y c), único miembro de SOLO, ganador de 2026
  await set("groups/SOLO", { name: "Solo Ana", status: "draft", season: 2027, deadline: DEADLINE, creatorId: "a", inviteLink: "inv-solo", settings: { maxBets: 5 } });
  await set("groups/SOLO/members/a", { role: "admin", joinedAt: at("2026-12-01"), points: 0, betCount: 0 });
  await set("invites/inv-solo", { groupId: "SOLO", createdBy: "a", createdByName: "Ana López" });
  await set("invites/inv-g", { groupId: "G", createdBy: "a", createdByName: "Ana López" });
  await db.doc("groups/G").update({ winnerIds: ["a"], activityLog: [{ message: "Ana López ha creado el grupo", timestamp: at("2026-12-01") }] });
  await db.doc("groups/G/members/c").update({ joinedAt: at("2026-12-01T12:00:00Z") }); // c entró antes que b
  await set("groups/G/seasons/2026", { season: 2026, winnerIds: ["a"], standings: [{ uid: "a", displayName: "Ana López", points: 3 }, { uid: "b", displayName: "Persona b", points: 1 }] });
  await set("groups/G/events/2027_Q9", { name: "Famoso Uno", owners: ["a", "b"], candles: ["a", "c"] });

  const exported = await exportAccount(db, "a");
  assert.equal(exported.account.displayName, "Ana López");
  assert.deepEqual(exported.groups.map((g) => g.name).sort(), ["Los de siempre", "Solo Ana"]);
  assert.equal(exported.groups.find((g) => g.name === "Los de siempre").pastSeasons[0].mine.points, 3);
  assert.ok(exported.entries.length >= 1);

  let authDeleted = null;
  const r = await deleteAccount(db, "a", { deleteAuthUser: async (uid) => { authDeleted = uid; } });
  assert.deepEqual(r.groupsDeleted, ["Solo Ana"]);
  assert.deepEqual(r.groupsLeft, ["Los de siempre"]);
  assert.equal(authDeleted, "a");

  assert.equal(await get("groups/SOLO"), undefined);
  assert.equal(await get("groups/SOLO/members/a"), undefined);
  assert.equal(await get("invites/inv-solo"), undefined);
  assert.equal(await get("groups/G/members/a"), undefined);
  assert.equal(await get("groups/G/lists/a"), undefined);
  assert.equal((await get("groups/G/members/c")).role, "admin", "hereda quien lleva más tiempo");
  const g = await get("groups/G");
  assert.equal(g.creatorId, "c");
  assert.deepEqual(g.winnerIds, ["deleted"]);
  assert.equal(g.activityLog[0].message, `${DELETED_NAME} ha creado el grupo`);
  const season = await get("groups/G/seasons/2026");
  assert.deepEqual(season.standings[0], { uid: "deleted", displayName: DELETED_NAME, points: 3 });
  assert.deepEqual(season.winnerIds, ["deleted"]);
  assert.deepEqual((await get("groups/G/events/2027_Q9")).owners, ["deleted", "b"]);
  assert.deepEqual((await get("groups/G/events/2027_Q9")).candles, ["c"]);
  const inv = await get("invites/inv-g");
  assert.equal(inv.createdBy, "deleted");
  assert.equal(inv.createdByName, undefined);
  assert.equal(await get("users/a"), undefined);
  assert.equal(await get("profiles/a"), undefined);
  assert.equal((await db.collection("entries").where("uid", "==", "a").get()).size, 0);
  // Nada con su nombre en ningún sitio
  const dump = JSON.stringify((await db.collection("groups").doc("G").get()).data()) + JSON.stringify(season) + JSON.stringify(inv);
  assert.ok(!dump.includes("Ana López"));
});

// ------------------------------------------------------------------ avisos push
const push = await import("../src/server/push.ts");

test("push: cada uno según sus preferencias de push, aparte de las de email", async () => {
  // c no quiere emails de fallecimientos pero sí avisos; b al revés
  await db.doc("users/b").update({ pushPrefs: { deaths: false } });
  const subs = new Map([
    ["b", [{ id: "sb", uid: "b", endpoint: "https://push.example/b", keys: { p256dh: "k", auth: "a" } }]],
    ["c", [{ id: "sc", uid: "c", endpoint: "https://push.example/c", keys: { p256dh: "k", auth: "a" } }]],
  ]);
  const box = mailbox();
  const notes = [];
  const s = await runNotifications(db, {
    now: at("2027-03-02T06:00:00Z"),
    send: box.send,
    pushSubs: subs,
    sendPush: async (n) => (notes.push(...n), n.length),
    baseUrl: "https://t",
    deaths: [{ groupId: "G", groupName: "Los de siempre", season: 2027, name: "Famoso Dos", age: 88, diedAt: "2027-03-01", owners: ["c"] }],
  });
  assert.equal(box.to("b@x.com").length, 1, "b: email sí");
  assert.equal(box.to("c@x.com").length, 0, "c: email no");
  assert.deepEqual(notes.map((n) => n.uid), ["c"], "solo c recibe el aviso");
  const [n] = notes;
  assert.equal(n.title, "† Famoso Dos");
  assert.match(n.body, /\+1 para ti en «Los de siempre»/);
  assert.match(n.url, /utm_source=push&utm_medium=push&utm_campaign=death/);
  assert.match(n.mute, /\/api\/unsubscribe\?u=c&t=.+&k=deaths&ch=push/);
  assert.equal(s.pushes, 1);
});

test("push: si solo sale el aviso (sin email), el recordatorio también queda hecho", async () => {
  await set("groups/P", { name: "Push", status: "draft", season: 2028, deadline: at("2028-01-20T22:59:00Z"), creatorId: "c", settings: { maxBets: 5 } });
  await set("groups/P/members/c", { role: "admin", joinedAt: at("2027-12-01"), points: 0, betCount: 0 });
  await db.doc("users/c").update({ emailOptOut: true });
  const subs = new Map([["c", [{ id: "sc", uid: "c", endpoint: "https://push.example/c", keys: { p256dh: "k", auth: "a" } }]]]);
  const notes = [];
  const box = mailbox();
  await runNotifications(db, { now: at("2028-01-13T06:00:00Z"), send: box.send, pushSubs: subs, sendPush: async (n) => (notes.push(...n), n.length) });
  assert.equal(box.to("c@x.com").length, 0, "c tiene los emails apagados");
  const r = notes.find((n) => n.kind === "reminders");
  assert.match(r.title, /«Push» cierra el/);
  assert.match(r.body, /^Tu lista está vacía/);
  assert.match(r.url, /\/dashboard\/P\/edit-list\?utm_source=push/);
  assert.deepEqual((await get("groups/P")).remindersSent, { season: 2028, stages: ["7"] });
});

test("push: envío real a dispositivos; las suscripciones caducadas se borran", async () => {
  await set("pushSubs/ok1", { uid: "b", endpoint: "https://push.example/ok", keys: { p256dh: "k", auth: "a" } });
  await set("pushSubs/gone1", { uid: "b", endpoint: "https://push.example/gone", keys: { p256dh: "k", auth: "a" } });
  const subs = await push.subscriptionsByUid(db);
  const seen = [];
  const delivered = await push.sendPushes(
    db,
    [{ uid: "b", kind: "deaths", title: "t", body: "b", url: "/x", tag: "x" }],
    subs,
    {
      transport: async (sub, payload) => {
        seen.push(JSON.parse(payload));
        return sub.id === "gone1" ? { ok: false, gone: true, status: 410 } : { ok: true };
      },
    }
  );
  assert.equal(delivered, 1);
  assert.equal(seen.length, 2);
  assert.equal(seen[0].title, "t");
  assert.equal(await get("pushSubs/gone1"), undefined);
  assert.ok((await get("pushSubs/ok1")).lastOkAt);
});

test("push: guardar y quitar dispositivos (solo los propios, con datos válidos)", async () => {
  const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "BNc-x_y", auth: "zz-Y" } };
  await assert.rejects(push.saveSubscription(db, "d", { endpoint: "http://inseguro", keys: sub.keys }, null), /no válida/);
  await assert.rejects(push.saveSubscription(db, "d", { endpoint: sub.endpoint, keys: { p256dh: "<script>", auth: "a" } }, null), /no válida/);
  const ua = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36";
  const id = await push.saveSubscription(db, "d", sub, ua);
  assert.equal((await get(`pushSubs/${id}`)).device, "Chrome · Android");
  await push.removeSubscription(db, "b", sub.endpoint);
  assert.ok(await get(`pushSubs/${id}`), "b no puede quitar el de d");
  // el mismo navegador con otra cuenta: pasa a ser de la otra
  await push.saveSubscription(db, "f", sub, ua);
  assert.equal((await get(`pushSubs/${id}`)).uid, "f");
  await push.removeSubscription(db, "f", sub.endpoint);
  assert.equal(await get(`pushSubs/${id}`), undefined);
});

test("push: borrar la cuenta quita sus dispositivos y exportar los lista", async () => {
  await set("pushSubs/dev-d", { uid: "d", endpoint: "https://push.example/d", keys: { p256dh: "k", auth: "a" }, device: "Safari · iPhone/iPad", createdAt: at("2026-12-20") });
  const data = await exportAccount(db, "d");
  assert.deepEqual(data.pushDevices.map((p) => p.device), ["Safari · iPhone/iPad"]);
  assert.ok(!JSON.stringify(data.pushDevices).includes("push.example"), "sin claves ni dirección");
  await deleteAccount(db, "d");
  assert.equal(await get("pushSubs/dev-d"), undefined);
});

test("origen: campañas de push separadas de las de email e instalaciones anónimas", async () => {
  const now = at("2027-02-01T10:00:00Z");
  await recordEntry(db, { kind: "login", uid: "b", entry: { source: "push", medium: "push", campaign: "death", landing: "dashboard" }, now });
  await recordEntry(db, { kind: "install", uid: null, entry: { source: "app", medium: "pwa", landing: "dashboard" }, now });
  const day = await get("entryStats/2027-02-01");
  assert.equal(day.campaign.login["push-death"], 1);
  assert.equal(day.install.app, 1);
  const t = await entryTotals(db, at("2027-02-01"), at("2027-02-02"));
  assert.equal(t.install.app, 1);
});

// ------------------------------------------------------------------ moderación
const mod = await import("../src/server/moderation.ts");

test("moderación: aviso al creador, recordatorios al admin, sanción y desbloqueo", async () => {
  await db.doc("users/e").update({ role: "admin" });
  await db.doc("users/b").update({ groups: ["G"] });
  const t0 = at("2027-04-01T10:00:00Z");
  const box = mailbox();
  const pushes = [];
  const sendPush = async (n) => (pushes.push(...n), n.length);

  // 1. aviso
  const g = (await get("groups/G")).name;
  const r = await mod.warnGroup(db, { groupId: "G", reason: "Nombre no permitido.", days: 3, by: "e" }, { now: t0, send: box.send, sendPush, baseUrl: "https://t" });
  assert.equal(r.deadline.toISOString(), "2027-04-04T10:00:00.000Z");
  const m = (await get("groups/G")).moderation;
  assert.equal(m.status, "warned");
  assert.equal(m.originalName, g);
  const creator = (await get("groups/G")).creatorId;
  const notice = (await get(`users/${creator}`)).moderationNotices.G;
  assert.equal(notice.groupName, g);
  assert.equal(notice.reason, "Nombre no permitido.");
  const [mail] = box.to(`${creator}@x.com`);
  assert.match(mail.subject, /Tienes que cambiar el nombre/);
  assert.match(mail.html, /borraremos el grupo/);
  assert.equal(pushes[0].uid, creator);

  // 2. antes del plazo y sin cambios: nada para el admin
  const quiet = mailbox();
  assert.equal((await mod.moderationReminders(db, { now: at("2027-04-02T06:00:00Z"), send: quiet.send, sendPush })).notified, 0);

  // 3. cambia el nombre: aviso al admin, una vez
  await db.doc("groups/G").update({ name: "Los de siempre (bien)" });
  const renamed = mailbox();
  await mod.moderationReminders(db, { now: at("2027-04-02T06:00:00Z"), send: renamed.send, sendPush });
  assert.match(renamed.to("e@x.com")[0].text, /ahora se llama «Los de siempre \(bien\)»/);
  const again = mailbox();
  await mod.moderationReminders(db, { now: at("2027-04-03T06:00:00Z"), send: again.send, sendPush });
  assert.equal(again.sent.length, 0);

  // 4. vence el plazo: aviso al admin otra vez (una)
  const due = mailbox();
  await mod.moderationReminders(db, { now: at("2027-04-05T06:00:00Z"), send: due.send, sendPush });
  assert.match(due.to("e@x.com")[0].subject, /plazo\(s\) vencido/);
  assert.equal((await get("groups/G")).moderation.dueNotified, true);

  // 5. sanción: grupo fuera, creador bloqueado (también por email)
  const sanction = mailbox();
  const s = await mod.sanctionGroup(db, { groupId: "G", by: "e" }, { now: at("2027-04-05T09:00:00Z"), send: sanction.send });
  assert.equal(await get("groups/G"), undefined);
  assert.equal((await db.collection("groups/G/members").get()).size, 0);
  assert.equal((await db.collection("groups/G/lists").get()).size, 0);
  assert.ok(!(await get("users/b")).groups.includes("G"));
  const u = await get(`users/${creator}`);
  assert.equal(u.groupBan.groupName, "Los de siempre (bien)");
  assert.equal(u.moderationNotices.G, undefined);
  assert.equal((await get(`bans/${creator}@x.com`)).uid, creator);
  assert.match(sanction.to(`${creator}@x.com`)[0].subject, /Hemos borrado tu grupo/);
  assert.equal(s.creatorId, creator);

  // 6. desbloqueo
  await mod.unbanUser(db, creator);
  assert.equal((await get(`users/${creator}`)).groupBan, undefined);
  assert.equal(await get(`bans/${creator}@x.com`), undefined);
});

test("moderación: retirar el aviso quita la ventana al creador", async () => {
  await set("groups/M", { name: "Mal nombre", status: "draft", season: 2027, deadline: DEADLINE, creatorId: "f", settings: { maxBets: 5 } });
  const box = mailbox();
  await mod.warnGroup(db, { groupId: "M", by: "e" }, { now: at("2027-04-01T10:00:00Z"), send: box.send, sendPush: async () => 0 });
  assert.match((await get("groups/M")).moderation.reason, /nazismo/, "motivo por defecto");
  await mod.resolveGroup(db, { groupId: "M", by: "e" });
  assert.equal((await get("groups/M")).moderation.status, "resolved");
  assert.equal((await get("users/f")).moderationNotices.M, undefined);
  assert.equal((await mod.moderationReminders(db, { now: at("2027-04-10T06:00:00Z"), send: box.send })).notified, 0);
});

test("estadística pública: umbrales de anonimato y muertes del año", async () => {
  const { seasonPicks, publicTop, deathsOfYear } = await import("../src/server/public-stats.ts");
  const bet = (id, extra = {}) => ({ wikidataId: id, name: id.toUpperCase(), birthDate: "1930-06-01", ...extra });
  // 2 grupos actuales de 2031 + 1 grupo archivado
  await set("groups/PS1", { name: "a", season: 2031 });
  await set("groups/PS1/lists/u1", { bets: [bet("q1"), bet("q2"), bet("q1")] });
  await set("groups/PS1/lists/u2", { bets: [bet("q1"), bet("q3")] });
  await set("groups/PS2", { name: "b", season: 2031 });
  await set("groups/PS2/lists/u3", { bets: [bet("q1"), bet("q2", { status: "deceased", diedAt: "2031-03-02" })] });
  await set("groups/PS3", { name: "c", season: 2032 });
  await set("groups/PS3/seasons/2031", { standings: [{ bets: [bet("q2"), bet("q3")] }] });
  await set("groups/PS3/lists/u4", { bets: [bet("q9")] }); // otra temporada: no cuenta
  await set("deaths/q2", { status: "confirmed", name: "Q2", diedAt: "2031-03-02" });
  await set("deaths/q8", { status: "confirmed", name: "Q8", diedAt: "2030-05-02" });
  await set("deaths/q7", { status: "pending", name: "Q7", diedAt: "2031-05-02" });

  const sp = await seasonPicks(db, 2031);
  assert.equal(sp.lists, 4);
  assert.equal(sp.groups, 3);
  const by = Object.fromEntries(sp.picks.map((p) => [p.wikidataId, p]));
  assert.equal(by.q1.lists, 3); // duplicado dentro de la misma lista cuenta una vez
  assert.equal(by.q1.groups, 2);
  assert.equal(by.q2.lists, 3);
  assert.equal(by.q3.groups, 2);
  assert.equal(by.q9, undefined);
  assert.equal(by.q1.age, 100);
  // q3 sólo está en 2 listas: no se publica
  assert.deepEqual(publicTop(sp).map((p) => p.wikidataId), ["q1", "q2"]);
  // un famoso en 3 listas de un único grupo tampoco se publica
  assert.deepEqual(publicTop({ ...sp, picks: [{ ...by.q1, groups: 1 }] }), []);

  const deaths = await deathsOfYear(db, 2031, sp);
  assert.deepEqual(deaths.map((d) => [d.wikidataId, d.lists, d.age]), [["q2", 3, 100]]);
});
