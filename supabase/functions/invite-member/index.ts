import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { authorizeProperty } from '../_shared/propertyAuth.ts'
import { ALL_ROLES, MANAGER_ROLES, isRoleAllowed } from '../_shared/roles.ts'

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { property_id, email, role } = await req.json()
    
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY')) ?? ''
    )

    if (!property_id || !email || !isRoleAllowed(role, ALL_ROLES)) {
      return new Response(JSON.stringify({ error: 'property_id, email and a valid role are required' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400,
      })
    }
    const authz = await authorizeProperty(req, property_id, MANAGER_ROLES)
    if ('response' in authz) return authz.response

    const token = crypto.randomUUID()
    const { data, error } = await supabase
      .from('invites')
      .insert({
        property_id,
        email,
        role,
        token,
        invited_by: authz.userId,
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
})
