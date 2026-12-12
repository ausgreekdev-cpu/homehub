import { withSupabase } from 'npm:@supabase/server@1'
import OpenAI from 'https://esm.sh/openai@4';
import { corsHeaders } from '../_shared/cors.ts';
import { requirePropertyRole } from '../_shared/propertyAuth.ts';
import { RESIDENT_ROLES } from '../_shared/roles.ts';

const PROMPT = `You are a bill parser. Extract from the document: vendor, total amount in cents (AUD), due date (ISO YYYY-MM-DD), account number, and line items [{description, amountCents}]. Return ONLY JSON: {"vendor":string|null,"totalCents":number,"dueDate":string|null,"accountNumber":string|null,"lineItems":[{"description":string,"amountCents":number}]}. No prose.`;

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const { expenseId } = await req.json();
    if (!expenseId) throw new Error('expenseId required');
    const supabase = ctx.supabaseAdmin;
    const { data: exp } = await supabase.from('expenses').select('*').eq('id', expenseId).single();
    if (!exp?.receipt_storage_path) throw new Error('no receipt attached');
    const userId = ctx.userClaims?.id;
    if (!userId) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    const forbidden = await requirePropertyRole(ctx.supabaseAdmin, userId, exp.property_id, RESIDENT_ROLES);
    if (forbidden) return forbidden;
    const { data: signed } = await supabase.storage.from('receipts').createSignedUrl(exp.receipt_storage_path, 300);
    if (!signed?.signedUrl) throw new Error('could not sign receipt url');

    const openai = new OpenAI({ apiKey: Deno.env.get('OPENAI_API_KEY')! });
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: PROMPT },
        { role: 'user', content: [
          { type: 'text', text: 'Parse this bill.' },
          { type: 'image_url', image_url: { url: signed.signedUrl, detail: 'high' } },
        ]},
      ],
      temperature: 0,
    });
    const raw = completion.choices[0]?.message?.content ?? '{}';
    const parsed = JSON.parse(raw);
    await supabase.from('expenses').update({
      parsed_total_cents: parsed.totalCents ?? null,
      parsed_due_date: parsed.dueDate ?? null,
      parsed_line_items: parsed.lineItems ?? null,
      amount_cents: parsed.totalCents ?? exp.amount_cents,
      due_date: parsed.dueDate ?? exp.due_date,
    }).eq('id', expenseId);
    return new Response(JSON.stringify(parsed), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
}),
};
