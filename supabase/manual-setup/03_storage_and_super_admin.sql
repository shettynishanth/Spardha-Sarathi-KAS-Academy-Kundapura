-- =============================================================================
-- FILE 3 OF 3 — PRIVATE STORAGE BUCKET + REAL SUPER ADMIN BOOTSTRAP TEMPLATE
-- Run AFTER 01_schema.sql and 02_seed_initial_data.sql.
-- =============================================================================

-- 1. Ensure the private Supabase Storage bucket exists for KYC/profile docs
INSERT INTO storage.buckets ("id", "name", "public")
VALUES ('private-institute-docs', 'private-institute-docs', false)
ON CONFLICT ("id") DO NOTHING;

-- =============================================================================
-- 2. LINK YOUR FIRST REAL SUPER ADMIN USER
-- Steps:
--   a) Open Supabase Dashboard -> Authentication -> Users -> Add User.
--   b) Create the admin user with email + password (Auto Confirm enabled).
--   c) Copy the User UID (UUID) from Authentication -> Users.
--   d) Replace the 3 placeholder values below, uncomment the DO block, and run it.
-- =============================================================================

/*
DO $$
DECLARE
  v_auth_uid   UUID := 'REPLACE_WITH_REAL_SUPABASE_AUTH_USER_UUID'::UUID;
  v_email      TEXT := 'admin@yourdomain.example';
  v_full_name  TEXT := 'System Super Admin';
  v_inst_id    UUID;
  v_hq_branch  UUID;
  
  v_role_id    UUID;
  v_user_id    UUID;
BEGIN
  SELECT "id" INTO v_inst_id FROM "institutes" WHERE "code" = 'TAKSHASHILA';
  SELECT "id" INTO v_hq_branch FROM "branches" WHERE "institute_id" = v_inst_id AND "is_headquarters" = true LIMIT 1;
  SELECT "id" INTO v_role_id FROM "roles" WHERE "code" = 'SUPER_ADMIN';

  IF v_inst_id IS NULL OR v_role_id IS NULL THEN
    RAISE EXCEPTION 'Run 02_seed_initial_data.sql before bootstrapping SUPER_ADMIN.';
  END IF;

  INSERT INTO "users" ("auth_user_id", "institute_id", "default_branch_id", "email", "full_name", "status", "updated_at")
  VALUES (v_auth_uid, v_inst_id, v_hq_branch, LOWER(TRIM(v_email)), TRIM(v_full_name), 'ACTIVE'::"UserStatus", CURRENT_TIMESTAMP)
  ON CONFLICT ("auth_user_id") DO UPDATE SET
    "email" = EXCLUDED."email",
    "full_name" = EXCLUDED."full_name",
    "status" = 'ACTIVE'::"UserStatus",
    "default_branch_id" = COALESCE(EXCLUDED."default_branch_id", "users"."default_branch_id"),
    "updated_at" = CURRENT_TIMESTAMP
  RETURNING "id" INTO v_user_id;

  IF NOT EXISTS (
    SELECT 1
    FROM "user_role_assignments"
    WHERE "user_id" = v_user_id
      AND "role_id" = v_role_id
      AND "institute_id" = v_inst_id
      AND "branch_id" IS NULL
  ) THEN
    INSERT INTO "user_role_assignments" ("user_id", "role_id", "institute_id", "branch_id", "is_active")
    VALUES (v_user_id, v_role_id, v_inst_id, NULL, true);
  END IF;
END $$;
*/
