import "server-only";

// Without POSTSHIBA_API_KEY (local development), emails go to the server log instead.
export async function sendEmail({ to, subject, text }: { to: string; subject: string; text: string }) {
  const apiKey = process.env.POSTSHIBA_API_KEY;
  if (!apiKey) {
    console.log(`\n[email] to ${to}: ${subject}\n${text}\n`);
    return;
  }
  const res = await fetch("https://app.postshiba.com/api/v1/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, text }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const code = typeof body?.error === "string" ? ` (${body.error})` : "";
    throw new Error(`Email to ${to} failed: PostShiba returned ${res.status}${code}`);
  }
}
