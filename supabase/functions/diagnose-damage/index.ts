import { withSupabase } from 'npm:@supabase/server@1'
import OpenAI from 'https://esm.sh/openai@4';
import { corsHeaders } from '../_shared/cors.ts';
import { requirePropertyRole } from '../_shared/propertyAuth.ts';
import { ALL_ROLES } from '../_shared/roles.ts';

const PROMPT = `You are a property maintenance triage assistant. Analyze the image/video description of a repair issue and return ONLY JSON: {"severity":"emergency"|"urgent"|"routine"|"cosmetic","tradeCategory":"plumbing"|"electrical"|"hvac"|"carpentry"|"painting"|"cleaning"|"pest_control"|"locksmith"|"appliance"|"general"|"other","costMinCents":number,"costMaxCents":number,"safetyFlags":[string],"summary":string}. Emergency = safety risk or major water/gas/electrical hazard. No prose.`;

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const { ticketId, imageUrl } = await req.json();
    if (!ticketId) throw new Error('ticketId required');
    const supabase = ctx.supabaseAdmin;

    const { data: ticket } = await supabase.from('maintenance_tickets').select('property_id').eq('id', ticketId).single();
    if (!ticket) throw new Error('ticket not found');
    const userId = ctx.userClaims?.id;
    if (!userId) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    const forbidden = await requirePropertyRole(ctx.supabaseAdmin, userId, ticket.property_id, ALL_ROLES);
    if (forbidden) return forbidden;

    const openai = new OpenAI({ apiKey: Deno.env.get('OPENAI_API_KEY')! });
    const userContent: any[] = [{ type: 'text', text: 'Diagnose this maintenance issue.' }];
    if (imageUrl) userContent.push({ type: 'image_url', image_url: { url: imageUrl, detail: 'high' } });

    const completion = await openai.chat.completions.create({
      model: 'gpt-4o',
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: PROMPT },
        { role: 'user', content: userContent },
      ],
      temperature: 0.2,
    });
    const raw = completion.choices[0]?.message?.content ?? '{}';
    const parsed = JSON.parse(raw);

    const priorityMap: Record<string, string> = { emergency: 'emergency', urgent: 'urgent', routine: 'routine', cosmetic: 'cosmetic' };
    await supabase.from('maintenance_tickets').update({
      ai_severity: parsed.severity,
      ai_trade_suggestion: parsed.tradeCategory,
      ai_cost_min_cents: parsed.costMinCents,
      ai_cost_max_cents: parsed.costMaxCents,
      ai_raw: parsed,
      priority: priorityMap[parsed.severity] ?? 'routine',
      category: parsed.tradeCategory ?? 'general',
    }).eq('id', ticketId);

    return new Response(JSON.stringify(parsed), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
}),
};
