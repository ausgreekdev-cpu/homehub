import { initPaymentSheet, presentPaymentSheet } from '@stripe/stripe-react-native';
import { supabase } from '../lib/supabase';

/**
 * A payable bill is the signed-in user's share of an expense
 * (expense_splits joined to expenses). `id` is the split id, which is what
 * the create-payment-intent Edge Function expects.
 */
export interface Bill {
  id: string;
  title: string;
  total_amount: number; // cents still due (share_cents - paid_cents)
  currency: string;
  status: 'paid' | 'pending' | 'overdue';
  due_date: string | null;
}

interface SplitRow {
  id: string;
  share_cents: number;
  paid_cents: number;
  status: string;
  expenses: { title: string; due_date: string | null; currency: string | null } | null;
}

export async function fetchBills(): Promise<Bill[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('expense_splits')
    .select('id, share_cents, paid_cents, status, expenses(title, due_date, currency)')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });
  if (error) throw error;

  const today = new Date().toISOString().slice(0, 10);
  return ((data ?? []) as unknown as SplitRow[]).map((row) => {
    const due = Math.max(0, (row.share_cents || 0) - (row.paid_cents || 0));
    const dueDate = row.expenses?.due_date ?? null;
    let status: Bill['status'] = 'pending';
    if (due <= 0 || row.status === 'paid') status = 'paid';
    else if (row.status === 'overdue' || (dueDate !== null && dueDate < today)) status = 'overdue';
    return {
      id: row.id,
      title: row.expenses?.title ?? 'Bill',
      total_amount: due,
      currency: row.expenses?.currency ?? 'AUD',
      status,
      due_date: dueDate,
    };
  });
}

/**
 * Creates a PaymentIntent via the create-payment-intent Edge Function.
 * The amount is derived server-side from the split; `amountCents` is kept
 * in the signature for compatibility with the payments tab UI.
 */
export async function createPaymentIntent(
  splitId: string,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _amountCents?: number,
): Promise<{ clientSecret: string; paymentIntentId: string }> {
  const { data, error } = await supabase.functions.invoke('create-payment-intent', {
    body: { splitId },
  });
  if (error) {
    const contextError = await (error as { context?: Response })
      .context?.json?.()
      .then((body: { error?: string }) => body?.error)
      .catch(() => undefined);
    throw new Error(contextError || error.message || 'Failed to create payment intent');
  }
  if (!data?.clientSecret || !data?.paymentIntentId) {
    throw new Error(data?.error || 'Failed to create payment intent');
  }
  return { clientSecret: data.clientSecret, paymentIntentId: data.paymentIntentId };
}

export async function initStripePaymentSheet(
  clientSecret: string,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _amountCents?: number,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _currency?: string,
): Promise<{ error: string | null }> {
  const { error } = await initPaymentSheet({
    paymentIntentClientSecret: clientSecret,
    merchantDisplayName: 'HomeHub',
  });
  return { error: error?.message ?? null };
}

export async function presentStripePaymentSheet(): Promise<{ success: boolean; error?: string }> {
  const { error } = await presentPaymentSheet();
  if (!error) return { success: true };
  if (error.code === 'Canceled') return { success: false, error: 'Payment canceled' };
  return { success: false, error: error.message || 'Payment failed' };
}

/**
 * Records the payment attempt. The stripe-webhook Edge Function marks the
 * payment succeeded and settles the split when the PaymentIntent completes.
 */
export async function recordPayment(
  splitId: string,
  paymentIntentId: string,
  amountCents: number,
): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');
  const { error } = await supabase.from('payments').insert({
    split_id: splitId,
    payer_id: user.id,
    amount_cents: amountCents,
    provider: 'stripe',
    provider_ref: paymentIntentId,
    status: 'pending',
  });
  if (error) throw error;
}
