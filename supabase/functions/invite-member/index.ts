import { withSupabase } from 'npm:@supabase/server@1'
import { corsHeaders } from '../_shared/cors.ts'
import { requirePropertyRole } from '../_shared/propertyAuth.ts'
import { ALL_ROLES, MANAGER_ROLES, isRoleAllowed } from '../_shared/roles.ts'

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { property_id, email, role } = await req.json()
    
    const supabase = ctx.supabaseAdmin;

    if (!property_id || !email || !isRoleAllowed(role, ALL_ROLES)) {
      return new Response(JSON.stringify({ error: 'property_id, email and a valid role are required' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400,
      })
    }
    const userId = ctx.userClaims?.id;
    if (!userId) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    const forbidden = await requirePropertyRole(ctx.supabaseAdmin, userId, property_id, MANAGER_ROLES);
    if (forbidden) return forbidden;

    const token = crypto.randomUUID()
    const { data, error } = await supabase
      .from('invites')
      .insert({
        property_id,
        email,
        role,
        token,
        invited_by: userId,
        status: 'pending',
      })
      .select()
      .single()

    if (error) throw error

    return new Response(JSON.stringify({ success: true, invite: data }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    })
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
}),
}
