-- Allow Managing Director, Directors, and Developer to delete users from profiles, user_roles, and user_permissions
DO $$
BEGIN
  -- profiles DELETE policy
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'profiles' AND policyname = 'Leadership can delete profiles'
  ) THEN
    CREATE POLICY "Leadership can delete profiles"
      ON public.profiles
      FOR DELETE
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid()
            AND ur.role::text IN ('Developer', 'Managing Director', 'Executive Director', 'Director', 'Assistant Director')
        )
      );
  END IF;

  -- user_roles DELETE policy
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'user_roles' AND policyname = 'Leadership can delete user_roles'
  ) THEN
    CREATE POLICY "Leadership can delete user_roles"
      ON public.user_roles
      FOR DELETE
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid()
            AND ur.role::text IN ('Developer', 'Managing Director', 'Executive Director', 'Director', 'Assistant Director')
        )
      );
  END IF;

  -- user_permissions DELETE policy
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'user_permissions' AND policyname = 'Leadership can delete user_permissions'
  ) THEN
    CREATE POLICY "Leadership can delete user_permissions"
      ON public.user_permissions
      FOR DELETE
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid()
            AND ur.role::text IN ('Developer', 'Managing Director', 'Executive Director', 'Director', 'Assistant Director')
        )
      );
  END IF;
END $$;
