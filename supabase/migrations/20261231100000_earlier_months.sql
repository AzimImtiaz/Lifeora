-- Tuition: the first days of the earlier months of classes, for a history that was kept somewhere else before.
-- Its months do not always have an entry for each class, so where one ends cannot be counted. It only adds.
alter table public.students add column earlier_months date[] not null default '{}' check (cardinality(earlier_months) <= 500);
