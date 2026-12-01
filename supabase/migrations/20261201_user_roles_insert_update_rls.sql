-- Fix infinite recursion in user_roles RLS by using a SECURITY DEFINER helper function
CREATE OR REPLACE FUNCTION public.is_leadership_user()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role::text IN (
        'Developer',
        'Managing Director',
        'Executive Director',
        'Director',
        'Assistant Director'
      )
  );
$$;

-- Drop recursive policies if they were created
DROP POLICY IF EXISTS "Leadership can insert user_roles" ON public.user_roles;
DROP POLICY IF EXISTS "Leadership can update user_roles" ON public.user_roles;
DROP POLICY IF EXISTS "Leadership can delete user_roles" ON public.user_roles;

-- Recreate user_roles policies using the SECURITY DEFINER function
CREATE POLICY "Leadership can insert user_roles"
  ON public.user_roles
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_leadership_user());

CREATE POLICY "Leadership can update user_roles"
  ON public.user_roles
  FOR UPDATE
  TO authenticated
  USING (public.is_leadership_user())
  WITH CHECK (public.is_leadership_user());

CREATE POLICY "Leadership can delete user_roles"
  ON public.user_roles
  FOR DELETE
  TO authenticated
  USING (public.is_leadership_user());

-- Also ensure user_permissions INSERT is allowed
DROP POLICY IF EXISTS "Leadership can insert user_permissions" ON public.user_permissions;
CREATE POLICY "Leadership can insert user_permissions"
  ON public.user_permissions
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_leadership_user());
