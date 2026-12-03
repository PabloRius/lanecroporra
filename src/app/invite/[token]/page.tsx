import { safeResolveInviteGroup } from "@/lib/firestore/invites";
import { Metadata } from "next";
import InvitePage from "./invite-client";

type Props = {
  params: Promise<{ token: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;

  try {
    const group = await safeResolveInviteGroup(token);
    if (!group) return { title: "Invitación no encontrada", robots: { index: false } };

    const title = group.invitedBy
      ? `${group.invitedBy} te invita a «${group.name}»`
      : `Únete a «${group.name}» en La Necroporra`;
    const description =
      group.description ||
      "Haz tu lista de famosos antes del 1 de febrero y compite con tu grupo durante todo el año.";
    return {
      title: { absolute: title },
      description,
      // Las invitaciones son privadas: vista previa sí, buscadores no
      robots: { index: false, follow: false },
      openGraph: { title, description, images: ["/logo.png"] },
      twitter: { card: "summary", title, description },
    };
  } catch (error) {
    console.error("Error en metadata:", error);
    return { title: "Invitación a La Necroporra", robots: { index: false } };
  }
}

export default async function Page({ params }: Props) {
  const { token } = await params;
  return <InvitePage token={token} />;
}
