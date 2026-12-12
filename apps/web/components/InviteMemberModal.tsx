'use client'

import { useState } from 'react'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { createClient } from '@/lib/supabase/client'

export function InviteMemberModal({ propertyId, onClose }: { propertyId: string; onClose: () => void }) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('tenant')
  const [loading, setLoading] = useState(false)
  const [inviteLink, setInviteLink] = useState<string | null>(null)
  const containerRef = useFocusTrap(true)

  async function invite() {
    setLoading(true)
    setInviteLink(null)
    const supabase = createClient()
    // The invite-member Edge Function enforces landlord/agent membership,
    // validates the role, and mints the single-use token.
    const { data, error } = await supabase.functions.invoke('invite-member', {
      body: { property_id: propertyId, email, role },
    })
    setLoading(false)
    if (error) { alert(error.message); return }
    const token = (data as { invite?: { token?: string } })?.invite?.token
    if (token) {
      setInviteLink(`${window.location.origin}/signup?invite=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`)
    } else {
      alert('Invite created.')
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" role="dialog" aria-modal="true" aria-labelledby="invite-modal-title" onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
      <div ref={containerRef} className="bg-white p-6 rounded-lg max-w-md w-full" tabIndex={-1}>
        <h2 id="invite-modal-title" className="text-lg font-semibold mb-4">Invite Member</h2>
        <label htmlFor="invite-email" className="sr-only">Email address</label>
        <input
          id="invite-email"
          className="w-full border rounded p-2 mb-3"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          type="email"
          required
          aria-required="true"
        />
        <select className="w-full border rounded p-2 mb-4" value={role} onChange={(e) => setRole(e.target.value)} aria-label="Select member role">
          <option value="tenant">Tenant</option>
          <option value="agent">Agent</option>
          <option value="contractor">Contractor</option>
          <option value="landlord">Landlord</option>
        </select>
        {inviteLink ? (
          <div className="mb-4">
            <label htmlFor="invite-link" className="text-sm font-medium block mb-1">Share this invite link (valid 7 days)</label>
            <input id="invite-link" readOnly value={inviteLink} className="w-full border rounded p-2 text-sm" onFocus={(e) => e.target.select()} />
          </div>
        ) : null}
        <div className="flex gap-2">
          <button onClick={invite} disabled={loading || !email} className="flex-1 bg-slate-900 text-white rounded p-2 disabled:opacity-50">
            {loading ? 'Creating...' : 'Create Invite'}
          </button>
          <button onClick={onClose} className="flex-1 border rounded p-2">Cancel</button>
        </div>
      </div>
    </div>
  )
}
