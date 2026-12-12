import { withSupabase } from 'npm:@supabase/server@1'
import { corsHeaders } from '../_shared/cors.ts'

// Internal-only endpoint: auth 'secret' requires the default secret key in
// the `apikey` header (verify_jwt=false in config.toml; see
// docs/deploy.md "Cron / internal callers").
export default {
  fetch: withSupabase({ auth: 'secret' }, async (req, ctx) => {
    if (req.method === 'OPTIONS') {
      return new Response('ok', { headers: corsHeaders })
    }

    try {
      const { userId, subject, body, sendEmail } = await req.json()

      if (
        typeof userId !== 'string' || !userId ||
        typeof subject !== 'string' || !subject || subject.length > 200 ||
        typeof body !== 'string' || !body || body.length > 5000
      ) {
        return new Response(JSON.stringify({ error: 'userId, subject and body are required (subject <= 200 chars, body <= 5000 chars)' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 400,
        })
      }

      const supabase = ctx.supabaseAdmin

      const { error: notifError } = await supabase
        .from('notifications')
        .insert({
          user_id: userId,
          type: 'reminder',
          title: subject,
          body,
          read_at: null,
        })

      if (notifError) throw notifError

      if (sendEmail) {
        const resendKey = Deno.env.get('RESEND_API_KEY')
        if (resendKey) {
          try {
            const { data: profile } = await supabase
              .from('profiles')
              .select('email')
              .eq('id', userId)
              .maybeSingle()
            if (profile?.email) {
              await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                  'Authorization': `Bearer ${resendKey}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  from: 'HomeHub <noreply@homehub.app>',
                  to: [profile.email],
                  subject,
                  text: body,
                }),
              })
            }
          } catch (e) {
            console.error('Email send failed:', e)
          }
        } else {
          console.log('No RESEND_API_KEY, skipping email')
        }
      }

      return new Response(JSON.stringify({ success: true }), {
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
