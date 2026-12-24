-- supabase/migrations/20261223140000_opay_switch.sql — The OPay switch, off by default (23 Dec 2026).
-- Whether this site offers OPay at checkout. The server reads it for every new checkout and every page that names the
-- ways to pay; off, or unreadable, means bank transfer only. An operator switches it with ops.cjs opay-switch
-- (docs/payments-operations.md, OPay at checkout), and every change is in private.entitlement_events.
-- It sits beside sales_open in private.payment_policy and is changed the same way (admin_set_sales_open,
-- 20261102190000). Unlike plans_on_sale(), students cannot read it: only the server and operators can.
-- Safe before the app that reads it: one column with a constant default and three new functions. Nothing that exists
-- is replaced, and no order, checkout, payment or email changes. OPay payments already made are still confirmed and
-- refunded as before, whatever the switch says.

alter table private.payment_policy add column opay_enabled boolean not null default false;

-- The server's read: true only when an operator has switched OPay on.
create function public.opay_enabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.opay_enabled from private.payment_policy p), false);
$$;

-- The operator's read: the switch, and when and by whom it was last changed (null while it never has been).
create function public.admin_opay_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('opay_enabled', p.opay_enabled, 'last_change',
      (select jsonb_build_object('at', e.occurred_at, 'by', e.actor) from private.entitlement_events e
        where e.event in ('payment.opay-on', 'payment.opay-off') order by e.id desc limit 1))
    from private.payment_policy p;
$$;

create function public.admin_set_opay(p_enabled boolean, p_actor text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_before boolean;
begin
  perform private.require_operator_note(p_actor, p_reason);
  if p_enabled is null then raise exception 'On or off required' using errcode = '22023'; end if;
  select p.opay_enabled into strict v_before from private.payment_policy p for update;
  if v_before = p_enabled then return jsonb_build_object('state', 'unchanged', 'opay_enabled', p_enabled); end if;
  -- The policy's single row, named: the API applies pg_safeupdate, which refuses an UPDATE without a WHERE clause.
  update private.payment_policy set opay_enabled = p_enabled, updated_at = now(),
      updated_by = left('operator:' || p_actor, 120)
    where singleton;
  perform private.log_entitlement_event(null, null, case when p_enabled then 'payment.opay-on' else 'payment.opay-off' end,
    left('operator:' || p_actor, 120), jsonb_build_object('reason', p_reason));
  return jsonb_build_object('state', 'changed', 'opay_enabled', p_enabled);
end;
$$;

revoke all on function public.opay_enabled(), public.admin_opay_status(), public.admin_set_opay(boolean, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.opay_enabled(), public.admin_opay_status(), public.admin_set_opay(boolean, text, text)
  to service_role;
