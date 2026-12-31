# CoachAI Analysis API

Backend serverless para ejecutar dos análisis deportivos independientes desde el dashboard: última sesión y evolución/tendencias.

## Estado

## Estado de Fase 2

La implementación de desarrollo de los pasos 1–5 del Context Engine está cerrada. Las pruebas automatizadas más recientes disponibles son 27/27 aprobadas (GitHub Actions run #40). Esto no equivale a certificación de producción: la prueba remota con los secretos del Worker y la inspección de la petición final al proveedor se difieren hasta preparar un despliegue. No se requiere intervención operativa ahora.

El cierre y sus límites están documentados en [PHASE2_CONTEXT_ENGINE_CLOSEOUT.md](./PHASE2_CONTEXT_ENGINE_CLOSEOUT.md).

El dashboard consume este Worker para generar ambos análisis. Los tres prompts se leen desde `dlinanhu/athleteProfile`; no se mantienen copias locales.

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

## Fuente central de prompts y contexto del atleta

La fuente oficial es el repositorio privado `dlinanhu/athleteProfile`. El Worker descarga desde `main`:

**Prompts y metodología**
- `standards/p_analisis_ultima_sesion.md`
- `standards/p_analisis_dashboard.md`
- `standards/analytics_translator_sports_insights.md`

**Contexto deportivo**
- `athlete_profile.md`: perfil estable, objetivos y principios.
- `director/02_CURRENT_STATE.md`: situación y prioridades operativas.
- `director/ACTIVE_SEASON_PLAN.md`: puntero estable al documento de planificación general activo; el destino puede cambiar de ciclo y nombre sin modificar el Worker.
- `director/01_PLAYBOOK.md`: principios de decisión del Director Deportivo.
- Últimas fichas disponibles de la disciplina y registros recientes de `recovery/`.

Para la planificación general, el Worker resuelve el archivo indicado por `director/ACTIVE_SEASON_PLAN.md`; no depende de un nombre de archivo ni de un año de temporada codificado. El contexto se construye dinámicamente según el deporte y las fechas de la cohorte recibida. El Worker extrae secciones de los documentos reales, construye fragmentos con procedencia, SHA, referencia, categoría, estado, sensibilidad, política y hash de contenido, y aplica selección y privacidad antes de serializar. Las secciones no se recortan por primeras líneas ni por un límite silencioso de caracteres. Si hay varias fichas de actividad para la misma fecha, la carga falla de forma controlada en lugar de elegir una arbitrariamente. Los datos de la cohorte y sus estadísticas siguen siendo los únicos que determinan filtros, n y tendencias.

La huella SHA del conjunto de documentos, registros, fragmentos seleccionados y versión de política forma parte de la clave de caché y se devuelve como `athlete_context_version`. La respuesta pública solo expone conteos de archivos/fragmentos; no devuelve rutas internas de AthleteProfile. Si no se puede leer o seleccionar el contexto requerido, el Worker falla de forma explícita y no genera un análisis sin contexto.

### Acceso seguro a AthleteProfile

Como AthleteProfile es privado, el Worker necesita un token de GitHub con acceso de solo lectura al contenido de ese repositorio. Configurarlo como secreto de Cloudflare Worker:

```bash
npx wrangler secret put PROMPTS_GITHUB_TOKEN
```

Usar un fine-grained personal access token limitado al repositorio `athleteProfile`, con permiso **Contents: Read-only**. No guardar el token en GitHub, en este repositorio ni en el navegador.

El Worker mantiene los prompts en memoria durante un máximo de cinco minutos por isolate para reducir llamadas a GitHub. Si no puede obtener los archivos oficiales, falla de forma cerrada y no ejecuta un análisis con copias antiguas.

## Selección dinámica de contexto (Fase 2 — Paso 2)

El módulo `worker/src/context-engine.js` expone `selectRelevantContext()` como selector puro y determinista de fragmentos ya extraídos y clasificados. Recibe el tipo de análisis (`latest_session`, `trends` o `general`), el deporte, las fechas de la cohorte analítica y un límite opcional de fragmentos.

La selección:
- Prioriza categorías distintas según el objetivo del análisis.
- Exige que las actividades pertenezcan a las fechas de la cohorte y al deporte solicitado.
- Excluye fragmentos sustituidos o de estado desconocido y respeta intervalos de vigencia.
- Devuelve puntuación y motivo de selección para cada fragmento.
- Informa explícitamente si hay varias actividades en la fecha más reciente; no escoge una arbitrariamente.
- No modifica sesiones, filtros, tamaño de cohorte ni estadísticas del dashboard.

El selector está conectado a `loadAthleteContext()` en el Paso 4. El Worker carga las actividades que corresponden a todas las fechas de la cohorte analítica y conserva el filtrado por deporte y fecha. Para análisis de tendencias puede considerar todas las actividades disponibles de la cohorte; para última sesión restringe la selección a la fecha máxima. Los fragmentos de actividad no amplían ni alteran la cohorte ni sus estadísticas.

## Presupuesto de tokens del proveedor

Antes de llamar a Groq, el Worker aplica un límite preventivo al tamaño serializado de los mensajes. La medida usa bytes UTF-8 más una reserva por estructura de mensajes; es una cota superior operativa, no un conteo exacto del tokenizer de Groq ni una predicción del consumo real.

Variables:
- `AI_TPM_LIMIT`: cuota de tokens por minuto configurada para el modelo (8000 por defecto).
- `AI_TPM_SAFETY_MARGIN`: margen reservado (1000 por defecto).
- `AI_REQUEST_TOKEN_BUDGET`: techo local por solicitud, independiente de la cuota compartida por minuto (7000 por defecto).
- `AI_MAX_TOKENS`: reserva máxima de salida (1200 por defecto).

El presupuesto efectivo es el menor entre `AI_TPM_LIMIT - AI_TPM_SAFETY_MARGIN` y `AI_REQUEST_TOKEN_BUDGET`. La cuota TPM del proveedor es compartida con otras solicitudes y consumidores de la misma cuenta; este control local no implementa un rate limiter distribuido ni garantiza disponibilidad de cuota.

Si la solicitud excede el presupuesto, el Worker reduce únicamente el contexto secundario de AthleteProfile, en orden de menor prioridad. No recorta sesiones, filtros, estadísticas, definición de cohorte ni prompts metodológicos. Si aun así no cabe, bloquea la llamada con `TOKEN_BUDGET_EXCEEDED`.


## Seguridad y pendientes antes de producción

- El Worker exige el origen exacto configurado en `ALLOWED_ORIGIN`; no acepta comodines ni solicitudes sin origen.
- Valida Cloudflare Turnstile en el servidor antes de acceder a la caché o al proveedor de IA.
- CORS no sustituye Turnstile ni limita por sí solo el abuso.
- El dashboard integra el widget Turnstile; el Worker valida el token con `TURNSTILE_SECRET`.
- Configurar límites de gasto y alertas en el proveedor de IA antes de habilitar el servicio públicamente.
- Aplicar una política de rate limiting en Cloudflare antes de producción para limitar solicitudes repetidas desde un mismo origen/IP.


## Privacidad y transmisión (Fase 2 — Paso 3)

El módulo `context-engine.js` incorpora `classifySensitivity()` y `applyPrivacyPolicy()` como controles puros previos a la serialización. El motor clasifica contenido por sensibilidad y aplica `allow`, `minimize`, `requires_explicit_approval` y `exclude`. La biometría requiere autorización permanente de servidor limitada a análisis deportivo; la información personal requiere minimización verificada; una regla operativa de salud requiere aprobación exacta vinculada a fuente, hash y finalidad. Identificadores y contenido desconocido se excluyen. Las decisiones devuelven hash, acción, motivo y versión de política, sin copiar contenido excluido.

Los controles están conectados en la ruta efectiva de `loadAthleteContext()` antes de construir el contexto secundario que se incorpora a los mensajes. La autorización procede exclusivamente de configuración del servidor; el payload del navegador no puede habilitar categorías sensibles. La validación independiente del payload analítico principal sigue siendo un control separado y debe completarse antes de producción.


### Integración de fragmentos y privacidad — Fase 2, Paso 4

`worker/src/athlete-context.js` transforma los documentos Markdown descargados de AthleteProfile en fragmentos por sección. Cada fragmento conserva `source_path`, `source_sha`, `source_ref`, `section`, `section_level`, `category`, `sport`, `record_date`, `status`, `priority`, `relevance_reason`, `sensitivity`, `transmission_policy`, `content_hash` y `content`.

La ruta efectiva es: descarga → extracción de secciones → clasificación → selección dinámica → política de privacidad → contexto serializado. El filtro de privacidad se aplica antes de construir los mensajes enviados al proveedor. Las secciones con identificadores, contenido clínico o sensibilidad desconocida se excluyen. El contenido personal se excluye mientras no exista una minimización verificable. La regla de salud no se transmite porque esta integración no configura aprobaciones clínicas específicas.

La biometría permanece bloqueada por defecto. Para habilitarla se requiere configurar en el entorno del Worker `ATHLETE_BIOMETRIC_AUTHORIZED=true`, además de mantener la autorización documentada y limitar el uso a `sports_analysis`. No se acepta autorización desde el payload del navegador. Sin esa variable, los fragmentos biométricos se excluyen.

Las pruebas de integración usan una estructura de actividad basada en una ficha real de AthleteProfile, verifican metadata obligatoria y comprueban que IDs/UUID y secciones clínicas no llegan al contexto autorizado. Estas pruebas no llaman a Groq ni transmiten información personal real.


#### Alcance de las pruebas de integración

Se inspeccionaron documentos reales de AthleteProfile para contrastar encabezados, jerarquías, mezcla de contenido deportivo/clínico, trazabilidad y nombres de archivos. Los tests automatizados usan fixtures estructurales derivados de esa revisión y valores de identificadores sintéticos. No descargan el repositorio privado en GitHub Actions: el runner de este repositorio no dispone de credenciales para leer AthleteProfile. Por tanto, las pruebas prueban el extractor y la política sobre estructuras representativas, pero no deben describirse como una ejecución automatizada en vivo sobre el contenido privado.

La prueba de despliegue end-to-end contra Cloudflare y la inspección de la petición final al proveedor siguen pendientes. No habilitar la integración en producción hasta completar esos controles.
