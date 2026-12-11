"use client";

import { useState } from "react";
import { Loader2, MailCheck, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";

export default function LoginPage() {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [email, setEmail] = useState("");

  async function submit(form: FormData) {
    setState("sending");
    const { error } = await authClient.signIn.magicLink({ email: String(form.get("email")), callbackURL: "/" });
    setState(error ? "error" : "sent");
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 bg-muted p-6 md:p-10">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex items-center gap-2 self-center font-medium">
          <div className="flex size-6 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Sparkles className="size-4" />
          </div>
          goodfolk
        </div>
        <Card>
          {state === "sent" ? (
            <CardHeader className="text-center">
              <MailCheck className="mx-auto mb-2 size-8 text-muted-foreground" />
              <CardTitle className="text-xl">Check your email</CardTitle>
              <CardDescription>
                If {email} is on your team, a sign-in link is on its way. No email? Ask your goodfolk admin to invite you.
              </CardDescription>
            </CardHeader>
          ) : (
            <>
              <CardHeader className="text-center">
                <CardTitle className="text-xl">Welcome back</CardTitle>
                <CardDescription>We&apos;ll email you a link to sign in.</CardDescription>
              </CardHeader>
              <CardContent>
                <form action={submit}>
                  <FieldGroup>
                    <Field>
                      <FieldLabel htmlFor="email">Work email</FieldLabel>
                      <Input
                        id="email"
                        name="email"
                        type="email"
                        placeholder="you@company.com"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </Field>
                    {state === "error" && <FieldError>Something went wrong. Try again.</FieldError>}
                    <Button type="submit" className="w-full" disabled={state === "sending"}>
                      {state === "sending" && <Loader2 className="animate-spin" />}
                      Email me a sign-in link
                    </Button>
                  </FieldGroup>
                </form>
              </CardContent>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
