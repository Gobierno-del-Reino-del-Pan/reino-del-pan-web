-- El cargo de Presidente/Presidenta solo puede usarlo Panini (segunda barrera además de la API).
-- «Vicepresidente» no cuenta como cargo presidencial.
create or replace function public.firmas_cargo_presidente()
returns trigger language plpgsql set search_path = public as $$
begin
  if regexp_replace(translate(lower(new.cargo), 'áéíóú', 'aeiou'), 'vice[ -]?presiden', '', 'g') like '%presiden%'
     and new.admin_id <> '1396303514120228956' then
    raise exception 'El cargo de Presidente solo lo puede usar Panini.' using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists firmas_cargo_presidente on public.firmas_electronicas;
create trigger firmas_cargo_presidente before insert or update of cargo, admin_id on public.firmas_electronicas
  for each row execute function public.firmas_cargo_presidente();
