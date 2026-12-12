import { withSupabase } from 'npm:@supabase/server@1'
import { corsHeaders } from '../_shared/cors.ts'

// Public apply flow: anonymous applicants present the publishable key.
// (verify_jwt=false in config.toml — there is no user JWT to verify.)
export default {
  fetch: withSupabase({ auth: 'publishable' }, async (req, ctx) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const body = await req.json()
    const supabase = ctx.supabaseAdmin

    const { data, error } = await supabase
      .from('applications')
      .insert({
        listing_id: body.listing_id,
        first_name: body.first_name,
        last_name: body.last_name,
        email: body.email,
        phone: body.phone,
        employment_status: body.employment_status,
        income_cents: body.income_cents,
        applicant_references: body.applicant_references || [],
        answers: body.answers || {},
        status: 'submitted',
      })
      .select()
      .single()

    if (error) throw error

    return new Response(JSON.stringify({ success: true, application: data }), {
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
