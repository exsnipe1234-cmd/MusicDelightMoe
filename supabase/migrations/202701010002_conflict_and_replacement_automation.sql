-- 1. Enforce one teacher per time slot.
-- 2. Keep open replacement tasks in sync when a lesson is moved.
-- 3. Close past replacement tasks on a schedule (when pg_cron is available).
-- 4. Block replacement assignments that would create a clash.
-- Run after 202701010001_replacement_task_hardening.sql.

-- ── 1. Teacher overlap guard ──
create or replace function public.prevent_teacher_overlap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  clash public.lessons%rowtype;
begin
  if coalesce(new.cancelled, false) or new.teacher_name is null or btrim(new.teacher_name) = '' then
    return new;
  end if;

  select * into clash
  from public.lessons l
  where l.id <> new.id
    and l.teacher_name = new.teacher_name
    and l.lesson_date = new.lesson_date
    and not l.cancelled
    and l.start_time < new.end_time
    and l.end_time > new.start_time
  limit 1;

  if clash.id is not null then
    raise exception
      'Teacher conflict: % is already booked at % (%) on % from % to %.',
      new.teacher_name, clash.school, clash.class_name, clash.lesson_date,
      clash.start_time, clash.end_time;
  end if;
  return new;
end;
$$;

drop trigger if exists prevent_teacher_overlap on public.lessons;
create trigger prevent_teacher_overlap
before insert or update of teacher_name, lesson_date, start_time, end_time, cancelled
on public.lessons
for each row execute function public.prevent_teacher_overlap();

-- ── 2. Move open replacement tasks with their lesson ──
create or replace function public.sync_replacement_task_from_lesson()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.lesson_date is distinct from old.lesson_date
     or new.start_time is distinct from old.start_time
     or new.end_time is distinct from old.end_time
     or new.school is distinct from old.school
     or new.class_name is distinct from old.class_name then
    update public.replacement_tasks
    set lesson_date = new.lesson_date,
        start_time = new.start_time,
        end_time = new.end_time,
        school = new.school,
        class_name = new.class_name,
        updated_at = now()
    where lesson_id = new.id and status = 'needs_replacement';
  end if;
  return new;
end;
$$;

drop trigger if exists sync_replacement_task_from_lesson on public.lessons;
create trigger sync_replacement_task_from_lesson
after update of lesson_date, start_time, end_time, school, class_name
on public.lessons
for each row execute function public.sync_replacement_task_from_lesson();

create or replace function public.cancel_replacement_tasks_for_deleted_lesson()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.replacement_tasks
  set status = 'cancelled', updated_at = now()
  where lesson_id = old.id and status = 'needs_replacement';
  return old;
end;
$$;

drop trigger if exists cancel_replacement_tasks_for_deleted_lesson on public.lessons;
create trigger cancel_replacement_tasks_for_deleted_lesson
before delete on public.lessons
for each row execute function public.cancel_replacement_tasks_for_deleted_lesson();

-- ── 3. Close past replacement tasks ──
create or replace function public.close_past_replacement_tasks()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  closed integer := 0;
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
  select count(*), array_agg(lesson_id) filter (where lesson_id is not null)
  into closed, stale_lesson_ids
  from cancelled;

  update public.lessons l
  set unavailable = false
  where l.id = any(coalesce(stale_lesson_ids, '{}'::uuid[]))
    and not exists (
      select 1 from public.replacement_tasks t2
      where t2.lesson_id = l.id and t2.status = 'needs_replacement'
    );

  return closed;
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if not exists (select 1 from cron.job where jobname = 'close-past-replacement-tasks') then
      perform cron.schedule(
        'close-past-replacement-tasks',
        '15 2 * * *',
        'select public.close_past_replacement_tasks()'
      );
    end if;
  end if;
end;
$$;

-- ── 4. Safe replacement assignment with a server-side clash check ──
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
  if not exists (select 1 from public.teachers where name = p_teacher) then
    raise exception 'Unknown teacher: %', p_teacher;
  end if;

  select * into task from public.replacement_tasks where id = p_task_id for update;
  if task.id is null then raise exception 'Replacement task not found'; end if;
  if task.status <> 'needs_replacement' then
    raise exception 'This replacement task is already closed';
  end if;
  if (task.lesson_date + task.end_time) < (now() at time zone 'Asia/Singapore') then
    raise exception 'This replacement task is in the past. Close it instead of assigning a teacher.';
  end if;

  if exists (
    select 1 from public.lessons l
    where (task.lesson_id is null or l.id <> task.lesson_id)
      and l.teacher_name = p_teacher
      and l.lesson_date = task.lesson_date
      and not l.cancelled
      and l.start_time < task.end_time
      and l.end_time > task.start_time
  ) then
    raise exception 'Teacher conflict: % is already teaching at that time.', p_teacher;
  end if;

  update public.replacement_tasks set
    replacement_teacher = p_teacher,
    status = 'assigned',
    assigned_at = now(),
    assigned_by = auth.uid(),
    updated_at = now()
  where id = p_task_id;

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
