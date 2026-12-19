-- Broad "direction" (category) the Question Setter picks for each answer,
-- e.g. 'animal', 'food'. Written at reveal together with the secret answer.
alter table public.rounds add column if not exists answer_category text;
