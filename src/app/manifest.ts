import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    // id fijo: así cambiar start_url no crea "otra app" en los móviles
    id: "/dashboard",
    name: "La Necroporra",
    short_name: "Necroporra",
    description: "La porra de famosos para jugar con tus amigos.",
    // utm: para saber cuánta gente entra desde la app instalada
    start_url: "/dashboard?utm_source=app&utm_medium=pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#1c1a17",
    theme_color: "#1c1a17",
    lang: "es-ES",
    categories: ["games", "entertainment"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Mis grupos", url: "/dashboard?utm_source=app&utm_medium=pwa", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Crear un grupo", url: "/dashboard/create-group?utm_source=app&utm_medium=pwa", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
