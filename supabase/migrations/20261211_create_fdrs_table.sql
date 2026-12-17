-- Create fdrs table for Fixed Deposit Receipt record keeping
CREATE TABLE IF NOT EXISTS public.fdrs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity TEXT NOT NULL DEFAULT 'UB',
  fdr_date DATE,
  account_id TEXT NOT NULL,
  ref_id TEXT,
  amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  current_value NUMERIC(14, 2),
  status TEXT NOT NULL DEFAULT 'PLEDGED',
  currently_pledged_to TEXT,
  previously_pledged_to TEXT,
  usage_status TEXT NOT NULL DEFAULT 'UNUSED',
  branch TEXT,
  tender_no TEXT,
  remarks TEXT,
  close_date DATE,
  interest_earned NUMERIC(14, 2),
  dissolved_amount NUMERIC(14, 2),
  attachment_url TEXT,
  attachment_name TEXT,
  attachment_size_kb INTEGER,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fdrs_entity ON public.fdrs(entity);
CREATE INDEX IF NOT EXISTS idx_fdrs_status ON public.fdrs(status);
CREATE INDEX IF NOT EXISTS idx_fdrs_account_id ON public.fdrs(account_id);

ALTER TABLE public.fdrs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'fdrs' AND policyname = 'Authenticated users can view fdrs'
  ) THEN
    CREATE POLICY "Authenticated users can view fdrs"
      ON public.fdrs FOR SELECT
      TO authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'fdrs' AND policyname = 'Authenticated users can insert fdrs'
  ) THEN
    CREATE POLICY "Authenticated users can insert fdrs"
      ON public.fdrs FOR INSERT
      TO authenticated
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'fdrs' AND policyname = 'Authenticated users can update fdrs'
  ) THEN
    CREATE POLICY "Authenticated users can update fdrs"
      ON public.fdrs FOR UPDATE
      TO authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'fdrs' AND policyname = 'Authenticated users can delete fdrs'
  ) THEN
    CREATE POLICY "Authenticated users can delete fdrs"
      ON public.fdrs FOR DELETE
      TO authenticated
      USING (true);
  END IF;
END $$;

-- Create storage bucket for original FDR scans
INSERT INTO storage.buckets (id, name, public)
VALUES ('fdr-documents', 'fdr-documents', true)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'FDR documents are publicly accessible'
  ) THEN
    CREATE POLICY "FDR documents are publicly accessible"
      ON storage.objects FOR SELECT
      USING (bucket_id = 'fdr-documents');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Authenticated users can upload FDR documents'
  ) THEN
    CREATE POLICY "Authenticated users can upload FDR documents"
      ON storage.objects FOR INSERT
      TO authenticated
      WITH CHECK (bucket_id = 'fdr-documents');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Authenticated users can update FDR documents'
  ) THEN
    CREATE POLICY "Authenticated users can update FDR documents"
      ON storage.objects FOR UPDATE
      TO authenticated
      USING (bucket_id = 'fdr-documents');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Authenticated users can delete FDR documents'
  ) THEN
    CREATE POLICY "Authenticated users can delete FDR documents"
      ON storage.objects FOR DELETE
      TO authenticated
      USING (bucket_id = 'fdr-documents');
  END IF;
END $$;
