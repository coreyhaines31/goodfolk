import { requireAdmin } from "@/lib/auth";
import { NewPostForm } from "./new-post-form";

export default async function NewPostPage() {
  await requireAdmin();
  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">New post for the team</h1>
      <NewPostForm />
    </>
  );
}
