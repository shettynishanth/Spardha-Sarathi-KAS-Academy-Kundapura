import "server-only";
import { createClient } from "@supabase/supabase-js";
import { DomainError, hasPlaceholderValue } from "@/lib/db/status";

export function createSupabaseAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (
    !supabaseUrl ||
    !serviceRoleKey ||
    hasPlaceholderValue(supabaseUrl) ||
    hasPlaceholderValue(serviceRoleKey)
  ) {
    throw new DomainError(
      "Supabase service-role credentials are not configured in this environment. Privileged Auth and private Storage operations are unavailable."
    );
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
