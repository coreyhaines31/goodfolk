import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { magicLink } from "better-auth/plugins";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import type { Network } from "@/lib/networks";

const adminEmails = (process.env.ADMIN_EMAILS ?? "")
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

const optionalProvider = (id: string, scope: string[]) =>
  process.env[`${id}_CLIENT_ID`] && process.env[`${id}_CLIENT_SECRET`]
    ? { clientId: process.env[`${id}_CLIENT_ID`]!, clientSecret: process.env[`${id}_CLIENT_SECRET`]!, scope }
    : undefined;

const linkedin = optionalProvider("LINKEDIN", ["w_member_social"]);
const twitter = optionalProvider("X", ["tweet.write"]);

export const auth = betterAuth({
  database: prismaAdapter(db, { provider: "postgresql" }),
  user: {
    additionalFields: {
      role: { type: "string", defaultValue: "member", input: false },
    },
    // goodfolk is invite-only: admins add teammates on the Team page, and only ADMIN_EMAILS can
    // create an account by signing in. LinkedIn and X are linked to an existing user, never signed up with.
    validateUserInfo: ({ user, source }) => {
      if (source.action !== "create-user") return;
      if (source.oauth || !adminEmails.includes(user.email?.toLowerCase() ?? "")) {
        return { error: "not_invited", errorDescription: "Ask your goodfolk admin to invite you." };
      }
    },
  },
  databaseHooks: {
    user: {
      create: {
        // Only ADMIN_EMAILS sign up through a magic link, which carries no name; invited teammates
        // get theirs from the invite.
        before: async (user) => {
          const local = user.email.split("@")[0];
          return {
            data: {
              ...user,
              name: user.name || local.charAt(0).toUpperCase() + local.slice(1),
              ...(adminEmails.includes(user.email.toLowerCase()) && { role: "admin" }),
            },
          };
        },
      },
    },
  },
  account: {
    encryptOAuthTokens: true,
    // Teammates link LinkedIn and X while signed in. X often returns no verified email, and
    // LinkedIn may use a personal one, so we trust both for explicit linking. Implicit linking is
    // off, so signing in with LinkedIn or X never opens a teammate's account by matching email.
    accountLinking: {
      allowDifferentEmails: true,
      trustedProviders: ["linkedin", "twitter"],
      disableImplicitLinking: true,
    },
  },
  socialProviders: {
    ...(linkedin && { linkedin }),
    ...(twitter && { twitter }),
  },
  plugins: [
    magicLink({
      expiresIn: 60 * 60,
      sendMagicLink: async ({ email, url }) => {
        const invited = adminEmails.includes(email.toLowerCase()) || (await db.user.findUnique({ where: { email } }));
        if (!invited) return; // Answer the same either way, so the form doesn't reveal who's on the team.
        await sendEmail({
          to: email,
          subject: "Your goodfolk sign-in link",
          text: `Sign in to goodfolk:\n\n${url}\n\nThis link works once and expires in an hour.`,
        });
      },
    }),
    nextCookies(),
  ],
});

export const configuredNetworks: Network[] = [linkedin && "linkedin", twitter && "twitter"].filter(Boolean) as Network[];

export async function getUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return session.user as typeof session.user & { role: "admin" | "member" };
}

export async function requireAdmin() {
  const user = await getUser();
  if (user.role !== "admin") redirect("/");
  return user;
}
