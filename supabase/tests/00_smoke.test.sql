-- supabase/tests/00_smoke.test.sql
begin;
select plan(1);
select has_extension('pgtap');
select * from finish();
rollback;
