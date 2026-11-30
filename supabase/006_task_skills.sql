-- Run after 005. Skills used on a task and a free-text "what I learned" note, filled in through Claude.
alter table tasks add column skills text[] not null default '{}';
alter table tasks add column learned text;
