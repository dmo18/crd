import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb, setDbForTests, type Db } from "@/db";
import { items } from "@/db/schema";

let owner = true;
class Redirected extends Error {
  constructor(public readonly to: string) { super(`redirect ${to}`); }
}
vi.mock("@/lib/auth/guard", () => ({
  isOwner: async () => owner,
  requireOwner: async () => { if (!owner) throw new Redirected("/login"); },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Redirected(to); } }));
// Never touch the real data folder: the safety copy is switched off in these tests.

const { resetEverythingAction } = await import("./actions");
const { deleteForGoodAction, deleteOneForGoodAction, emptyBinAction } = await import("@/lib/items/bulk-actions");

let db: Db;
beforeEach(() => { db = createDb(":memory:"); setDbForTests(db); owner = true; });
afterEach(() => setDbForTests(undefined));

describe("owner check", () => {
  it("refuses everything when signed out, and changes nothing", async () => {
    db.insert(items).values({ kind: "card", title: "Keep" }).run();
    owner = false;
    const good = { phrase: "RESET", readerPhotos: false, catalog: false, locations: false, backup: false };
    await expect(resetEverythingAction(good)).rejects.toThrow(/login/);
    await expect(deleteForGoodAction({ ids: [1] })).rejects.toThrow(/login/);
    await expect(deleteOneForGoodAction(1)).rejects.toThrow(/login/);
    await expect(emptyBinAction()).rejects.toThrow(/login/);
    expect(db.select().from(items).all()).toHaveLength(1);
  });

  it("checks the input with zod when signed in", async () => {
    expect(await resetEverythingAction({ phrase: 5 })).toHaveProperty("error");
    expect(await resetEverythingAction({ phrase: "RESET", readerPhotos: false, catalog: false, locations: false, backup: false, extra: 1 })).toHaveProperty("error");
    expect(await deleteForGoodAction({ ids: ["../x"] })).toHaveProperty("error");
    expect(await deleteOneForGoodAction("abc")).toHaveProperty("error");
  });

  it("deletes one item for good when signed in", async () => {
    const row = db.insert(items).values({ kind: "card", title: "Gone" }).returning({ id: items.id }).get();
    expect(await deleteOneForGoodAction(row.id)).toEqual({ removed: 1 });
    expect(db.select().from(items).all()).toHaveLength(0);
    expect(await deleteOneForGoodAction(row.id)).toHaveProperty("error");
  });
});
