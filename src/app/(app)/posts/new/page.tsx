import { PageBody, PageHeader } from "@/components/page-header";
import { requireAdmin } from "@/lib/auth";
import { NewPostForm } from "./new-post-form";

export default async function NewPostPage() {
  await requireAdmin();
  return (
    <>
      <PageHeader title="New post" description="Write suggested text your team can edit and share from their own accounts." />
      <PageBody>
        <NewPostForm />
      </PageBody>
    </>
  );
}
