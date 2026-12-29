# CoachAI Analysis API

Backend serverless para ejecutar dos análisis deportivos independientes desde el dashboard: última sesión y evolución/tendencias.

## Estado

Código preparado; todavía no desplegado ni conectado al dashboard. No hay claves API en este repositorio.

## Proveedor

El Worker utiliza el formato de chat completions compatible con OpenAI. Puede conectarse a un proveedor compatible (por ejemplo, DeepSeek u OpenRouter) sin cambiar el dashboard.

Configurar como variables/secrets del Worker:

- `AI_BASE_URL`: endpoint de chat completions del proveedor.
- `AI_MODEL`: identificador exacto del modelo contratado.
- `AI_API_KEY`: secreto de la API.
- `TURNSTILE_SECRET`: secreto de Cloudflare Turnstile para validar cada solicitud en el servidor.
- `ALLOWED_ORIGIN`: origen exacto permitido del dashboard (ya propuesto en wrangler.toml).

El dashboard deberá enviar `turnstile_token` en el JSON de cada solicitud. El Worker valida ese token con el servicio Siteverify antes de consultar la caché o el proveedor de IA. La integración del widget público de Turnstile en el frontend y la configuración de sus claves todavía son pasos pendientes. El Worker falla de forma cerrada si falta el secreto o la validación no es satisfactoria.

Opcional:
- `AI_MAX_TOKENS`: máximo de tokens de salida.

No guardar `AI_API_KEY` en GitHub ni en el navegador.

## Caché

Se utiliza la Cache API de Cloudflare con una clave SHA-256 que incluye dataset, filtros, cohorte, sesiones, estadísticas, versiones del prompt/estándar y modelo. La respuesta se conserva hasta 30 días en la caché de borde (sujeto a las reglas de Cloudflare Cache API).

## Fuente central de prompts

La fuente oficial de prompts y estándares metodológicos es el repositorio privado `dlinanhu/athleteProfile`:

- `standards/p_analisis_ultima_sesion.md`
- `standards/p_analisis_dashboard.md`
- `standards/analytics_translator_sports_insights.md`

El Worker descarga los tres archivos desde la rama `main` de AthleteProfile y utiliza sus contenidos reales para construir dos solicitudes independientes al proveedor LLM: análisis de la última sesión y análisis de evolución/tendencias. No mantiene copias locales de esos prompts. Las tres huellas SHA forman parte de la clave de caché y se devuelven en la respuesta para trazabilidad.

### Acceso seguro a AthleteProfile

Como AthleteProfile es privado, el Worker necesita un token de GitHub con acceso de solo lectura al contenido de ese repositorio. Configurarlo como secreto de Cloudflare Worker:

```bash
npx wrangler secret put PROMPTS_GITHUB_TOKEN
```

Usar un fine-grained personal access token limitado al repositorio `athleteProfile`, con permiso **Contents: Read-only**. No guardar el token en GitHub, en este repositorio ni en el navegador.

El Worker mantiene los prompts en memoria durante un máximo de cinco minutos por isolate para reducir llamadas a GitHub. Si no puede obtener los archivos oficiales, falla de forma cerrada y no ejecuta un análisis con copias antiguas.

## Seguridad y pendientes antes de producción

- El Worker exige el origen exacto configurado en `ALLOWED_ORIGIN`; no acepta comodines ni solicitudes sin origen.
- Valida Cloudflare Turnstile en el servidor antes de acceder a la caché o al proveedor de IA.
- CORS no sustituye Turnstile ni limita por sí solo el abuso.
- Sigue pendiente integrar el widget Turnstile en el dashboard y configurar `TURNSTILE_SECRET` como secreto del Worker.
- Configurar límites de gasto y alertas en el proveedor de IA antes de habilitar el servicio públicamente.
- Aplicar una política de rate limiting en Cloudflare antes de producción para limitar solicitudes repetidas desde un mismo origen/IP.
