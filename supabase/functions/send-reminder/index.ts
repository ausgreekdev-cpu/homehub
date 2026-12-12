import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { isInternalAuthorized, unauthorizedResponse } from '../_shared/internalAuth.ts'

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  // Internal-only endpoint: verify_jwt is disabled for this function (cron
  // callers present a shared secret, not a user JWT), so require the
  // CRON_SECRET / service-role bearer explicitly. Fail closed.
  if (!isInternalAuthorized(req, {
    cronSecret: Deno.env.get('CRON_SECRET'),
    serviceRoleKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  })) {
    return unauthorizedResponse(corsHeaders)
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
    
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const { error: notifError } = await supabase
      .from('notifications')
      .insert({
        user_id: userId,
        type: 'reminder',
        title: subject,
        body,
        read: false,
      })

    if (notifError) throw notifError

    if (sendEmail) {
      const resendKey = Deno.env.get('RESEND_API_KEY')
      if (resendKey) {
        try {
          await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${resendKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: 'HomeHub <noreply@homehub.app>',
              to: ['user@example.com'],
              subject,
              text: body,
            }),
          })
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
})
