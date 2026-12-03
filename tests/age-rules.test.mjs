// Reglas de edad (cajones). Ejecutar con: npm run test:unit
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  ageAllowed,
  ageOn,
  cannotAdd,
  describeRule,
  drawers,
  isListValid,
  normalizeRuleSet,
  placeInDrawers,
  sameRuleSet,
  trimList,
  trimReason,
  validateRuleSet,
} from "../src/lib/age-rules.ts";

const S = 2027;
/** Nacido el 15 de junio: tiene `age` años el 1 de enero de 2027 */
const born = (age) => `${S - 1 - age}-06-15`;
let seq = 0;
const p = (age, id) => ({ wikidataId: id ?? `Q${++seq}`, name: id ?? `P${seq}`, birthDate: age == null ? null : born(age) });
const ids = (list) => list.map((x) => x.wikidataId);
const max = (age, count) => ({ kind: "maxOver", age, count });
const min = (age, count) => ({ kind: "minUnder", age, count });
const set = (maxBets, ...rules) => ({ maxBets, rules });

describe("edad a 1 de enero", () => {
  test("cumpleaños el 1 de enero cuenta ese mismo día", () => {
    assert.equal(ageOn("1937-01-01", 2027), 90);
  });
  test("cumpleaños el 2 de enero aún no", () => {
    assert.equal(ageOn("1937-01-02", 2027), 89);
  });
  test("cumpleaños el 31 de diciembre del año anterior sí", () => {
    assert.equal(ageOn("1936-12-31", 2027), 90);
  });
  test("es la misma edad toda la temporada (no depende de hoy)", () => {
    assert.equal(ageOn("1950-03-10", 2027), 76);
    assert.equal(ageOn("1950-03-10", 2028), 77);
  });
  test("fechas que faltan o no sirven = desconocida", () => {
    for (const v of [null, undefined, "", "1950", "basura", "2030-01-01"]) assert.equal(ageOn(v, 2027), null);
  });
  test("rango permitido 16–110; desconocida se permite", () => {
    assert.equal(ageAllowed(15), false);
    assert.equal(ageAllowed(16), true);
    assert.equal(ageAllowed(110), true);
    assert.equal(ageAllowed(111), false);
    assert.equal(ageAllowed(null), true);
  });
});

describe("validar la configuración", () => {
  const ok = (s) => assert.deepEqual(validateRuleSet(s), []);
  const bad = (s, index, re) => {
    const errs = validateRuleSet(s);
    assert.ok(errs.length, "debería fallar");
    if (index !== undefined) assert.equal(errs[0].index, index);
    if (re) assert.match(errs[0].message, re);
  };

  test("sin reglas", () => ok(set(10)));
  test("tamaño de lista 1–100", () => {
    bad(set(0));
    bad(set(101));
    bad(set(2.5));
    ok(set(1));
    ok(set(100));
  });
  test("ejemplo del enunciado: máx 2 de 90+ y mín 2 menores de 70", () => ok(set(10, max(90, 2), min(70, 2))));
  test("solapadas con sentido: máx 5 de 80+ y máx 2 de 90+", () => ok(set(10, max(80, 5), max(90, 2))));
  test("solapadas sin sentido: máx 2 de 80+ y máx 3 de 90+", () =>
    bad(set(10, max(80, 2), max(90, 3)), 1, /no cambia nada/));
  test("igual de estrictas también sobra: máx 2 de 80+ y máx 2 de 90+", () =>
    bad(set(10, max(90, 2), max(80, 2)), 0));
  test("máximo 0 (nadie de esa edad) vale", () => ok(set(10, max(95, 0))));
  test("un máximo igual o mayor que la lista no limita nada", () => {
    bad(set(10, max(90, 10)), 0, /no limita nada/);
    ok(set(10, max(90, 9)));
  });
  test("mínimos: de 1 al tamaño de la lista", () => {
    bad(set(10, min(70, 0)), 0);
    bad(set(10, min(70, 11)), 0, /No caben/);
    ok(set(10, min(70, 10)));
  });
  test("edades 16–110 y enteras", () => {
    bad(set(10, max(15, 2)), 0);
    bad(set(10, max(111, 2)), 0);
    bad(set(10, max(80.5, 2)), 0);
    ok(set(10, max(16, 2), max(110, 1)));
  });
  test("dos reglas con la misma edad", () => bad(set(10, max(90, 2), min(90, 3)), 1, /misma|Ya hay otra/));
  test("mínimos anidados con sentido: 3 menores de 70 y 1 menor de 50", () => ok(set(10, min(70, 3), min(50, 1))));
  test("mínimos anidados que sobran: 2 menores de 70 con 3 menores de 60", () =>
    bad(set(10, min(70, 2), min(60, 3)), 0, /no cambia nada/));
  test("mínimo que deja sin sentido un máximo: 6 menores de 70 y máx 5 de 80+", () =>
    bad(set(10, min(70, 6), max(80, 5)), 1));
  test("máximo que deja sin sentido un mínimo: máx 3 de 60+ y 2 menores de 70", () =>
    bad(set(10, max(60, 3), min(70, 2)), 1));
  test("mínimo que deja sitio y máximo más estricto encima", () => ok(set(10, min(70, 2), max(80, 7))));
  test("como mucho 6 reglas", () =>
    bad(set(20, max(60, 15), max(65, 14), max(70, 12), max(75, 10), max(80, 8), max(85, 6), max(90, 4)), null));
  test("tipo desconocido", () => bad(set(10, { kind: "otra", age: 80, count: 2 }), 0));
  test("al bajar el tamaño una regla puede dejar de tener sentido", () => {
    ok(set(10, max(90, 4)));
    bad(set(4, max(90, 4)), 0);
    ok(set(10, min(70, 6)));
    bad(set(5, min(70, 6)), 0);
  });
});

describe("cajones", () => {
  const view = (s) => drawers(s).map((d) => `${d.label}:${d.slots}`);
  test("sin reglas: un único cajón", () => assert.deepEqual(view(set(10)), ["Cualquier edad:10"]));
  test("máx 2 de 90+: dos cajones", () =>
    assert.deepEqual(view(set(10, max(90, 2))), ["Menores de 90:8", "Cualquier edad:2"]));
  test("con mínimo de 2 menores de 70: tres cajones", () =>
    assert.deepEqual(view(set(10, max(90, 2), min(70, 2))), ["Menores de 70:2", "Menores de 90:6", "Cualquier edad:2"]));
  test("tres reglas: cuatro cajones", () =>
    assert.deepEqual(view(set(10, max(80, 5), max(90, 2), min(70, 2))), [
      "Menores de 70:2",
      "Menores de 80:3",
      "Menores de 90:3",
      "Cualquier edad:2",
    ]));
  test("máximo 0: no hay cajón de cualquier edad", () => assert.deepEqual(view(set(5, max(90, 0))), ["Menores de 90:5"]));
  test("todo reservado", () => assert.deepEqual(view(set(10, min(70, 10))), ["Menores de 70:10"]));
  test("cada persona va al cajón más restrictivo posible", () => {
    const s = set(10, max(80, 5), max(90, 2), min(70, 2));
    const list = [p(95, "a"), p(85, "b"), p(75, "c"), p(65, "d"), p(null, "x")];
    const { drawers: ds, overflow } = placeInDrawers(list, s, S);
    assert.deepEqual(overflow, []);
    assert.deepEqual(ds.map((d) => ids(d.people)), [["d"], ["c"], ["b"], ["a", "x"]]);
  });
  test("los jóvenes no roban sitio a los mayores", () => {
    // 2 huecos de cualquier edad: el de 95 tiene que caber aunque haya muchos jóvenes antes
    const s = set(4, max(90, 2));
    const list = [p(30), p(40), p(50), p(95, "old")];
    const { overflow } = placeInDrawers(list, s, S);
    assert.deepEqual(overflow, []);
  });
});

describe("añadir a la lista", () => {
  test("lista completa y repetidos", () => {
    const a = p(50, "a");
    assert.match(cannotAdd([a, p(40)], p(30), set(2), S), /completa/);
    assert.match(cannotAdd([a], { ...a }, set(5), S), /Ya está/);
  });
  test("fuera del rango de edad", () => {
    assert.match(cannotAdd([], p(15), set(5), S), /entre 16 y 110/);
    assert.match(cannotAdd([], p(111), set(5), S), /entre 16 y 110/);
    assert.equal(cannotAdd([], p(16), set(5), S), null);
  });
  test("máx 2 de 90+", () => {
    const s = set(10, max(90, 2));
    const list = [p(92), p(95)];
    assert.match(cannotAdd(list, p(91), s, S), /Ya tienes 2 personas de 90 años o más/);
    assert.equal(cannotAdd(list, p(89), s, S), null);
  });
  test("edad desconocida cuenta como mayor en los máximos", () => {
    const s = set(10, max(90, 2));
    assert.match(cannotAdd([p(92), p(95)], p(null), s, S), /No se sabe su edad/);
    assert.equal(cannotAdd([p(92)], p(null), s, S), null);
  });
  test("mínimo 2 menores de 70 (lista de 4): los últimos huecos son para jóvenes", () => {
    const s = set(4, min(70, 2));
    const list = [p(80), p(85)];
    assert.match(cannotAdd(list, p(75), s, S), /para menores de 70/);
    assert.equal(cannotAdd(list, p(69), s, S), null);
  });
  test("edad desconocida no ocupa huecos reservados", () => {
    const s = set(4, min(70, 2));
    assert.match(cannotAdd([p(null), p(null)], p(null), s, S), /No se sabe su edad/);
  });
  test("la lista puede quedarse incompleta sin cumplir el mínimo", () => {
    const s = set(10, min(70, 2));
    assert.equal(isListValid([p(80), p(85)], s, S), true);
    assert.equal(isListValid([], s, S), true);
  });
  test("cumple 90 el 1 de enero: ya cuenta como 90", () => {
    const s = set(10, max(90, 1));
    const jan1 = { wikidataId: "j1", name: "j1", birthDate: `${S - 90}-01-01` };
    const jan2 = { wikidataId: "j2", name: "j2", birthDate: `${S - 90}-01-02` };
    assert.match(cannotAdd([p(95)], jan1, s, S), /Ya tienes 1 persona/);
    assert.equal(cannotAdd([p(95)], jan2, s, S), null);
  });
  test("máximo 0", () => {
    assert.match(cannotAdd([], p(96), set(5, max(95, 0)), S), /no se puede elegir a nadie de 95/);
  });
  test("el máximo de la edad más baja también limita a los mayores", () => {
    // máx 3 de 80+ y máx 1 de 90+: con tres de 80-89 ya no cabe uno de 92
    const s = set(10, max(80, 3), max(90, 1));
    assert.match(cannotAdd([p(81), p(82), p(83)], p(92), s, S), /Ya tienes 3 personas de 80/);
  });
});

describe("recortar listas (fantasmas)", () => {
  test("se van los últimos que sobran, no los últimos de la lista", () => {
    const s = set(10, max(90, 2));
    const list = [p(95, "a"), p(60, "b"), p(92, "c"), p(70, "d"), p(91, "e"), p(93, "f"), p(50, "g")];
    const { kept, dropped } = trimList(list, s, S);
    assert.deepEqual(ids(kept), ["a", "b", "c", "d", "g"]);
    assert.deepEqual(ids(dropped), ["e", "f"]);
  });
  test("reducir de 15 a 10 quita los 5 últimos", () => {
    const list = Array.from({ length: 15 }, (_, i) => p(40, `n${i}`));
    const { kept, dropped } = trimList(list, set(10), S);
    assert.deepEqual(ids(kept), ids(list.slice(0, 10)));
    assert.deepEqual(ids(dropped), ids(list.slice(10)));
  });
  test("varias reglas a la vez", () => {
    const s = set(5, min(70, 2), max(90, 1));
    const list = [p(91, "a"), p(85, "b"), p(80, "c"), p(92, "d"), p(60, "e"), p(50, "f")];
    const { kept, dropped } = trimList(list, s, S);
    assert.deepEqual(ids(kept), ["a", "b", "c", "e", "f"]);
    assert.deepEqual(ids(dropped), ["d"]);
  });
  test("la lista se puede quedar vacía", () => {
    const { kept, dropped } = trimList([p(96), p(97)], set(5, max(95, 0)), S);
    assert.equal(kept.length, 0);
    assert.equal(dropped.length, 2);
  });
  test("edades desconocidas y fuera de rango", () => {
    const { kept, dropped } = trimList([p(null, "u1"), p(null, "u2"), p(60, "y"), p(12, "kid")], set(3, min(70, 2)), S);
    assert.deepEqual(ids(kept), ["u1", "y"]);
    assert.deepEqual(ids(dropped), ["u2", "kid"]);
  });
  test("una lista válida no se toca", () => {
    const s = set(10, max(80, 5), max(90, 2), min(70, 2));
    const list = [p(95), p(85), p(75), p(65), p(55)];
    assert.equal(trimList(list, s, S).dropped.length, 0);
  });
  test("motivo: tamaño o reglas", () => {
    assert.equal(trimReason(set(15, max(90, 2)), set(10, max(90, 2))), "size");
    assert.equal(trimReason(set(10, max(90, 3)), set(10, max(90, 2))), "rules");
    assert.equal(trimReason(set(15), set(10, max(90, 2))), "rules");
  });
});

describe("utilidades", () => {
  test("textos de las reglas", () => {
    assert.equal(describeRule(max(90, 2)), "Máximo 2 personas de 90 años o más");
    assert.equal(describeRule(max(90, 1)), "Máximo 1 persona de 90 años o más");
    assert.equal(describeRule(min(70, 2)), "Mínimo 2 huecos para menores de 70 años");
  });
  test("normalizar lo que llega de un formulario", () => {
    assert.deepEqual(normalizeRuleSet({ maxBets: "10", rules: [{ kind: "maxOver", age: "90", count: "2" }] }), set(10, max(90, 2)));
    assert.deepEqual(normalizeRuleSet(undefined), { maxBets: 0, rules: [] });
  });
  test("comparar configuraciones sin importar el orden", () => {
    assert.ok(sameRuleSet(set(10, max(90, 2), min(70, 2)), set(10, min(70, 2), max(90, 2))));
    assert.ok(!sameRuleSet(set(10, max(90, 2)), set(10, max(90, 3))));
  });
});

describe("pruebas aleatorias (coherencia entre cajones, límites y recorte)", () => {
  // Generador reproducible
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));

  const randomSet = () => {
    const maxBets = int(1, 15);
    const rules = [];
    const n = int(0, 4);
    const used = new Set();
    for (let i = 0; i < n; i++) {
      const age = int(16, 110);
      if (used.has(age)) continue;
      used.add(age);
      rules.push(rnd() < 0.5 ? max(age, int(0, maxBets)) : min(age, int(0, maxBets)));
    }
    return { maxBets, rules };
  };
  const randomPerson = () => (rnd() < 0.1 ? p(null) : p(int(10, 115)));

  test("miles de casos", () => {
    let validSets = 0;
    for (let iter = 0; iter < 4000; iter++) {
      const s = randomSet();
      if (validateRuleSet(s).length) continue;
      validSets++;
      const slots = drawers(s).reduce((n, d) => n + d.slots, 0);
      assert.equal(slots, s.maxBets, "los cajones suman el tamaño de la lista");

      const list = Array.from({ length: int(0, s.maxBets + 5) }, randomPerson);
      const { kept, dropped } = trimList(list, s, S);

      // 1) lo que queda es válido, cabe en los cajones y respeta el orden original
      assert.ok(isListValid(kept, s, S));
      assert.ok(kept.length <= s.maxBets);
      assert.deepEqual(placeInDrawers(kept, s, S).overflow, []);
      assert.deepEqual(ids(kept), ids(list).filter((id) => ids(kept).includes(id)));
      assert.equal(kept.length + dropped.length, list.length);

      // 2) recortar dos veces no cambia nada
      assert.equal(trimList(kept, s, S).dropped.length, 0);

      // 3) "válida" significa exactamente "cabe en los cajones"
      const fits = list.length <= s.maxBets && placeInDrawers(list, s, S).overflow.length === 0;
      assert.equal(isListValid(list, s, S), fits);

      // 4) cada persona que salió no cabía con las que había antes que ella
      for (const d of dropped) {
        const before = kept.filter((k) => list.indexOf(k) < list.indexOf(d));
        assert.notEqual(cannotAdd(before, d, s, S), null);
      }
    }
    assert.ok(validSets > 1000, `pocas configuraciones válidas: ${validSets}`);
  });
});
