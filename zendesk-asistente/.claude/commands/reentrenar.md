---
description: Revisa respuestas nuevas, las añade con mi visto bueno y reentrena creando un portable actualizado
---
Flujo de reentrenamiento, en `C:\train\Zendesk`. No modifiques la base de datos en ningún paso.

## 1. Descargar y buscar respuestas nuevas
Ejecuta `node entrenar_modelo.js --candidatos`. Descarga los registros de Supabase y escribe `analisis\respuestas_manuales.csv` (respuestas que los compañeros escriben a mano y que NO están en el catálogo), ordenadas por nº de veces. No entrena todavía.

## 2. Proponerme las repetidas
Lee `analisis\respuestas_manuales.csv`. Quédate solo con las que se han repetido (columna `veces` >= 2). Si no hay ninguna, dilo y salta al paso 4.

Para cada candidata repetida, muéstrame: cuántas veces, el texto escrito a mano y el último mensaje del cliente. Agrupa las que sean casi iguales. Propón, para cada una, cómo entraría en `respuestas.js`: categoría, el texto ya limpio y las palabras clave (`claves`) en los idiomas que veas. Avísame si el texto trae marcas de anonimización (`[iban]`, `[telefono]`, `[numero]`…): esos valores hay que poner los reales o usar un placeholder, nunca dejar la marca.

Pregúntame cuáles añado. No añadas nada sin mi confirmación, una por una.

## 3. Añadir las aprobadas
Solo las que yo apruebe: edítalas en `extension-respuestas\respuestas.js` siguiendo el estilo del archivo (categoría, `texto`, `claves`, y `alias` para que se reconozcan en el historial). No toques las existentes salvo que yo lo pida.

## 4. Reentrenar y empaquetar
Ejecuta `node reentrenar.js`. Reentrena (con las respuestas nuevas ya dentro) y crea el portable en `dist\`.

A partir de su salida, resume en español:
- registros descargados de Supabase y ejemplos de registros usados (frente a los del historial);
- respuestas nuevas que se han añadido en este reentrenamiento;
- acierto real en una tabla (1ª / top3 / top6), comparando "actual" y la fila ganadora;
- ruta del zip portable generado, y recordatorio de repartirlo (sobrescribir carpeta + ⟳ en chrome://extensions).

Si algún comando falla, muéstrame el error y no sigas con los pasos siguientes.
