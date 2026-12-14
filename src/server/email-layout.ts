/** Plantilla común de los emails (estilo esquela, sin imágenes externas). */

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function emailLayout(opts: {
  kicker: string;
  title: string;
  /** HTML ya escapado */
  body: string;
  cta?: { label: string; url: string };
  /** HTML ya escapado, en letra pequeña */
  footer: string;
}) {
  return `<!doctype html><html><body style="margin:0;background:#f4f0e6;padding:24px;font-family:Georgia,'Times New Roman',serif;color:#1c1a17">
<div style="max-width:520px;margin:0 auto;background:#fbf9f4;border:3px double #1c1a17;padding:28px">
<p style="font:11px/1.4 monospace;letter-spacing:.15em;text-transform:uppercase;color:#6b6358;margin:0">${esc(opts.kicker)}</p>
<h1 style="font-size:26px;line-height:1.15;margin:8px 0 16px">${esc(opts.title)}</h1>
<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55">${opts.body}</div>
${
  opts.cta
    ? `<p style="margin:24px 0 0"><a href="${opts.cta.url}" style="display:inline-block;background:#1c1a17;color:#f4f0e6;padding:12px 20px;text-decoration:none;font-family:Arial,sans-serif;font-weight:bold">${esc(opts.cta.label)}</a></p>`
    : ""
}
<p style="font-family:Arial,sans-serif;font-size:11px;line-height:1.5;color:#6b6358;margin-top:28px;border-top:1px solid #d6cfc2;padding-top:12px">${opts.footer}</p>
</div></body></html>`;
}

/** Pie con las bajas: de este tipo, elegir en el perfil y privacidad. */
export function unsubscribeFooter(reason: string, bajaUrl: string, baseUrl: string) {
  return `${esc(reason)}<br><a href="${bajaUrl}" style="color:#6b6358">No quiero estos emails</a> · <a href="${baseUrl}/profile" style="color:#6b6358">Elegir qué emails recibir</a> · <a href="${baseUrl}/legal" style="color:#6b6358">Privacidad</a>`;
}

export function fmtDay(d: Date | string | null | undefined, withYear = false) {
  if (!d) return "";
  return new Intl.DateTimeFormat("es-ES", {
    day: "numeric",
    month: "long",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "Europe/Madrid",
  }).format(new Date(d));
}
