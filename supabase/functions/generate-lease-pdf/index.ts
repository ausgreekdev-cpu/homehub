import { withSupabase } from 'npm:@supabase/server@1'
import { corsHeaders } from '../_shared/cors.ts'
import { requirePropertyRole } from '../_shared/propertyAuth.ts'
import { MANAGER_ROLES } from '../_shared/roles.ts'

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { leaseId } = await req.json()
    
    const supabase = ctx.supabaseAdmin;

    const { data: lease } = await supabase
      .from('leases')
      .select('*, properties(*), profiles(*)')
      .eq('id', leaseId)
      .single()

    const userId = ctx.userClaims?.id;
    if (!userId) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    const forbidden = await requirePropertyRole(ctx.supabaseAdmin, userId, lease?.property_id, MANAGER_ROLES);
    if (forbidden) return forbidden;

    // In production, generate PDF with pdf-lib
    const pdfContent = `LEASE AGREEMENT\n\nProperty: ${lease?.properties?.name}\nTenant: ...\nStart: ${lease?.start_date}\nEnd: ${lease?.end_date}\nRent: $${(lease?.rent_cents || 0) / 100}/month`

    return new Response(JSON.stringify({ success: true, pdf: btoa(pdfContent) }), {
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
