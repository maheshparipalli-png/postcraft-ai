-- Applied to production on 2026-12-01.
-- Prevent broad maintenance and structural privileges from being inherited
-- by anon/authenticated on future public tables created by postgres.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE MAINTAIN, TRUNCATE, TRIGGER, REFERENCES ON TABLES
  FROM anon, authenticated;
