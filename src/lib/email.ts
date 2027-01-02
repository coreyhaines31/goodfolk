import "server-only";

// Without POSTSHIBA_API_KEY (local development), emails go to the server log instead.
// `signal` lets a caller give up on a slow request, such as the boost job, which holds a lock meanwhile.
export async function sendEmail({ to, subject, text, signal }: { to: string; subject: string; text: string; signal?: AbortSignal }) {
  const apiKey = process.env.POSTSHIBA_API_KEY;
  if (!apiKey) {
    console.log(`\n[email] to ${to}: ${subject}\n${text}\n`);
    return;
  }
  const res = await fetch("https://app.postshiba.com/api/v1/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, text }),
    signal,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const code = typeof body?.error === "string" ? ` (${body.error})` : "";
    throw new Error(`Email to ${to} failed: PostShiba returned ${res.status}${code}`);
  }
}
