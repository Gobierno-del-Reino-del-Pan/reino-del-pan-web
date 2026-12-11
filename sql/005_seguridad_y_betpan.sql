-- 005 · Seguridad de datos ciudadanos y economía de BetPAN
-- Aplicada en Supabase el 2026-12-11.
--
-- 1) users_economy tenía la política "Enable all operations" (USING true) para
--    todos los roles: con la clave pública de la web cualquiera podía cambiarse
--    el saldo. dpis y verificados se podían leer enteros con la clave pública
--    (nombres, fechas de nacimiento, direcciones IP y el vínculo Discord↔DPI).
--    La web y los bots usan la clave service_role, que no depende de RLS.
-- 2) BetPAN pagaba más de lo apostado (tragaperras ~154 %, Krule ~114 %,
--    bingo individual ~105 %) y en deportes sumaba la cuota fija al bote de los
--    perdedores. Se pasa a bote compartido puro y a multiplicadores por debajo
--    del 100 %.

-- ── 1. Permisos ──────────────────────────────────────────────────────────────
drop policy if exists "Enable all operations" on public.users_economy;
revoke all on public.users_economy from anon, authenticated;

drop policy if exists "Permitir lectura publica de dpis" on public.dpis;
drop policy if exists "Permitir lectura publica de verificados" on public.verificados;
revoke all on public.dpis, public.verificados from anon, authenticated;

-- Defensa en profundidad: RLS ya bloqueaba la escritura, ahora tampoco hay permiso.
revoke insert, update, delete, truncate, references, trigger
  on public.capturas, public.hijos, public.matrimonios from anon, authenticated;

-- ── 2. Juegos individuales: nuevos límites de premio ────────────────────────
-- Tragaperras 7-7-7 ×40 (antes ×25). Krule trío ×12 (antes ×8).
create or replace function public.betpan_instant_play(p_uid text, p_game text, p_wager bigint, p_payout bigint, p_result jsonb, p_request_id uuid, p_source text)
 returns betpan_rounds
 language plpgsql
 set search_path to 'public'
as $function$
declare r public.betpan_rounds; v_balance bigint; limit_multiplier int;
begin
 if p_uid is null or p_request_id is null or p_result is null or p_game not in ('roulette','slots','coin','dice','bingo','krule') then raise exception 'Jugada inválida'; end if;
 if p_source is null or p_source not in ('cash','bank') then raise exception 'Cartera inválida'; end if;
 if p_wager is null or p_wager<10 or p_wager>10000 then raise exception 'Apuesta fuera de límites'; end if;
 limit_multiplier:=case p_game when 'roulette' then 36 when 'slots' then 40 when 'dice' then 6 when 'bingo' then 25 when 'krule' then 12 else 2 end;
 if p_payout is null or p_payout<0 or p_payout>p_wager*limit_multiplier then raise exception 'Premio inválido'; end if;
 select * into r from public.betpan_rounds where request_id=p_request_id;
 if found then
  if r.user_id<>p_uid or r.game<>p_game or r.wager<>p_wager or r.wallet_source<>p_source then raise exception 'Idempotencia incompatible'; end if;
  return r;
 end if;
 insert into public.users_economy(id,cash,bank) values(p_uid,0,0) on conflict(id) do nothing;
 insert into public.betpan_rounds(user_id,request_id,game,wager,payout,status,result,finished_at,wallet_source)
 values(p_uid,p_request_id,p_game,p_wager,p_payout,'settled',p_result,now(),p_source) returning * into r;
 update public.users_economy
 set cash = case when p_source='cash' then coalesce(cash,0)-p_wager+p_payout else cash end,
     bank = case when p_source='bank' then coalesce(bank,0)-p_wager+p_payout else bank end,
     total_spent=coalesce(total_spent,0)+p_wager,
     total_earned=coalesce(total_earned,0)+p_payout,
     updated_at=now()
 where id=p_uid and (case when p_source='cash' then coalesce(cash,0) else coalesce(bank,0) end)>=p_wager
 returning (case when p_source='cash' then coalesce(cash,0) else coalesce(bank,0) end) into v_balance;
 if not found then raise exception 'Saldo insuficiente'; end if;
 insert into public.betpan_ledger(user_id,operation_key,delta,balance_after,reason,wallet_source)
 values(p_uid,r.id::text||':stake',-p_wager,v_balance-p_payout,'betpan:'||p_game||':apuesta',p_source);
 if p_payout>0 then
  insert into public.betpan_ledger(user_id,operation_key,delta,balance_after,reason,wallet_source)
  values(p_uid,r.id::text||':win',p_payout,v_balance,'betpan:'||p_game||':premio',p_source);
 end if;
 return r;
end; $function$;

-- ── 3. Salas: el resultado debe cubrir exactamente a los inscritos ──────────
-- Si alguien entraba justo en el último instante, el sorteo se calculaba sin
-- él y la sala se quedaba bloqueada para siempre en «sorteando».
create or replace function public.betpan_room_begin(p_room uuid, p_result jsonb, p_duration_ms integer)
 returns betpan_rooms
 language plpgsql
 set search_path to 'public'
as $function$
declare r public.betpan_rooms; v_players integer; v_min integer;
begin
 select * into r from public.betpan_rooms where id=p_room for update;
 if not found then raise exception 'Sala inexistente'; end if;
 if r.status<>'joining' then return r; end if;
 if r.starts_at>now() then return r; end if;
 select count(*) into v_players from public.betpan_room_players where room_id=r.id;
 v_min:=case when r.game='bingo' then 5 else 2 end;
 if v_players<v_min then
   update public.betpan_rooms set status='cancelled',finished_at=now(),
     result=jsonb_build_object('message','Jugadores insuficientes; apuestas reembolsadas')
   where id=r.id returning * into r;
   return r;
 end if;
 if p_duration_ms is null or p_duration_ms not between 1500 and 120000
    or p_result is null or jsonb_typeof(p_result)<>'object'
    or jsonb_typeof(p_result->'awards')<>'array'
    or jsonb_array_length(p_result->'awards')<>v_players
 then raise exception 'Resultado de sala desactualizado'; end if;
 update public.betpan_rooms
 set status='drawing',result=p_result,
     draw_ends_at=now()+(p_duration_ms * interval '1 millisecond')
 where id=r.id returning * into r;
 return r;
end; $function$;

-- ── 4. Deportes: bote compartido (apuestas mutuas) ──────────────────────────
-- Quien acierta recupera lo apostado más su parte proporcional de lo que
-- apostaron quienes fallaron. Si nadie acierta, se devuelve todo. Ya no hay
-- cuota fija: el sistema reparte exactamente lo apostado, sin crear Panedas.
create or replace function public.betpan_place_sport(p_uid text, p_event text, p_pick text, p_stake bigint, p_request_id uuid, p_source text)
 returns betpan_sports_bets
 language plpgsql
 set search_path to 'public'
as $function$
declare b public.betpan_sports_bets; e public.betpan_sports_events; v_balance bigint;
begin
 if p_uid is null or p_request_id is null or p_pick not in ('home','draw','away') or p_stake is null or p_stake<10 or p_stake>10000 then raise exception 'Apuesta inválida'; end if;
 if p_source is null or p_source not in ('cash','bank') then raise exception 'Cartera inválida'; end if;
 select * into b from public.betpan_sports_bets where request_id=p_request_id;
 if found then
  if b.user_id<>p_uid or b.event_id<>p_event or b.pick<>p_pick or b.stake<>p_stake or b.wallet_source<>p_source then raise exception 'Idempotencia incompatible'; end if;
  return b;
 end if;
 select * into e from public.betpan_sports_events where id=p_event for update;
 if not found or e.status<>'scheduled' or e.starts_at<=now()+interval '2 minutes' then raise exception 'Mercado cerrado'; end if;
 insert into public.users_economy(id,cash,bank) values(p_uid,0,0) on conflict(id) do nothing;
 -- odds=1 y possible_payout=stake: lo único garantizado al acertar es recuperar lo apostado.
 insert into public.betpan_sports_bets(request_id,user_id,event_id,pick,stake,odds,possible_payout,wallet_source)
 values(p_request_id,p_uid,p_event,p_pick,p_stake,1,p_stake,p_source) returning * into b;
 update public.users_economy
 set cash=case when p_source='cash' then coalesce(cash,0)-p_stake else cash end,
     bank=case when p_source='bank' then coalesce(bank,0)-p_stake else bank end,
     total_spent=coalesce(total_spent,0)+p_stake,updated_at=now()
 where id=p_uid and (case when p_source='cash' then coalesce(cash,0) else coalesce(bank,0) end)>=p_stake
 returning (case when p_source='cash' then coalesce(cash,0) else coalesce(bank,0) end) into v_balance;
 if not found then raise exception 'Saldo insuficiente'; end if;
 insert into public.betpan_ledger(user_id,operation_key,delta,balance_after,reason,wallet_source)
 values(p_uid,b.id::text||':stake',-p_stake,v_balance,'betpan:deportes:apuesta',p_source);
 return b;
end; $function$;

create or replace function public.betpan_finalize_event(p_event_id text)
 returns jsonb
 language plpgsql
 set search_path to 'public'
as $function$
declare
 e public.betpan_sports_events;
 b public.betpan_sports_bets;
 v_loss_pool bigint:=0;
 v_winner_stakes bigint:=0;
 v_remainder bigint:=0;
 v_floor_total bigint:=0;
 v_refund_all boolean;
 v_bonus bigint;
 v_amount bigint;
 v_balance bigint;
 v_count integer:=0;
 v_source text;
begin
 select * into e from public.betpan_sports_events where id=p_event_id for update;
 if not found or e.status not in ('finished','cancelled')
 then return jsonb_build_object('settled',0,'skipped',true); end if;
 if e.status='finished' and (e.winner is null or e.home_score is null or e.away_score is null)
 then raise exception 'Falta resultado final'; end if;

 if e.status='finished' then
   select coalesce(sum(stake) filter (where pick<>e.winner),0),
          coalesce(sum(stake) filter (where pick=e.winner),0)
   into v_loss_pool,v_winner_stakes
   from public.betpan_sports_bets where event_id=p_event_id and status='pending';
   if v_winner_stakes>0 then
     select coalesce(sum(floor(v_loss_pool::numeric * stake / v_winner_stakes)::bigint),0)
       into v_floor_total
       from public.betpan_sports_bets
       where event_id=p_event_id and status='pending' and pick=e.winner;
     v_remainder:=v_loss_pool-v_floor_total;
   end if;
 end if;
 -- Partido cancelado o nadie acertó: se devuelve cada apuesta.
 v_refund_all:=(e.status='cancelled' or v_winner_stakes=0);

 for b in select * from public.betpan_sports_bets
          where event_id=p_event_id and status='pending'
          order by id for update
 loop
   v_source:=coalesce(b.wallet_source,'cash');
   v_bonus:=0;
   if v_refund_all then
     v_amount:=b.stake;
   elsif b.pick=e.winner then
     v_bonus:=floor(v_loss_pool::numeric*b.stake/v_winner_stakes)::bigint
              +case when v_remainder>0 then 1 else 0 end;
     if v_remainder>0 then v_remainder:=v_remainder-1; end if;
     v_amount:=b.stake+v_bonus;
   else
     v_amount:=0;
   end if;

   update public.betpan_sports_bets
   set status=case when v_refund_all then 'refunded'
                   when b.pick=e.winner then 'won' else 'lost' end,
       payout=v_amount,
       base_payout=case when v_amount>0 then b.stake else 0 end,
       pool_bonus=v_bonus,resolved_at=now()
   where id=b.id;
   if v_amount>0 then
     update public.users_economy
     set cash=case when v_source='cash' then coalesce(cash,0)+v_amount else cash end,
         bank=case when v_source='bank' then coalesce(bank,0)+v_amount else bank end,
         total_earned=coalesce(total_earned,0)+case when v_refund_all then 0 else v_amount end,
         total_spent=coalesce(total_spent,0)-case when v_refund_all then b.stake else 0 end,
         updated_at=now()
     where id=b.user_id
     returning (case when v_source='cash' then coalesce(cash,0) else coalesce(bank,0) end)
     into v_balance;
     if not found then raise exception 'Cuenta económica inexistente'; end if;
     insert into public.betpan_ledger(user_id,operation_key,delta,balance_after,reason,wallet_source)
     values(b.user_id,b.id::text||':settlement',v_amount,v_balance,
        case when v_refund_all then 'betpan:deportes:reembolso'
             else 'betpan:deportes:premio_bote' end,v_source);
   end if;
   v_count:=v_count+1;
 end loop;
 return jsonb_build_object('settled',v_count,'event',p_event_id,'loser_pool',v_loss_pool,
   'winning_stakes',v_winner_stakes,'refunded',v_refund_all);
end; $function$;

-- Las funciones reemplazadas conservan sus permisos; se repiten por claridad.
revoke all on function public.betpan_instant_play(text,text,bigint,bigint,jsonb,uuid,text) from public, anon, authenticated;
revoke all on function public.betpan_room_begin(uuid,jsonb,integer) from public, anon, authenticated;
revoke all on function public.betpan_place_sport(text,text,text,bigint,uuid,text) from public, anon, authenticated;
revoke all on function public.betpan_finalize_event(text) from public, anon, authenticated;
grant execute on function public.betpan_instant_play(text,text,bigint,bigint,jsonb,uuid,text) to service_role;
grant execute on function public.betpan_room_begin(uuid,jsonb,integer) to service_role;
grant execute on function public.betpan_place_sport(text,text,text,bigint,uuid,text) to service_role;
grant execute on function public.betpan_finalize_event(text) to service_role;
