import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

// Who sees which library items. Every library query, including the chat's, goes through
// visibleTo, so a private item never reaches anyone but its owner, admins included.

type Viewer = { organizationId: string; user: { id: string }; isAdmin: boolean };
type Item = { kind: string; visibility: string; createdById: string };

export const companyKinds = ["talking_point", "launch_note"] as const;
export const isCompanyKind = (kind: string) => (companyKinds as readonly string[]).includes(kind);

export function visibleTo({ organizationId, user, isAdmin }: Viewer): Prisma.LibraryItemWhereInput {
  return {
    organizationId,
    OR: [{ visibility: "team" }, { visibility: "private", createdById: user.id }, ...(isAdmin ? [{ visibility: "admins" }] : [])],
  };
}

// Admins manage company items. A saved post belongs to whoever saved it.
export const canEdit = (item: Item, viewer: Viewer) => (isCompanyKind(item.kind) ? viewer.isAdmin : item.createdById === viewer.user.id);

// Admins can also take a teammate's saved post out of the shared library.
export const canRemove = (item: Item, viewer: Viewer) => canEdit(item, viewer) || (viewer.isAdmin && item.visibility === "team");

export function loadVisibleItems(viewer: Viewer) {
  return db.libraryItem.findMany({
    where: visibleTo(viewer),
    orderBy: { updatedAt: "desc" },
    take: 500,
    include: { createdBy: { select: { name: true } } },
  });
}

export type LoadedItem = Awaited<ReturnType<typeof loadVisibleItems>>[number];
