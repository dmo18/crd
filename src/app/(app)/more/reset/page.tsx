import { ResetForm } from "@/components/more/ResetForm";
import { LinkButton, PageHeader } from "@/components/ui";
import { requireOwner } from "@/lib/auth/guard";
import { resetPreview } from "@/lib/reset/reset";

export const metadata = { title: "Start over" };

export default async function ResetPage() {
  await requireOwner();
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Start over" subtitle="Erase your cards and test scans so the app has no memory of them." />
      <LinkButton href="/more" variant="secondary">Back to More</LinkButton>
      <ResetForm now={resetPreview()} />
    </div>
  );
}
