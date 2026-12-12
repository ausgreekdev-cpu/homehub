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
    const { propertyId, ownerId, month } = await req.json()
    const supabase = ctx.supabaseAdmin;
    const userId = ctx.userClaims?.id;
    if (!userId) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    const forbidden = await requirePropertyRole(ctx.supabaseAdmin, userId, propertyId, MANAGER_ROLES);
    if (forbidden) return forbidden;

    const { data: expenses } = await supabase
      .from('expenses')
      .select('*')
      .eq('property_id', propertyId)

    const totalExpenses = (expenses || []).reduce((sum, e) => sum + e.amount_cents, 0)
    const rentCollected = 0 // simplified
    const net = rentCollected - totalExpenses

    return new Response(JSON.stringify({ 
      success: true, 
      statement: {
        propertyId,
        ownerId,
        month,
        rentCollected,
        totalExpenses,
        net,
        expenses: expenses?.length || 0
      }
    }), {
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
