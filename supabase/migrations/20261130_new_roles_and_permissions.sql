-- Add new UrbanBuild organizational roles to app_role enum (if enum exists)
DO $$
DECLARE
  new_roles text[] := ARRAY[
    'Developer',
    'Managing Director',
    'Executive Director',
    'Manager (Admin)',
    'Manager (IT)',
    'Executive Assistant',
    'HR & Administration'
  ];
  r text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'app_role') THEN
    FOREACH r IN ARRAY new_roles LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_enum e
        JOIN pg_type t ON e.enumtypid = t.oid
        WHERE t.typname = 'app_role' AND e.enumlabel = r
      ) THEN
        EXECUTE format('ALTER TYPE app_role ADD VALUE %L', r);
      END IF;
    END LOOP;
  END IF;
END $$;
