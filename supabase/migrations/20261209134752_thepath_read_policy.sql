-- Preserve access while evaluating one SELECT policy per role.
alter policy thepath_public_read on public.thepath_columns to anon;
alter policy thepath_editor_read on public.thepath_columns
  using (status='published' or (select private.thepath_is_editor()));
