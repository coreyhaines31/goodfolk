import "server-only";
import { Resend } from "resend";

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

// Without RESEND_API_KEY (local development), emails go to the server log instead.
export async function sendEmail({ to, subject, text }: { to: string; subject: string; text: string }) {
  if (!resend) {
    console.log(`\n[email] to ${to}: ${subject}\n${text}\n`);
    return;
  }
  const { error } = await resend.emails.send({
    from: process.env.EMAIL_FROM ?? "goodfolk <onboarding@resend.dev>",
    to,
    subject,
    text,
  });
  if (error) throw new Error(`Email to ${to} failed: ${error.message}`);
}
