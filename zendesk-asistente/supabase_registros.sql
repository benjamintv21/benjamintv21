-- Tabla de registros de la extensión "Zendesk - Respuestas sugeridas".
-- Pegar en Supabase -> SQL Editor -> Run.
-- La extensión (clave anon) solo puede INSERTAR: no puede leer, modificar ni borrar.
-- Para entrenar se lee con la clave secreta desde el PC (entrenar_modelo.js).

create table if not exists public.registros (
  id          text primary key,                 -- ticket anonimizado + marca de tiempo
  creado      timestamptz not null default now(),
  fecha       timestamptz,                      -- cuándo se envió la respuesta
  ticket      text,                             -- hash del nº de ticket (no el número real)
  recientes   jsonb not null default '[]',      -- mensajes del cliente, anonimizados
  anterior    text,                             -- respuesta del catálogo enviada antes
  consecutivo boolean,
  sugeridas   jsonb not null default '[]',      -- etiquetas que mostraba el panel
  elegidas    jsonb not null default '[]',      -- etiquetas pulsadas
  origen      text check (origen in ('clic', 'clic-editado', 'manual')),
  texto       text,                             -- respuesta enviada, anonimizada
  version     text,                             -- versión de la extensión
  -- Límites para que nadie pueda llenar la base con basura.
  check (char_length(id) <= 100),
  check (char_length(coalesce(texto, '')) <= 10000),
  check (pg_column_size(recientes) <= 50000),
  check (pg_column_size(sugeridas) + pg_column_size(elegidas) <= 10000)
);

alter table public.registros enable row level security;

-- Solo insertar desde la extensión. Sin política de SELECT/UPDATE/DELETE:
-- con la clave pública nadie puede leer ni tocar lo guardado.
drop policy if exists "extension inserta" on public.registros;
create policy "extension inserta" on public.registros
  for insert to anon with check (true);

revoke all on public.registros from anon, authenticated;
grant insert on public.registros to anon;

create index if not exists registros_fecha_idx on public.registros (fecha);
