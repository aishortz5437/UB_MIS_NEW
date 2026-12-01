-- Ensure users can update their own profile and leadership can update any profile
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'profiles' AND policyname = 'Users can update own profile'
  ) THEN
    CREATE POLICY "Users can update own profile"
      ON public.profiles
      FOR UPDATE
      TO authenticated
      USING (auth.uid() = id)
      WITH CHECK (auth.uid() = id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'profiles' AND policyname = 'Leadership can update any profile'
  ) THEN
    CREATE POLICY "Leadership can update any profile"
      ON public.profiles
      FOR UPDATE
      TO authenticated
      USING (public.is_leadership_user())
      WITH CHECK (public.is_leadership_user());
  END IF;
END $$;
