# La base de datos de Triolingo

Es una sola base (Cloudflare D1, que es SQLite) con dos partes:

- **La que usa la app.** Guarda cada respuesta, sesión y ajuste, y los reparte entre tus aparatos. Está en `src/worker/schema.ts`.
- **La que sirve para mirar los datos.** Es un modelo estrella con una tabla maestra encima. Está en `src/worker/migrations.ts`. Si falla, la app sigue funcionando igual.

La segunda no copia las respuestas: las lee de la primera. Así no hay dos versiones de un mismo dato.

## La estrella

```mermaid
erDiagram
  fact_answer }o--|| dim_date : date_key
  fact_answer }o--|| dim_user : user_id
  fact_answer }o--|| dim_lesson : lesson_id
  fact_answer }o--|| dim_item : item_id
  fact_answer }o--o| dim_exercise : exercise_id
  fact_answer }o--o| fact_session : session_id
  fact_session }o--|| dim_date : date_key
  fact_session }o--|| dim_user : user_id
```

| Nombre | Qué es | Una fila es |
| --- | --- | --- |
| `fact_answer` | tabla, el centro | un ítem evaluado en una respuesta. Una respuesta que evalúa dos ítems deja dos filas, con el tiempo y el XP repartidos |
| `fact_session` | vista sobre `dim_session` | una sesión de estudio, con lo que se hizo separado de la lección |
| `dim_user` | vista sobre `account` | una persona, sin nada de su código de acceso |
| `dim_date` | tabla | un día, de 2026 a 2035 |
| `dim_lesson` | tabla | una lección, con su unidad y su tramo (B1.1 a B2.2) en la misma fila |
| `dim_item` | tabla | una palabra, frase o regla |
| `dim_exercise` | tabla | un ejercicio escrito en `content/`. Los que arma la app (`x-…`) se reconocen por su id |

`dim_session` conserva su nombre aunque en realidad es un hecho: renombrarla obligaría a cambiar la sincronización sin ganar nada. Para analizar se usa `fact_session`.

## Lo que se consulta

| Vista | Para qué |
| --- | --- |
| `tabla_maestra` | todo junto: una fila por ítem evaluado, con persona, fecha, lección, ejercicio y resultado |
| `resumen_dia` | respuestas, aciertos, minutos y XP por persona y día |
| `resumen_leccion` | cómo va cada persona en cada lección |
| `resumen_item` | qué palabras, frases y reglas falla más cada persona |

Se abren en Cloudflare › D1 › `puente` › Console. Ejemplos:

```sql
-- Lo que más se falla
SELECT persona, ingles, espanol, errores, veces FROM resumen_item WHERE errores > 0 ORDER BY errores DESC LIMIT 20;

-- Aciertos por tipo de ejercicio
SELECT tipo_ejercicio, COUNT(*) AS veces, ROUND(100.0 * AVG(correcto), 1) AS aciertos_pct
FROM tabla_maestra GROUP BY tipo_ejercicio ORDER BY aciertos_pct;

-- Avance por semana
SELECT persona, semana, COUNT(DISTINCT answer_id) AS respuestas, ROUND(100.0 * AVG(correcto), 1) AS aciertos_pct
FROM tabla_maestra GROUP BY persona_id, semana ORDER BY semana;
```

Para sumar XP usa `resumen_dia`: el premio por terminar una sesión pertenece a la sesión y no aparece en `tabla_maestra`.

## Reglas

1. **Las respuestas solo se agregan.** Todo lo demás (racha, repaso, resúmenes) se calcula desde ellas.
2. **Una respuesta nunca desaparece del análisis.** La tabla maestra usa `LEFT JOIN`: si falta una dimensión, la fila sale con ese dato vacío.
3. **El contenido no se borra, se retira.** Una lección o palabra que ya no está queda con `active = 0`.
4. **La tabla maestra no incluye lo que cada persona escribió.** Ese texto sigue solo en `fact_answer.answer_text`.
5. **Los ids son texto.** Cada aparato crea los suyos sin internet, así que no pueden depender de un contador central.
6. **Para cambiar el análisis se agrega una migración al final.** No se edita una ya publicada. `schema_migration` anota las que corrieron.

El catálogo lo prepara `npm run content` y el Worker lo carga solo cuando cambia (`src/worker/catalog.ts`).

Si una sesión no tiene ninguna respuesta, su día sale en UTC, porque la hora local solo viene en las respuestas.

## Cuánto aguanta

Medido en la base local con 20.000 respuestas: cada fila de `fact_answer` ocupa unos 340 bytes y cuesta 3 escrituras (la tabla y dos índices). Con los [límites de D1](https://developers.cloudflare.com/d1/platform/limits/) de diciembre de 2026:

| | Gratis | Pagado (desde 5 USD al mes) |
| --- | --- | --- |
| Tamaño de la base | 500 MB, cerca de 1,4 millones de filas | 10 GB, cerca de 29 millones |
| Filas nuevas | unas 33.000 al día | unos 16 millones al mes incluidos |

Los límites diarios del plan gratis se comparten con las otras apps de la misma cuenta. Mirar los datos también gasta: abrir `tabla_maestra` entera lee unas 7 filas por respuesta, de 5 millones diarios.

## Si algún día crece mucho

En este orden, y solo cuando haga falta:

1. Pasar al plan pagado. No cambia nada del código.
2. Agregar un usuario o correo al acceso: entrar solo con un código sirve para pocas personas.
3. Convertir los resúmenes en tablas que se actualizan cada noche.
4. Llevar el análisis a una base aparte y repartir a las personas en varias bases D1. Las respuestas ya llevan `user_id`, así que se pueden separar por persona.
