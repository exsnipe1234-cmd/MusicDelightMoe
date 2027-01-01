-- Close open replacement tasks whose lesson has already ended.
-- Run this once in the Supabase SQL Editor after applying the hardening migration.
-- Assigning a past task is blocked by the migration; this clears the existing queue.

do $$
declare
  stale_lesson_ids uuid[];
begin
  with stale as (
    select id, lesson_id
    from public.replacement_tasks
    where status = 'needs_replacement'
      and (lesson_date + end_time) < (now() at time zone 'Asia/Singapore')
  ),
  cancelled as (
    update public.replacement_tasks t
    set status = 'cancelled', updated_at = now()
    from stale s
    where t.id = s.id
    returning t.lesson_id
  )
  select array_agg(lesson_id) into stale_lesson_ids
  from cancelled
  where lesson_id is not null;

  update public.lessons l
  set unavailable = false
  where l.id = any(coalesce(stale_lesson_ids, '{}'::uuid[]))
    and not exists (
      select 1 from public.replacement_tasks t2
      where t2.lesson_id = l.id and t2.status = 'needs_replacement'
    );

  raise notice 'Closed % past replacement task(s).', coalesce(array_length(stale_lesson_ids, 1), 0);
end $$;
