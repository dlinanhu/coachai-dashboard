# CoachAI Analysis API

Backend serverless para ejecutar el prompt de análisis deportivo desde el dashboard.

## Estado

Código preparado; todavía no desplegado ni conectado al dashboard. No hay claves API en este repositorio.

## Proveedor

El Worker utiliza el formato de chat completions compatible con OpenAI. Puede conectarse a un proveedor compatible (por ejemplo, DeepSeek u OpenRouter) sin cambiar el dashboard.

Configurar como variables/secrets del Worker:

- `AI_BASE_URL`: endpoint de chat completions del proveedor.
- `AI_MODEL`: identificador exacto del modelo contratado.
- `AI_API_KEY`: secreto de la API.
- `ALLOWED_ORIGIN`: origen permitido del dashboard (ya propuesto en wrangler.toml).

Opcional:
- `AI_MAX_TOKENS`: máximo de tokens de salida.

No guardar `AI_API_KEY` en GitHub ni en el navegador.

## Caché

Se utiliza la Cache API de Cloudflare con una clave SHA-256 que incluye dataset, filtros, cohorte, sesiones, estadísticas, versiones del prompt/estándar y modelo. La respuesta se conserva hasta 30 días en la caché de borde (sujeto a las reglas de Cloudflare Cache API).

## Prompt y estándar

Las copias incluidas en `prompts/` son snapshots versionados de:

- `athleteProfile/standards/p_analisis_dashboard.md`
- `athleteProfile/standards/analytics_translator_sports_insights.md`

Cuando cambie la fuente metodológica, actualizar también estas copias y sus versiones.

## Seguridad pendiente antes de publicar

El control CORS limita orígenes de navegador, pero CORS no autentica clientes ni evita llamadas directas. Antes de poner el endpoint en producción hay que añadir protección contra abuso (por ejemplo, Cloudflare Turnstile validado en servidor o un control de acceso/rate limit equivalente), además de configurar límites de gasto en el proveedor.
