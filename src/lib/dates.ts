import { Timestamp } from "firebase/firestore";

/** Convierte Timestamp | Date | string | undefined en Date (o null). */
export function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (value instanceof Timestamp) return value.toDate();
  if (
    typeof value === "object" &&
    value !== null &&
    "toDate" in value &&
    typeof (value as { toDate: unknown }).toDate === "function"
  ) {
    return (value as { toDate: () => Date }).toDate();
  }
  if (typeof value === "string" || typeof value === "number") {
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/**
 * "2025-12-31" (valor de <input type="date">) -> 31/12/2025 23:59:59 en la
 * zona horaria local. `new Date("2025-12-31")` lo interpretaría como medianoche
 * UTC, que en España es la 01:00 del día 31.
 */
export function endOfLocalDay(dateInput: string): Date {
  const [y, m, d] = dateInput.split("-").map(Number);
  return new Date(y, m - 1, d, 23, 59, 59, 999);
}

/** Date -> "YYYY-MM-DD" en hora local, para <input type="date">. */
export function toDateInputValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatDate(date: Date | null | undefined, withTime = false) {
  if (!date || isNaN(date.getTime())) return "—";
  // Siempre en hora peninsular: los plazos del juego se fijan en Madrid
  return new Intl.DateTimeFormat("es-ES", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Europe/Madrid",
    ...(withTime && { hour: "2-digit", minute: "2-digit" }),
  }).format(date);
}

export function getTimeLeft(deadline: Date) {
  const timeDiff = new Date(deadline).getTime() - Date.now();

  if (timeDiff <= 0) {
    return { months: 0, days: 0, hours: 0, expired: true };
  }

  const totalHours = Math.floor(timeDiff / (1000 * 60 * 60));
  const totalDays = Math.floor(totalHours / 24);
  const months = Math.floor(totalDays / 30);

  return {
    months,
    days: totalDays % 30,
    hours: totalHours % 24,
    expired: false,
  };
}

export function timeAgo(date: Date): string {
  const diff = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));

  if (diff < 60) return "Hace un momento";
  if (diff < 3600) {
    const m = Math.floor(diff / 60);
    return `Hace ${m} ${m === 1 ? "minuto" : "minutos"}`;
  }
  if (diff < 86400) {
    const h = Math.floor(diff / 3600);
    return `Hace ${h} ${h === 1 ? "hora" : "horas"}`;
  }
  if (diff < 172800) return "Ayer";
  return `Hace ${Math.floor(diff / 86400)} días`;
}

/**
 * Valor de <input type="date"> -> fecha límite real. Si es el día del tope
 * (1 de febrero) usa el tope exacto (fin del día en Madrid), sea cual sea la
 * zona horaria del navegador.
 */
export function deadlineFromInput(value: string, cap: Date): Date {
  if (value === toDateInputValue(cap)) return cap;
  return endOfLocalDay(value);
}
