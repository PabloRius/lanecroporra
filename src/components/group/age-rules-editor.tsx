"use client";

import {
  AgeRule,
  drawers,
  MAX_AGE,
  MAX_BETS_LIMIT,
  MAX_RULES,
  MIN_AGE,
  RuleSet,
  validateRuleSet,
} from "@/lib/age-rules";
import { cn } from "@/lib/utils";
import { Plus, X } from "lucide-react";

const box =
  "num h-10 rounded-sm border-2 border-ink bg-card px-2 text-base disabled:opacity-50";

/** Formulario de tamaño de lista + reglas de edad, con la vista previa de los cajones. */
export function AgeRulesEditor({
  value,
  onChange,
  season,
  disabled,
}: {
  value: RuleSet;
  onChange: (v: RuleSet) => void;
  season: number;
  disabled?: boolean;
}) {
  const errors = validateRuleSet(value);
  const global = errors.filter((e) => e.index === null);
  const setRule = (i: number, patch: Partial<AgeRule>) =>
    onChange({
      ...value,
      rules: value.rules.map((r, j) => (j === i ? ({ ...r, ...patch } as AgeRule) : r)),
    });
  const num = (v: string) => (v === "" ? NaN : Number.parseInt(v, 10));

  return (
    <div className="space-y-5">
      <label className="block">
        <span className="kicker mb-2 block !text-foreground">Famosos por lista</span>
        <input
          type="number"
          min={1}
          max={MAX_BETS_LIMIT}
          value={Number.isNaN(value.maxBets) ? "" : value.maxBets}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, maxBets: num(e.target.value) })}
          className={cn(box, "w-28")}
        />
        <span className="mt-1.5 block text-xs text-muted-foreground">
          Entre 1 y {MAX_BETS_LIMIT}. Se puede jugar con la lista incompleta.
        </span>
      </label>

      <div>
        <span className="kicker mb-2 block !text-foreground">Reglas de edad (opcional)</span>
        {value.rules.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Sin reglas: cada uno elige a quien quiera, de cualquier edad.
          </p>
        )}
        <ul className="space-y-3">
          {value.rules.map((r, i) => {
            const mine = errors.filter((e) => e.index === i);
            return (
              <li key={i} className={cn("border-l-4 pl-3", mine.length ? "border-blood" : "border-ink")}>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <select
                    value={r.kind}
                    disabled={disabled}
                    onChange={(e) => setRule(i, { kind: e.target.value as AgeRule["kind"] })}
                    className={cn(box, "text-sm")}
                    aria-label="Tipo de regla"
                  >
                    <option value="maxOver">Máximo</option>
                    <option value="minUnder">Mínimo</option>
                  </select>
                  <input
                    type="number"
                    min={r.kind === "maxOver" ? 0 : 1}
                    max={MAX_BETS_LIMIT}
                    value={Number.isNaN(r.count) ? "" : r.count}
                    disabled={disabled}
                    onChange={(e) => setRule(i, { count: num(e.target.value) })}
                    className={cn(box, "w-16")}
                    aria-label="Número de personas"
                  />
                  <span>{r.kind === "maxOver" ? "personas de" : "huecos para menores de"}</span>
                  <input
                    type="number"
                    min={MIN_AGE}
                    max={MAX_AGE}
                    value={Number.isNaN(r.age) ? "" : r.age}
                    disabled={disabled}
                    onChange={(e) => setRule(i, { age: num(e.target.value) })}
                    className={cn(box, "w-16")}
                    aria-label="Edad"
                  />
                  <span>{r.kind === "maxOver" ? "años o más" : "años"}</span>
                  {!disabled && (
                    <button
                      type="button"
                      onClick={() => onChange({ ...value, rules: value.rules.filter((_, j) => j !== i) })}
                      className="grid h-9 w-9 place-items-center rounded-sm text-muted-foreground hover:bg-accent hover:text-blood"
                      aria-label="Quitar regla"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                {mine.map((e) => (
                  <p key={e.message} className="mt-1 text-xs text-blood">
                    {e.message}
                  </p>
                ))}
              </li>
            );
          })}
        </ul>
        {!disabled && value.rules.length < MAX_RULES && (
          <button
            type="button"
            onClick={() =>
              onChange({
                ...value,
                rules: [
                  ...value.rules,
                  { kind: "maxOver", age: 90, count: Math.max(0, Math.min(2, (value.maxBets || 1) - 1)) },
                ],
              })
            }
            className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-sm border border-ink px-3 text-sm hover:bg-accent"
          >
            <Plus className="h-4 w-4" /> Añadir regla
          </button>
        )}
        {global.map((e) => (
          <p key={e.message} className="mt-2 text-xs text-blood">
            {e.message}
          </p>
        ))}
      </div>

      {errors.length === 0 && value.rules.length > 0 && <DrawersPreview set={value} />}

      <p className="text-xs text-muted-foreground">
        <strong className="text-foreground">Máximo</strong>: limita cuántos famosos de esa edad o más
        puede llevar cada lista. <strong className="text-foreground">Mínimo</strong>: reserva huecos
        que solo pueden ocupar los más jóvenes (se pueden dejar vacíos, pero no ocupar con otros). La
        edad se cuenta a <strong className="text-foreground">1 de enero de {season}</strong>. Si
        Wikidata no sabe la edad de alguien, solo cabe en los huecos de cualquier edad.
      </p>
    </div>
  );
}

/** Los cajones en los que queda dividida la lista. */
export function DrawersPreview({ set }: { set: RuleSet }) {
  const ds = drawers(set);
  return (
    <div className="border-y border-ink py-3">
      <p className="kicker mb-2">Así queda cada lista</p>
      <ul className="space-y-1.5">
        {ds.map((d) => (
          <li key={d.label} className="flex items-center gap-3 text-sm">
            <span className="w-32 shrink-0">{d.label}</span>
            <span className="flex flex-1 flex-wrap gap-1" aria-hidden>
              {Array.from({ length: d.slots }).map((_, i) => (
                <span key={i} className={cn("h-3 w-3 border border-ink", d.under === null ? "bg-ink" : "bg-card")} />
              ))}
            </span>
            <span className="num shrink-0 whitespace-nowrap text-right text-muted-foreground">
              {d.slots} {d.slots === 1 ? "hueco" : "huecos"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
