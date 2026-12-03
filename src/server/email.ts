// Envío de emails con Resend (https://resend.com). Sin RESEND_API_KEY no se
// envía nada y solo se registra en el log.
export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
};

export async function sendEmails(
  messages: EmailMessage[],
  log: (m: string) => void = () => {}
): Promise<number> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || "La Necroporra <avisos@lanecroporra.com>";
  if (!key) {
    log(`(sin RESEND_API_KEY: ${messages.length} emails no enviados)`);
    return 0;
  }
  // Red de seguridad para pruebas: todo va a EMAIL_TEST_TO, nada a nadie más
  const redirect = process.env.EMAIL_TEST_TO;
  if (redirect) {
    const seen = new Set<string>();
    messages = messages
      .filter((m) => !seen.has(m.subject) && !!seen.add(m.subject))
      .map((m) => ({
        ...m,
        to: redirect,
        subject: m.subject.startsWith("[Prueba]") ? m.subject : `[Prueba → ${m.to}] ${m.subject}`,
      }));
    log(`EMAIL_TEST_TO activo: ${messages.length} emails desviados a ${redirect}`);
  }
  let sent = 0;
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100).map((m) => ({ from, ...m }));
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(chunk),
    });
    if (!res.ok) {
      log(`Resend respondió ${res.status}: ${await res.text()}`);
      continue;
    }
    sent += chunk.length;
  }
  return sent;
}
