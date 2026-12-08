"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ForGoodSheet } from "@/components/ForGoodSheet";
import { Button } from "@/components/ui";
import { deleteOneForGoodAction } from "@/lib/items/bulk-actions";

export function DeleteForGoodButton({ id }: { id: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="danger" onClick={() => setOpen(true)}>Delete for good</Button>
      {open ? (
        <ForGoodSheet count={1} run={() => deleteOneForGoodAction(id)} onClose={() => setOpen(false)}
          onDone={() => { setOpen(false); router.push("/items"); router.refresh(); }} />
      ) : null}
    </>
  );
}
