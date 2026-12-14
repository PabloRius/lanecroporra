import { InstallBanner } from "@/components/install-banner";
import { SiteNav } from "@/components/site-nav";
import { ThemeProvider } from "@/components/theme-provider";
import { AuthProvider } from "@/providers/auth-provider";
import { Analytics } from "@vercel/analytics/next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata } from "next";
import { Playfair_Display } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const playfair = Playfair_Display({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-playfair",
});

const SITE = "https://www.lanecroporra.com";
const DESCRIPTION =
  "La necroporra online: crea un grupo con tus amigos, elige tu lista de famosos antes del 1 de febrero y suma un punto por cada uno que fallezca durante el año. Gratis, sin dinero y con detección automática.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: {
    default: "La Necroporra · La porra de famosos para jugar con tus amigos",
    template: "%s · La Necroporra",
  },
  description: DESCRIPTION,
  applicationName: "La Necroporra",
  keywords: [
    "necroporra",
    "necroporra online",
    "porra de famosos",
    "dead pool",
    "deadpool famosos",
    "lista de famosos",
    "juego con amigos",
  ],
  authors: [{ name: "Pablo García Rius", url: "https://www.pablogrius.com/es/" }],
  creator: "Pablo García Rius",
  alternates: { canonical: "/" },
  openGraph: {
    title: "La Necroporra · La porra de famosos para jugar con tus amigos",
    description: DESCRIPTION,
    url: SITE,
    siteName: "La Necroporra",
    locale: "es_ES",
    type: "website",
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "La Necroporra" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "La Necroporra",
    description: DESCRIPTION,
    images: ["/opengraph-image"],
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/logo.png", type: "image/png", sizes: "512x512" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  // Pantalla completa al abrirla desde el icono en iPhone
  appleWebApp: { capable: true, title: "Necroporra", statusBarStyle: "black" },
  robots: { index: true, follow: true },
  formatDetection: { telephone: false },
};

export const viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f0e6" },
    { media: "(prefers-color-scheme: dark)", color: "#1c1a17" },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="es"
      suppressHydrationWarning
      className={`${GeistSans.variable} ${GeistMono.variable} ${playfair.variable}`}
    >
      <head>

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@graph": [
                {
                  "@type": "WebSite",
                  "@id": `${SITE}/#website`,
                  name: "La Necroporra",
                  url: SITE,
                  inLanguage: "es-ES",
                  description: DESCRIPTION,
                },
                {
                  "@type": "WebApplication",
                  name: "La Necroporra",
                  url: SITE,
                  applicationCategory: "GameApplication",
                  operatingSystem: "Web",
                  inLanguage: "es-ES",
                  offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
                  description: DESCRIPTION,
                },
              ],
            }),
          }}
        />
      </head>
      <body
        className="flex flex-col min-h-dvh"
      >
        <AuthProvider>
          <ThemeProvider
            attribute="class"
            defaultTheme="system"
            enableSystem
            disableTransitionOnChange
          >
            <SiteNav />
            {children}
            <InstallBanner />
            <Toaster
              position="bottom-center"
              toastOptions={{
                className:
                  "!rounded-sm !border-2 !border-ink !bg-card !text-foreground !font-sans",
              }}
            />
          </ThemeProvider>
        </AuthProvider>
        <Analytics />
      </body>
    </html>
  );
}
