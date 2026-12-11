import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

const connectionString = process.env.DATABASE_URL!;
// `prisma dev` accepts one connection at a time, so locally we hand idle connections back at once.
const local = new URL(connectionString).hostname === "localhost";

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({ adapter: new PrismaPg({ connectionString, ...(local && { idleTimeoutMillis: 1 }) }) });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
