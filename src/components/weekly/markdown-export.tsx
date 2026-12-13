"use client";

import { CheckIcon, CopyIcon, DownloadIcon, FileTextIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ResponsiveDialog, ResponsiveDialogBody, ResponsiveDialogFooter } from "@/components/responsive-dialog";
import { Button } from "@/components/ui/button";
import { copyText } from "@/lib/clipboard";

type MarkdownExportProps = { markdown: string; filename: string };

export function MarkdownExport({ markdown, filename }: MarkdownExportProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await copyText(markdown);
      setCopied(true);
      toast.success("Copied the week as Markdown");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy automatically. Open the preview and copy the text from there.");
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  return (
    <div className="flex items-center gap-1">
      <Button variant="outline" size="sm" onClick={copy}>
        {copied ? <CheckIcon /> : <CopyIcon />}
        {copied ? "Copied" : "Copy Markdown"}
      </Button>
      <Button variant="ghost" size="icon-sm" onClick={() => setOpen(true)} aria-label="Preview and download Markdown">
        <FileTextIcon />
      </Button>

      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title="Weekly report"
        description="Paste it into a standup note, an email or a status update."
        className="sm:max-w-2xl"
      >
        <ResponsiveDialogBody>
          <pre className="max-h-[55vh] overflow-auto rounded-lg bg-muted p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap select-all">
            {markdown}
          </pre>
        </ResponsiveDialogBody>
        <ResponsiveDialogFooter>
          <Button variant="outline" onClick={download}>
            <DownloadIcon />
            Download .md
          </Button>
          <Button onClick={copy}>
            {copied ? <CheckIcon /> : <CopyIcon />}
            {copied ? "Copied" : "Copy Markdown"}
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialog>
    </div>
  );
}
