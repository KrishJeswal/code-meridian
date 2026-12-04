-- Organizations created before the Clerk webhook existed, plus one nobody
-- signs in to, so a row of its ever appearing is visibly a policy failure.
-- Projects and analyses come from real runs since phase 7. Idempotent.

insert into public.organizations (id) values
  ('org_3LLVEqYodYDAqZAiJuD4LDQtW8Y'),
  ('org_3LWqhfY3XEhUl0zSnUJVJaCraDz'),
  ('org_seed_nobody')
on conflict (id) do nothing;
