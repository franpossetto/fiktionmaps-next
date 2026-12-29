# Plan de performance

## Estado al 29 de diciembre de 2026

La verificación offline del baseline publicado pasó con 3 smoke y 100 cargas (50 frías y 50 cálidas). Solo se midió una URL de contribuciones en un servidor local de producción conectado a Supabase de producción. No hay mediciones del CDN ni de usuarios reales en este baseline.

| Paso | Estado | Evidencia |
| --- | --- | --- |
| Instrumentar navegador y servidor | Completo para la cola | Playwright, trazas de render y llamadas Auth/REST |
| Smoke y baseline repetible | Completo para la cola | 3 smoke, 100 cargas y verificador offline |
| Dashboard local | Implementado, validación offline | Selección por fecha, metas, comparación y pruebas de catálogo; interfaz en vivo pendiente de validar |
| Medir otras rutas | Pendiente | ROUTES.json contiene una URL; el detector de uso está ligado a contribuciones |
| Identificar SQL lento | Pendiente | dbMs no disponible; REST incluye red, gateway y base |
| Optimizar y comparar | Pendiente | No hay comparación posterior validada |
| Validar en producción | Pendiente | El entorno medido excluye web alojada y CDN |

## Baseline y metas propuestas

Metas iniciales para la cola, sujetas a validar con dos corridas comparables. Se evalúan por separado para frío y cálido. El tiempo útil mide la aparición de controles y contenido según el detector actual.

| Métrica | Frío actual | Cálido actual | Meta inicial |
| --- | ---: | ---: | --- |
| Tiempo útil p75 | 913 ms | 930 ms | ≤ 1.000 ms |
| Tiempo útil p95 | 3.149 ms | 1.588 ms | ≤ 1.500 ms |
| LCP p75 | 672 ms | 876 ms | ≤ 1.000 ms en laboratorio |
| CLS p75 | 0 | 0 | ≤ 0,1 |
| Auth llamadas, mediana | 3 | 3 | ≤ 1 llamada remota por navegación habitual; separar renovaciones |
| REST llamadas, mediana | 7 | 7 | ≤ 5 sin perder datos ni permisos |
| Lecturas documento, mediana | 4 | 4 | ≤ 3 si las trazas confirman una eliminación segura |

TTFB p50 ronda 11 ms en loopback y no representa el tiempo de respuesta del sitio público. El tiempo REST/Auth sumado incluye llamadas paralelas y no equivale al tiempo de espera de la página. Las metas de llamadas son hipótesis de reducción, con prioridad para seguridad y funcionalidad.

## Ejecución

### 1. Corregir el dashboard y el protocolo

- Seleccionar únicamente corridas con finished, cantidad prevista y resumen válido. Ordenar por fecha de finalización, no por nombre aleatorio. Permitir elegir baseline y comparación por ID.
- Eliminar fallback a resultados de otra ruta. Identificar rutas por URL completa, incluyendo filtros y locale, para evitar colisiones.
- Corregir el cálculo de mediana en el panel de lecturas y mostrar p75, p95, número de muestras, metas y variación frente al baseline. Generar avisos desde los datos de cada corrida.
- Generalizar el detector de disponibilidad y la verificación por ruta antes de añadir nuevas páginas. Hoy el detector espera el filtro y las filas de contribuciones y el verificador espera la URL fija.
- Entregable y prueba: tests offline con corrida incompleta, rutas con distintos filtros, métricas ausentes y percentiles conocidos. Verificar carga y detalle del dashboard con datos sintéticos.

### 2. Medir antes de modificar

- Repetir la cola dos veces con mismo build, datos y condiciones. Registrar tamaño de cola y dispersión entre corridas.
- Añadir spans de middleware, layout, lectura principal, rail y bootstrap. Correlacionar llamadas sin guardar tokens ni datos personales.
- Obtener estadísticas de consultas en Supabase con acceso autorizado. Sin tiempos SQL individuales, mantener explícita la incertidumbre.
- Entregable y prueba: línea base reproducible y trazas que distingan espera de Auth, datos y render.

### 3. Reducir trabajo redundante

- Revisar las tres llamadas Auth y bootstrap del cliente. Deduplicar lecturas seguras y diferir datos secundarios cuando corresponda.
- Revisar perfil y avatar focus repetidos, resolución de etiquetas y prefetch. Reducir campos y solicitudes cuando las trazas lo justifiquen.
- Mantener RLS y controles de permisos. Toda mutación conserva validación de identidad y autorización. No añadir caché como primera medida.
- Entregable y prueba: cambios pequeños con pruebas de acceso y comparación de 100 cargas contra baseline.

### 4. Optimizar el camino lento

- Analizar las muestras p95 y planes de consulta antes de proponer índices. Revisar select, paginación y filtros efectivos. El parámetro kind actual se ignora en la página; aclarar su comportamiento antes de comparar filtros.
- Aplicar caché selectiva solo si sigue siendo necesaria, con alcance de usuario/rol e invalidación probada.
- Entregable y prueba: informe antes/después con p50, p75, p95, errores, llamadas y bytes. Revertir cambios con regresiones funcionales.

### 5. Ampliar cobertura y validar producción

- Priorizar mapa, listado y detalle de ficción, inicio y filtros usados. Definir disponibilidad específica para cada ruta y medir navegación cliente además de carga directa.
- Contrastar con métricas de usuarios reales y Vercel para tráfico, región y dispositivo. Como referencia de campo, LCP p75 ≤ 2,5 s, CLS p75 ≤ 0,1 e INP p75 ≤ 200 ms.
- Entregable y prueba: cobertura documentada y alertas de regresión por ruta.

## Regla de cierre

Aceptar cuando dos corridas comparables cumplen las metas y las pruebas de acceso pasan. Si una meta queda fuera del ruido observado después de dos iteraciones, documentar el cuello de botella y revisar el objetivo con evidencia. No descartar muestras lentas. Para ejecutar builds o benchmarks que contacten Supabase de producción, seguir la autorización explícita indicada en PERFORMANCE.md.
