import { withSupabase } from 'npm:@supabase/server@1'
import { corsHeaders } from '../_shared/cors.ts'
import { requirePropertyRole } from '../_shared/propertyAuth.ts'
import { MANAGER_ROLES } from '../_shared/roles.ts'

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const { propertyId, mode = 'csv' } = await req.json()
    const supabase = ctx.supabaseAdmin;
    const userId = ctx.userClaims?.id;
    if (!userId) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    const forbidden = await requirePropertyRole(ctx.supabaseAdmin, userId, propertyId, MANAGER_ROLES);
    if (forbidden) return forbidden;

    if (mode === 'api') {
      // API sync is handled by the web app route /api/xero/sync (uses OAuth tokens stored in xero_connections).
      // This function remains available for CSV export and can act as a trigger point.
      return new Response(JSON.stringify({ success: false, error: 'Use /api/xero/sync for Xero API two-way sync. export-xero supports mode="csv".' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 })
    }

    const { data: expenses } = await supabase.from('expenses').select('*').eq('property_id', propertyId)
    const csv = [
      'Date,Description,AccountCode,Amount,Type,Reference',
      ...(expenses || []).map((e: any) => `${e.created_at?.split('T')[0] || ''},"${String(e.title || '').replace(/"/g, '""')}",${Deno.env.get('XERO_EXPENSE_ACCOUNT_CODE') || '400'},${(Number(e.amount_cents || 0) / 100).toFixed(2)},EXPENSE,homehub-expense-${e.id}`)
    ].join('\n')

    return new Response(JSON.stringify({ success: true, csv, mode: 'csv' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  } catch (error: any) {
    return new Response(JSON.stringify({ error: error.message || String(error) }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 })
  }
}),
}
