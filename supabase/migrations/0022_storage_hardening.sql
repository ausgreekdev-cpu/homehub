-- 0022: Storage hardening.
-- 1. Create the buckets the app already references (inventory scans/receipts/
--    documents) but no migration ever created — previously only
--    scripts/setup-production.sh created them, so a plain `db push` deploy
--    left uploads failing with "bucket not found".
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('inventory', 'inventory', false, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic']),
  ('receipts', 'receipts', false, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf']),
  ('documents', 'documents', false, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
ON CONFLICT (id) DO NOTHING;

-- 2. push_tokens: drop the USING (true) SELECT policy. It applied to PUBLIC
--    (no TO clause), letting anyone holding the anon key enumerate every
--    user's Expo push token. Server-side readers use the service role,
--    which bypasses RLS, so nothing legitimate depended on this policy.
DROP POLICY IF EXISTS "service role can read all push tokens" ON public.push_tokens;

-- 3. condition-reports: drop the loose 0020 policies that only required
--    `authenticated`. PostgreSQL ORs permissive policies, so these silently
--    nullified the property-membership policies from 0012 (which remain in
--    force and are authoritative: first path segment = property_id).
DROP POLICY IF EXISTS "Members can upload condition reports" ON storage.objects;
DROP POLICY IF EXISTS "Members can view condition reports" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete own condition reports" ON storage.objects;

-- Transitional read access for photos uploaded before the web app was
-- fixed to property-prefixed paths (legacy layout:
-- condition/<condition_report_id>/<item_id>/<file>). Members of the
-- report's property can still read those objects.
CREATE POLICY "condition legacy path members read" ON storage.objects FOR SELECT USING (
  bucket_id = 'condition-reports'
  AND EXISTS (
    SELECT 1
    FROM public.condition_reports cr
    JOIN public.property_memberships pm ON pm.property_id = cr.property_id
    WHERE cr.id::text = (storage.foldername(name))[2]
      AND pm.user_id = auth.uid()
  )
);

-- 4. maintenance-photos: the bucket stays public because the mobile app
--    stores getPublicUrl() links (switching to signed URLs is a follow-up
--    app change). Tighten what RLS still governs: drop the anyone-can-read
--    policy (anon LIST/enumeration of the bucket) and scope SELECT/INSERT
--    to the owner's folder (mobile uploads to <user_id>/<file>, matching
--    the existing own-folder DELETE policy from 0020).
DROP POLICY IF EXISTS "Anyone can view maintenance photos" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload maintenance photos" ON storage.objects;

CREATE POLICY "Users can view own maintenance photos" ON storage.objects FOR SELECT USING (
  bucket_id = 'maintenance-photos'
  AND auth.uid()::text = (storage.foldername(name))[1]
);
CREATE POLICY "Users can upload own maintenance photos" ON storage.objects FOR INSERT WITH CHECK (
  bucket_id = 'maintenance-photos'
  AND auth.uid()::text = (storage.foldername(name))[1]
);
