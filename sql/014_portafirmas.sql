-- Portafirmas: quién revocó cada firma y por qué (la Presidencia puede revocar firmas ajenas).
alter table public.firmas_electronicas
  add column if not exists revocada_por text,
  add column if not exists revocada_motivo text check (char_length(revocada_motivo) <= 500);
create index if not exists notificaciones_firma_idx on public.notificaciones_oficiales (firma_id, emitida_at desc);
