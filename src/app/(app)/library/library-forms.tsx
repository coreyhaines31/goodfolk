"use client";

import { useActionState, useState, useTransition } from "react";
import { BookmarkPlus, EyeOff, Loader2, Lock, Plus, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { NetworkIcon } from "@/components/network-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { Network } from "@/lib/networks";
import { createCompanyItem, removeItem, saveDiscoverPost, saveOwnShare, updateItem, type LibraryResult } from "./actions";

export function VisibilityBadge({ visibility }: { visibility: string }) {
  if (visibility === "private")
    return (
      <Badge variant="outline">
        <Lock />
        Only you
      </Badge>
    );
  if (visibility === "admins")
    return (
      <Badge variant="caution">
        <EyeOff />
        Hidden from team
      </Badge>
    );
  return null;
}

function Choice({ name, label, items, defaultValue }: { name: string; label: string; items: { value: string; label: string }[]; defaultValue: string }) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      {/* Keyed by its default, so a saved change remounts it instead of changing an uncontrolled default. */}
      <Select key={defaultValue} name={name} items={items} defaultValue={defaultValue}>
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((i) => (
            <SelectItem key={i.value} value={i.value}>
              {i.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

const companyKinds = [
  { value: "talking_point", label: "Talking point" },
  { value: "launch_note", label: "Launch note" },
];
const companyVisibility = [
  { value: "team", label: "Visible to the team" },
  { value: "admins", label: "Hidden from the team (admins only)" },
];
const savedVisibility = [
  { value: "team", label: "Team library: everyone in the workspace" },
  { value: "private", label: "Private: only you" },
];

type CompanyValues = { kind: string; title: string; body: string; url: string; tags: string; visibility: string };

function CompanyFields({ initial }: { initial?: CompanyValues }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Choice name="kind" label="Type" items={companyKinds} defaultValue={initial?.kind ?? "talking_point"} />
        <Choice name="visibility" label="Who sees it" items={companyVisibility} defaultValue={initial?.visibility ?? "team"} />
      </div>
      <Field>
        <FieldLabel htmlFor="item-title">Title</FieldLabel>
        <Input id="item-title" name="title" required maxLength={160} defaultValue={initial?.title} placeholder="Bulk export is live for every plan" />
      </Field>
      <Field>
        <FieldLabel htmlFor="item-body">Details</FieldLabel>
        <Textarea id="item-body" name="body" required className="min-h-32" defaultValue={initial?.body} placeholder="What it is, who it's for, and the one thing to say about it." />
      </Field>
      <Field>
        <FieldLabel htmlFor="item-url">Link</FieldLabel>
        <Input id="item-url" name="url" type="url" defaultValue={initial?.url} placeholder="https://yourcompany.com/changelog/bulk-export" />
        <FieldDescription>Optional. A page people can share or read more on.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="item-tags">Tags</FieldLabel>
        <Input id="item-tags" name="tags" defaultValue={initial?.tags} placeholder="Exports, Q1 launch" />
        <FieldDescription>Comma-separated. The library filters by them.</FieldDescription>
      </Field>
    </>
  );
}

// Admins add talking points and launch notes.
export function CompanyItemDialog() {
  const [open, setOpen] = useState(false);
  const [result, action, pending] = useActionState<LibraryResult, FormData>(async (prev, form) => {
    const next = await createCompanyItem(prev, form);
    if (next?.ok) {
      toast.success(next.message);
      setOpen(false);
    }
    return next;
  }, null);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>
        <Plus />
        Add company item
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <form action={action} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Add a talking point or launch note</DialogTitle>
            <DialogDescription>The team and the library chat use it when they write about your company.</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <CompanyFields />
            {result && !result.ok && <FieldError>{result.message}</FieldError>}
          </FieldGroup>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" type="button" />}>Cancel</DialogClose>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              Add to library
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// Edits one item on its page: every field for company items, title, tags and who sees it for saved posts.
export function EditItemForm({ id, company, initial }: { id: string; company: boolean; initial: CompanyValues }) {
  const [result, action, pending] = useActionState<LibraryResult, FormData>(updateItem.bind(null, id), null);
  return (
    <form action={action} className="grid gap-4">
      <FieldGroup>
        {company ? (
          <CompanyFields initial={initial} />
        ) : (
          <>
            <Choice name="visibility" label="Who sees it" items={savedVisibility} defaultValue={initial.visibility} />
            <Field>
              <FieldLabel htmlFor="item-title">Title</FieldLabel>
              <Input id="item-title" name="title" required maxLength={160} defaultValue={initial.title} />
            </Field>
            <Field>
              <FieldLabel htmlFor="item-tags">Tags</FieldLabel>
              <Input id="item-tags" name="tags" defaultValue={initial.tags} placeholder="Hooks, Customer stories" />
              <FieldDescription>Comma-separated.</FieldDescription>
            </Field>
          </>
        )}
        {result && (result.ok ? <p className="text-sm text-muted-foreground">{result.message}</p> : <FieldError>{result.message}</FieldError>)}
      </FieldGroup>
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          Save changes
        </Button>
      </div>
    </form>
  );
}

export function RemoveItemButton({ id, mine }: { id: string; mine: boolean }) {
  const [pending, start] = useTransition();
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" className="text-destructive" />}>
        <Trash2 />
        Remove
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Remove from the library?</DialogTitle>
          <DialogDescription>
            {mine ? "It's gone for everyone who could see it." : "It's gone from the team library, including for the person who saved it."} Drafts made from it stay.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Keep it</DialogClose>
          <Button variant="destructive" disabled={pending} onClick={() => start(() => removeItem(id))}>
            {pending && <Loader2 className="animate-spin" />}
            Remove
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Saveable = { id: string; title: string; text: string; network: Network; when?: string; saved: string | null };

function SaveRow({ item, save }: { item: Saveable; save: (id: string, to: "team" | "private") => Promise<LibraryResult> }) {
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState(item.saved);
  const act = (to: "team" | "private") =>
    start(async () => {
      const result = await save(item.id, to);
      if (!result) return;
      if (result.ok) {
        setSaved(to);
        toast.success(result.message);
      } else toast.error(result.message);
    });
  return (
    <div className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
      <div className="flex items-center gap-2 text-sm">
        <NetworkIcon network={item.network} className="size-3.5 shrink-0" />
        <span className="truncate font-bold">{item.title}</span>
        {item.when && <span className="shrink-0 text-xs text-muted-foreground">{item.when}</span>}
      </div>
      <p className="line-clamp-2 text-xs text-muted-foreground">{item.text}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={saved === "private" ? "secondary" : "outline"} disabled={pending || saved === "private"} onClick={() => act("private")}>
          <Lock />
          {saved === "private" ? "In your library" : "Save privately"}
        </Button>
        <Button size="sm" variant={saved === "team" ? "secondary" : "outline"} disabled={pending || saved === "team"} onClick={() => act("team")}>
          <Users />
          {saved === "team" ? "In the team library" : "Share with the team"}
        </Button>
        {pending && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
      </div>
    </div>
  );
}

// Everyone can keep a post they saved in Discover, or one of their own, privately or for the team.
export function SavePostDialog({ discover, shares }: { discover: Saveable[]; shares: Saveable[] }) {
  const list = (items: Saveable[], save: (id: string, to: "team" | "private") => Promise<LibraryResult>, empty: string) =>
    items.length ? (
      <div className="flex max-h-[55vh] flex-col divide-y overflow-y-auto pr-1">
        {items.map((i) => (
          <SaveRow key={i.id} item={i} save={save} />
        ))}
      </div>
    ) : (
      <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>
    );
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" variant="outline" />}>
        <BookmarkPlus />
        Save a post
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Save a post to the library</DialogTitle>
          <DialogDescription>Keep it private, or share it with the team. Either way, the library chat can learn from it.</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="discover">
          <TabsList>
            <TabsTrigger value="discover">Saved in Discover</TabsTrigger>
            <TabsTrigger value="mine">Your posts</TabsTrigger>
          </TabsList>
          <TabsContent value="discover">{list(discover, saveDiscoverPost, "Posts you save in Discover show up here.")}</TabsContent>
          <TabsContent value="mine">{list(shares, saveOwnShare, "Posts you share from goodfolk show up here.")}</TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
