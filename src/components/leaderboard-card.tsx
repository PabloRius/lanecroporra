import { getProfile } from "@/lib/firestore/users";
import { MemberDoc } from "@/models/Group";
import { Eye, EyeOff, Trophy } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "./ui/button";

export function LeaderBoardCard({
  playerUid,
  playerData,
  index,
  isMe,
  isWinner,
  onClick,
}: {
  playerUid: string;
  playerData: MemberDoc;
  index: number;
  isMe: boolean;
  isWinner?: boolean;
  onClick(userId: string): void;
}) {
  const [name, setName] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    getProfile(playerUid).then((p) => {
      if (!cancelled) setName(p?.displayName ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [playerUid]);

  const hasList = playerData.betCount > 0 || playerData.list.bets.length > 0;

  return (
    <div className="flex items-center justify-between p-3 rounded-lg bg-muted/50">
      <div className="flex items-center gap-3 flex-1 min-w-0">
        <div className="w-7 h-7 lg:w-8 lg:h-8 rounded-full bg-primary/10 flex items-center justify-center text-sm font-bold flex-shrink-0">
          {isWinner ? <Trophy className="w-4 h-4 text-yellow-500" /> : index}
        </div>
        <span
          className={`text-sm lg:text-base truncate ${
            isMe ? "font-semibold" : ""
          }`}
        >
          {isMe
            ? "Tú"
            : name === undefined
            ? "…"
            : name ?? "Usuario desconocido"}
        </span>
      </div>
      <div className="flex items-center gap-2 lg:gap-3 flex-shrink-0">
        <div className="text-right">
          <p className="font-semibold text-sm lg:text-base">
            {playerData.points} {playerData.points === 1 ? "pt" : "pts"}
          </p>
        </div>
        {!isMe && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0 hover:bg-muted"
            onClick={() => onClick(playerUid)}
            disabled={!hasList}
            aria-label="Ver lista"
          >
            {hasList ? (
              <Eye className="w-4 h-4 text-muted-foreground hover:text-foreground" />
            ) : (
              <EyeOff className="w-4 h-4 text-muted-foreground/50" />
            )}
          </Button>
        )}
      </div>
    </div>
  );
}
