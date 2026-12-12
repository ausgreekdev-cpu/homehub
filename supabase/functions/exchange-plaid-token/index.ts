import { withSupabase } from 'npm:@supabase/server@1'
import { corsHeaders } from '../_shared/cors.ts'
import { requirePropertyRole } from '../_shared/propertyAuth.ts'
import { MANAGER_ROLES } from '../_shared/roles.ts'

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const { public_token, property_id, metadata } = await req.json()
    if (!public_token) throw new Error('public_token required')

    // Bank accounts are always owned by the authenticated caller; a
    // body-supplied user_id is ignored. Property-scoped linking requires
    // landlord/agent membership of that property.
    const user_id = ctx.userClaims?.id
    if (!user_id) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    if (property_id) {
      const forbidden = await requirePropertyRole(ctx.supabaseAdmin, user_id, property_id, MANAGER_ROLES)
      if (forbidden) return forbidden
    }

    const clientId = Deno.env.get('PLAID_CLIENT_ID')
    const secret = Deno.env.get('PLAID_SECRET')
    const env = Deno.env.get('PLAID_ENV') || 'sandbox'
    const base = env === 'production' ? 'https://production.plaid.com' : env === 'development' ? 'https://development.plaid.com' : 'https://sandbox.plaid.com'

    const supabase = ctx.supabaseAdmin

    // If Plaid not configured, keep dev stub behavior
    if (!clientId || !secret) {
      const { data, error } = await supabase.from('bank_accounts').insert({
        property_id,
        user_id,
        provider: 'plaid',
        plaid_access_token: 'access-sandbox-placeholder',
        institution_name: metadata?.institution?.name || 'Sandbox Bank',
        status: 'active',
        metadata: metadata || {},
      }).select().single()
      if (error) throw error
      return new Response(JSON.stringify({ success: true, data, mode: 'stub' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const ex = await fetch(`${base}/item/public_token/exchange`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId, secret, public_token }),
    })
    const exData = await ex.json()
    if (!ex.ok) throw new Error(exData?.error_message || 'Plaid exchange failed')

    const { data, error } = await supabase.from('bank_accounts').insert({
      property_id,
      user_id,
      provider: 'plaid',
      plaid_item_id: exData.item_id,
      plaid_access_token: exData.access_token,
      institution_name: metadata?.institution?.name || null,
      institution_id: metadata?.institution?.institution_id || null,
      status: 'active',
      metadata: metadata || {},
    }).select().single()
    if (error) throw error

    return new Response(JSON.stringify({ success: true, data, mode: 'live' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  } catch (error: any) {
    return new Response(JSON.stringify({ error: error.message || String(error) }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 })
  }
  }),
}
