-- Applied to production on 2026-12-01.
-- Remove unnecessary structural/maintenance privileges from existing tables.
REVOKE MAINTAIN, TRUNCATE, TRIGGER, REFERENCES
ON ALL TABLES IN SCHEMA public
FROM anon, authenticated;
