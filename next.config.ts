import type { NextConfig } from "next";

const securityHeaders = [
  // Evita que otras webs metan la app en un iframe (clickjacking)
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Las imágenes de vista previa leen las fuentes del disco en tiempo de ejecución
  outputFileTracingIncludes: {
    "/invite/[token]/opengraph-image": ["./src/assets/fonts/**"],
    "/opengraph-image": ["./src/assets/fonts/**"],
  },
  // Enlace corto a la web de quien hace la app
  async redirects() {
    return [{ source: "/autor", destination: "https://www.pablogrius.com/es/projects/la-necroporra/", permanent: false }];
  },
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      // El service worker siempre fresco, para que las mejoras lleguen enseguida
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
