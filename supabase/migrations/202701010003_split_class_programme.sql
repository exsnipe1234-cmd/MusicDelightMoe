-- Separate class names from programme names.
-- Existing known programme values are moved out of class_name.

alter table public.lessons
  add column if not exists programme text;

update public.lessons
set programme = btrim(class_name),
    class_name = ''
where lower(btrim(class_name)) in (
  'garageband',
  'cca',
  'keyboard',
  'ukulele',
  'soundscape'
)
and (programme is null or btrim(programme) = '');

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
