// Tareas del servidor contra el emulador, simulando el calendario con `now`.
// Ejecutar con: npm run test:jobs
import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";

// Wikidata simulado (se puede cambiar entre ejecuciones)
const deaths = {};
const server = http.createServer((req, res) => {
  const ids = new URL(req.url, "http://x").searchParams.get("ids").split("|");
  const entities = {};
  for (const id of ids) {
    entities[id] = {
      id,
      claims: deaths[id] ? { P570: [{ mainsnak: { datavalue: { value: { time: deaths[id] } } } }] } : {},
    };
  }
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ entities }));
});
await new Promise((r) => server.listen(0, r));
process.env.WIKIDATA_API = `http://127.0.0.1:${server.address().port}/w/api.php`;
process.env.UNSUBSCRIBE_SECRET = "secreto-de-prueba";

const { initializeApp } = await import("firebase-admin/app");
const { getFirestore, FieldValue } = await import("firebase-admin/firestore");
const { runDaily } = await import("../src/server/daily.ts");
const { buildMonthlyDigests } = await import("../src/server/monthly.ts");
const { applyGroupSettings } = await import("../src/server/settings.ts");

initializeApp({ projectId: "demo-necroporra" });
const db = getFirestore();
const at = (s) => new Date(s);
const run = (now) => runDaily(db, { now: at(now) });
const get = async (p) => (await db.doc(p).get()).data();
const bet = (id) => ({ wikidataId: id, name: "Famoso " + id, status: "alive", age: 80 });
// Persona con `age` años el 1 de enero de 2027
const born = (age) => `${2026 - age}-06-15`;
const realBirths = { a: born(95), b: born(60), c: born(92), d: born(70), e: born(91), f: born(93), g: born(50), h: born(96) };
const pb = (id, age) => ({ wikidataId: id, name: id, status: "alive", birthDate: born(age) });
const fetcher = async (ids) => Object.fromEntries(ids.filter((i) => i in realBirths).map((i) => [i, realBirths[i]]));
const settings = (now, actorUid, s, extra = {}) =>
  applyGroupSettings(db, { groupId: "R", actorUid, settings: s, now: at(now), fetcher, ...extra });
const names = (list) => list.map((b) => b.wikidataId);

before(async () => {
  const set = (p, d) => db.doc(p).set(d);
  await set("groups/A", {
    id: "A", name: "Grupo A", status: "draft", season: 2027,
    deadline: at("2027-02-01T22:59:59Z"), createdAt: at("2026-12-02"),
    settings: { maxBets: 5 }, creatorId: "u1", activityLog: [],
  });
  for (const u of ["u1", "u2", "u3"]) {
    await set(`groups/A/members/${u}`, { role: u === "u1" ? "admin" : "member", points: 0, betCount: u === "u3" ? 0 : 1 });
    await set(`profiles/${u}`, { displayName: u.toUpperCase() });
    await set(`users/${u}`, { email: `${u}@x.com`, groups: ["A"], emailOptOut: u === "u2" });
  }
  await set("groups/A/lists/u1", { bets: [bet("Q1"), bet("Q2")] });
  await set("groups/A/lists/u2", { bets: [bet("Q3")] });
  // Grupo que nunca jugó: no debe pasar de temporada
  await set("groups/B", {
    id: "B", name: "Vacío", status: "finalizado", season: 2026,
    deadline: at("2026-01-15"), createdAt: at("2025-12-01"), creatorId: "u9", activityLog: [],
  });
  await set("groups/B/members/u9", { role: "admin", points: 0, betCount: 0 });
  // Creado antes de las reglas nuevas, con cierre el 31 de diciembre
  // Grupo con reglas de edad (cierra el 20 de enero)
  await set("groups/R", {
    id: "R", name: "Reglas", status: "draft", season: 2027,
    deadline: at("2027-01-20T22:59:59Z"), createdAt: at("2026-12-02"),
    settings: { maxBets: 4 }, creatorId: "r1", activityLog: [],
  });
  for (const u of ["r1", "r2", "r3"]) {
    await set(`groups/R/members/${u}`, { role: u === "r1" ? "admin" : "member", points: 0, betCount: 0 });
    await set(`profiles/${u}`, { displayName: u.toUpperCase() });
    await set(`users/${u}`, { email: `${u}@x.com`, groups: ["R"], emailOptOut: true });
  }
  const { d: _omit, ...noBirth } = pb("d", 70);
  void _omit;
  await set("groups/R/lists/r1", { bets: [pb("a", 95), pb("b", 60), pb("c", 92), { ...noBirth }] });
  await set("groups/R/lists/r2", { bets: [pb("e", 91), pb("f", 93), pb("g", 50)] });
  await set("groups/C", {
    id: "C", name: "Antiguo", status: "draft", season: 2027,
    deadline: at("2026-12-31T22:59:59Z"), createdAt: at("2026-11-20"), creatorId: "u9", activityLog: [],
  });
});

test("un plazo antes del 1 de enero se mueve al 1 de febrero", async () => {
  await run("2026-12-05T06:00:00Z");
  const c = await get("groups/C");
  assert.equal(c.deadline.toDate().toISOString(), "2027-02-01T22:59:59.999Z");
  assert.equal(c.status, "draft");
});

after(() => server.close());

test("reglas: solo los admins y solo configuraciones con sentido", async () => {
  await assert.rejects(settings("2026-12-05T10:00:00Z", "r2", { maxBets: 4, rules: [] }), /administradores/);
  await assert.rejects(
    settings("2026-12-05T10:00:00Z", "r1", {
      maxBets: 4, rules: [{ kind: "maxOver", age: 80, count: 1 }, { kind: "maxOver", age: 90, count: 2 }],
    }),
    /no cambia nada/
  );
});

test("reglas: la simulación cuenta el efecto sin tocar nada", async () => {
  const r = await settings("2026-12-05T10:00:00Z", "r1", { maxBets: 4, rules: [{ kind: "maxOver", age: 90, count: 1 }] }, { dryRun: true });
  assert.deepEqual(r, { target: "current", season: 2027, affectedLists: 2, removed: 2, dryRun: true });
  assert.equal((await get("groups/R")).settings.rules, undefined);
  assert.equal((await get("groups/R/lists/r1")).bets.length, 4);
});

test("reglas: al aplicarlas los que sobran pasan a fantasmas y se avisa", async () => {
  const r = await settings("2026-12-05T10:00:00Z", "r1", { maxBets: 4, rules: [{ kind: "maxOver", age: 90, count: 1 }] });
  assert.equal(r.target, "current");
  const g = await get("groups/R");
  assert.deepEqual(g.settings, { maxBets: 4, rules: [{ kind: "maxOver", age: 90, count: 1 }] });

  const l1 = await get("groups/R/lists/r1");
  assert.deepEqual(names(l1.bets), ["a", "b", "d"], "se va el segundo de 90+, no el último");
  assert.deepEqual(names(l1.ghosts), ["c"]);
  assert.equal(l1.ghosts[0].reason, "rules");
  assert.equal(l1.bets[2].birthDate, born(70), "rellena la fecha que faltaba");
  assert.equal((await get("groups/R/members/r1")).betCount, 3);

  const l2 = await get("groups/R/lists/r2");
  assert.deepEqual(names(l2.bets), ["e", "g"]);
  assert.deepEqual(names(l2.ghosts), ["f"]);

  const n1 = (await get("users/r1")).listNotices;
  assert.equal(n1.length, 1);
  assert.deepEqual(n1[0].names, ["c"]);
  assert.equal(n1[0].reason, "rules");
  assert.equal((await get("users/r3")).listNotices, undefined, "sin lista, sin aviso");
});

test("reglas: reducir el tamaño quita a los últimos (motivo: tamaño)", async () => {
  await settings("2026-12-06T10:00:00Z", "r1", { maxBets: 2, rules: [{ kind: "maxOver", age: 90, count: 1 }] });
  const l1 = await get("groups/R/lists/r1");
  assert.deepEqual(names(l1.bets), ["a", "b"]);
  assert.deepEqual(l1.ghosts.map((x) => `${x.wikidataId}:${x.reason}`), ["c:rules", "d:size"]);
  assert.equal((await get("users/r1")).listNotices.length, 2);
  const l2 = await get("groups/R/lists/r2");
  assert.deepEqual(names(l2.bets), ["e", "g"], "ya cabía");
});

test("reglas: a menos de 14 días del cierre se guardan para la temporada siguiente", async () => {
  const s = { maxBets: 3, rules: [{ kind: "minUnder", age: 70, count: 1 }] };
  const r = await settings("2027-01-10T10:00:00Z", "r1", s);
  assert.equal(r.target, "next");
  assert.equal(r.season, 2028);
  const g = await get("groups/R");
  assert.equal(g.settings.maxBets, 2, "la temporada actual no cambia");
  assert.deepEqual(g.nextSettings, s);
  // volver a las de ahora borra lo pendiente
  await settings("2027-01-11T10:00:00Z", "r1", { maxBets: 2, rules: [{ kind: "maxOver", age: 90, count: 1 }] });
  assert.equal((await get("groups/R")).nextSettings, undefined);
  await settings("2027-01-12T10:00:00Z", "r1", s);
});

test("al cerrar se rehacen las edades con Wikidata y se quita lo que no cumple", async () => {
  // r2 hace trampa: dice que "h" tiene 36 años (tiene 96)
  await db.doc("groups/R/lists/r2").update({
    bets: [pb("e", 91), { ...pb("h", 36) }],
  });
  const s = await runDaily(db, { now: at("2027-01-21T06:00:00Z"), birthDates: fetcher });
  assert.deepEqual(s.closed, ["Reglas"]);
  assert.deepEqual(s.trimmed, ["Reglas: r2 (-1)"]);
  const l2 = await get("groups/R/lists/r2");
  assert.deepEqual(names(l2.bets), ["e"]);
  assert.equal(l2.ghosts.find((x) => x.wikidataId === "h").reason, "close");
  assert.equal(l2.ghosts.find((x) => x.wikidataId === "h").birthDate, born(96));
  assert.equal((await get("groups/R/members/r2")).betCount, 1);
  assert.equal((await get("users/r2")).listNotices.at(-1).reason, "close");
  assert.equal((await get("groups/R")).closeCheckedSeason, 2027);

  const again = await runDaily(db, { now: at("2027-01-22T06:00:00Z"), birthDates: fetcher });
  assert.deepEqual(again.trimmed, [], "solo se revisa una vez");
});

test("si Wikidata falla al cerrar, se reintenta al día siguiente sin romper nada", async () => {
  await db.doc("groups/R").update({ closeCheckedSeason: FieldValue.delete() });
  const failing = async () => { throw new Error("caído"); };
  const s = await runDaily(db, { now: at("2027-01-23T06:00:00Z"), birthDates: failing });
  assert.deepEqual(s.trimmed, []);
  assert.equal((await get("groups/R")).closeCheckedSeason, undefined);
  await runDaily(db, { now: at("2027-01-24T06:00:00Z"), birthDates: fetcher });
  assert.equal((await get("groups/R")).closeCheckedSeason, 2027);
});

test("el plazo cierra solo y una muerte nueva queda pendiente", async () => {
  deaths.Q1 = "+2027-03-10T00:00:00Z"; // después del cierre: puntúa
  deaths.Q3 = "+2027-01-10T00:00:00Z"; // antes del cierre: no puntúa
  deaths.Q2 = "+2027-03-11T00:00:00Z"; // vandalismo: se retirará
  const s = await run("2027-03-12T06:00:00Z");
  assert.deepEqual(s.closed.sort(), ["Antiguo", "Grupo A"]);
  assert.equal(s.pending.length, 3);
  assert.equal((await get("groups/A")).status, "activo");
  assert.equal((await get("groups/A/members/u1")).points, 0);
  assert.equal((await get("deaths/Q1")).status, "pending");
});

test("a las 24 h sigue pendiente; el vandalismo retirado se descarta", async () => {
  delete deaths.Q2;
  const s = await run("2027-03-13T06:00:00Z");
  assert.deepEqual(s.confirmed, []);
  assert.deepEqual(s.rejected, ["Famoso Q2"]);
  assert.equal((await get("deaths/Q2")).status, "rejected");
});

test("a las 48 h se confirma, reparte puntos y crea la esquela", async () => {
  const s = await run("2027-03-14T06:00:01Z");
  assert.deepEqual(s.confirmed.sort(), ["Famoso Q1", "Famoso Q3"]);
  assert.equal((await get("groups/A/members/u1")).points, 1);
  assert.equal((await get("groups/A/members/u2")).points, 0, "murió antes del cierre");
  const ev = await get("groups/A/events/2027_Q1");
  assert.deepEqual(ev.owners, ["u1"]);
  assert.equal(ev.backfilled, false);
  assert.equal(await get("groups/A/events/2027_Q3"), undefined);
  assert.ok((await get("groups/A")).lastEventAt);
  const list = await get("groups/A/lists/u2");
  assert.equal(list.bets[0].status, "deceased");
});

test("repetir la tarea no cambia nada (idempotente)", async () => {
  const s = await run("2027-03-15T06:00:00Z");
  assert.equal(s.pointChanges, 0);
  assert.equal(s.newEvents, 0);
});

test("el 1 de diciembre el grupo pasa a 2028 y 2027 sigue puntuando", async () => {
  const s = await run("2027-12-01T06:00:00Z");
  assert.deepEqual(s.rolled.sort(), ["Grupo A (2027 → 2028)", "Reglas (2027 → 2028)"]);
  // Las reglas guardadas para 2028 se aplican al empezarla
  const r = await get("groups/R");
  assert.deepEqual(r.settings, { maxBets: 3, rules: [{ kind: "minUnder", age: 70, count: 1 }] });
  assert.equal(r.nextSettings, undefined);
  assert.deepEqual((await get("groups/R/seasons/2027")).rules, [{ kind: "maxOver", age: 90, count: 1 }]);
  const g = await get("groups/A");
  assert.equal(g.season, 2028);
  assert.equal(g.status, "draft");
  const arch = await get("groups/A/seasons/2027");
  assert.equal(arch.final, false);
  assert.equal(arch.standings.find((x) => x.uid === "u1").points, 1);
  assert.equal((await get("groups/A/lists/u1")), undefined);
  assert.equal((await get("groups/B")).season, 2026, "un grupo que nunca jugó no rueda");

  // Una muerte de diciembre cuenta para la temporada 2027 archivada
  deaths.Q2 = "+2027-12-10T00:00:00Z";
  await run("2027-12-11T06:00:00Z");
  const s2 = await run("2027-12-13T07:00:00Z");
  assert.deepEqual(s2.confirmed, ["Famoso Q2"]);
  const arch2 = await get("groups/A/seasons/2027");
  assert.equal(arch2.standings.find((x) => x.uid === "u1").points, 2);
  assert.ok(await get("groups/A/events/2027_Q2"));
});

test("el 1 de enero se cierra 2027 con ganador y se calculan los perfiles", async () => {
  const s = await run("2028-01-01T06:00:00Z");
  assert.ok(s.finalized.includes("Grupo A (2027)"));
  const arch = await get("groups/A/seasons/2027");
  assert.equal(arch.final, true);
  assert.deepEqual(arch.winnerIds, ["u1"]);

  const p = await get("profiles/u1");
  const ids = p.career.achievements.map((a) => a.id);
  for (const id of ["primera-sangre", "ojo-de-buitre", "francotirador", "campeon"]) {
    assert.ok(ids.includes(id), "falta el logro " + id + " (" + ids.join(",") + ")");
  }
  assert.ok(!ids.includes("pleno"), "pleno exige 3+ en la lista");
  assert.equal(p.career.totalPoints, 2);
  assert.equal(p.displayName, "U1", "no borra el nombre");
  const p2 = await get("profiles/u2");
  assert.ok(p2.career.achievements.some((a) => a.id === "ano-en-blanco"));

  const pop = await get("stats/popularity");
  assert.equal(pop.season, 2027);
  assert.equal(pop.counts.Q1, 1);
});

test("resumen mensual: solo grupos con puntos, sin quien se dio de baja", async () => {
  const { messages, groups } = await buildMonthlyDigests(db, { now: at("2028-01-01T09:00:00Z") });
  assert.deepEqual(groups, ["Grupo A"]);
  assert.deepEqual(messages.map((m) => m.to).sort(), ["u1@x.com", "u3@x.com"]);
  assert.match(messages[0].html, /Famoso Q2/);
  const none = await buildMonthlyDigests(db, { now: at("2027-12-01T09:00:00Z") });
  assert.equal(none.messages.length, 0, "en noviembre no hubo puntos");
});

test("modo prueba: un email por grupo y solo a la dirección indicada", async () => {
  const { messages } = await buildMonthlyDigests(db, {
    now: at("2028-01-15T09:00:00Z"),
    testTo: "admin@x.com",
  });
  assert.ok(messages.length >= 1);
  assert.ok(messages.every((m) => m.to === "admin@x.com"));
  assert.ok(messages.every((m) => m.subject.startsWith("[Prueba]")));
});

test("EMAIL_TEST_TO desvía cualquier envío a una sola dirección", async () => {
  const { sendEmails } = await import("../src/server/email.ts");
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    sent.push(...JSON.parse(init.body));
    return new Response("{}", { status: 200 });
  };
  process.env.RESEND_API_KEY = "test";
  process.env.EMAIL_TEST_TO = "yo@x.com";
  try {
    const msgs = [
      { to: "a@x.com", subject: "S", html: "", text: "" },
      { to: "b@x.com", subject: "S", html: "", text: "" },
    ];
    await sendEmails(msgs);
    assert.equal(sent.length, 1, "un único email por asunto");
    assert.equal(sent[0].to, "yo@x.com");
    assert.match(sent[0].subject, /^\[Prueba → a@x.com\]/);
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_TEST_TO;
  }
});

test("cada email lleva su enlace de baja firmado y la cabecera de un clic", async () => {
  const { validUnsubscribeToken } = await import("../src/server/unsubscribe.ts");
  const { messages } = await buildMonthlyDigests(db, { now: at("2028-01-01T09:00:00Z") });
  for (const m of messages) {
    const link = m.text.match(/\/baja\?u=([^&\s]+)&t=([^&\s]+)&k=monthly/);
    assert.ok(link, "sin enlace de baja");
    assert.ok(validUnsubscribeToken(decodeURIComponent(link[1]), link[2]));
    assert.match(m.headers["List-Unsubscribe"], /\/api\/unsubscribe\?u=/);
    assert.equal(m.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  }
  const u1 = messages.find((m) => m.to === "u1@x.com");
  const t = u1.text.match(/&t=([^&\s]+)/)[1];
  assert.equal(validUnsubscribeToken("u3", t), false, "el token de u1 no sirve para u3");
});

test("calendario del resumen de admin", async () => {
  const { adminDigestPeriod } = await import("../src/server/admin-digest.ts");
  const p = (s) => adminDigestPeriod(at(s));
  assert.equal(p("2026-12-07T06:00:00Z")?.kind, "semanal", "lunes de diciembre");
  assert.equal(p("2027-01-11T06:00:00Z")?.kind, "semanal", "lunes de enero");
  assert.equal(p("2026-12-08T06:00:00Z"), null, "martes de diciembre: nada");
  assert.equal(p("2027-02-01T06:00:00Z"), null, "1 de febrero: enero ya tuvo semanales");
  assert.equal(p("2027-02-08T06:00:00Z"), null, "lunes de febrero: nada");
  const mar = p("2027-03-01T06:00:00Z");
  assert.equal(mar?.kind, "mensual");
  assert.equal(mar?.label, "febrero de 2027");
  assert.equal(mar.since.toISOString(), "2027-01-31T23:00:00.000Z");
  assert.equal(p("2026-12-01T06:00:00Z")?.label, "noviembre de 2026", "1 dic: resumen de noviembre");
  assert.equal(p("2027-01-01T06:00:00Z"), null, "1 ene: diciembre ya tuvo semanales");
});

test("contenido del resumen de admin", async () => {
  const { buildAdminDigest } = await import("../src/server/admin-digest.ts");
  await db.doc("users/u1").update({ createdAt: at("2027-12-10"), role: "admin" });
  await db.doc("users/u2").update({ createdAt: at("2027-12-11") });
  const d = await buildAdminDigest(db, {
    since: at("2027-12-08"), until: at("2027-12-15"), kind: "semanal", label: "prueba",
  });
  assert.equal(d.stats.nuevosUsuarios, 2);
  assert.ok(d.stats.grupos >= 2);
  assert.match(d.html, /Altas nuevas/);
  assert.match(d.subject, /2 altas/);
});
