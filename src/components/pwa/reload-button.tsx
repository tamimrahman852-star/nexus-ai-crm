"use client";

import { Button } from "@/components/ui/button";

export function ReloadButton() {
  return (
    <Button onClick={() => window.location.reload()} className="bg-indigo-600 text-white hover:bg-indigo-500">
      Try again
    </Button>
  );
}
