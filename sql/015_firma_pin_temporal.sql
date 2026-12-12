-- Portafirmas: firmas creadas por la Presidencia para otra persona.
-- Llevan un PIN temporal que el titular debe cambiar antes de poder firmar.
alter table public.firmas_electronicas
  add column if not exists pin_temporal boolean not null default false,
  add column if not exists creada_por text;
