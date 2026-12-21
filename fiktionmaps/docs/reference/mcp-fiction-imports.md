# MCP: importación de ficciones desde TMDB

## Flujo y herramientas

Endpoint: `/api/mcp`, transporte Streamable HTTP en modo JSON, runtime Node.js.
`GET` y `DELETE` responden 405: no hay sesión, y un stream SSE abierto no recibe
mensajes de un `POST` posterior. El cliente deja de reconectar. El metadata OAuth
sigue en su `GET`.

- `preview_tmdb_movies({ query, limit?, type? })`: búsqueda pública de hasta 20 títulos
  en TMDB. `type` es `"movie"` (default) o `"tv"`. Devuelve título, año, resumen, portada,
  `backdropUrl` (o null), `importable`, `validationError` y coincidencia con un vínculo
  TMDB visible (`tmdb` o `tmdb_tv`). No escribe datos. `alreadyInCatalog` es orientativo:
  la comprobación definitiva de IMDb y fichas inactivas sucede durante la importación.
  Actualmente `importable` valida el año; la importación valida el detalle completo antes
  de escribir.
- `import_tmdb_movies({ tmdbIds, type? })`: hasta 20 IDs elegidos del preview y confirmados
  por el usuario, con el mismo `type` que el preview. Corre con la sesión OAuth de quien
  conectó el asistente. La función SQL publica solo si esa sesión es admin
  (`is_admin_profile()`). Devuelve `created`, `skipped` o `error` por título, más conteos
  de resultados. `success: false` indica que uno o más ítems fallaron; pueden existir
  otros creados.

## Autorización

ChatGPT, Grok Bot y cualquier cliente MCP pegan `https://<sitio>/api/mcp`. El route
usa `withOAuthProtectedResource` y `withSupabase({ auth: 'user' })`: sin bearer responde
401 con `WWW-Authenticate`, y con un JWT válido las tools corren con el cliente de ese
usuario. El metadata público está en `/.well-known/oauth-protected-resource/api/mcp`
y en `/api/mcp/oauth-protected-resource`.

El consentimiento es la pantalla `/en/oauth/consent`. Supabase OAuth Server tiene que
estar habilitado, con esa ruta de autorización y registro dinámico de clientes, para
que cada asistente se registre solo. Hacen falta `NEXT_PUBLIC_SITE_URL`,
`NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`. No hay token fijo ni
`MCP_AUTH_MODE`.

El proveedor es **TMDB (The Movie Database)**. Se guarda también el ID IMDb que
TMDB devuelve, para reconocer ficciones cargadas previamente. Este flujo no llama
a una API de IMDb.

## Persistencia

`importTmdbMoviesUseCase` valida datos y llama a `FictionImportRepositoryPort`.
El adaptador Supabase ejecuta `import_tmdb_movie`. La migración `084` generaliza
películas (`movie` / provider `tmdb`) y series (`tv-series` / provider `tmdb_tv`);
requiere las previas `081`/`082` aplicadas.

- Una transacción resuelve IDs TMDB/IMDb o crea la ficción y ambos vínculos.
  Incluye fichas inactivas y no publicadas. IDs que apuntan a distintas ficciones
  producen un error; no se fusionan ni reemplazan silenciosamente. El mismo número
  TMDB puede existir como película y serie porque usan providers distintos.
- Una coincidencia IMDb existente recibe el vínculo TMDB (`tmdb` o `tmdb_tv`) si
  falta. Su estado, actividad y contenido se conservan. No se devuelve URL pública
  si no está publicada.
- Locks transaccionales coordinan llamadas simultáneas del importador; las
  restricciones UNIQUE también protegen frente a conflictos con otros escritores.
  Si una inserción falla, se revierte la operación completa de ese título.
- La función corre como el usuario conectado (`authenticated`) y exige
  `is_admin_profile()`. `created_by` es `auth.uid()`. Publica la ficha nueva dentro
  de la transacción. En series, `duration_sec` queda vacío.
- Después se registra la contribución, se descargan la portada y el backdrop
  (archivo con rol `banner`) y se vinculan créditos primarios: directores (películas)
  o creators (series) en `fiction_persons`. `fictions.author` queda con el primero.
  Fallos en estas etapas devuelven `created` con `warnings` y el ID persistido;
  no presentan la ficción guardada como si no existiera. Sin backdrop o sin crédito,
  la ficha se crea igual y solo hay aviso si el paso falló.
- Repetir la importación devuelve `skipped` y no duplica contribuciones, imágenes
  ni créditos. Los warnings requieren completar/revisar esos datos desde
  el flujo administrativo existente. Una interrupción tras confirmar la transacción
  también puede dejar esos pasos pendientes; los reintentos preservan la identidad.
- La invalidación usa `revalidateTag(tag, { expire: 0 })` para `fictions`,
  `contributions`, `profiles` y `persons` cuando se crearon fichas, incluso con warnings.

TMDB entrega el texto en `en-US`: `content_language` es `en`; `original_language`
se obtiene de TMDB y se adapta a los idiomas admitidos por el dominio.

## Variables del servidor

Además de las variables Supabase existentes:

```dotenv
TMDB_ACCESS_TOKEN=<API Read Access Token de TMDB>
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

- `TMDB_API_KEY` es alternativa a `TMDB_ACCESS_TOKEN`.
- `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` permiten consultar el
  catálogo público.
- La importación usa el JWT del asistente, no `SUPABASE_SERVICE_ROLE_KEY`.
- El preview también pasa por `/api/mcp`, así que exige el mismo OAuth: servidor
  habilitado, `NEXT_PUBLIC_SITE_URL` y el JWT del usuario conectado, además del
  token de TMDB y las claves públicas de Supabase.

## Prueba local

Desde `fiktionmaps/`:

```sh
npm run dev
```

En otra terminal:

```sh
npx --yes @modelcontextprotocol/inspector
```

Abrir la URL impresa por Inspector. Elegir **Streamable HTTP** y conectar a
`http://localhost:3000/api/mcp`.

1. `GET` y `DELETE` responden 405. Un `POST` sin Authorization responde 401 con
   `WWW-Authenticate` y sin escrituras.
2. Conectar con OAuth. Recién ahí, en **Tools → List Tools**, deben aparecer las
   cinco herramientas del catálogo, las dos de TMDB y las tres de lugares
   (`preview_fiction_places`, `import_fiction_places`, `attach_place_image`). El contrato de lugares está en
   [`mcp-place-imports.md`](./mcp-place-imports.md).
3. Llamar `preview_tmdb_movies` con `{"query":"Harry Potter","limit":3}` y, para
   series, `{"query":"Fargo","limit":3,"type":"tv"}`.
   Esto prueba Inspector → nuestro MCP → API TMDB + lectura del catálogo.
4. Con esa sesión de un usuario admin y las migraciones `081`, `082` y `084`
   aplicadas, importar un ID elegido del preview (mismo `type`). Revisar ficha,
   portada, banner, crédito primario (director/creator) y warnings. Repetir debe
   devolver `skipped`.

**Entorno del repositorio:** Next local está conectado a Supabase de producción.
El paso 4 publica datos reales si se usan esas credenciales. Para verificar
escrituras aisladas, usar un proyecto Supabase remoto de pruebas. No ejecutar
`supabase db reset`.

## Verificación automatizada

```sh
npx --no-install tsc --noEmit --incremental false
npx --yes --package tsx@4.23.15 tsx scripts/verify-catalog-mcp.ts
npx --yes --package tsx@4.23.15 tsx scripts/verify-tmdb-import.ts
```

Los scripts comprueban la lógica de aplicación, errores del proveedor, rechazo
de llamadas MCP no autorizadas e importación autenticada con invalidación en un
contexto Route Handler de Next. Los servicios externos están simulados. No
sustituyen la prueba de la migración y su concurrencia en PostgreSQL ni la
importación HTTP contra los servicios reales.
