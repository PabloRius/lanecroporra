import { resolveInvite } from "@/lib/firestore/invites";
import { resolveUserId } from "@/lib/firestore/users";
import { InviteDoc } from "@/models/Invite";
import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

function timeAgo(date: Date) {
  const now = new Date();
  const diff = (now.getTime() - date.getTime()) / 1000; // seconds difference

  const rtf = new Intl.RelativeTimeFormat("es", { numeric: "auto" });

  if (diff < 60) return rtf.format(-Math.floor(diff), "second");
  if (diff < 3600) return rtf.format(-Math.floor(diff / 60), "minute");
  if (diff < 86400) return rtf.format(-Math.floor(diff / 3600), "hour");
  return rtf.format(-Math.floor(diff / 86400), "day");
}

export function InviteCard({ tokenId }: { tokenId: string }) {
  const [inviteData, setInviteData] = useState<InviteDoc | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  // const [error, setError] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string | undefined | null>(
    undefined
  );

  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    const fetchInviteData = async () => {
      try {
        const inviteData = await resolveInvite(tokenId);
        if (inviteData) {
          setInviteData(inviteData);
          // setError(null);
        }
      } catch (err) {
        console.error("Error fetching invite data:", err);
        // setError(err instanceof Error ? err.message : "Error loading invite data");
      } finally {
        setLoading(false);
      }
    };
    fetchInviteData();
  }, [tokenId]);

  useEffect(() => {
    if (!inviteData) return;
    const fetchDisplayName = async () => {
      try {
        setDisplayName(undefined);
        const name = await resolveUserId(inviteData.createdBy);
        setDisplayName(name);
      } catch (error) {
        console.error("Error resolving user ID:", error);
        setDisplayName(null);
      }
    };
    fetchDisplayName();
  }, [inviteData]);

  const url =
    typeof window !== "undefined" ? `${window.location.origin}/invite/${tokenId}` : "";

  const copyInviteLink = async () => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!inviteData && !loading) return null;

  return (
    <div className="w-full border-2 border-ink bg-card p-3">
      <p className="break-all font-mono text-xs">{url}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {inviteData
          ? `Creado ${timeAgo(inviteData.createdAt).toLowerCase()} por ${displayName ?? "…"}`
          : "Cargando…"}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          onClick={copyInviteLink}
          className="inline-flex h-9 items-center gap-2 rounded-sm bg-primary px-3 text-sm font-semibold text-primary-foreground hover:opacity-90"
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? "Copiado" : "Copiar enlace"}
        </button>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(
            `Únete a mi necroporra: ${url}`
          )}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-9 items-center rounded-sm border border-ink px-3 text-sm hover:bg-accent"
        >
          Compartir por WhatsApp
        </a>
      </div>
    </div>
  );
}
