import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function fail(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: corsHeaders });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return fail("POST required", 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = req.headers.get("Authorization") || "";

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return fail("Supabase server configuration is incomplete. Set SUPABASE_SERVICE_ROLE_KEY as an Edge Function secret.", 503);
  }
  if (!authorization.startsWith("Bearer ")) return fail("Sign-in required.", 401);

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user: caller }, error: authError } = await callerClient.auth.getUser();
  if (authError || !caller) return fail("Invalid session.", 401);

  const { data: callerProfile, error: roleError } = await callerClient
    .from("profiles").select("role").eq("id", caller.id).single();
  if (roleError || !callerProfile || !["management", "admin"].includes(callerProfile.role)) {
    return fail("Only an owner or admin can invite team members.", 403);
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return fail("Invalid request body.", 400);
    body = parsed as Record<string, unknown>;
  } catch {
    return fail("Invalid JSON body.", 400);
  }

  const email = String(body.email || "").trim().toLowerCase();
  const displayName = String(body.displayName || "").trim().slice(0, 80);
  const role = String(body.role || "besucher").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return fail("Please enter a valid email address.", 400);
  if (!displayName) return fail("Display name is required.", 400);
  if (!["technik", "redaktion", "dj", "besucher"].includes(role)) return fail("Role must be Technik, Redaktion, DJ, or Besucher. Management/Admin cannot be assigned here.", 400);

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { full_name: displayName, display_name: displayName },
  });
  if (inviteError || !invited.user) {
    return fail(inviteError?.message || "Invitation could not be created.", 400);
  }

  const { error: profileUpdateError } = await admin
    .from("profiles")
    .upsert({ id: invited.user.id, email, display_name: displayName, role }, { onConflict: "id" });
  if (profileUpdateError) {
    // Do not silently leave a newly invited account with an unexpected permission level.
    await admin.auth.admin.deleteUser(invited.user.id);
    return fail("Invitation was rolled back because the team profile could not be created: " + profileUpdateError.message, 500);
  }

  return Response.json({ ok: true, email, displayName, role }, { status: 200, headers: corsHeaders });
});
