import { redirect } from "next/navigation";
import { connection } from "next/server";
import { BrandMark, Card, LinkButton, Notice } from "@/components/ui";
import { isOwner } from "@/lib/auth/guard";
import { passwordSource, setupAvailable } from "@/lib/auth/password";
import { appVersion } from "@/lib/version";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in" };

export default async function LoginPage() {
  await connection();
  if (await isOwner()) redirect("/");
  const noPassword = passwordSource().source === "none";
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-7 p-5">
      <div className="flex flex-col items-center gap-4 text-center">
        <BrandMark size={64} />
        <div>
          <h1 className="text-[28px] leading-tight font-bold tracking-[-0.025em]">Card Vault</h1>
          <p className="pt-1 text-[15px] text-muted">Sign in to your collection</p>
        </div>
      </div>
      {noPassword ? (
        <Card className="flex flex-col gap-3">
          <h2 className="text-[17px] font-semibold">Finish setup first</h2>
          {setupAvailable() ? (
            <>
              <p className="text-sm text-muted">No password has been set yet. Choose one to start using Card Vault.</p>
              <LinkButton href="/setup">Set your password</LinkButton>
            </>
          ) : (
            <Notice tone="warn">
              No password has been set yet, and setup is turned off. Add a SETUP_CODE in the server settings, then come back.
            </Notice>
          )}
        </Card>
      ) : (
        <LoginForm />
      )}
      <p className="text-center text-xs text-subtle">{appVersion()}</p>
    </main>
  );
}
