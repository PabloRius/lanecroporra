import { OG_SIZE, renderOg } from "@/lib/og";
import { upcomingSeason } from "@/lib/season";

export const alt = "La Necroporra: la porra de famosos para jugar con tus amigos";
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 86400;

export default async function Image() {
  return renderOg({
    kicker: `Edición ${upcomingSeason()}`,
    title: "Haz tu lista.",
    subtitle: "La porra de famosos para jugar con tus amigos",
  });
}
