"use client";

import { useEffect, useState } from "react";

/**
 * Google no deja iniciar sesión dentro de los navegadores internos de
 * Instagram, Facebook, TikTok, Telegram… Avisamos para que abran el enlace
 * en Chrome o Safari en vez de quedarse atascados.
 */
export function InAppBrowserNotice() {
  const [inApp, setInApp] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setInApp(
      /FBAN|FBAV|FB_IAB|Instagram|Line\/|Telegram|TikTok|musical_ly|Snapchat|; wv\)/i.test(
        navigator.userAgent
      )
    );
  }, []);

  if (!inApp) return null;

  return (
    <div className="mb-6 border-2 border-blood p-3 text-left text-sm">
      <strong>Ábrelo en tu navegador.</strong> Desde esta app Google no deja
      iniciar sesión. Pulsa el menú (⋯) y elige «Abrir en Chrome/Safari», o copia
      el enlace.
      <button
        onClick={async () => {
          await navigator.clipboard.writeText(window.location.href).catch(() => {});
          setCopied(true);
        }}
        className="mt-2 block underline underline-offset-2"
      >
        {copied ? "Enlace copiado" : "Copiar enlace"}
      </button>
    </div>
  );
}
