import { safeResolveInviteGroup } from "@/lib/firestore/invites";
import { OG_SIZE, renderOg } from "@/lib/og";

export const alt = "Invitación a La Necroporra";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const group = await safeResolveInviteGroup(token);
  return renderOg({
    kicker: "Invitación",
    title: group ? `«${group.name}»` : "Te han invitado",
    subtitle: group?.invitedBy ? `${group.invitedBy} te invita a su necroporra` : "Únete y haz tu lista de famosos",
  });
}
