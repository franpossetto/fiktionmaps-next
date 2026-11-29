# MCP: carga de lugares investigados

## Flujo y herramientas

El asistente busca en la web y manda el lugar ya armado. El import no publica:
deja el lugar `pending` e inactivo y una contribución con origen `mcp` para
revisarla en `/contributions`.

- `preview_fiction_places({ fictionSlug, places })`: hasta 20 lugares de una
  ficción publicada. No escribe. Geocodifica `locationQuery` (Mapbox y, si falla,
  Google). El lugar es importable solo si las coordenadas caen a 500 m o menos
  y no son `0,0`. Un lugar pendiente o aprobado de esa ficción a menos de 100 m
  es duplicado. Uno rechazado no ocupa el punto. Otra ficción a menos de 100 m,
  o un punto a más de 100 km del centro de una ciudad existente, es un aviso.
- `import_fiction_places({ fictionSlug, places })`: los lugares confirmados.
  Vuelve a verificar. Exige admin. La función SQL guarda en una transacción la
  ciudad si falta, la ubicación, el Street View, el lugar pendiente y la
  contribución. Si algo de eso falla, no queda nada. La foto se baja después:
  solo https, sin hosts privados, con tope de redirects y de 10 MB, y lado corto
  de al menos 800 px. Si la foto falla, el lugar y la contribución quedan, con aviso.

El proveedor de la ubicación es el que respondió (`mapbox` o `google`). El nombre
tiene tope de 80 caracteres. El heading de Street View es mayor o igual a 0 y
menor que 360.

## Persistencia

Hace falta la migración `083`. Crea `import_fiction_place` en pendiente y
admite `origin = 'mcp'`.

La ciudad nueva queda pública aunque después se rechace el lugar: las ciudades
no tienen borrador. Repetir el import de un lugar pendiente devuelve `skipped`
y no crea otra contribución.

## Verificación automatizada

```sh
npx --no-install tsc --noEmit --incremental false
npx --yes --package tsx@4.23.15 tsx scripts/verify-place-import.ts
npx --yes --package tsx@4.23.15 tsx scripts/verify-catalog-mcp.ts
```

Hay que aplicar `083` en Supabase antes de importar de verdad. El script no
ejecuta la migración.
