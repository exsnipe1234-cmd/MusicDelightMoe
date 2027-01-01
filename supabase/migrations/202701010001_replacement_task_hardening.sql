-- Harden the replacement queue:
-- 1. Close duplicate open tasks before adding uniqueness.
-- 2. Never re-mark an assigned lesson as unavailable.
-- 3. Stop recreating tasks when a request moves to replacement_assigned.
-- 4. Prevent assigning the same lesson twice or assigning a past task.
-- Safe to run more than once.

-- ── 1. Close duplicate open tasks ──
with ranked as (
  select id, row_number() over (partition by lesson_id order by created_at, id) as rn
  from public.replacement_tasks
  where status = 'needs_replacement' and lesson_id is not null
)
update public.replacement_tasks t
set status = 'cancelled', updated_at = now()
from ranked r
where t.id = r.id and r.rn > 1;

with ranked as (
  select id,
         row_number() over (
           partition by original_teacher, lesson_date, start_time, end_time, school, class_name
           order by created_at, id
         ) as rn
  from public.replacement_tasks
  where status = 'needs_replacement' and lesson_id is null
)
update public.replacement_tasks t
set status = 'cancelled', updated_at = now()
from ranked r
where t.id = r.id and r.rn > 1;

create unique index if not exists replacement_tasks_open_lesson_idx
  on public.replacement_tasks (lesson_id)
  where status = 'needs_replacement' and lesson_id is not null;

create unique index if not exists replacement_tasks_open_identity_idx
  on public.replacement_tasks (original_teacher, lesson_date, start_time, end_time, school, class_name)
  where status = 'needs_replacement' and lesson_id is null;

-- ── 2. Only mark lessons unavailable while an open task remains ──
create or replace function public.create_replacement_tasks_for_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  req public.teacher_unavailability_requests%rowtype;
  item jsonb;
  resolved_lesson_id uuid;
begin
  select * into req from public.teacher_unavailability_requests where id = p_request_id;
  if req.id is null or req.status not in ('approved', 'replacement_assigned') then return; end if;

  for item in select * from jsonb_array_elements(coalesce(req.affected_lessons, '[]'::jsonb))
  loop
    resolved_lesson_id := nullif(coalesce(item->>'id', ''), '')::uuid;
    insert into public.replacement_tasks (
      request_id, lesson_id, original_teacher, lesson_date, school, class_name, start_time, end_time
    ) values (
      req.id,
      resolved_lesson_id,
      req.teacher_name,
      coalesce(item->>'lesson_date', item->>'date')::date,
      coalesce(item->>'school', 'School unavailable'),
      coalesce(item->>'class_name', item->>'className', 'MOE programme'),
      coalesce(item->>'start_time', item->>'startTime')::time,
      coalesce(item->>'end_time', item->>'endTime')::time
    ) on conflict do nothing;

    if resolved_lesson_id is not null then
      update public.lessons l
      set unavailable = true
      where l.id = resolved_lesson_id
        and exists (
          select 1 from public.replacement_tasks t
          where t.lesson_id = l.id and t.status = 'needs_replacement'
        );
    end if;
  end loop;
end;
$$;

-- ── 3. Approval creates tasks once; rejection/cancellation closes them ──
create or replace function public.on_unavailability_request_approved()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved' then
    perform public.create_replacement_tasks_for_request(new.id);
  elsif new.status in ('rejected', 'cancelled') and old.status is distinct from new.status then
    update public.replacement_tasks
    set status = 'cancelled', updated_at = now()
    where request_id = new.id and status = 'needs_replacement';

    update public.lessons l
    set unavailable = false
    where l.id in (
      select lesson_id from public.replacement_tasks
      where request_id = new.id and lesson_id is not null
    )
      and not exists (
        select 1 from public.replacement_tasks t2
        where t2.lesson_id = l.id and t2.status = 'needs_replacement'
      );
  end if;
  return new;
end;
$$;

-- ── 4. Safe assignment: no past tasks, no duplicate open tasks ──
create or replace function public.assign_replacement_task(p_task_id uuid, p_teacher text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  task public.replacement_tasks%rowtype;
  remaining integer;
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and active = true
  ) then
    raise exception 'Administrator access required';
  end if;
  if p_teacher is null or btrim(p_teacher) = '' then
    raise exception 'A replacement teacher is required';
  end if;

  select * into task from public.replacement_tasks where id = p_task_id for update;
  if task.id is null then raise exception 'Replacement task not found'; end if;
  if task.status <> 'needs_replacement' then
    raise exception 'This replacement task is already closed';
  end if;
  if (task.lesson_date + task.end_time) < (now() at time zone 'Asia/Singapore') then
    raise exception 'This replacement task is in the past. Close it instead of assigning a teacher.';
  end if;

  update public.replacement_tasks set
    replacement_teacher = p_teacher,
    status = 'assigned',
    assigned_at = now(),
    assigned_by = auth.uid(),
    updated_at = now()
  where id = p_task_id;

  -- Any duplicate task for the same lesson/identity is now obsolete.
  if task.lesson_id is not null then
    update public.replacement_tasks
    set status = 'cancelled', updated_at = now()
    where id <> task.id and status = 'needs_replacement' and lesson_id = task.lesson_id;
  else
    update public.replacement_tasks
    set status = 'cancelled', updated_at = now()
    where id <> task.id
      and status = 'needs_replacement'
      and lesson_id is null
      and original_teacher = task.original_teacher
      and lesson_date = task.lesson_date
      and start_time = task.start_time
      and end_time = task.end_time
      and school = task.school
      and class_name = task.class_name;
  end if;

  if task.lesson_id is not null then
    update public.lessons set
      teacher_name = p_teacher,
      unavailable = false,
      source = 'replacement'
    where id = task.lesson_id;
  end if;

  select count(*) into remaining from public.replacement_tasks
  where request_id = task.request_id and status = 'needs_replacement';

  if remaining = 0 then
    update public.teacher_unavailability_requests set
      status = 'replacement_assigned',
      replacement_summary = 'All affected lessons have replacement teachers assigned.'
    where id = task.request_id;
  end if;
end;
$$;
