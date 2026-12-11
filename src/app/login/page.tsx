"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";

export default function LoginPage() {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  async function submit(form: FormData) {
    setState("sending");
    const { error } = await authClient.signIn.magicLink({ email: String(form.get("email")), callbackURL: "/" });
    setState(error ? "error" : "sent");
  }

  return (
    <main className="flex flex-1 items-center justify-center px-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">
            Sign in to <span className="text-emerald-700">goodfolk</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {state === "sent" ? (
            <p>Check your email for a sign-in link. If you don&apos;t get one, ask your goodfolk admin to invite you.</p>
          ) : (
            <form action={submit} className="space-y-3">
              <Input name="email" type="email" placeholder="you@company.com" required />
              <Button type="submit" className="w-full" disabled={state === "sending"}>
                Email me a sign-in link
              </Button>
              {state === "error" && <p className="text-sm text-red-600">Something went wrong. Try again.</p>}
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
