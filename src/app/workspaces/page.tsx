import { Suspense } from "react";
import { BrandScreen } from "@/components/brand-screen";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { canCreateWorkspace, getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { CreateWorkspaceForm, SwitchButton } from "./workspace-forms";

// Where people land when their session has no workspace: a new admin creates one, someone removed
// from a team picks another, and anyone else is told to ask for an invite.
export default function WorkspacesPage() {
  return (
    <BrandScreen>
        <Suspense>
          <Workspaces />
        </Suspense>
    </BrandScreen>
  );
}

async function Workspaces() {
  const { user } = await getSession();
  const workspaces = await db.organization.findMany({
    where: { members: { some: { userId: user.id } } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
  const canCreate = canCreateWorkspace(user.email);

  return (
    <Card>
      <CardHeader className="text-center">
        <CardTitle className="font-display text-xl">{workspaces.length ? "Pick a workspace" : canCreate ? "Create your workspace" : "You're not on a team yet"}</CardTitle>
        <CardDescription>
          {workspaces.length
            ? "Choose the team you want to work in."
            : canCreate
              ? "A workspace holds your team, its posts, and its shares."
              : `Ask your goodfolk admin to invite ${user.email}.`}
        </CardDescription>
      </CardHeader>
      {(workspaces.length > 0 || canCreate) && (
        <CardContent className="grid gap-4">
          {workspaces.map((w) => (
            <SwitchButton key={w.id} id={w.id} name={w.name} />
          ))}
          {canCreate && <CreateWorkspaceForm />}
        </CardContent>
      )}
    </Card>
  );
}
