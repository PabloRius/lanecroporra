import assert from "node:assert/strict";
import { test } from "node:test";
const { detectBrowser, installGuide } = await import("../src/lib/install-guide.ts");

const UA = {
  "ios-safari": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  "ios-chrome": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.54 Mobile/15E148 Safari/604.1",
  "ios-firefox": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/127.0 Mobile/15E148 Safari/605.1.15",
  "android-chrome": "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
  "android-samsung": "Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36",
  "android-firefox": "Mozilla/5.0 (Android 14; Mobile; rv:127.0) Gecko/127.0 Firefox/127.0",
  "android-edge": "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 EdgA/126.0.0.0",
  "in-app": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 337.0.0.0",
  desktop: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
};

test("detecta móvil y navegador para dar los pasos de instalación correctos", () => {
  for (const [want, ua] of Object.entries(UA)) assert.equal(detectBrowser(ua), want, want);
  // iPad moderno se presenta como Mac, pero tiene pantalla táctil
  const ipad = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
  assert.equal(detectBrowser(ipad, 5), "ios-safari");
  assert.equal(detectBrowser(ipad, 0), "desktop");
});

test("cada navegador tiene sus pasos y en iPhone se avisa de los avisos", () => {
  assert.match(installGuide("ios-safari").steps.join(" "), /Añadir a pantalla de inicio/);
  assert.match(installGuide("ios-safari").note, /16\.4/);
  assert.match(installGuide("android-chrome").steps.join(" "), /Instalar aplicación/);
  assert.match(installGuide("android-samsung").steps.join(" "), /Añadir página a/);
  assert.match(installGuide("in-app").steps.join(" "), /Abrir en el navegador/);
});
