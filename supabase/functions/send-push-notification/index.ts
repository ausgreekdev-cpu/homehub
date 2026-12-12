import { withSupabase } from 'npm:@supabase/server@1'
import { corsHeaders } from '../_shared/cors.ts'

// Internal-only endpoint: auth 'secret' requires the default secret key in
// the `apikey` header (verify_jwt=false in config.toml). Arbitrary pushes
// to any user must not be callable by ordinary authenticated users.
export default {
  fetch: withSupabase({ auth: 'secret' }, async (req, ctx) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

    try {
      const { userId, title, body, data } = await req.json()
      if (!userId || !title) throw new Error('userId and title required')

      const supabase = ctx.supabaseAdmin

      // Get push tokens for the user
      const { data: tokens } = await supabase
        .from('push_tokens')
        .select('token, platform')
        .eq('user_id', userId)

      if (!tokens || tokens.length === 0) {
        return new Response(JSON.stringify({ success: true, sent: 0, message: 'No push tokens found' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      // Send via Expo Push API
      const messages = tokens.map((t) => ({
        to: t.token,
        title,
        body: body || '',
        data: data || {},
        sound: 'default',
        badge: 1,
      }))

      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify(messages),
      })

      const result = await res.json()

      // Also create in-app notification
      await supabase.from('notifications').insert({
        user_id: userId,
        type: 'push',
        title,
        body: body || '',
        read_at: null,
      })

      return new Response(JSON.stringify({ success: true, sent: tokens.length, result }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    } catch (error: any) {
      return new Response(JSON.stringify({ error: error.message || String(error) }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400,
      })
    }
  }),
}
