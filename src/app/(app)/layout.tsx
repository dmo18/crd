import { ScanQueueProvider } from "@/components/items/ScanQueueProvider";
import { AppHeader } from "@/components/nav/AppHeader";
import { ScanStatus } from "@/components/nav/ScanStatus";
import { TabBar } from "@/components/nav/TabBar";
import { requireOwner } from "@/lib/auth/guard";
import { startPhotoArchiver } from "@/lib/images/archive";
import { maybeCleanupPhotos } from "@/lib/images/cleanup";
import { maybePurgeBin } from "@/lib/items/bin";
import { reviewCount } from "@/lib/items/duplicates";
import { scanQueueBusy } from "@/lib/scans/process";
import { appVersion } from "@/lib/version";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireOwner();
  // Runs in the background at most once a day; the page does not wait for it.
  void maybeCleanupPhotos();
  // Same pattern: removes items deleted more than 30 days ago, at most once a day.
  void maybePurgeBin();
  // Converts waiting photos to their small archive form, a few per minute,
  // while no scan is being read. Does nothing when it is already running.
  void startPhotoArchiver({ busy: scanQueueBusy });
  return (
    <ScanQueueProvider>
      <AppHeader />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 pt-4 pb-28">
        {children}
        <footer className="mt-10 border-t border-border/70 pt-4 text-center text-xs text-muted">
          <span className="font-semibold">Card Vault</span> <span aria-hidden="true">&middot;</span> <span className="tabular">{appVersion()}</span>
        </footer>
      </main>
      <ScanStatus />
      <TabBar reviewCount={reviewCount()} />
    </ScanQueueProvider>
  );
}
