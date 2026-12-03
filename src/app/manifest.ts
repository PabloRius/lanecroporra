import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "La Necroporra",
    short_name: "Necroporra",
    description: "La porra de famosos para jugar con tus amigos.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#f4f0e6",
    theme_color: "#1c1a17",
    lang: "es-ES",
    icons: [{ src: "/logo.png", sizes: "512x512", type: "image/png" }],
  };
}
