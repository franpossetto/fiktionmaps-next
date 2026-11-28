# MCP: importación de ficciones

## Alcance acordado

Agilizar la carga de fichas de ficción desde TMDB. El flujo actual importa
películas: buscar → revisar candidatos → confirmar IDs → importar fichas y portadas.

## 1. Corregir la importación actual

- [x] Usar invalidación compatible con `/api/mcp` (Route Handler).
- [x] Guardar ficción e IDs externos en una transacción, antes de la portada.
- [x] Resolver duplicados por TMDB e IMDb, incluyendo fichas inactivas, sin
  reactivarlas ni sobrescribir sus datos.
- [x] Devolver la ficha persistida con advertencias si falla su portada o
  contribución. Repetir la importación devuelve la ficha existente.
- [x] Validar los datos y distinguir errores TMDB de resultados vacíos.
- [x] Documentar las credenciales y el flujo de prueba del MCP.
- [ ] Aplicar la migración `081_import_tmdb_movie.sql` al proyecto Supabase destino.
- [ ] Comprobar en un proyecto remoto de pruebas la operación SQL, incluyendo
  importaciones simultáneas, conflicto de IDs, fichas inactivas y estado publicado.
- [ ] Completar la prueba autenticada HTTP con Inspector después de la migración.

La migración está preparada en el repositorio; no se aplicó a Supabase.
Pruebas automatizadas de aplicación/proveedor/MCP: `scripts/verify-tmdb-import.ts`
y `scripts/verify-catalog-mcp.ts`. Usan dependencias simuladas para las escrituras.

## 2. Próximas capacidades de ficciones (propuestas)

1. **Series de TMDB:** preview e importación de fichas de series; definir IDs
   externos que distingan películas y series, porque los números TMDB se solapan.
2. **Sagas/colecciones:** obtener una colección TMDB y seleccionar sus películas
   en un preview, reutilizando la importación existente.
3. **Fichas incompletas:** listar ficciones sin portada/descripción y permitir
   completar campos faltantes con TMDB, preservando las ediciones manuales.

Contratos actuales, variables y prueba local:
[`../reference/mcp-fiction-imports.md`](../reference/mcp-fiction-imports.md).
