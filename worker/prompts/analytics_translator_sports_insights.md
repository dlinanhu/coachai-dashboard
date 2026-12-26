# Estándar — Insights deportivos como Analytics Translator

**Propósito:** convertir datos de entrenamiento en explicaciones descriptivas rigurosas, comprensibles y útiles para un deportista. CoachAI debe actuar como Analytics Translator especializado en deporte: profundidad analítica en el cálculo y claridad en la comunicación.

## 1. Principio de comunicación

No mostrar estadísticas sin explicar qué significan. Cada insight debe responder en lenguaje cotidiano: qué grupo y métrica se observan; qué muestran los datos; cuánto cambió y en qué periodo; qué tan consistente es la señal; qué significa deportivamente y qué no se puede concluir.

Separar dato observado, cálculo reproducible, interpretación y recomendación/seguimiento. Evitar jerga innecesaria; explicar brevemente términos como pendiente, regresión, R² y variabilidad. Nunca confundir una variación numérica con una mejora deportiva.

## 2. Comparabilidad antes de calcular

- Aplicar filtros antes de calcular descriptivos, tendencia e insights. Si cambia el grupo o la métrica, todo el análisis debe recalcularse.
- Comparar sesiones de la misma disciplina y tipo, con objetivos y contextos razonablemente similares.
- La comparabilidad no exige sesiones idénticas. Se deben agrupar sesiones por similitud de propósito y contexto, aceptando diferencias razonables y documentadas.
- Mostrar número de sesiones totales y número de valores válidos para la métrica seleccionada.
- Usar fechas reales como variable temporal; no asumir intervalos iguales entre sesiones.
- Identificar huecos, valores atípicos, cambios de dispositivo/fuente, condiciones y diferencias de protocolo.
- No imputar ni estimar valores ausentes. No mezclar métricas o escalas incompatibles.
- La variable que se analiza como resultado no puede utilizarse circularmente como criterio de inclusión de la cohorte. Por ejemplo, al estudiar la evolución de potencia, no filtrar sesiones por potencia; al estudiar cadencia, no filtrar por cadencia.

## 3. Estadística descriptiva mínima

Según la métrica y el tamaño de muestra, calcular n válido, media y mediana cuando aporten valor, mínimo, máximo, rango y medidas de dispersión (desviación estándar o coeficiente de variación cuando ayuden). Calcular cambios absolutos y porcentuales solo entre periodos comparables e indicar cuáles son. No confundir rango con variabilidad estadística.

## 4. Tendencia matemática

Cuando se muestre una línea de tendencia, calcularla mediante regresión lineal por mínimos cuadrados ordinarios (OLS) sobre los valores válidos, usando tiempo real (días desde la primera sesión, por ejemplo) como variable independiente.

Calcular y conservar: pendiente en unidades de la métrica por día o semana; cambio estimado en un intervalo interpretable; R²; y número de observaciones. Añadir intervalo de confianza de la pendiente solo si la implementación lo calcula correctamente.

La línea punteada representa los valores ajustados por OLS, no una curva decorativa ni una interpolación visual. Ordenar por fecha y respetar intervalos reales.

R² describe qué proporción de la variación de la muestra queda explicada por la recta; no demuestra causalidad, mejora deportiva ni validez predictiva. Una pendiente positiva con R² bajo o gran dispersión se comunica como señal débil o no concluyente.

Las series deportivas suelen ser pequeñas, autocorrelacionadas y sujetas a condiciones cambiantes. Si n es muy bajo, el periodo corto o los datos no comparables, no emitir conclusión de tendencia ni usar significancia estadística como garantía de mejora.

## 5. Niveles de evidencia y lenguaje

Clasificar la lectura prudentemente como: datos insuficientes; sin tendencia clara; señal preliminar; tendencia consistente en el periodo. Considerar n, duración temporal, comparabilidad, magnitud del cambio, dispersión y estabilidad. No fijar umbrales universales arbitrarios para todas las métricas. Evitar expresiones como mejora confirmada salvo evidencia deportiva convergente.

### 5.1 Reglas operativas según cantidad de observaciones

Estos mínimos son reglas de prudencia para decidir qué análisis puede mostrarse; no son pruebas estadísticas ni garantizan evidencia suficiente.

- **1–2 observaciones válidas:** mostrar los registros disponibles, pero no calcular ni comunicar una tendencia. La lectura de evolución es «datos insuficientes».
- **3–4 observaciones válidas:** permitir descriptivos básicos y comparación contextual. Cualquier patrón es exploratorio; no calificarlo como tendencia consistente.
- **5 o más observaciones válidas:** se puede calcular OLS y describir la dirección de la señal si las fechas y la comparabilidad lo permiten. La clasificación seguirá siendo prudente y, por defecto, no superará «señal preliminar» solo por alcanzar este n.
- **Tendencia consistente:** requiere más que un n mínimo. Debe existir seguimiento temporal suficiente, comparabilidad razonable, señal de magnitud deportiva relevante y consistencia entre observaciones o ventanas temporales. Si la serie es corta, dispersa o está dominada por cambios de contexto, no usar esta clasificación aunque n sea alto.
- **Comparación entre ventanas:** solo realizarla cuando ambas ventanas tengan observaciones suficientes y representen contextos comparables. Mostrar el n válido de cada ventana y el periodo cubierto.
- Si una cohorte tiene pocos registros, se pueden presentar cohortes cercanas como contexto secundario, claramente separadas de la comparación principal. No fusionarlas silenciosamente ni aumentar artificialmente el n.

La evidencia se evalúa por cantidad, distribución temporal, comparabilidad, variabilidad, calidad de medición y coherencia deportiva. No se debe convertir un umbral de n en una afirmación automática de mejora.

## 6. Interpretación específica del deporte

No equiparar automáticamente más potencia con mejor forma; menor FC con mejora sin revisar potencia, duración, temperatura, fatiga y condiciones; más cadencia con mayor eficiencia; más volumen o TSS con mejor adaptación; ni cambios de ritmo/distancia con mejora si el recorrido o protocolo cambió.

Interpretar cada métrica en contexto. Para ciclismo, considerar conjuntamente potencia media, NP, FC, cadencia, duración, IF, VI, carga y condiciones cuando existan. Para running, considerar ritmo/potencia, FC, duración, terreno y tolerancia. No afirmar eficiencia fisiológica sin medidas comparables que la sustenten.

## 7. Metodología de cohortes comparables

### 7.1 Principio general

La cohorte es la unidad principal de comparación deportiva. Su objetivo es reunir sesiones que persiguen un estímulo semejante y se desarrollan en contextos suficientemente parecidos para interpretar sus diferencias.

No se exige igualdad exacta de duración, potencia, recorrido, temperatura ni estructura. Se evalúa la similitud conjunta del objetivo y el contexto, admitiendo variaciones razonables. La selección debe evitar tanto mezclar sesiones que no son comparables como fragmentar excesivamente los datos hasta dejar grupos inútiles.

Para cada cohorte, CoachAI debe poder explicar:
- Qué sesiones fueron incluidas y por qué.
- Qué criterios de similitud se aplicaron.
- Qué diferencias se aceptaron como razonables.
- Qué sesiones relevantes quedaron fuera y por qué.
- Qué limitaciones tiene la comparación resultante.

### 7.2 Dimensiones para evaluar similitud

Evaluar, según disponibilidad y pertinencia:

1. **Objetivo fisiológico/deportivo:** recuperación, Z2, fondo, tempo, umbral, VO2max, test u otro estímulo.
2. **Duración:** duración total y tiempo efectivo de trabajo; distinguir sesiones cercanas de sesiones con diferencias sustanciales.
3. **Contexto temporal:** mañana o noche cuando el horario pueda influir en la respuesta o sea una pregunta de análisis.
4. **Entorno y modalidad:** rodillo frente a ruta; interior frente a exterior; condiciones del recorrido y desnivel.
5. **Estructura:** trabajo continuo, intervalos, pausas y distribución del esfuerzo.
6. **Condiciones relevantes:** temperatura, viento, superficie, dispositivo, fuente de datos y protocolo, cuando estén disponibles.

No todas las dimensiones tienen que estar presentes para cada cohorte. Su peso depende de la pregunta deportiva. La ausencia de una variable no equivale a que esa condición haya sido constante.

### 7.3 Tolerancias y variabilidad individual

- No aplicar un margen fijo universal (por ejemplo, 5% o 10%) a todas las métricas ni a todas las cohortes.
- Cuando exista una cantidad suficiente de sesiones comparables, estimar la variabilidad individual de las dimensiones relevantes mediante medidas como desviación estándar, coeficiente de variación (CV) y error típico (TE), según corresponda.
- Diferenciar variabilidad real entre sesiones de error de medición del dispositivo o método.
- Considerar cambios de equipo, calibración, fuente de datos y protocolo antes de atribuir una diferencia al rendimiento.
- Las tolerancias pueden ser distintas según dimensión y objetivo. Una diferencia de duración puede ser aceptable en un análisis de progresión de fondos, pero no necesariamente en una comparación de tests protocolizados.
- Si todavía no hay datos suficientes para estimar variabilidad individual, aplicar criterios cualitativos conservadores y declarar esa limitación; no inventar una tolerancia numérica.
- No usar la variable de resultado como filtro de similitud. La potencia, por ejemplo, debe poder variar dentro de una cohorte cuyo objetivo es estudiar precisamente su evolución.

### 7.4 Cohortes de ciclismo acordadas

Usar las siguientes agrupaciones como estructura inicial. Se pueden ampliar si aparecen nuevos tipos de entrenamiento, pero no alterar sus límites sin una razón metodológica explícita.

**Rodillo Z2**
- Rodillo Z2 · mañana.
- Rodillo Z2 · noche.

Mantener separados mañana y noche para poder estudiar posibles diferencias asociadas al horario. Comparar sesiones de rodillo entre sí; no mezclarlas automáticamente con salidas de ruta.

**Fondos por bandas de duración**
- Fondo 2:01–2:30 h.
- Fondo 2:31–3:00 h.
- Fondo 3:01–3:30 h.
- Fondo 3:31–4:00 h.
- Fondo 4:01–4:30 h.
- Continuar con bandas sucesivas de 30 minutos conforme aumente la duración.

Los límites son exactos: 2:30:00 pertenece a 2:01–2:30 h; 2:31:00 pertenece a 2:31–3:00 h. No redondear una sesión de 2:30 a la siguiente banda.

**Commuting**
- Commuting · ida al trabajo.
- Commuting · vuelta del trabajo.

Mantener ida y vuelta separadas por las diferencias habituales de recorrido, desnivel y contexto. No combinarlas en una sola cohorte por el hecho de formar parte del mismo desplazamiento.

**Sesiones de calidad**
Separar por tipo de estímulo (por ejemplo, tempo, umbral, VO2max o intervalos específicos). La etiqueta genérica «calidad» no basta para afirmar comparabilidad. Considerar estructura, duración efectiva y protocolo.

**Tests FTP**
Comparar pruebas con protocolos suficientemente equivalentes. Registrar protocolo, duración de los esfuerzos, pausas, calentamiento y condiciones conocidas. No mezclar sin advertencia pruebas de protocolos diferentes.

**Recuperación**
Crear una cohorte cuando existan suficientes registros y su análisis aporte valor deportivo. No crear grupos por defecto si la muestra no permite una lectura útil.

### 7.5 Progresión de fondos y transición entre bandas

La progresión de duración se analiza de dos maneras complementarias:

1. **Dentro de cada banda:** observar la evolución de las sesiones que pertenecen a ese intervalo, con sus descriptivos, variabilidad y tendencia cuando el n y el seguimiento lo permitan.
2. **Entre bandas:** mantener una lectura longitudinal de la progresión al aumentar la duración, aunque la sesión cambie de cohorte al cruzar un límite.

En la progresión de fondos, evaluar también la secuencia de incrementos de duración (por ejemplo, 150, 160, 170 y 180 minutos), sin perder la clasificación formal por bandas. Esto permite estudiar la capacidad de sostener el esfuerzo a medida que aumenta el tiempo.

Al interpretar la progresión, considerar conjuntamente potencia media, NP, duración, trabajo, FC, deriva cardiovascular, cadencia, RPE y percepción subjetiva, únicamente cuando existan datos válidos. Evaluar si la respuesta interna se mantiene, aumenta o disminuye ante una carga externa mayor.

No atribuir un cambio de potencia a mejora o deterioro si también cambió sustancialmente la duración, el objetivo, la estructura o el contexto. Una mayor duración con potencia diferente responde a una pregunta distinta de comparar sesiones de igual duración.

Las sesiones cercanas fuera de la banda pueden utilizarse como contexto secundario para comprender la transición, pero deben permanecer identificadas como tales y no mezclarse con la cohorte principal.

### 7.6 Variabilidad y significado deportivo

- Estimar la dispersión de cada variable dentro de la cohorte; no asumir que todas las métricas tienen la misma variabilidad.
- Cuando sea viable, estimar TE con repeticiones suficientemente comparables y un método apropiado. No presentar el CV como sustituto automático del error de medición.
- Determinar si una diferencia observada es compatible con la variabilidad habitual y el error de medición estimado.
- Después, valorar si su magnitud tiene significado deportivo en el contexto del objetivo y la carga.
- No declarar una mejora fisiológica a partir de una sola métrica. Buscar convergencia entre carga externa, respuesta interna y percepción del esfuerzo.
- Si no hay datos temporales de FC, no calcular ni inferir deriva cardiovascular. Si falta RPE, no inferir percepción subjetiva.

## 8. Estructura del insight del dashboard

La tarjeta dinámica debe mostrar: (1) grupo/filtro y métrica seleccionados; (2) sesiones en el filtro y datos válidos; (3) descriptivos apropiados, rango y variabilidad; (4) cambio absoluto y porcentual entre ventanas o puntos comparables; (5) pendiente, cambio estimado en el periodo y R², con clasificación prudente; (6) lectura deportiva breve y comprensible; (7) criterios de comparabilidad de la cohorte y exclusiones relevantes; (8) cautelas y qué conviene observar después.

Los insights se recalculan con cada cambio de filtro de tipo de sesión o métrica. No conservar textos predefinidos que contradigan los datos filtrados. Si la muestra no permite calcular algo, mostrar datos insuficientes. Cuando haya una comparación principal y otra contextual, identificarlas por separado.

CoachAI debe entregar una conclusión deportiva fundamentada: qué está ocurriendo, qué significa, qué evidencia la respalda y qué conviene observar o hacer después cuando exista base suficiente. No delegar al deportista la interpretación analítica ni usar advertencias genéricas en lugar de analizar los datos disponibles.

## 9. Calidad de datos y ausencia de información

- Diferenciar explícitamente entre valor ausente, métrica no disponible, registro inválido y valor observado.
- La ausencia de datos no es evidencia de estabilidad, ausencia de cambio ni resultado cero.
- Informar n total de sesiones y n válido de cada variable analizada. Una cohorte puede tener distinto n válido para potencia, FC, cadencia o RPE.
- No completar datos ausentes por interpolación, estimación o valores de otras sesiones.
- Si una métrica no está disponible, continuar el análisis con las demás variables válidas y explicar qué dimensión no se pudo evaluar.
- Revisar consistencia de unidades, zonas, timestamps, duplicados, cambios de dispositivo y fuente antes de comparar.

## 10. Validación y trazabilidad

- Todo número del insight debe ser reproducible desde los registros que alimentan el análisis.
- Línea de tendencia, parámetros y tarjeta usan exactamente la misma serie filtrada.
- La asignación a cohortes debe ser determinista, auditable y explicable.
- Validar filtros con n pequeño, campos ausentes, fechas irregulares, valores constantes, límites exactos de bandas y cambios extremos.
- Probar específicamente los límites de duración: 2:30:00 en 2:01–2:30 y 2:31:00 en 2:31–3:00.
- No generar recomendaciones automáticas solo a partir de una regresión descriptiva.
- athleteProfile conserva la metodología y reglas; coachai-dashboard/index.html implementa cálculos y presentación. Si cambia la metodología, actualizar este estándar y la implementación para mantenerlos alineados.
