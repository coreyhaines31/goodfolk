import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { magicLink, organization } from "better-auth/plugins";
import { nextCookies } from "better-auth/next-js";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import type { Network } from "@/lib/networks";

const adminEmails = (process.env.ADMIN_EMAILS ?? "")
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

const optionalProvider = (id: string, scope: string[], options: { disableDefaultScope?: boolean } = {}) =>
  process.env[`${id}_CLIENT_ID`] && process.env[`${id}_CLIENT_SECRET`]
    ? { clientId: process.env[`${id}_CLIENT_ID`]!, clientSecret: process.env[`${id}_CLIENT_SECRET`]!, scope, ...options }
    : undefined;

const linkedin = optionalProvider("LINKEDIN", ["w_member_social"]);
// Better Auth's X defaults add users.email, which X may refuse for this app. X is only linked to a
// signed-in teammate, so we never need the email: ask for exactly what posting and metrics use.
// like.read lets warm leads read who liked the teammate's own posts (X shows likers only to the author).
const twitter = optionalProvider("X", ["users.read", "tweet.read", "tweet.write", "like.read", "offline.access"], { disableDefaultScope: true });

export const auth = betterAuth({
  database: prismaAdapter(db, { provider: "postgresql" }),
  user: {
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
          return { data: { ...user, name: user.name || local.charAt(0).toUpperCase() + local.slice(1) } };
        },
      },
    },
    session: {
      create: {
        // Open each new session in the person's first workspace.
        before: async (session) => {
          const member = await db.member.findFirst({ where: { userId: session.userId }, orderBy: { createdAt: "asc" } });
          return { data: { ...session, activeOrganizationId: member?.organizationId ?? null } };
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
    // Workspaces. Only ADMIN_EMAILS can create one; everyone else joins by invite.
    organization({ allowUserToCreateOrganization: (user) => canCreateWorkspace(user.email) }),
    nextCookies(),
  ],
});

export const configuredNetworks: Network[] = [linkedin && "linkedin", twitter && "twitter"].filter(Boolean) as Network[];

export const canCreateWorkspace = (email: string) => adminEmails.includes(email.toLowerCase());

export type Role = "owner" | "admin" | "member";

export const getSession = cache(async () => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return session;
});

// The signed-in person and their membership in the session's workspace. Every goodfolk query
// filters on `organizationId` from here, so a removed member loses access on their next request.
export const getMember = cache(async () => {
  const { user, session } = await getSession();
  const organizationId = session.activeOrganizationId;
  const member = organizationId
    ? await db.member.findUnique({
        where: { organizationId_userId: { organizationId, userId: user.id } },
        include: { organization: { select: { id: true, name: true } } },
      })
    : null;
  if (!member) redirect("/workspaces");
  const role = member.role as Role;
  return { user, organizationId: member.organizationId, organization: member.organization, role, isAdmin: role !== "member" };
});

export async function requireAdmin() {
  const member = await getMember();
  if (!member.isAdmin) redirect("/");
  return member;
}
