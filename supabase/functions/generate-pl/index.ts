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
    const { propertyId, startDate, endDate } = await req.json()
    const supabase = ctx.supabaseAdmin;
    const userId = ctx.userClaims?.id;
    if (!userId) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    const forbidden = await requirePropertyRole(ctx.supabaseAdmin, userId, propertyId, MANAGER_ROLES);
    if (forbidden) return forbidden;

    const start = startDate || new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0]
    const end = endDate || new Date().toISOString().split('T')[0]

    // Income: paid expense splits
    const { data: expenses } = await supabase
      .from('expenses')
      .select('*')
      .eq('property_id', propertyId)
      .gte('created_at', start)
      .lte('created_at', end)

    const { data: splits } = await supabase
      .from('expense_splits')
      .select('*')

    const expenseIds = (expenses || []).map(e => e.id)
    const relevantSplits = (splits || []).filter(s => expenseIds.includes(s.expense_id))

    const income = relevantSplits
      .filter(s => s.status === 'paid')
      .reduce((sum, s) => sum + (s.paid_cents || s.share_cents || 0), 0)

    const totalExpenses = (expenses || []).reduce((sum, e) => sum + (e.amount_cents || 0), 0)

    // Group expenses by category (using title as proxy)
    const byCategory: Record<string, number> = {}
    for (const e of expenses || []) {
      const cat = e.category || 'Other'
      byCategory[cat] = (byCategory[cat] || 0) + (e.amount_cents || 0)
    }

    const noi = income - totalExpenses

    return new Response(JSON.stringify({
      success: true,
      report: {
        propertyId,
        period: { start, end },
        income,
        totalExpenses,
        netOperatingIncome: noi,
        byCategory,
        expenseCount: (expenses || []).length,
        paidSplitCount: relevantSplits.filter(s => s.status === 'paid').length,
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
