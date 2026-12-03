import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/como-jugar", "/blog", "/legal"],
        // Zonas privadas o sin valor para buscadores
        disallow: ["/dashboard", "/admin", "/profile", "/u/", "/invite/", "/baja", "/login", "/api/"],
      },
    ],
    sitemap: "https://www.lanecroporra.com/sitemap.xml",
    host: "https://www.lanecroporra.com",
  };
}
