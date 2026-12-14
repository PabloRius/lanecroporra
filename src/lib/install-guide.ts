/**
 * Cómo instalar la app según el móvil y el navegador.
 * Cada navegador lo tiene en un sitio distinto, y dentro de apps (Instagram,
 * WhatsApp...) no se puede: hay que abrir la web en el navegador primero.
 */
export type Browser =
  | "ios-safari"
  | "ios-chrome"
  | "ios-firefox"
  | "ios-edge"
  | "ios-other"
  | "android-chrome"
  | "android-samsung"
  | "android-firefox"
  | "android-edge"
  | "android-other"
  | "in-app"
  | "desktop";

export function detectBrowser(ua: string, touchPoints = 0): Browser {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);
  const android = /Android/.test(ua);
  if (!ios && !android) return "desktop";
  // Navegadores dentro de otras apps: no permiten instalar
  if (/Instagram|FBAN|FBAV|FB_IAB|Line\/|TikTok|musical_ly|Twitter|LinkedInApp|GSA\/|Snapchat|; wv\)/.test(ua)) return "in-app";
  if (ios) {
    if (/CriOS/.test(ua)) return "ios-chrome";
    if (/FxiOS/.test(ua)) return "ios-firefox";
    if (/EdgiOS/.test(ua)) return "ios-edge";
    if (/Safari/.test(ua) && !/OPiOS|YaBrowser|DuckDuckGo/.test(ua)) return "ios-safari";
    return "ios-other";
  }
  if (/SamsungBrowser/.test(ua)) return "android-samsung";
  if (/Firefox/.test(ua)) return "android-firefox";
  if (/EdgA/.test(ua)) return "android-edge";
  if (/Chrome/.test(ua) && !/OPR|YaBrowser|Brave/.test(ua)) return "android-chrome";
  return "android-other";
}

export type Guide = { where: string; steps: string[]; note?: string };

/** Pasos en texto plano; ** marca lo que hay que tocar. */
export function installGuide(b: Browser): Guide {
  const iosPush = "En iPhone los avisos solo llegan con la app instalada (iOS 16.4 o posterior).";
  switch (b) {
    case "ios-safari":
      return {
        where: "Safari en iPhone",
        steps: ["Toca **Compartir** (el cuadrado con la flecha hacia arriba), abajo o arriba según tu versión.", "Baja y toca **Añadir a pantalla de inicio**.", "Toca **Añadir** y abre la app desde el icono."],
        note: iosPush,
      };
    case "ios-chrome":
    case "ios-edge":
      return {
        where: b === "ios-chrome" ? "Chrome en iPhone" : "Edge en iPhone",
        steps: ["Toca **Compartir** (el cuadrado con la flecha), en la barra de direcciones.", "Toca **Añadir a pantalla de inicio**.", "Si no aparece, abre lanecroporra.com en **Safari** y hazlo desde allí."],
        note: iosPush,
      };
    case "ios-firefox":
      return {
        where: "Firefox en iPhone",
        steps: ["Toca el menú **☰** y luego **Compartir**.", "Toca **Añadir a pantalla de inicio**.", "Si no aparece, abre lanecroporra.com en **Safari** y hazlo desde allí."],
        note: iosPush,
      };
    case "ios-other":
      return { where: "iPhone", steps: ["Abre lanecroporra.com en **Safari**.", "Toca **Compartir** y luego **Añadir a pantalla de inicio**."], note: iosPush };
    case "android-chrome":
      return { where: "Chrome en Android", steps: ["Toca el menú **⋮** (arriba a la derecha).", "Toca **Instalar aplicación** o **Añadir a pantalla de inicio**.", "Confirma con **Instalar**."] };
    case "android-samsung":
      return { where: "Samsung Internet", steps: ["Toca el menú **☰** (abajo a la derecha).", "Toca **Añadir página a** y luego **Pantalla de inicio**.", "Si ves el icono de descarga en la barra de direcciones, también sirve."] };
    case "android-firefox":
      return { where: "Firefox en Android", steps: ["Toca el menú **⋮**.", "Toca **Instalar** o **Añadir a pantalla de inicio**."] };
    case "android-edge":
      return { where: "Edge en Android", steps: ["Toca el menú **⋯** (abajo).", "Toca **Añadir al teléfono** o **Instalar aplicación**."] };
    case "android-other":
      return { where: "Android", steps: ["Busca en el menú del navegador **Instalar aplicación** o **Añadir a pantalla de inicio**.", "Si no lo tiene, abre lanecroporra.com en **Chrome**."] };
    case "in-app":
      return {
        where: "el navegador de otra app",
        steps: ["Estás dentro de otra app (Instagram, WhatsApp...), y desde aquí no se puede instalar.", "Toca el menú **⋯** y elige **Abrir en el navegador** (Safari o Chrome).", "Allí te diremos cómo instalarla."],
      };
    default:
      return { where: "el ordenador", steps: ["En Chrome o Edge, pulsa el icono de **instalar** de la barra de direcciones."] };
  }
}
