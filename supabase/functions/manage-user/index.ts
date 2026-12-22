import { createSupabaseContext } from "npm:@supabase/server";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });

  const { data: ctx, error: authError } = await createSupabaseContext(req, { auth: "user" });
  if (authError || !ctx) {
    return Response.json({ error: authError?.message ?? "Authentication failed", code: authError?.code ?? "AUTH_FAILED" }, { status: authError?.status ?? 401, headers: corsHeaders });
  }

  try {
    // Resolve the authenticated user through the request-scoped Supabase client.
    // Do not rely on ctx.userClaims: it may be absent even when the request JWT is valid.
    const { data: { user: authenticatedUser }, error: userError } = await ctx.supabase.auth.getUser();
    const callerId = authenticatedUser?.id;
    if (userError || !callerId) {
      return Response.json({ error: "Unauthorized: please sign in again.", code: userError?.code ?? "AUTH_REQUIRED" }, { status: 401, headers: corsHeaders });
    }

    const { data: caller, error: callerError } = await ctx.supabase
      .from("profiles").select("role,is_active").eq("user_id", callerId).single();

    if (callerError || !caller || caller.role !== "admin" || !caller.is_active) {
      return Response.json({ error: "Only an active Admin can create accounts." }, { status: 403, headers: corsHeaders });
    }

    const body = await req.json();
    if (body.action === "set_active") {
      const targetId = String(body.userId ?? "").trim();
      const isActive = body.isActive;
      if (!targetId || typeof isActive !== "boolean") return Response.json({ error: "A valid user and active status are required." }, { status: 400, headers: corsHeaders });
      const { data: target, error: targetError } = await ctx.supabaseAdmin.from("profiles").select("user_id,role").eq("user_id", targetId).maybeSingle();
      if (targetError || !target || target.role === "admin" || target.user_id === callerId) return Response.json({ error: "This account cannot be changed." }, { status: 400, headers: corsHeaders });
      const { error: updateError } = await ctx.supabaseAdmin.from("profiles").update({ is_active: isActive }).eq("user_id", targetId);
      if (updateError) return Response.json({ error: updateError.message }, { status: 500, headers: corsHeaders });
      return Response.json({ ok: true, isActive }, { status: 200, headers: corsHeaders });
    }

    if (body.action === "transfer_site") {
      const targetId = String(body.userId ?? "").trim();
      const siteId = String(body.siteId ?? "").trim();
      if (!targetId || !siteId) return Response.json({ error: "A supervisor and destination site are required." }, { status: 400, headers: corsHeaders });
      if (targetId === callerId) return Response.json({ error: "You cannot transfer your own Admin account." }, { status: 400, headers: corsHeaders });

      const { data: target, error: targetError } = await ctx.supabaseAdmin
        .from("profiles").select("user_id,role,site_id").eq("user_id", targetId).maybeSingle();
      if (targetError) return Response.json({ error: "Could not load supervisor profile: " + targetError.message }, { status: 500, headers: corsHeaders });
      if (!target || target.role !== "supervisor") return Response.json({ error: "Selected account is not an existing Supervisor." }, { status: 400, headers: corsHeaders });

      const { data: site, error: siteError } = await ctx.supabaseAdmin
        .from("sites").select("id").eq("id", siteId).eq("is_active", true).maybeSingle();
      if (siteError) return Response.json({ error: "Could not validate destination site: " + siteError.message }, { status: 500, headers: corsHeaders });
      if (!site) return Response.json({ error: "Selected site is invalid or inactive." }, { status: 400, headers: corsHeaders });

      const { data: authResult, error: authLookupError } = await ctx.supabaseAdmin.auth.admin.getUserById(targetId);
      if (authLookupError || !authResult?.user) return Response.json({ error: "Could not load Supervisor login security details: " + (authLookupError?.message ?? "User not found." ) }, { status: 500, headers: corsHeaders });

      const previousSiteId = target.site_id ?? null;
      const nextAppMetadata = { ...(authResult.user.app_metadata ?? {}), role: "supervisor", site_id: siteId };
      const { error: profileUpdateError } = await ctx.supabaseAdmin
        .from("profiles").update({ site_id: siteId }).eq("user_id", targetId);
      if (profileUpdateError) return Response.json({ error: "Could not update Supervisor profile site: " + profileUpdateError.message }, { status: 500, headers: corsHeaders });

      const { error: authUpdateError } = await ctx.supabaseAdmin.auth.admin.updateUserById(targetId, { app_metadata: nextAppMetadata });
      if (authUpdateError) {
        const { error: rollbackError } = await ctx.supabaseAdmin.from("profiles").update({ site_id: previousSiteId }).eq("user_id", targetId);
        const rollbackMessage = rollbackError ? " Profile rollback also failed: " + rollbackError.message : " Profile site was rolled back.";
        return Response.json({ error: "Could not update Supervisor security site access: " + authUpdateError.message + rollbackMessage }, { status: 500, headers: corsHeaders });
      }

      return Response.json({ ok: true, userId: targetId, previousSiteId, siteId, historyPreserved: true }, { status: 200, headers: corsHeaders });
    }

    if (body.action === "delete") {
      const targetId = String(body.userId ?? "").trim();
      if (!targetId || targetId === callerId) return Response.json({ error: "You cannot delete your own account." }, { status: 400, headers: corsHeaders });
      const { data: target, error: targetError } = await ctx.supabaseAdmin.from("profiles").select("user_id,role,username").eq("user_id", targetId).maybeSingle();
      if (targetError || !target || target.role === "admin") return Response.json({ error: "This account cannot be deleted." }, { status: 400, headers: corsHeaders });
      const { error: unlinkError } = await ctx.supabaseAdmin.from("employee_directory").update({ linked_user_id: null }).eq("linked_user_id", targetId);
      if (unlinkError) return Response.json({ error: "Could not safely unlink the employee-directory record: " + unlinkError.message }, { status: 500, headers: corsHeaders });
      const { error: deleteError } = await ctx.supabaseAdmin.auth.admin.deleteUser(targetId);
      if (deleteError) return Response.json({ error: deleteError.message }, { status: 400, headers: corsHeaders });
      return Response.json({ ok: true, deletedUserId: targetId }, { status: 200, headers: corsHeaders });
    }

    if (body.action === "reset_password") {
      const targetId = String(body.userId ?? "").trim();
      const password = String(body.password ?? "");
      if (!targetId || password.length < 12) return Response.json({ error: "A valid user and a password of at least 12 characters are required." }, { status: 400, headers: corsHeaders });
      const { data: target, error: targetError } = await ctx.supabaseAdmin.from("profiles").select("user_id,role").eq("user_id", targetId).maybeSingle();
      if (targetError || !target || target.role === "admin" || target.user_id === callerId) return Response.json({ error: "This account cannot be reset." }, { status: 400, headers: corsHeaders });
      const { error: resetError } = await ctx.supabaseAdmin.auth.admin.updateUserById(targetId, { password });
      if (resetError) return Response.json({ error: resetError.message }, { status: 400, headers: corsHeaders });
      return Response.json({ ok: true }, { status: 200, headers: corsHeaders });
    }

    const userId = String(body.userId ?? "").trim().toLowerCase();
    const fullName = String(body.fullName ?? "").trim();
    const password = String(body.password ?? "");
    const role = String(body.role ?? "");
    const siteId = body.siteId ? String(body.siteId) : null;

    if (!/^[a-z0-9._-]{3,32}$/.test(userId)) return Response.json({ error: "User ID must be 3–32 characters (letters, numbers, dot, underscore, hyphen)." }, { status: 400, headers: corsHeaders });
    if (fullName.length < 2 || fullName.length > 100) return Response.json({ error: "Enter a valid full name." }, { status: 400, headers: corsHeaders });
    if (password.length < 12) return Response.json({ error: "Password must contain at least 12 characters." }, { status: 400, headers: corsHeaders });
    const builtInRoles = ["supervisor", "manager", "project_manager"];
    const validRole = builtInRoles.includes(role) || /^[a-z][a-z0-9_]{2,31}$/.test(role);
    if (!validRole || role === "admin") return Response.json({ error: "Choose a standard role or enter a valid custom role name." }, { status: 400, headers: corsHeaders });
    if (role === "supervisor" && !siteId) return Response.json({ error: "Select a site for the Supervisor." }, { status: 400, headers: corsHeaders });

    if (siteId) {
      const { data: site, error: siteError } = await ctx.supabase.from("sites").select("id").eq("id", siteId).eq("is_active", true).maybeSingle();
      if (siteError || !site) return Response.json({ error: "Selected site is invalid or inactive." }, { status: 400, headers: corsHeaders });
    }

    const email = userId + "@ptc-garage.local";
    const { data: created, error: createError } = await ctx.supabaseAdmin.auth.admin.createUser({
      email, password, email_confirm: true, app_metadata: { role, site_id: siteId }, user_metadata: {},
    });
    if (createError || !created.user) return Response.json({ error: createError?.message ?? "Unable to create account." }, { status: 400, headers: corsHeaders });

    const { error: profileError } = await ctx.supabaseAdmin.from("profiles").insert({
      user_id: created.user.id, username: userId, full_name: fullName, role, site_id: siteId, is_active: true,
    });
    if (profileError) {
      await ctx.supabaseAdmin.auth.admin.deleteUser(created.user.id);
      return Response.json({ error: "Account setup failed. No user was kept. " + profileError.message }, { status: 500, headers: corsHeaders });
    }
    return Response.json({ ok: true, user: { userId, fullName, role, siteId } }, { status: 201, headers: corsHeaders });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unexpected server error." }, { status: 500, headers: corsHeaders });
  }
});