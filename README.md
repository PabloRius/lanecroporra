# La Necroporra

Porra anual: cada jugador elige una lista de famosos y gana un punto por cada
uno que fallezca durante la temporada. Next.js 15 + Firebase (Auth + Firestore).
Los famosos se buscan y se vigilan a través de Wikidata.

## Desarrollo

```bash
npm install
npm run dev
```

Variables necesarias en `.env.local` (las de la app web de Firebase):

```
NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=...
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...
```

### Contra los emuladores (sin tocar producción)

```bash
npx firebase emulators:start --only firestore,auth --project demo-necroporra
NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-necroporra npm run dev
```

Con emuladores existe `window.__devSignIn("alguien@example.com")` para entrar
sin Google (solo en ese modo).

### Tests de las reglas de seguridad

```bash
npm run test:rules
```

Necesita Java (el emulador de Firestore es un `.jar`).

## Modelo de datos

| Ruta | Contenido | Quién lee |
| --- | --- | --- |
| `users/{uid}` | email, rol, tier, grupos | el propio usuario y admins globales |
| `profiles/{uid}` | nombre y foto | cualquier usuario logueado |
| `groups/{id}` | nombre, estado, plazo, log | cualquier usuario logueado |
| `groups/{id}/members/{uid}` | rol, puntos, nº de apuestas | miembros del grupo |
| `groups/{id}/lists/{uid}` | apuestas | el dueño; el resto de miembros solo cuando se cierran las listas |
| `invites/{id}` | grupo + vista previa | cualquiera con el enlace |
| `review-record/{wikidataId}` | famosos vigilados (índice global) | usuarios logueados / admins |

Estados de un grupo: `draft` (se editan listas) → `activo` (listas cerradas,
cuentan los puntos) → `finalizado` (clasificación congelada, hay ganador).

Puntuación (`src/lib/scoring.ts`): 1 punto por famoso fallecido **después** del
cierre de listas. Los puntos los escriben solo admins (de grupo o globales); un
jugador no puede tocarse los suyos.

## Despliegue de la versión 2 (reglas nuevas)

El orden importa:

1. **Migrar los datos** (mueve las listas a su propia colección, crea los
   perfiles públicos, arregla contadores). Hace falta una clave de cuenta de
   servicio (Firebase Console → Configuración del proyecto → Cuentas de
   servicio → Generar clave). **No la subas al repo.**

   ```bash
   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json node scripts/migrate-v2.mjs          # simulación
   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json node scripts/migrate-v2.mjs --apply  # aplicar
   ```

2. **Publicar las reglas**:

   ```bash
   npx firebase deploy --only firestore:rules
   ```

3. **Desplegar la web** (Vercel despliega solo al hacer push a `main`).
