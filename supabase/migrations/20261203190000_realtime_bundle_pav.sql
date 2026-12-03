-- Bundle PAV no tempo real: a pendencia de nao conformidade aparece na hora no
-- painel do enfermeiro (usePlantaoSetor assina bundle_pav_registros).
-- Aplicada no banco de teste em 03/12/2026 com aval, conferida em
-- pg_publication_tables.
-- Reversao: alter publication supabase_realtime drop table public.bundle_pav_registros;
alter publication supabase_realtime add table public.bundle_pav_registros;
