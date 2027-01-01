-- Separate class names from programme names.
-- This also handles future imports and replacement tasks.

alter table public.lessons
  add column if not exists programme text;

alter table public.replacement_tasks
  add column if not exists programme text;

-- Future writes: move a known programme out of class_name automatically.
create or replace function public.split_known_programme()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  known text[] := array['Garageband', 'CCA', 'Keyboard', 'Ukulele', 'Soundscape'];
  item text;
begin
  if new.programme is not null and btrim(new.programme) <> '' then
    return new;
  end if;

  foreach item in array known loop
    if lower(btrim(new.class_name)) = lower(item) then
      new.programme := item;
      new.class_name := '';
      return new;
    end if;

    if lower(btrim(new.class_name)) like lower(item) || ' - %' then
      new.programme := item;
      new.class_name := btrim(substr(btrim(new.class_name), length(item) + 4));
      return new;
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists split_known_programme on public.lessons;
create trigger split_known_programme
before insert or update of class_name, programme
on public.lessons
for each row execute function public.split_known_programme();

-- Backfill existing rows.
do $$
declare
  known text[] := array['Garageband', 'CCA', 'Keyboard', 'Ukulele', 'Soundscape'];
  item text;
begin
  foreach item in array known loop
    update public.lessons
    set programme = item,
        class_name = ''
    where lower(btrim(class_name)) = lower(item)
      and (programme is null or btrim(programme) = '');

    update public.lessons
    set programme = item,
        class_name = btrim(substr(btrim(class_name), length(item) + 4))
    where lower(btrim(class_name)) like lower(item) || ' - %'
      and (programme is null or btrim(programme) = '');
  end loop;
end $$;

-- Replacement tasks inherit the programme from their lesson.
update public.replacement_tasks t
set programme = l.programme
from public.lessons l
where t.lesson_id = l.id
  and (t.programme is null or btrim(t.programme) = '');

create or replace function public.set_replacement_task_programme()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (new.programme is null or btrim(new.programme) = '') and new.lesson_id is not null then
    select programme into new.programme from public.lessons where id = new.lesson_id;
  end if;
  return new;
end;
$$;

drop trigger if exists set_replacement_task_programme on public.replacement_tasks;
create trigger set_replacement_task_programme
before insert or update of lesson_id
on public.replacement_tasks
for each row execute function public.set_replacement_task_programme();

-- The programme is part of the lesson identity.
drop index if exists public.lessons_unique_entry;

create unique index if not exists lessons_unique_entry
on public.lessons (
  lesson_date,
  school,
  class_name,
  coalesce(programme, ''),
  start_time,
  end_time,
  coalesce(teacher_name, '')
);
