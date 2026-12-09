"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { deleteItemAction } from "@/lib/items/actions";

export function DeleteItemButton({ id }: { id: number }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return <Button type="button" variant="danger" onClick={() => setAsking(true)}>Delete this item</Button>;
  }
  return (
    <form action={deleteItemAction} className="flex flex-col gap-3 rounded-control border border-danger/30 bg-danger-soft p-3">
      <input type="hidden" name="id" value={id} />
      <p role="alert" className="text-sm font-semibold text-danger">Delete this item? It goes to Recently deleted. You can bring it back for 30 days, then it is removed for good.</p>
      <div className="grid grid-cols-2 gap-3">
        <Button type="submit" variant="danger">Yes, delete it</Button>
        <Button type="button" variant="secondary" onClick={() => setAsking(false)}>Cancel</Button>
      </div>
    </form>
  );
}
