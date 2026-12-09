import { notFound } from "next/navigation";
import { connection } from "next/server";
import { setupAvailable } from "@/lib/auth/password";
import { BrandMark } from "@/components/nav/AppHeader";
import { SetupForm } from "./SetupForm";

export const metadata = { title: "Set up" };

/**
 * Public on purpose: the first visit has no password yet. Exists only while
 * no password is set anywhere and SETUP_CODE is set; otherwise not found.
 */
export default async function SetupPage() {
  await connection();
  if (!setupAvailable()) notFound();
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <BrandMark size="lg" />
        <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">Set up Card Vault</h1>
        <p className="text-sm text-muted">
          Choose the password you will use to sign in. You need the setup code from the server settings
          (in Coolify: your app, then Environment Variables, SETUP_CODE).
        </p>
      </div>
      <SetupForm />
    </main>
  );
}
