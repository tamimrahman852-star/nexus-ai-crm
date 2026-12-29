"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { getBrowserClient } from "@/lib/supabase/client";

const MAX = 5 * 1024 * 1024;
const bucket = () => getBrowserClient()?.storage.from("attachments");

export function Attachments({ folder }: { folder: string }) {
  const [files, setFiles] = useState<{ name: string }[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await bucket()?.list(folder);
    setFiles(result?.data ?? []);
  }, [folder]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function add(file: File) {
    if (file.size > MAX) return void toast.error("Use a file under 5 MB.");
    setBusy(true);
    const safe = file.name.replace(/[^A-Za-z0-9._-]+/g, "_").slice(-80);
    const result = await bucket()?.upload(`${folder}/${Date.now()}-${safe}`, file);
    if (result?.error) toast.error("The file was not uploaded. Images, PDF, text and CSV are allowed.");
    await load();
    setBusy(false);
  }

  async function open(name: string) {
    // A short-lived link that downloads the file.
    const result = await bucket()?.createSignedUrl(`${folder}/${name}`, 60, { download: true });
    if (result?.data) window.location.assign(result.data.signedUrl);
    else toast.error("The file could not be opened.");
  }

  async function remove(name: string) {
    if (!window.confirm("Delete this file?")) return;
    const result = await bucket()?.remove([`${folder}/${name}`]);
    if (result?.error || !result?.data?.length) toast.error("It was not deleted.");
    await load();
  }

  return (
    <div className="space-y-1">
      {files.map((f) => (
        <div key={f.name} className="flex items-center justify-between gap-2">
          <button type="button" className="min-w-0 break-all text-left underline" onClick={() => void open(f.name)}>{f.name.replace(/^\d+-/, "")}</button>
          <Button size="sm" variant="ghost" aria-label={`Delete ${f.name}`} onClick={() => void remove(f.name)}>×</Button>
        </div>
      ))}
      <input type="file" aria-label="Attach a file" accept="image/png,image/jpeg,image/webp,application/pdf,text/plain,.csv" disabled={busy} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void add(file); }} />
    </div>
  );
}
