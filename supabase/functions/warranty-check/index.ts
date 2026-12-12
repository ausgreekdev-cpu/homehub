import { withSupabase } from 'npm:@supabase/server@1';
import { corsHeaders } from '../_shared/cors.ts';

// Internal-only (cron) endpoint: auth 'secret' requires the default secret
// key in the `apikey` header (verify_jwt=false in config.toml).
export default {
  fetch: withSupabase({ auth: 'secret' }, async (req, ctx) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (req.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Method not allowed' }), {
        status: 405,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    try {
      const supabase = ctx.supabaseAdmin;
      const today = new Date();
      const in30 = new Date(today.getTime() + 30 * 86400000).toISOString().slice(0, 10);
      const { data: items } = await supabase.from('inventory_items').select('id,name,property_id,warranty_expiry,created_by').lte('warranty_expiry', in30).gte('warranty_expiry', today.toISOString().slice(0, 10));
      let notified = 0;
      for (const it of items ?? []) {
        // notify property members (owners/landlords/agents) — here notify creator
        if (it.created_by) {
          await supabase.from('notifications').insert({
            user_id: it.created_by,
            type: 'warranty_expiring',
            title: `Warranty expiring: ${it.name}`,
            body: `Warranty expires ${it.warranty_expiry}.`,
            link: `/properties/${it.property_id}?tab=inventory`,
          });
          notified++;
        }
      }
      return new Response(JSON.stringify({ ok: true, checked: (items ?? []).length, notified }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    } catch (e) {
      return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
  }),
};
