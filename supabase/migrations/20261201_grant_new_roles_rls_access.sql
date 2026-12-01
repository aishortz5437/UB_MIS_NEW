-- Grant full leadership/developer visibility across all existing RLS policies
-- 1. Update is_director() to include Developer, Managing Director, Executive Director, Director, Assistant Director
CREATE OR REPLACE FUNCTION public.is_director()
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

-- 2. Update has_role(app_role) so Developer / Managing Director / Executive Director
--    automatically satisfy Director-level checks in all existing policies
CREATE OR REPLACE FUNCTION public.has_role(required_role app_role)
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
      AND (
        role = required_role
        OR (
          required_role = 'Director'::app_role
          AND role::text IN ('Developer', 'Managing Director', 'Executive Director')
        )
        OR (
          required_role = 'Admin'::app_role
          AND role::text IN ('Manager (Admin)', 'Manager (IT)', 'Executive Assistant', 'HR & Administration')
        )
      )
  );
$$;

-- 3. Update has_role(uuid, text) overload as well
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND (
        role::text = _role
        OR (
          _role = 'Director'
          AND role::text IN ('Developer', 'Managing Director', 'Executive Director')
        )
        OR (
          _role = 'Admin'
          AND role::text IN ('Manager (Admin)', 'Manager (IT)', 'Executive Assistant', 'HR & Administration')
        )
      )
  );
$$;

-- 4. Ensure Leadership / Developer can also manage user_permissions & works directly
DROP POLICY IF EXISTS "Leadership can manage user_permissions" ON public.user_permissions;
CREATE POLICY "Leadership can manage user_permissions"
  ON public.user_permissions
  FOR ALL
  TO authenticated
  USING (public.is_leadership_user())
  WITH CHECK (public.is_leadership_user());

DROP POLICY IF EXISTS "Leadership can access all works" ON public.works;
CREATE POLICY "Leadership can access all works"
  ON public.works
  FOR ALL
  TO authenticated
  USING (public.is_leadership_user())
  WITH CHECK (public.is_leadership_user());
