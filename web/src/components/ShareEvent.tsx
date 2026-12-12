import { useState } from "react";
import { Check, Share2 } from "lucide-react";
import { basePath } from "../lib/api-client";

export function ShareEvent({ name, id }: { name: string; id: string }) {
  const [copied, setCopied] = useState(false);
  const url = location.origin + basePath + "/events/" + id;
  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title: name, text: name, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch (error) {
      if ((error as Error).name !== "AbortError") window.prompt("Copy event link", url);
    }
  }
  return (
    <button className="outlineBtn" onClick={share} aria-live="polite">
      {copied ? (
        <>
          <Check size={17} />
          Copied
        </>
      ) : (
        <>
          <Share2 size={17} />
          Share event
        </>
      )}
    </button>
  );
}
