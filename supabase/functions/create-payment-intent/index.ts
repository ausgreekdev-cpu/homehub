import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { MANAGER_ROLES, isRoleAllowed } from '../_shared/roles.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const authHeader = req.headers.get('Authorization')
    const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY')) ?? '', { global: { headers: authHeader ? { Authorization: authHeader } : {} } })
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

    // Callers (web bills tab, tenant pay page) send { splitId }. The amount
    // is always derived server-side from the split — never trusted from the
    // client — and the caller must own the split or manage its property.
    const { splitId } = await req.json()
    if (!splitId) throw new Error('splitId required')

    const stripeKey = Deno.env.get('STRIPE_SECRET_KEY')
    if (!stripeKey) throw new Error('STRIPE_SECRET_KEY not configured')

    const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY')) ?? '')
    const { data: split } = await admin
      .from('expense_splits')
      .select('id, user_id, share_cents, paid_cents, status, expenses(property_id)')
      .eq('id', splitId)
      .maybeSingle()
    if (!split) throw new Error('Split not found')
    if (!['pending', 'partial'].includes(split.status)) throw new Error('Split is not payable')

    const amountCents = (split.share_cents || 0) - (split.paid_cents || 0)
    if (amountCents < 1) throw new Error('Nothing due on this split')

    if (split.user_id !== user.id) {
      const propertyId = (split.expenses as { property_id?: string } | null)?.property_id
      const { data: membership } = propertyId
        ? await admin.from('property_memberships').select('role').eq('property_id', propertyId).eq('user_id', user.id).maybeSingle()
        : { data: null }
      if (!isRoleAllowed(membership?.role, MANAGER_ROLES)) {
        return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
      }
    }

    const res = await fetch('https://api.stripe.com/v1/payment_intents', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        amount: String(amountCents),
        currency: 'aud',
        'metadata[split_id]': splitId,
        'metadata[expense_split_id]': splitId,
        'metadata[user_id]': user.id,
        'automatic_payment_methods[enabled]': 'true',
      }),
    })
    const pi = await res.json()
    if (!res.ok) throw new Error(pi?.error?.message || 'Stripe PaymentIntent creation failed')

    return new Response(JSON.stringify({ clientSecret: pi.client_secret, paymentIntentId: pi.id, splitId, amountCents }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (error: any) {
    return new Response(JSON.stringify({ error: error.message || String(error) }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
})
