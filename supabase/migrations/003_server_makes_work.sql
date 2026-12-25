-- Work is made and changed only by the server (service role). Signed-in people can only read their own. Safe to run again.
drop policy if exists "fulfillments_insert_free_audit" on public.service_fulfillments;
revoke insert, update, delete on public.service_fulfillments from authenticated;
