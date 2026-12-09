import { Notice } from "@/components/ui";
import { passwordSource } from "@/lib/auth/password";
import { ChangePasswordForm } from "./ChangePasswordForm";

/** Owner only (the More page calls requireOwner first). */
export function ChangePassword() {
  const source = passwordSource().source;
  return (
    <>
      {source === "db" ? (
        <>
          <p className="text-[0.8125rem] text-muted">Changing it signs out every other phone and computer.</p>
          <ChangePasswordForm />
        </>
      ) : (
        <Notice tone="neutral">
          Your password is set in the server settings, so it cannot be changed here. Ask whoever runs the server to change it.
        </Notice>
      )}
    </>
  );
}
