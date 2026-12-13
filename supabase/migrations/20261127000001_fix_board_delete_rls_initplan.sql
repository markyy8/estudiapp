alter policy "board_delete_own_or_owner"
  on public.board
  using (
    (select auth.uid()) = user_id
    or ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'owner'
  );
