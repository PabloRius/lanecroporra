// Tests de las reglas de Firestore. Ejecutar con:  npm run test:rules
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  Timestamp,
  updateDoc,
  deleteDoc,
  writeBatch,
  deleteField,
} from "firebase/firestore";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";

let env;
const now = Timestamp.now();
// Temporada siguiente: plazo el 15 de enero (siempre en el futuro y antes del tope)
const SEASON = new Date().getFullYear() + 1;
const future = Timestamp.fromDate(new Date(`${SEASON}-01-15T12:00:00Z`));
const past = Timestamp.fromDate(new Date(Date.now() - 86400000));
const bet = (id) => ({ type: "person", name: id, wikidataId: id, status: "alive" });

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-necroporra",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
});

after(async () => env?.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const user = (uid, extra = {}) =>
      setDoc(doc(db, "users", uid), {
        uid, email: `${uid}@x.com`, displayName: uid, createdAt: now,
        groups: [], role: "user", status: "active", tier: "free",
        createdGroupsCount: 0, ...extra,
      });
    await user("alice", { groups: ["g1"], createdGroupsCount: 1 });
    await user("bob", { groups: ["g1"] });
    await user("carol");
    await user("dave", { groups: ["g2"], createdGroupsCount: 1 });
    await user("root", { role: "admin" });

    // g1 sin `season` (como un grupo antiguo): así los tests de edición no
    // dependen de la fecha en que se ejecuten.
    const group = (id, creator, status, inviteLink, season = SEASON) =>
      setDoc(doc(db, "groups", id), {
        id, name: id, description: "", status, deadline: future,
        ...(season ? { season } : {}),
        creatorId: creator, createdAt: now, settings: { maxBets: 3 },
        activityLog: [], inviteLink,
      });
    await group("g1", "alice", "draft", "inv1", null);
    await group("g3", "alice", "draft", "inv3", 2100);
    await setDoc(doc(db, "groups", "g3", "members", "alice"), { role: "admin", joinedAt: now, points: 0, betCount: 0 });
    await setDoc(doc(db, "groups", "g3", "members", "bob"), { role: "member", joinedAt: now, points: 0, betCount: 0 });
    await group("g2", "dave", "activo", "inv2");
    await setDoc(doc(db, "invites", "inv1"), { groupId: "g1", createdBy: "alice", createdAt: now });
    await setDoc(doc(db, "invites", "inv2"), { groupId: "g2", createdBy: "dave", createdAt: now });
    await setDoc(doc(db, "invites", "old"), { groupId: "g1", createdBy: "alice", createdAt: now });

    const member = (g, uid, role) =>
      setDoc(doc(db, "groups", g, "members", uid), { role, joinedAt: now, points: 0, betCount: 1 });
    await member("g1", "alice", "admin");
    await member("g1", "bob", "member");
    await member("g2", "dave", "admin");
    await member("g2", "bob", "member");
    await setDoc(doc(db, "groups", "g1", "lists", "alice"), { bets: [bet("Q1")] });
    await setDoc(doc(db, "groups", "g1", "lists", "bob"), { bets: [bet("Q2")] });
    await setDoc(doc(db, "groups", "g2", "lists", "dave"), { bets: [bet("Q3")] });
    await setDoc(doc(db, "groups", "g2", "lists", "bob"), { bets: [bet("Q4")] });
    await setDoc(doc(db, "review-record", "Q1"), { status: "alive", createdAt: now });
  });
});

const as = (uid) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();

describe("users", () => {
  test("no puedes hacerte admin ni pro", async () => {
    await assertFails(updateDoc(doc(as("bob"), "users/bob"), { role: "admin" }));
    await assertFails(updateDoc(doc(as("bob"), "users/bob"), { tier: "pro" }));
    await assertFails(updateDoc(doc(as("bob"), "users/bob"), { victories: 9 }));
    await assertSucceeds(updateDoc(doc(as("bob"), "users/bob"), { displayName: "Bobby" }));
  });

  test("no puedes bajar tu contador de grupos creados a mano", async () => {
    await assertFails(updateDoc(doc(as("alice"), "users/alice"), { createdGroupsCount: 0 }));
  });

  test("los datos privados (email) no son públicos", async () => {
    await assertFails(getDoc(doc(as("bob"), "users/alice")));
    await assertSucceeds(getDoc(doc(as("bob"), "users/bob")));
    await assertFails(getDocs(collection(as("bob"), "users")));
    await assertSucceeds(getDocs(collection(as("root"), "users")));
  });

  test("al registrarte no puedes elegir rol", async () => {
    const base = { uid: "eve", email: "e", displayName: "e", createdAt: now, groups: [], status: "active", tier: "free" };
    await assertFails(setDoc(doc(as("eve"), "users/eve"), { ...base, role: "admin" }));
    await assertSucceeds(setDoc(doc(as("eve"), "users/eve"), { ...base, role: "user" }));
  });

  test("perfil público: legible por todos, editable solo por uno mismo", async () => {
    await assertSucceeds(setDoc(doc(as("bob"), "profiles/bob"), { displayName: "Bob", photoURL: null }));
    await assertFails(setDoc(doc(as("bob"), "profiles/alice"), { displayName: "x" }));
    await assertSucceeds(getDoc(doc(as("carol"), "profiles/bob")));
  });
});

describe("miembros y puntos", () => {
  test("un miembro no puede tocarse los puntos ni el rol", async () => {
    await assertFails(updateDoc(doc(as("bob"), "groups/g1/members/bob"), { points: 99 }));
    await assertFails(updateDoc(doc(as("bob"), "groups/g1/members/bob"), { role: "admin" }));
    await assertSucceeds(updateDoc(doc(as("bob"), "groups/g1/members/bob"), { betCount: 2 }));
  });

  test("un admin de grupo no puede degradar al creador", async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      updateDoc(doc(ctx.firestore(), "groups/g1/members/bob"), { role: "admin" })
    );
    await assertFails(updateDoc(doc(as("bob"), "groups/g1/members/alice"), { role: "member" }));
    await assertSucceeds(updateDoc(doc(as("bob"), "groups/g1/members/alice"), { points: 1 }));
  });

  test("admin global puede corregir puntos", async () => {
    await assertSucceeds(updateDoc(doc(as("root"), "groups/g2/members/bob"), { points: 1 }));
  });

  test("los no miembros no ven a los miembros", async () => {
    await assertFails(getDocs(collection(as("carol"), "groups/g1/members")));
    await assertSucceeds(getDocs(collection(as("bob"), "groups/g1/members")));
  });

  test("el creador no puede abandonar; un miembro sí", async () => {
    await assertFails(deleteDoc(doc(as("alice"), "groups/g1/members/alice")));
    await assertSucceeds(deleteDoc(doc(as("bob"), "groups/g1/members/bob")));
  });
});

describe("invitaciones", () => {
  const join = (uid, group, inviteId, role = "member") => {
    const db = as(uid);
    const b = writeBatch(db);
    b.set(doc(db, "groups", group, "members", uid), {
      role, joinedAt: now, points: 0, betCount: 0, inviteId,
    });
    b.update(doc(db, "users", uid), { groups: arrayUnion(group) });
    b.update(doc(db, "groups", group), {
      activityLog: arrayUnion({ message: `${uid} se unió`, timestamp: now }),
    });
    return b.commit();
  };

  test("unirse con la invitación vigente funciona", async () => {
    await assertSucceeds(join("carol", "g1", "inv1"));
  });

  test("no puedes entrar como admin", async () => {
    await assertFails(join("carol", "g1", "inv1", "admin"));
  });

  test("no sirve la invitación de otro grupo", async () => {
    await assertFails(join("carol", "g1", "inv2"));
  });

  test("no sirve una invitación revocada", async () => {
    await assertFails(join("carol", "g1", "old"));
  });

  test("no puedes unirte a un grupo ya empezado", async () => {
    await assertFails(join("carol", "g2", "inv2"));
  });

  test("la vista previa es pública pero no se pueden listar", async () => {
    await assertSucceeds(getDoc(doc(anon(), "invites/inv1")));
    await assertFails(getDocs(collection(anon(), "invites")));
    await assertFails(getDocs(collection(as("bob"), "invites")));
  });

  test("solo un admin del grupo crea invitaciones", async () => {
    const inv = { groupId: "g1", createdBy: "bob", createdAt: now };
    await assertFails(setDoc(doc(as("bob"), "invites/x"), inv));
    await assertSucceeds(setDoc(doc(as("alice"), "invites/y"), { ...inv, createdBy: "alice" }));
  });
});

describe("listas", () => {
  test("en draft solo ves tu propia lista", async () => {
    await assertSucceeds(getDoc(doc(as("bob"), "groups/g1/lists/bob")));
    await assertFails(getDoc(doc(as("bob"), "groups/g1/lists/alice")));
    await assertFails(getDocs(collection(as("bob"), "groups/g1/lists")));
    // ni siquiera el admin del grupo
    await assertFails(getDoc(doc(as("alice"), "groups/g1/lists/bob")));
  });

  test("con el juego empezado los miembros ven todas", async () => {
    await assertSucceeds(getDocs(collection(as("bob"), "groups/g2/lists")));
    await assertFails(getDocs(collection(as("carol"), "groups/g2/lists")));
  });

  test("editar tu lista: solo en draft y sin pasarte del máximo", async () => {
    const mine = doc(as("bob"), "groups/g1/lists/bob");
    await assertSucceeds(setDoc(mine, { bets: [bet("Q2"), bet("Q5")] }));
    await assertFails(setDoc(mine, { bets: [bet("a"), bet("b"), bet("c"), bet("d")] }));
    await assertFails(setDoc(doc(as("bob"), "groups/g2/lists/bob"), { bets: [bet("Q9")] }));
    await assertFails(setDoc(doc(as("bob"), "groups/g1/lists/alice"), { bets: [] }));
  });

  test("admin del grupo puede marcar fallecidos con el juego activo", async () => {
    await assertSucceeds(
      updateDoc(doc(as("dave"), "groups/g2/lists/bob"), {
        bets: [{ ...bet("Q4"), status: "deceased" }],
      })
    );
    await assertFails(
      updateDoc(doc(as("dave"), "groups/g2/lists/bob"), { bets: [] })
    );
  });
});

describe("grupos", () => {
  test("solo los admins editan el grupo y el estado avanza en orden", async () => {
    await assertFails(updateDoc(doc(as("bob"), "groups/g1"), { name: "hack" }));
    await assertSucceeds(updateDoc(doc(as("alice"), "groups/g1"), { name: "nuevo" }));
    await assertFails(updateDoc(doc(as("alice"), "groups/g1"), { status: "finalizado" }));
    await assertFails(updateDoc(doc(as("alice"), "groups/g1"), { creatorId: "bob" }));
    await assertSucceeds(updateDoc(doc(as("alice"), "groups/g1"), { status: "activo", closedAt: now }));
  });

  const create = (uid, id, count) => {
    const db = as(uid);
    const b = writeBatch(db);
    b.set(doc(db, "groups", id), {
      id, name: "G", description: "", status: "draft", deadline: future, season: SEASON,
      creatorId: uid, createdAt: now, settings: { maxBets: 10 }, activityLog: [],
    });
    b.set(doc(db, "groups", id, "members", uid), { role: "admin", joinedAt: now, points: 0, betCount: 0 });
    b.update(doc(db, "users", uid), { groups: arrayUnion(id), createdGroupsCount: count });
    return b.commit();
  };

  test("límite de grupos del plan gratuito", async () => {
    await assertSucceeds(create("carol", "c1", 1));
    await assertFails(create("carol", "c2", 2));
    await assertFails(create("alice", "a2", 2));
  });

  test("no puedes crear un grupo sin subir el contador", async () => {
    await assertFails(create("carol", "c1", 0));
  });

  test("moderación: bloqueado no crea grupos, ni con otra cuenta del mismo email", async () => {
    const createAs = (db, uid, id) => {
      const b = writeBatch(db);
      b.set(doc(db, "groups", id), {
        id, name: "G", description: "", status: "draft", deadline: future, season: SEASON,
        creatorId: uid, createdAt: now, settings: { maxBets: 10 }, activityLog: [],
      });
      b.set(doc(db, "groups", id, "members", uid), { role: "admin", joinedAt: now, points: 0, betCount: 0 });
      b.update(doc(db, "users", uid), { groups: arrayUnion(id), createdGroupsCount: 1 });
      return b.commit();
    };
    const carol = env.authenticatedContext("carol", { email: "Carol@X.com" }).firestore();
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), "bans/carol@x.com"), { reason: "nombre", uid: "carol-vieja" })
    );
    await assertFails(createAs(carol, "carol", "c1"));
    // el bloqueo en la ficha también basta (y el usuario no se lo puede quitar)
    const dave = env.authenticatedContext("dave", { email: "dave@x.com" }).firestore();
    await env.withSecurityRulesDisabled((ctx) =>
      updateDoc(doc(ctx.firestore(), "users/dave"), { groupBan: { reason: "x" }, createdGroupsCount: 0 })
    );
    await assertFails(updateDoc(doc(dave, "users/dave"), { groupBan: deleteField() }));
    await assertFails(createAs(dave, "dave", "d9"));
    // sin bloqueo, sí
    const carolOk = env.authenticatedContext("carol", { email: "otra@x.com" }).firestore();
    await assertSucceeds(createAs(carolOk, "carol", "c2"));
    // y nadie lee la lista de bloqueados ni toca la moderación del grupo
    await assertFails(getDoc(doc(as("carol"), "bans/carol@x.com")));
    await assertFails(updateDoc(doc(as("alice"), "groups/g1"), { moderation: null }));
  });

  test("solo el creador borra el grupo, y recupera su hueco", async () => {
    const dbBob = as("bob");
    await assertFails(deleteDoc(doc(dbBob, "groups/g1")));

    const db = as("alice");
    const b = writeBatch(db);
    b.delete(doc(db, "invites/inv1"));
    b.delete(doc(db, "groups/g1/members/alice"));
    b.delete(doc(db, "groups/g1"));
    b.update(doc(db, "users/alice"), {
      groups: [], createdGroupsCount: 0, lastDeletedGroupId: "g1",
    });
    await assertSucceeds(b.commit());
    await assertSucceeds(create("alice", "a2", 1));
  });

  test("no puedes leer todos los grupos salvo admin global", async () => {
    await assertFails(getDocs(collection(as("bob"), "groups")));
    await assertSucceeds(getDocs(collection(as("root"), "groups")));
    await assertSucceeds(getDoc(doc(as("carol"), "groups/g1")));
  });
});

describe("review-record", () => {
  test("cualquiera registra un famoso vivo, solo admins lo matan", async () => {
    await assertSucceeds(setDoc(doc(as("bob"), "review-record/Q9"), { status: "alive", createdAt: now }));
    await assertFails(setDoc(doc(as("bob"), "review-record/Q8"), { status: "deceased", createdAt: now }));
    await assertFails(updateDoc(doc(as("bob"), "review-record/Q1"), { status: "deceased" }));
    await assertSucceeds(updateDoc(doc(as("root"), "review-record/Q1"), { status: "deceased" }));
  });

  test("entradas del índice solo para tus propios grupos", async () => {
    await assertSucceeds(setDoc(doc(as("bob"), "review-record/Q1/lists/bob_g1"), { userId: "bob", groupId: "g1" }));
    // idempotente
    await assertSucceeds(setDoc(doc(as("bob"), "review-record/Q1/lists/bob_g1"), { userId: "bob", groupId: "g1" }));
    await assertFails(setDoc(doc(as("carol"), "review-record/Q1/lists/carol_g1"), { userId: "carol", groupId: "g1" }));
    await assertFails(setDoc(doc(as("bob"), "review-record/Q1/lists/alice_g1"), { userId: "alice", groupId: "g1" }));
  });
});

// Reproducen las escrituras exactas que hace src/lib/firestore/*
describe("flujos de la app", () => {
  const log = (m) => arrayUnion({ message: m, timestamp: now });

  test("guardar lista (lista + betCount en el mismo batch)", async () => {
    const db = as("bob");
    const b = writeBatch(db);
    b.set(doc(db, "groups/g1/lists/bob"), { bets: [bet("Q2"), bet("Q7")], updatedAt: now });
    b.update(doc(db, "groups/g1/members/bob"), { betCount: 2 });
    await assertSucceeds(b.commit());
    await assertSucceeds(setDoc(doc(db, "review-record/Q7"), { createdAt: now, status: "alive" }));
    await assertSucceeds(setDoc(doc(db, "review-record/Q7/lists/bob_g1"), { userId: "bob", groupId: "g1" }));
    await assertSucceeds(deleteDoc(doc(db, "review-record/Q7/lists/bob_g1")));
  });

  test("generar invitación nueva revocando la anterior", async () => {
    const db = as("alice");
    const b = writeBatch(db);
    b.set(doc(db, "invites/inv9"), {
      groupId: "g1", createdAt: now, createdBy: "alice", createdByName: "Alice", groupName: "g1", groupDescription: "",
    });
    b.delete(doc(db, "invites/inv1"));
    b.update(doc(db, "groups/g1"), { inviteLink: "inv9" });
    await assertSucceeds(b.commit());
    await assertSucceeds(updateDoc(doc(db, "invites/inv9"), { groupName: "x", groupDescription: "y" }));
  });

  test("expulsar a un miembro", async () => {
    const db = as("alice");
    const b = writeBatch(db);
    b.delete(doc(db, "groups/g1/lists/bob"));
    b.delete(doc(db, "groups/g1/members/bob"));
    b.update(doc(db, "groups/g1"), { activityLog: log("bob fue expulsado") });
    await assertSucceeds(b.commit());
  });

  test("abandonar el grupo", async () => {
    const db = as("bob");
    const b = writeBatch(db);
    b.delete(doc(db, "groups/g1/lists/bob"));
    b.delete(doc(db, "groups/g1/members/bob"));
    b.update(doc(db, "users/bob"), { groups: [] });
    await assertSucceeds(b.commit());
  });

  test("cerrar listas, recalcular y finalizar", async () => {
    const db = as("alice");
    await assertSucceeds(updateDoc(doc(db, "groups/g1"), {
      status: "activo", closedAt: now, activityLog: log("Listas cerradas"),
    }));
    await assertSucceeds(getDocs(collection(db, "groups/g1/lists")));
    await assertSucceeds(updateDoc(doc(db, "groups/g1/members/bob"), { points: 1 }));
    await assertSucceeds(updateDoc(doc(db, "groups/g1"), {
      status: "finalizado", finishedAt: now, winnerIds: ["bob"], activityLog: log("fin"),
    }));
  });

  test("borrar grupo en draft con miembros (pasos 1-3 de deleteGroup)", async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), "review-record/Q2/lists/bob_g1"), { userId: "bob", groupId: "g1" })
    );
    const db = as("alice");
    // el admin limpia el índice de otro miembro
    await assertSucceeds(deleteDoc(doc(db, "review-record/Q2/lists/bob_g1")));
    const b1 = writeBatch(db);
    b1.delete(doc(db, "groups/g1/lists/alice"));
    b1.delete(doc(db, "groups/g1/lists/bob"));
    b1.delete(doc(db, "groups/g1/members/bob"));
    await assertSucceeds(b1.commit());
    const b2 = writeBatch(db);
    b2.delete(doc(db, "invites/inv1"));
    b2.delete(doc(db, "groups/g1/members/alice"));
    b2.delete(doc(db, "groups/g1"));
    b2.update(doc(db, "users/alice"), { groups: [], createdGroupsCount: 0, lastDeletedGroupId: "g1" });
    await assertSucceeds(b2.commit());
  });

  test("revisión automática de fallecimientos (admin global)", async () => {
    const db = as("root");
    await assertSucceeds(getDocs(collection(db, "review-record")));
    await assertSucceeds(getDocs(collection(db, "review-record/Q1/lists")));
    await assertSucceeds(getDoc(doc(db, "groups/g2/lists/bob")));
    const b = writeBatch(db);
    b.update(doc(db, "groups/g2/lists/bob"), {
      bets: [{ ...bet("Q4"), status: "deceased", diedAt: "2026-01-01" }], updatedAt: now,
    });
    b.update(doc(db, "groups/g2/members/bob"), { points: 1 });
    b.update(doc(db, "groups/g2"), { activityLog: log("Q4 ha fallecido") });
    await assertSucceeds(b.commit());
    await assertSucceeds(setDoc(doc(db, "review-record/Q1"), { status: "deceased", updatedAt: now }, { merge: true }));
  });

  test("barra lateral: comprobar membresía de un grupo ajeno no rompe", async () => {
    // getGroupSummary lee el miembro propio; si no existe, devuelve null
    await assertSucceeds(getDoc(doc(as("carol"), "groups/g1/members/carol")));
    await assertFails(getDoc(doc(as("carol"), "groups/g1/members/bob")));
  });
});

describe("plazos y temporadas", () => {
  const expire = () =>
    env.withSecurityRulesDisabled((ctx) =>
      updateDoc(doc(ctx.firestore(), "groups/g1"), { deadline: past })
    );

  test("al vencer el plazo nadie edita listas ni se une, y las listas se ven", async () => {
    await expire();
    await assertFails(setDoc(doc(as("bob"), "groups/g1/lists/bob"), { bets: [bet("Q2")] }));
    await assertFails(updateDoc(doc(as("bob"), "groups/g1/members/bob"), { betCount: 0 }));
    await assertSucceeds(getDoc(doc(as("bob"), "groups/g1/lists/alice")));
    const db = as("carol");
    const b = writeBatch(db);
    b.set(doc(db, "groups/g1/members/carol"), { role: "member", joinedAt: now, points: 0, betCount: 0, inviteId: "inv1" });
    b.update(doc(db, "groups/g1"), { activityLog: arrayUnion({ message: "x", timestamp: now }) });
    await assertFails(b.commit());
  });

  test("la fecha límite no puede pasar del 1 de febrero", async () => {
    const late = Timestamp.fromDate(new Date(`${SEASON}-02-10T12:00:00Z`));
    await assertFails(updateDoc(doc(as("alice"), "groups/g1"), { deadline: late, season: SEASON }));
    const early = Timestamp.fromDate(new Date(`${SEASON - 1}-12-20T12:00:00Z`));
    await assertFails(updateDoc(doc(as("alice"), "groups/g1"), { deadline: early, season: SEASON }));
    const ok = Timestamp.fromDate(new Date(`${SEASON}-02-01T20:00:00Z`));
    await assertSucceeds(updateDoc(doc(as("alice"), "groups/g1"), { deadline: ok, season: SEASON }));
  });

  test("no se puede crear un grupo con plazo vencido o más allá del tope", async () => {
    const db = as("carol");
    const mk = (deadline) => {
      const b = writeBatch(db);
      b.set(doc(db, "groups/cx"), {
        id: "cx", name: "G", description: "", status: "draft", deadline, season: SEASON,
        creatorId: "carol", createdAt: now, settings: { maxBets: 10 }, activityLog: [],
      });
      b.set(doc(db, "groups/cx/members/carol"), { role: "admin", joinedAt: now, points: 0, betCount: 0 });
      b.update(doc(db, "users/carol"), { createdGroupsCount: 1 });
      return b.commit();
    };
    await assertFails(mk(past));
    await assertFails(mk(Timestamp.fromDate(new Date(`${SEASON}-03-01T12:00:00Z`))));
    await assertSucceeds(mk(future));
  });

  test("finalizar, archivar y empezar la temporada siguiente", async () => {
    const db = as("dave");
    await assertSucceeds(setDoc(doc(db, "groups/g2/seasons/" + SEASON), {
      season: SEASON, standings: [{ uid: "bob", points: 1 }], winnerIds: ["bob"],
    }));
    await assertSucceeds(updateDoc(doc(db, "groups/g2"), { status: "finalizado", finishedAt: now, winnerIds: ["bob"] }));
    await assertSucceeds(getDoc(doc(as("bob"), "groups/g2/seasons/" + SEASON)));
    await assertFails(getDoc(doc(as("carol"), "groups/g2/seasons/" + SEASON)));
    await assertFails(setDoc(doc(as("bob"), "groups/g2/seasons/" + SEASON), { season: 1 }));

    const next = SEASON + 1;
    const b = writeBatch(db);
    b.delete(doc(db, "groups/g2/lists/bob"));
    b.delete(doc(db, "groups/g2/lists/dave"));
    b.update(doc(db, "groups/g2/members/bob"), { points: 0, betCount: 0 });
    b.update(doc(db, "groups/g2"), {
      season: next, status: "draft", closedAt: null, finishedAt: null, winnerIds: [],
      deadline: Timestamp.fromDate(new Date(`${next}-02-01T22:00:00Z`)),
    });
    await assertSucceeds(b.commit());
  });

  test("no se puede volver a draft sin cambiar de temporada", async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      updateDoc(doc(ctx.firestore(), "groups/g2"), { status: "finalizado" })
    );
    await assertFails(updateDoc(doc(as("dave"), "groups/g2"), { status: "draft" }));
  });

  test("estadísticas globales solo para admins", async () => {
    const { collectionGroup, getDocs: gd } = await import("firebase/firestore");
    await assertSucceeds(gd(collectionGroup(as("root"), "seasons")));
    await assertFails(gd(collectionGroup(as("bob"), "seasons")));
  });
});

describe("ventanas de la temporada", () => {
  test("antes del 1 de diciembre no se pueden hacer listas (pero sí unirse)", async () => {
    await assertFails(setDoc(doc(as("bob"), "groups/g3/lists/bob"), { bets: [bet("Q1")] }));
    await assertFails(updateDoc(doc(as("bob"), "groups/g3/members/bob"), { betCount: 1 }));
  });

  test("no se pueden cerrar las listas antes del 1 de enero", async () => {
    await assertFails(updateDoc(doc(as("alice"), "groups/g3"), { status: "activo", closedAt: now }));
  });

  test("ni crear un grupo con cierre en diciembre", async () => {
    const db = as("carol");
    const b = writeBatch(db);
    b.set(doc(db, "groups/cy"), {
      id: "cy", name: "G", description: "", status: "draft", season: SEASON,
      deadline: Timestamp.fromDate(new Date(`${SEASON - 1}-12-31T12:00:00Z`)),
      creatorId: "carol", createdAt: now, settings: { maxBets: 10 }, activityLog: [],
    });
    b.set(doc(db, "groups/cy/members/carol"), { role: "admin", joinedAt: now, points: 0, betCount: 0 });
    b.update(doc(db, "users/carol"), { createdGroupsCount: 1 });
    await assertFails(b.commit());
  });
});

describe("esquelas, velas, perfiles y estadísticas", () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, "groups/g2/events/e1"), { type: "death", owners: ["bob"], candles: ["dave"] });
      await setDoc(doc(db, "profiles/bob"), { displayName: "Bob", photoURL: null, career: { totalPoints: 3 } });
      await setDoc(doc(db, "stats/popularity"), { season: 2026, counts: { Q1: 3 } });
      await setDoc(doc(db, "deaths/Q1"), { status: "pending" });
    });
  });

  test("un miembro solo enciende o apaga su propia vela", async () => {
    const db = as("bob");
    await assertSucceeds(updateDoc(doc(db, "groups/g2/events/e1"), { candles: ["dave", "bob"] }));
    await assertSucceeds(updateDoc(doc(db, "groups/g2/events/e1"), { candles: ["dave"] }));
    await assertFails(updateDoc(doc(db, "groups/g2/events/e1"), { candles: [] })); // apagar la de otro
    await assertFails(updateDoc(doc(db, "groups/g2/events/e1"), { candles: ["dave", "carol"] }));
    await assertFails(updateDoc(doc(db, "groups/g2/events/e1"), { owners: ["bob", "dave"] }));
    await assertFails(updateDoc(doc(as("carol"), "groups/g2/events/e1"), { candles: ["dave", "carol"] }));
    await assertFails(getDoc(doc(as("carol"), "groups/g2/events/e1")));
  });

  test("solo admins crean esquelas a mano", async () => {
    const ev = { type: "death", owners: [], candles: [] };
    await assertFails(setDoc(doc(as("bob"), "groups/g2/events/e2"), ev));
    await assertSucceeds(setDoc(doc(as("dave"), "groups/g2/events/e2"), ev));
  });

  test("nadie puede inventarse su carrera en el perfil público", async () => {
    await assertFails(updateDoc(doc(as("bob"), "profiles/bob"), { "career.totalPoints": 99 }));
    await assertSucceeds(updateDoc(doc(as("bob"), "profiles/bob"), { displayName: "Bobby" }));
    await assertSucceeds(getDoc(doc(as("carol"), "profiles/bob")));
  });

  test("estadísticas legibles, muertes pendientes solo para admins", async () => {
    await assertSucceeds(getDoc(doc(as("carol"), "stats/popularity")));
    await assertFails(setDoc(doc(as("root"), "stats/popularity"), { counts: {} }));
    await assertFails(getDoc(doc(as("bob"), "deaths/Q1")));
    await assertSucceeds(getDoc(doc(as("root"), "deaths/Q1")));
    await assertFails(setDoc(doc(as("root"), "deaths/Q1"), { status: "confirmed" }));
  });

  test("cada uno decide si recibe el email mensual", async () => {
    await assertSucceeds(updateDoc(doc(as("bob"), "users/bob"), { emailOptOut: true }));
    await assertFails(updateDoc(doc(as("bob"), "users/alice"), { emailOptOut: true }));
  });

  test("en diciembre un grupo en juego puede pasar ya a la temporada siguiente", async () => {
    // g2: temporada SEASON en juego. El paso solo vale desde el 1/12/SEASON,
    // que en el momento del test aún no ha llegado.
    await assertFails(
      updateDoc(doc(as("dave"), "groups/g2"), {
        status: "draft", season: SEASON + 1,
        deadline: Timestamp.fromDate(new Date(`${SEASON + 1}-02-01T20:00:00Z`)),
      })
    );
    // Un grupo antiguo (temporada de hace años) sí puede
    await env.withSecurityRulesDisabled((ctx) =>
      updateDoc(doc(ctx.firestore(), "groups/g2"), { season: 2020 })
    );
    await assertSucceeds(
      updateDoc(doc(as("dave"), "groups/g2"), {
        status: "draft", season: SEASON,
        deadline: Timestamp.fromDate(new Date(`${SEASON}-01-20T12:00:00Z`)),
      })
    );
  });
});

describe("reglas de edad, fantasmas y avisos", () => {
  const rules = [{ kind: "maxOver", age: 90, count: 2 }];

  test("el admin no puede cambiar tamaño ni reglas desde el navegador (lo hace el servidor)", async () => {
    await assertFails(updateDoc(doc(as("alice"), "groups/g1"), { settings: { maxBets: 10 } }));
    await assertFails(updateDoc(doc(as("alice"), "groups/g1"), { settings: { maxBets: 3, rules } }));
    await assertFails(updateDoc(doc(as("alice"), "groups/g1"), { nextSettings: { maxBets: 5, rules: [] } }));
    // el resto de ajustes sigue funcionando
    await assertSucceeds(updateDoc(doc(as("alice"), "groups/g1"), { description: "hola" }));
  });

  test("se puede crear un grupo con reglas (como mucho 6)", async () => {
    const mk = (id, settings) => {
      const db = as("carol");
      const b = writeBatch(db);
      b.set(doc(db, "groups", id), {
        id, name: "G", description: "", status: "draft", deadline: future, season: SEASON,
        creatorId: "carol", createdAt: now, settings, activityLog: [],
      });
      b.set(doc(db, "groups", id, "members", "carol"), { role: "admin", joinedAt: now, points: 0, betCount: 0 });
      b.update(doc(db, "users", "carol"), { groups: arrayUnion(id), createdGroupsCount: 1 });
      return b.commit();
    };
    await assertFails(mk("r0", { maxBets: 10, rules: Array(7).fill(rules[0]) }));
    await assertFails(mk("r1", { maxBets: 10, rules, extra: 1 }));
    await assertSucceeds(mk("r2", { maxBets: 10, rules }));
  });

  test("al empezar temporada se aplican las reglas guardadas para ella, y solo esas", async () => {
    const next = SEASON + 1;
    await env.withSecurityRulesDisabled((ctx) =>
      updateDoc(doc(ctx.firestore(), "groups/g2"), {
        status: "finalizado", nextSettings: { maxBets: 5, rules },
      })
    );
    const base = {
      season: next, status: "draft", closedAt: null, finishedAt: null, winnerIds: [],
      deadline: Timestamp.fromDate(new Date(`${next}-02-01T22:00:00Z`)),
    };
    const { deleteField } = await import("firebase/firestore");
    // reglas distintas a las guardadas: no
    await assertFails(updateDoc(doc(as("dave"), "groups/g2"), {
      ...base, settings: { maxBets: 50, rules: [] }, nextSettings: deleteField(),
    }));
    // dejar nextSettings sin borrar: no
    await assertFails(updateDoc(doc(as("dave"), "groups/g2"), { ...base, settings: { maxBets: 5, rules } }));
    await assertSucceeds(updateDoc(doc(as("dave"), "groups/g2"), {
      ...base, settings: { maxBets: 5, rules }, nextSettings: deleteField(),
    }));
  });

  test("tu lista puede llevar fantasmas", async () => {
    const mine = doc(as("bob"), "groups/g1/lists/bob");
    const ghost = { ...bet("Q7"), reason: "rules", removedAt: "2026-12-10T00:00:00Z" };
    await assertSucceeds(setDoc(mine, { bets: [bet("Q2")], ghosts: [ghost] }));
    await assertFails(setDoc(mine, { bets: [bet("Q2")], ghosts: [ghost], hack: true }));
    await assertFails(setDoc(mine, { bets: [], ghosts: Array(101).fill(ghost) }));
  });

  test("los avisos de listas: el usuario solo puede descartarlos", async () => {
    const notice = { groupId: "g1", groupName: "g1", season: SEASON, reason: "rules", names: ["X"], at: now };
    await env.withSecurityRulesDisabled((ctx) =>
      updateDoc(doc(ctx.firestore(), "users/bob"), { listNotices: [notice] })
    );
    await assertFails(updateDoc(doc(as("bob"), "users/bob"), { listNotices: [notice, notice] }));
    await assertFails(updateDoc(doc(as("alice"), "users/bob"), { listNotices: [] }));
    await assertSucceeds(updateDoc(doc(as("bob"), "users/bob"), { listNotices: [] }));
    // y no puede crearlos de la nada
    await assertFails(updateDoc(doc(as("carol"), "users/carol"), { listNotices: [notice] }));
  });

  test("origen de las entradas: solo lo lee un admin y nadie lo escribe desde el cliente", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "entryStats/2026-12-14"), { day: "2026-12-14", visit: { direct: 1 } });
      await setDoc(doc(ctx.firestore(), "entries/e1"), { uid: "bob", kind: "login", source: "email" });
    });
    await assertSucceeds(getDoc(doc(as("root"), "entryStats/2026-12-14")));
    await assertSucceeds(getDoc(doc(as("root"), "entries/e1")));
    await assertFails(getDoc(doc(as("bob"), "entries/e1")));
    await assertFails(getDoc(doc(as("bob"), "entryStats/2026-12-14")));
    await assertFails(getDoc(doc(anon(), "entryStats/2026-12-14")));
    await assertFails(setDoc(doc(as("root"), "entryStats/2026-12-15"), { day: "x" }));
    await assertFails(setDoc(doc(as("bob"), "entries/e2"), { uid: "bob" }));
  });

  test("dispositivos con avisos push: nadie los lee ni escribe desde el cliente", async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), "pushSubs/s1"), { uid: "bob", endpoint: "https://push.example/x", keys: { p256dh: "k", auth: "a" } })
    );
    await assertFails(getDoc(doc(as("bob"), "pushSubs/s1")));
    await assertFails(getDoc(doc(as("root"), "pushSubs/s1")));
    await assertFails(setDoc(doc(as("bob"), "pushSubs/s2"), { uid: "bob", endpoint: "https://push.example/y" }));
    // y las preferencias de push solo las cambia el servidor
    await assertFails(updateDoc(doc(as("bob"), "users/bob"), { pushPrefs: { deaths: false } }));
  });
});
