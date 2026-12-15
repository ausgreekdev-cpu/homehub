'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { toCsv, downloadCsv, parseCsv } from '@homehub/shared';
import { useMembership } from '@/lib/useMembership';
import { NotificationsBell } from '@/components/NotificationsBell';
import { OfflineBanner } from '@/components/OfflineBanner';
import { enqueue } from '@/lib/offlineQueue';
import { createLazyComponent } from '@/components/LazyLoad';
const LazyStripePaymentForm = createLazyComponent(() => import('@/components/StripePaymentForm').then(m => ({ default: m.StripePaymentForm })));
const LazyPlaidLinkButton = createLazyComponent(() => import('@/components/PlaidLinkButton').then(m => ({ default: m.PlaidLinkButton })));
const LazyRateVendorModal = createLazyComponent(() => import('@/components/RateVendorModal').then(m => ({ default: m.RateVendorModal })));
const LazyImageUpload = createLazyComponent(() => import('@/components/ImageUpload').then(m => ({ default: m.ImageUpload })));
import { calculateDepreciation } from '@/lib/depreciation';
import { getNextOccurrence } from '@/lib/rrule';
import { VirtualizedList } from '@/components/VirtualizedList';
import { InviteMemberModal } from '@/components/InviteMemberModal';

function ItemPhoto({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const supabase = createClient();
    supabase.storage.from('condition-reports').createSignedUrl(path, 3600).then(({ data }: { data: any }) => setUrl(data?.signedUrl ?? null));
  }, [path]);
  if (!url) return <div className="w-16 h-16 bg-slate-100 rounded" />;
  return <img src={url} alt="Item photo" className="w-16 h-16 object-cover rounded border" />;
}

type Tab = 'overview' | 'bills' | 'inventory' | 'maintenance' | 'messages' | 'tenancy' | 'chores' | 'rules';

export default function PropertyPage() {
  const { propertyId } = useParams<{ propertyId: string }>();
  const [tab, setTab] = useState<Tab>('overview');
  const [property, setProperty] = useState<any>(null);

  useEffect(() => {
    const supabase = createClient();
    supabase.from('properties').select('*').eq('id', propertyId).single()
      .then(({ data }: { data: any }) => setProperty(data));
  }, [propertyId]);

  const tabs: Tab[] = ['overview', 'bills', 'inventory', 'maintenance', 'messages', 'tenancy', 'chores', 'rules'];

  return (
    <>
      <OfflineBanner />
      <main className="p-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <a href="/dashboard" className="text-sm text-slate-600 underline">← Back</a>
          <h1 className="text-2xl font-bold mt-2">{property?.name ?? 'Property'}</h1>
        </div>
        <NotificationsBell />
      </div>
      <p className="text-slate-600 mb-4">{property?.address}</p>

      <nav className="flex gap-2 mb-6 border-b" role="tablist" aria-label="Property sections">
        {tabs.map((t) => (
          <button key={t} onClick={() => setTab(t)}
            role="tab"
            aria-selected={tab === t}
            aria-controls={`panel-${t}`}
            id={`tab-${t}`}
            className={`px-3 py-2 text-sm capitalize ${tab === t ? 'border-b-2 border-slate-900 font-semibold' : 'text-slate-500'}`}>
            {t}
          </button>
        ))}
      </nav>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
      {tab === 'overview' && <OverviewTab propertyId={propertyId} />}
      {tab === 'bills' && <BillsTab propertyId={propertyId} />}
      {tab === 'inventory' && <InventoryTab propertyId={propertyId} />}
      {tab === 'maintenance' && <MaintenanceTab propertyId={propertyId} />}
      {tab === 'messages' && <MessagesTab propertyId={propertyId} />}
      {tab === 'tenancy' && <TenancyTab propertyId={propertyId} />}
      {tab === 'chores' && <ChoresTab propertyId={propertyId} />}
      {tab === 'rules' && <RulesTab propertyId={propertyId} />}
      </div>
    </main>
    </>
  );
}

function OverviewTab({ propertyId }: { propertyId: string }) {
  const [property, setProperty] = useState<any>(null);
  useEffect(() => {
    (async () => {
      const supabase = createClient();
      const { data } = await supabase.from('properties').select('name,address,geo').eq('id', propertyId).single() as { data: any };
      setProperty(data ?? null);
    })();
  }, [propertyId]);
  const m = property?.geo ? String(property.geo).match(/POINT\(([-\d.]+) ([-\d.]+)\)/) : null;
  return (
    <div className="space-y-2">
      {property && (
        <div>
          <h2 className="font-semibold">{property.name}</h2>
          <p className="text-sm text-slate-600">{property.address}</p>
          {m && (
            <p className="text-sm text-slate-600">
              Location:{' '}
              <a className="underline" href={`https://www.google.com/maps?q=${m[2]},${m[1]}`} target="_blank" rel="noreferrer">
                {m[2]}, {m[1]}
              </a>
            </p>
          )}
        </div>
      )}
      <p className="text-slate-500">Overview — members, recent activity, and quick actions.</p>
    </div>
  );
}

function BillsTab({ propertyId }: { propertyId: string }) {
  const [expenses, setExpenses] = useState<any[]>([]);
  const [splitsByExpense, setSplitsByExpense] = useState<Record<string, any[]>>({});
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [paying, setPaying] = useState<string | null>(null);
  const [paymentData, setPaymentData] = useState<{ splitId: string; clientSecret: string; amountCents: number } | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 20;

  async function load(reset = true) {
    const supabase = createClient();
    const from = reset ? 0 : page * PAGE_SIZE;
    const { data } = await supabase.from('expenses').select('*').eq('property_id', propertyId).order('created_at', { ascending: false }).range(from, from + PAGE_SIZE - 1) as { data: any };
    if (reset) {
      setExpenses(data ?? []);
      setPage(1);
    } else {
      setExpenses(prev => [...prev, ...(data ?? [])]);
      setPage(prev => prev + 1);
    }
    const map: Record<string, any[]> = {};
    for (const e of (reset ? (data ?? []) : [...expenses, ...(data ?? [])])) {
      const { data: sp } = await supabase.from('expense_splits').select('*').eq('expense_id', e.id) as { data: any };
      map[e.id] = sp ?? [];
    }
    setSplitsByExpense(prev => reset ? map : { ...prev, ...map });
  }
  useEffect(() => { load(); }, [propertyId]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase.from('expenses').insert({
      property_id: propertyId, title, amount_cents: Math.round(Number(amount) * 100), created_by: user.id,
    });
    if (error) { alert(error.message); return; }
    setTitle(''); setAmount('');
    load();
  }

  async function paySplit(splitId: string) {
    setPaying(splitId);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.functions.invoke('create-payment-intent', { body: { splitId } });
      if (error) throw new Error(error.message);
      setPaymentData({ splitId, clientSecret: data.clientSecret, amountCents: data.amountCents });
    } catch (e: any) {
      alert(e.message ?? String(e));
    } finally {
      setPaying(null);
    }
  }

  const filteredExpenses = expenses.filter((x) => !search || x.title?.toLowerCase().includes(search.toLowerCase()))

  return (
    <div>
      <input
        className="border rounded p-2 mb-3 w-full text-sm"
        placeholder="Search bills..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <form onSubmit={add} className="flex gap-2 mb-4">
        <input className="border rounded p-2 flex-1" placeholder="Bill title" value={title} onChange={(e) => setTitle(e.target.value)} required />
        <input className="border rounded p-2 w-32" placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        <button className="bg-slate-900 text-white rounded px-4">Add bill</button>
      </form>
      <div className="mb-4">
        <LazyPlaidLinkButton propertyId={propertyId} onSuccess={() => alert('Bank linked')} />
      </div>
      {paymentData && (
        <div className="mb-4 p-4 border rounded bg-white">
          <div className="flex justify-between mb-2">
            <h3 className="font-semibold">Pay ${(paymentData.amountCents / 100).toFixed(2)}</h3>
            <button onClick={() => setPaymentData(null)} className="text-sm text-slate-500">Cancel</button>
          </div>
          <LazyStripePaymentForm
            clientSecret={paymentData.clientSecret}
            amount={paymentData.amountCents}
            onSuccess={() => { alert('Payment successful'); setPaymentData(null); load(); }}
          />
        </div>
      )}
      {filteredExpenses.length === 0 ? (
        <p className="p-3 text-slate-500">No bills yet.</p>
      ) : (
        <VirtualizedList
          items={filteredExpenses}
          getItemSize={(index) => {
            const x = filteredExpenses[index];
            const splits = (splitsByExpense[x.id] ?? []).length;
            return 50 + (splits > 0 ? 20 + splits * 24 : 0);
          }}
          height={Math.min(filteredExpenses.length * 80, 500)}
          renderItem={(x) => (
            <div className="p-3 border-b">
              <div className="flex justify-between">
                <span className="font-semibold">{x.title}</span>
                <span className="font-mono">${(x.amount_cents / 100).toFixed(2)} {x.status}</span>
              </div>
              {(splitsByExpense[x.id] ?? []).length > 0 && (
                <ul className="mt-2 ml-4 space-y-1 text-xs">
                  {(splitsByExpense[x.id] ?? []).map((s: any) => (
                    <li key={s.id} className="flex justify-between items-center">
                      <span>{s.user_id.slice(0, 8)}… · ${((s.share_cents - (s.paid_cents ?? 0)) / 100).toFixed(2)} due · {s.status}</span>
                      {s.status !== 'paid' && (
                        <button onClick={() => paySplit(s.id)} disabled={paying === s.id} className="border rounded px-2 py-0.5">
                          {paying === s.id ? '…' : 'Pay'}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        />
      )}
      {expenses.length >= 20 && (
        <button onClick={() => load(false)} className="mt-3 px-4 py-2 border rounded text-sm">Load more</button>
      )}
    </div>
  );
}

// Estimate rendered height of an inventory row for VariableSizeList. Content is
// a title line, a potentially wrapping detail line, and an action row.
function estimateInventoryItemHeight(it: any): number {
  let chars = (it.category ?? '').length + (it.condition ?? '').length + 30; // base detail text
  if (it.purchase_price_cents && it.purchase_date) chars += 30; // current value
  if (it.model_number) chars += (it.model_number as string).length + 10;
  if (it.serial_number) chars += (it.serial_number as string).length + 8;
  if (it.purchase_price_cents) chars += 20; // purchased price
  if (it.warranty_expiry) chars += 30; // warranty + warning
  const detailLines = Math.max(1, Math.ceil(chars / 90));
  const titleChars = (it.name ?? '').length + (it.brand ?? '').length;
  const titleLines = titleChars > 70 ? 2 : 1;
  return 24 /* p-3 */ + titleLines * 20 + detailLines * 20 + 4 /* mt-1 */ + 28 /* action row */;
}

function InventoryTab({ propertyId }: { propertyId: string }) {
  const [items, setItems] = useState<any[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [scanning, setScanning] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const [page, setPage] = useState(0);
  const PAGE_SIZE = 20;

  async function load(reset = true) {
    const supabase = createClient();
    const from = reset ? 0 : page * PAGE_SIZE;
    const { data } = await supabase.from('inventory_items').select('*').eq('property_id', propertyId).order('created_at', { ascending: false }).range(from, from + PAGE_SIZE - 1) as { data: any };
    if (reset) {
      setItems(data ?? []);
      setPage(1);
    } else {
      setItems(prev => [...prev, ...(data ?? [])]);
      setPage(prev => prev + 1);
    }
  }

  const filteredItems = items.filter((it) => {
    const matchesSearch = !search || it.name?.toLowerCase().includes(search.toLowerCase()) || it.brand?.toLowerCase().includes(search.toLowerCase()) || it.model_number?.toLowerCase().includes(search.toLowerCase())
    const matchesCategory = categoryFilter === 'all' || it.category === categoryFilter
    return matchesSearch && matchesCategory
  })

  const categories = Array.from(new Set(items.map(i => i.category)))
  useEffect(() => { load(); }, [propertyId]);

  async function scan() {
    if (!file) return;
    setScanning(true);
    try {
      const supabase = createClient();
      const path = `${propertyId}/scans/${crypto.randomUUID()}-${file.name}`;
      await supabase.storage.from('inventory').upload(path, file);
      const { data: scan } = await supabase.from('inventory_scans').insert({ property_id: propertyId, storage_path: path }).select().single() as { data: any };
      await supabase.functions.invoke('scan-inventory', { body: { scanId: scan.id } });
      let done = false;
      for (let i = 0; i < 30 && !done; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const { data: s } = await supabase.from('inventory_scans').select('status,result').eq('id', scan.id).single() as { data: any };
        if (s?.status === 'done') {
          done = true;
          const detected = (s.result?.items ?? []) as any[];
          const { data: { user } } = await supabase.auth.getUser();
          for (const it of detected) {
            await supabase.from('inventory_items').insert({
              property_id: propertyId, name: it.name, brand: it.brand, model_number: it.modelNumber,
              serial_number: it.serialNumber, category: it.category, condition: it.condition,
              replacement_value_cents: it.estimatedReplacementValueCents, ai_confidence: it.confidence,
              ai_raw: it, created_by: user?.id,
            });
          }
          load();
          alert(`Scan complete: ${detected.length} items added as drafts.`);
        } else if (s?.status === 'failed') {
          throw new Error(s.result?.error ?? 'scan failed');
        }
      }
      if (!done) alert('Scan timed out; check back later.');
    } catch (e: any) {
      alert(e.message ?? String(e));
    } finally {
      setScanning(false);
      setFile(null);
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <button onClick={scan} disabled={!file || scanning} className="bg-slate-900 text-white rounded px-4 py-2 disabled:opacity-50">
          {scanning ? 'Scanning…' : 'AI Scan photo'}
        </button>
        <button onClick={() => {
          const rows = items.map((it) => ({
            name: it.name, brand: it.brand ?? '', modelNumber: it.model_number ?? '',
            serialNumber: it.serial_number ?? '', category: it.category, condition: it.condition,
            replacementValueCents: it.replacement_value_cents ?? 0, tags: (it.tags ?? []).join(';'),
          }));
          downloadCsv('homehub-inventory.csv', toCsv(rows));
        }} className="border rounded px-3 py-2 text-sm">Export CSV</button>
        <button onClick={() => {
          const rows = items.map((it) => ({
            itemName: it.name, brand: it.brand ?? '', model: it.model_number ?? '',
            serial: it.serial_number ?? '', category: it.category, condition: it.condition,
            replacementCost: ((it.replacement_value_cents ?? 0) / 100).toFixed(2),
            purchaseDate: it.purchase_date ?? '', warrantyExpiry: it.warranty_expiry ?? '',
          }));
          downloadCsv('homehub-insurance-claim.csv', toCsv(rows));
        }} className="border rounded px-3 py-2 text-sm">Export claim CSV</button>
        <button onClick={async () => {
          const supabase = createClient();
          const { data, error } = await supabase.functions.invoke('generate-claim-pdf', { body: { propertyId } });
          if (error) { alert(error.message); return; }
          const blob = new Blob([data], { type: 'application/pdf' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a'); a.href = url; a.download = 'homehub-claim.pdf'; a.click();
          URL.revokeObjectURL(url);
        }} className="border rounded px-3 py-2 text-sm">Generate claim PDF</button>
        <label className="border rounded px-3 py-2 text-sm cursor-pointer">
          Import CSV
          <input type="file" accept=".csv" className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0]; if (!f) return;
            const text = await f.text();
            const rows = parseCsv(text);
            const supabase = createClient();
            const { data: { user } } = await supabase.auth.getUser();
            let n = 0;
            for (const r of rows) {
              const { error } = await supabase.from('inventory_items').insert({
                property_id: propertyId,
                name: r.name || r.Name,
                brand: r.brand || r.Brand || null,
                model_number: r.modelNumber || r.model_number || null,
                serial_number: r.serialNumber || r.serial_number || null,
                category: (r.category || r.Category || 'other'),
                condition: (r.condition || r.Condition || 'good'),
                replacement_value_cents: Number(r.replacementValueCents || r.replacement_value_cents || 0),
                created_by: user?.id,
              });
              if (!error) n++;
            }
            alert(`Imported ${n} of ${rows.length} rows.`);
            load();
            e.target.value = '';
          }} />
        </label>
      </div>
      <div className="mb-3 flex gap-2">
        <input
          className="border rounded p-2 flex-1 text-sm"
          placeholder="Search items..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="border rounded p-2 text-sm"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter by category"
        >
          <option value="all">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>
      <div className="border rounded">
        {filteredItems.length === 0 ? (
          <p className="p-3 text-slate-500">No inventory yet. Scan a photo to start.</p>
        ) : (
          <VirtualizedList
            items={filteredItems}
            getItemSize={(index) => estimateInventoryItemHeight(filteredItems[index])}
            height={Math.min(filteredItems.reduce((sum, it) => sum + estimateInventoryItemHeight(it), 0), 600)}
            renderItem={(it, index) => (
              <div className={`p-3 ${index === filteredItems.length - 1 ? '' : 'border-b'}`}>
                <div className="font-semibold">{it.name} {it.brand ? `· ${it.brand}` : ''}</div>
                <div className="text-sm text-slate-600">
                  {it.category} · {it.condition} · ${((it.replacement_value_cents ?? 0) / 100).toFixed(2)} est. replacement
                  {it.purchase_price_cents && it.purchase_date ? ` · current value: $${(calculateDepreciation(it.purchase_price_cents, it.purchase_date).currentValueCents / 100).toFixed(2)}` : ''}
                  {it.model_number ? ` · model ${it.model_number}` : ''}
                  {it.serial_number ? ` · SN ${it.serial_number}` : ''}
                  {it.purchase_price_cents ? ` · purchased $${(it.purchase_price_cents/100).toFixed(2)}` : ''}
                  {it.warranty_expiry ? ` · warranty ${new Date(it.warranty_expiry).toLocaleDateString()}${new Date(it.warranty_expiry) < new Date(Date.now() + 30*86400000) ? ' <span aria-hidden="true">⚠️</span>' : ''}` : ''}
                </div>
                <div className="mt-1 flex items-center gap-2 text-xs">
                  {it.manual_url
                    ? <a href={it.manual_url} target="_blank" rel="noopener noreferrer" className="text-indigo-600 underline" aria-label="Open manual in new tab">Manual ↗ (opens in new tab)</a>
                    : <button type="button" onClick={() => window.open(`https://www.google.com/search?q=${encodeURIComponent((it.brand ?? '') + ' ' + (it.model_number ?? '') + ' manual pdf')}`, '_blank')} className="border rounded px-2 py-0.5">Find manual</button>}
                  <input className="border rounded px-1 py-0.5 w-40" placeholder="paste manual URL" aria-label="Paste manual URL" onKeyDown={async (e) => {
                    if (e.key !== 'Enter') return;
                    const v = (e.target as HTMLInputElement).value.trim();
                    if (!v) return;
                    const supabase = createClient();
                    await supabase.from('inventory_items').update({ manual_url: v }).eq('id', it.id);
                    load();
                  }} />
                </div>
              </div>
            )}
          />
        )}
      </div>
      {items.length >= 20 && (
        <button onClick={() => load(false)} className="mt-3 px-4 py-2 border rounded text-sm">
          Load more
        </button>
      )}
    </div>
  );
}

function MaintenanceTab({ propertyId }: { propertyId: string }) {
  const { role } = useMembership(propertyId);
  const [tickets, setTickets] = useState<any[]>([]);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [geofence, setGeofence] = useState<{ wkt: string; lat: number; lng: number } | null>(null);
  const [geofenceRadius, setGeofenceRadius] = useState('100');
  const [quoteAmount, setQuoteAmount] = useState<Record<string, string>>({});
  const [invoiceAmount, setInvoiceAmount] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [ratingTicket, setRatingTicket] = useState<any>(null);

  async function load() {
    const supabase = createClient();
    const { data } = await supabase.from('maintenance_tickets').select('*').eq('property_id', propertyId).order('created_at', { ascending: false }) as { data: any };
    setTickets(data ?? []);
  }
  useEffect(() => { load(); }, [propertyId]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data: t, error } = await supabase.from('maintenance_tickets').insert({
      property_id: propertyId, title, description: desc, raised_by: user.id,
      ...(geofence ? { geofence_center: geofence.wkt, geofence_radius_m: Math.max(10, Math.round(Number(geofenceRadius) || 100)) } : {}),
    }).select().single() as { data: any; error: any };
    if (error) { alert(error.message); return; }
    // trigger AI diagnosis via edge function (fire-and-forget)
    supabase.functions.invoke('diagnose-damage', { body: { ticketId: t.id } }).catch(() => {});
    setTitle(''); setDesc(''); setGeofence(null);
    setTickets((prev) => [t, ...prev]);
  }

  async function updateStatus(ticketId: string, status: string, extra: Record<string, any> = {}) {
    const supabase = createClient();
    await supabase.from('maintenance_tickets').update({ status, ...extra }).eq('id', ticketId);
    load();
  }

  async function submitQuote(ticketId: string) {
    const amt = quoteAmount[ticketId];
    if (!amt) return;
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase.from('ticket_quotes').insert({
      ticket_id: ticketId, contractor_id: user.id, amount_cents: Math.round(Number(amt) * 100),
    });
    if (error) { alert(error.message); return; }
    await updateStatus(ticketId, 'quoted');
    setQuoteAmount((p) => ({ ...p, [ticketId]: '' }));
  }

  async function submitInvoice(ticketId: string) {
    const amt = invoiceAmount[ticketId];
    if (!amt) return;
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const cents = Math.round(Number(amt) * 100);
    const { error } = await supabase.from('ticket_invoices').insert({
      ticket_id: ticketId, contractor_id: user.id, amount_cents: cents, total_cents: cents,
    });
    if (error) { alert(error.message); return; }
    await updateStatus(ticketId, 'invoiced');
    setInvoiceAmount((p) => ({ ...p, [ticketId]: '' }));
  }

  async function approveInvoice(invoiceId: string, ticketId: string) {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    await supabase.from('ticket_invoices').update({ status: 'approved', approved_by: user?.id, approved_at: new Date().toISOString() }).eq('id', invoiceId);
    load();
  }

  async function checkin(ticketId: string, type: 'checkin' | 'checkout') {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    let location: any = null;
    let within: boolean | null = null;
    let accuracy: number | null = null;
    try {
      const pos: any = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 10000 });
      });
      location = `POINT(${pos.coords.longitude} ${pos.coords.latitude})`;
      accuracy = pos.coords.accuracy;
      // fetch ticket geofence
      const { data: t } = await supabase.from('maintenance_tickets').select('geofence_center,geofence_radius_m').eq('id', ticketId).single() as { data: any };
      if (t?.geofence_center && t?.geofence_radius_m) {
        const m = t.geofence_center.match(/POINT\(([-\d.]+) ([-\d.]+)\)/);
        if (m) {
          const [_, lng, lat] = m;
          const R = 6371000;
          const toRad = (d: number) => d * Math.PI / 180;
          const dLat = toRad(pos.coords.latitude - Number(lat));
          const dLng = toRad(pos.coords.longitude - Number(lng));
          const a = Math.sin(dLat/2)**2 + Math.cos(toRad(Number(lat))) * Math.cos(toRad(pos.coords.latitude)) * Math.sin(dLng/2)**2;
          const dist = 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
          within = dist <= (t.geofence_radius_m ?? 100);
        }
      }
    } catch { /* no geo */ }
    await supabase.from('ticket_checkins').insert({
      ticket_id: ticketId, contractor_id: user.id, type, location, accuracy_m: accuracy, within_geofence: within, notes: type,
    });
    if (type === 'checkin') await updateStatus(ticketId, 'in_progress', { started_at: new Date().toISOString() });
    else await updateStatus(ticketId, 'completed', { completed_at: new Date().toISOString() });
  }

  const isManager = role === 'landlord' || role === 'agent';
  const isContractor = role === 'contractor';

  const filteredTickets = tickets.filter((t) => {
    const matchesSearch = !search || t.title?.toLowerCase().includes(search.toLowerCase()) || t.description?.toLowerCase().includes(search.toLowerCase())
    const matchesStatus = statusFilter === 'all' || t.status === statusFilter
    return matchesSearch && matchesStatus
  })

  return (
    <div>
      <div className="mb-3 flex gap-2">
        <input
          className="border rounded p-2 flex-1 text-sm"
          placeholder="Search tickets..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="border rounded p-2 text-sm"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
        >
          <option value="all">All statuses</option>
          <option value="open">Open</option>
          <option value="quoted">Quoted</option>
          <option value="in_progress">In Progress</option>
          <option value="completed">Completed</option>
        </select>
      </div>
      <form onSubmit={add} className="space-y-2 mb-4">
        <input className="w-full border rounded p-2" placeholder="Issue title" value={title} onChange={(e) => setTitle(e.target.value)} required />
        <textarea className="w-full border rounded p-2" placeholder="Description" value={desc} onChange={(e) => setDesc(e.target.value)} />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="border rounded px-3 py-1 text-sm"
            aria-label="Set contractor geofence at my current location"
            onClick={async () => {
              try {
                const pos: any = await new Promise((resolve, reject) => {
                  navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 10000 });
                });
                setGeofence({ wkt: `POINT(${pos.coords.longitude} ${pos.coords.latitude})`, lat: pos.coords.latitude, lng: pos.coords.longitude });
              } catch {
                alert('Could not get your location. Check browser permissions and try again.');
              }
            }}
          >
            Set geofence at my location
          </button>
          {geofence && <span className="text-sm text-slate-600" aria-live="polite">Geofence: {geofence.lat.toFixed(5)}, {geofence.lng.toFixed(5)}</span>}
          <label className="text-sm text-slate-600" htmlFor="geofence-radius">Radius (m)</label>
          <input id="geofence-radius" type="number" min="10" step="10" className="border rounded p-1 w-24" value={geofenceRadius} onChange={(e) => setGeofenceRadius(e.target.value)} />
        </div>
        <button className="bg-slate-900 text-white rounded px-4 py-2">Raise ticket</button>
      </form>
      {filteredTickets.length === 0 ? (
        <p className="p-3 text-slate-500">No tickets yet.</p>
      ) : (
        <VirtualizedList
          items={filteredTickets}
          getItemSize={(index) => {
            const t = filteredTickets[index];
            let height = 80; // base: title + description + padding
            if (t.ai_severity) height += 20;
            // button row
            height += 40;
            // contractor inputs
            if (isContractor && (t.status === 'approved' || t.status === 'open' || t.status === 'triaged')) height += 30;
            if (isContractor && t.status === 'completed') height += 30;
            return height;
          }}
          height={Math.min(filteredTickets.length * 120, 600)}
          renderItem={(t) => (
            <div className="p-3 border-b">
              <div className="font-semibold">{t.title} <span className="text-xs text-slate-500">· {t.status} · {t.priority}</span></div>
              <div className="text-sm text-slate-600">{t.description}</div>
              {t.ai_severity && <div className="text-xs text-indigo-600 mt-1">AI: {t.ai_severity} · {t.ai_trade_suggestion} · ${(t.ai_cost_min_cents/100).toFixed(0)}–${(t.ai_cost_max_cents/100).toFixed(0)}</div>}
              <div className="mt-2 flex flex-wrap gap-2 text-xs">
                {isManager && t.status === 'open' && <button onClick={() => updateStatus(t.id, 'triaged')} className="border rounded px-2 py-1">Triage</button>}
                {isManager && t.status === 'quoted' && <button onClick={() => updateStatus(t.id, 'approved')} className="border rounded px-2 py-1">Approve quote</button>}
                {isManager && (t.status === 'approved' || t.status === 'scheduled') && <button onClick={() => updateStatus(t.id, 'scheduled')} className="border rounded px-2 py-1">Schedule</button>}
                {isContractor && (t.status === 'approved' || t.status === 'open' || t.status === 'triaged') && (
                  <>
                    <input className="border rounded px-2 py-1 w-24" placeholder="Quote $" value={quoteAmount[t.id] ?? ''} onChange={(e) => setQuoteAmount((p) => ({ ...p, [t.id]: e.target.value }))} />
                    <button onClick={() => submitQuote(t.id)} className="border rounded px-2 py-1">Submit quote</button>
                  </>
                )}
                {isContractor && t.status === 'scheduled' && <button onClick={() => checkin(t.id, 'checkin')} className="border rounded px-2 py-1">Check in</button>}
                {isContractor && t.status === 'in_progress' && <button onClick={() => checkin(t.id, 'checkout')} className="border rounded px-2 py-1">Check out</button>}
                {isContractor && t.status === 'completed' && (
                  <>
                    <input className="border rounded px-2 py-1 w-24" placeholder="Invoice $" value={invoiceAmount[t.id] ?? ''} onChange={(e) => setInvoiceAmount((p) => ({ ...p, [t.id]: e.target.value }))} />
                    <button onClick={() => submitInvoice(t.id)} className="border rounded px-2 py-1">Submit invoice</button>
                  </>
                )}
                {isManager && t.status === 'completed' && <button onClick={() => updateStatus(t.id, 'invoiced')} className="border rounded px-2 py-1">Mark invoiced</button>}
                {isManager && t.status === 'completed' && <button onClick={() => setRatingTicket(t)} className="border rounded px-2 py-1">Rate</button>}
                {isManager && t.status === 'invoiced' && <button onClick={() => updateStatus(t.id, 'closed')} className="border rounded px-2 py-1">Close</button>}
              </div>
            </div>
          )}
        />
      )}
      {ratingTicket && (
        <LazyRateVendorModal
          ticketId={ratingTicket.id}
          contractorId={ratingTicket.assigned_contractor_id || ''}
          onClose={() => setRatingTicket(null)}
          onRated={() => { setRatingTicket(null); load(); }}
        />
      )}
    </div>
  );
}

function MessagesTab({ propertyId }: { propertyId: string }) {
  const [threads, setThreads] = useState<any[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [body, setBody] = useState('');
  const [title, setTitle] = useState('');

  async function loadThreads() {
    const supabase = createClient();
    const { data } = await supabase.from('message_threads').select('*').eq('property_id', propertyId).order('last_message_at', { ascending: false, nullsFirst: false }) as { data: any };
    setThreads(data ?? []);
  }
  useEffect(() => { loadThreads(); }, [propertyId]);

  async function loadMessages(threadId: string) {
    const supabase = createClient();
    const { data } = await supabase.from('messages').select('*').eq('thread_id', threadId).order('created_at', { ascending: true }) as { data: any };
    setMessages(data ?? []);
  }
  useEffect(() => {
    if (!active) return;
    loadMessages(active);
    const supabase = createClient();
    const channel = supabase.channel(`thread:${active}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `thread_id=eq.${active}` },
        (payload: any) => setMessages((prev) => [...prev, payload.new]))
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [active]);

  async function createThread(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data: t } = await supabase.from('message_threads').insert({
      property_id: propertyId, context_type: 'general', title: title || 'General', created_by: user.id,
    }).select().single() as { data: any };
    setTitle('');
    loadThreads();
    if (t) setActive(t.id);
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!active || !body.trim()) return;
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const payload = { thread_id: active, sender_id: user.id, body };
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      enqueue('message', payload);
      setMessages((prev) => [...prev, { id: crypto.randomUUID(), ...payload, created_at: new Date().toISOString() }]);
      setBody('');
      return;
    }
    await supabase.from('messages').insert(payload);
    setBody('');
  }

  return (
    <div className="grid grid-cols-3 gap-4">
      <div className="col-span-1 border rounded p-3">
        <form onSubmit={createThread} className="flex gap-1 mb-3">
          <input className="border rounded p-1 flex-1 text-sm" placeholder="New thread title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <button className="bg-slate-900 text-white rounded px-2 text-sm">+</button>
        </form>
        <ul className="space-y-1">
          {threads.map((t) => (
            <li key={t.id}>
              <button onClick={() => setActive(t.id)} className={`w-full text-left p-2 rounded text-sm ${active === t.id ? 'bg-slate-200 font-semibold' : 'hover:bg-slate-50'}`}>
                {t.title ?? t.context_type}
              </button>
            </li>
          ))}
          {threads.length === 0 && <li className="text-slate-500 text-sm">No threads yet.</li>}
        </ul>
      </div>
      <div className="col-span-2 border rounded p-3 flex flex-col">
        {!active ? <p className="text-slate-500 text-sm">Select or create a thread.</p> : (
          <>
            <div className="flex-1 mb-3 max-h-96">
              {messages.length === 0 ? (
                <p className="text-slate-500 text-sm">No messages yet.</p>
              ) : (
                <VirtualizedList
                  items={messages}
                  itemHeight={40}
                  height={384}
                  renderItem={(m) => (
                    <div className="text-sm py-1">
                      <span className="text-slate-500">{new Date(m.created_at).toLocaleTimeString()} </span>
                      {m.body}
                    </div>
                  )}
                />
              )}
            </div>
            <form onSubmit={send} className="flex gap-2">
              <input className="border rounded p-2 flex-1" value={body} onChange={(e) => setBody(e.target.value)} placeholder="Message…" />
              <button className="bg-slate-900 text-white rounded px-4">Send</button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

function TenancyTab({ propertyId }: { propertyId: string }) {
  const [showInvite, setShowInvite] = useState(false);
  const [leases, setLeases] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [selectedReport, setSelectedReport] = useState<string | null>(null);
  const [reportItems, setReportItems] = useState<any[]>([]);
  const [riArea, setRiArea] = useState('');
  const [riItem, setRiItem] = useState('');
  const [riCondition, setRiCondition] = useState('good');
  const [riNotes, setRiNotes] = useState('');
  const [tenantId, setTenantId] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [rent, setRent] = useState('');
  const [selectedLease, setSelectedLease] = useState<string | null>(null);
  const [ledger, setLedger] = useState<any[]>([]);

  async function load() {
    const supabase = createClient();
    const { data: l } = await supabase.from('leases').select('*').eq('property_id', propertyId).order('created_at', { ascending: false }) as { data: any };
    setLeases(l ?? []);
    const { data: r } = await supabase.from('condition_reports').select('*').eq('property_id', propertyId).order('conducted_at', { ascending: false }) as { data: any };
    setReports(r ?? []);
  }
  useEffect(() => { load(); }, [propertyId]);
  useEffect(() => {
    if (!selectedReport) { setReportItems([]); return; }
    const supabase = createClient();
    supabase.from('condition_report_items').select('*').eq('report_id', selectedReport).order('created_at')
      .then(({ data }: { data: any }) => setReportItems(data ?? []));
  }, [selectedReport]);

  async function createLease(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const { error } = await supabase.from('leases').insert({
      property_id: propertyId, tenant_id: tenantId, start_date: start, end_date: end,
      rent_cents: Math.round(Number(rent) * 100),
    });
    if (error) { alert(error.message); return; }
    setTenantId(''); setStart(''); setEnd(''); setRent('');
    load();
  }

  async function createReport(type: 'move_in' | 'move_out') {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from('condition_reports').insert({
      property_id: propertyId, type, conducted_by: user?.id,
    });
    if (error) alert(error.message);
    load();
  }

  async function loadLedger(leaseId: string) {
    setSelectedLease(leaseId);
    const supabase = createClient();
    const { data } = await supabase.from('rent_ledger').select('*').eq('lease_id', leaseId).order('due_date') as { data: any };
    setLedger(data ?? []);
  }

  async function runAiDiff() {
    const moveIn = reports.find((r) => r.type === 'move_in');
    const moveOut = reports.find((r) => r.type === 'move_out');
    if (!moveIn || !moveOut) { alert('Need both move-in and move-out reports.'); return; }
    const supabase = createClient();
    const { data, error } = await supabase.functions.invoke('compare-condition', { body: { moveInReportId: moveIn.id, moveOutReportId: moveOut.id } });
    if (error) { alert(error.message); return; }
    alert('AI diff complete. See move-out report items.');
    load();
  }

  return (
    <div className="space-y-6">
      {showInvite && <InviteMemberModal propertyId={propertyId} onClose={() => setShowInvite(false)} />}
      <section>
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-semibold">Leases</h2>
          <button onClick={() => setShowInvite(true)} className="border rounded px-3 py-1 text-sm" aria-label="Invite a member to this property">Invite member</button>
        </div>
        <form onSubmit={createLease} className="flex flex-wrap gap-2 mb-3">
          <input className="border rounded p-2" placeholder="Tenant user UUID" value={tenantId} onChange={(e) => setTenantId(e.target.value)} required />
          <input className="border rounded p-2" type="date" value={start} onChange={(e) => setStart(e.target.value)} required />
          <input className="border rounded p-2" type="date" value={end} onChange={(e) => setEnd(e.target.value)} required />
          <input className="border rounded p-2 w-28" placeholder="Rent $" value={rent} onChange={(e) => setRent(e.target.value)} required />
          <button className="bg-slate-900 text-white rounded px-4">Create lease</button>
        </form>
        <ul className="divide-y border rounded">
          {leases.map((l) => (
            <li key={l.id} className="p-3">
              <div className="flex justify-between items-center">
                <div>
                  <div className="font-semibold">{l.status} · ${ (l.rent_cents/100).toFixed(2) }/{l.rent_period}</div>
                  <div className="text-xs text-slate-500">{l.start_date} → {l.end_date} · bond ${( (l.bond_cents ?? 0)/100).toFixed(2)} {l.bond_lodged_ref ? `· ref ${l.bond_lodged_ref}` : ''}</div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => loadLedger(l.id)} className="text-xs border rounded px-2 py-1">Ledger</button>
                </div>
              </div>
            </li>
          ))}
          {leases.length === 0 && <li className="p-3 text-slate-500 text-sm">No leases yet.</li>}
        </ul>
        {selectedLease && (
          <div className="mt-3">
            <h3 className="font-semibold text-sm mb-1">Rent ledger</h3>
            <ul className="divide-y border rounded">
              {ledger.map((e) => (
                <li key={e.id} className="p-2 text-sm flex justify-between">
                  <span>{e.due_date}</span>
                  <span>${(e.amount_cents/100).toFixed(2)} · paid ${(e.paid_cents/100).toFixed(2)} · {e.status}</span>
                </li>
              ))}
              {ledger.length === 0 && <li className="p-2 text-slate-500 text-sm">No entries.</li>}
            </ul>
          </div>
        )}
      </section>

      <section>
        <h2 className="font-semibold mb-2">Condition reports</h2>
        <div className="flex gap-2 mb-3">
          <button onClick={() => createReport('move_in')} className="border rounded px-3 py-1 text-sm">+ Move-in report</button>
          <button onClick={() => createReport('move_out')} className="border rounded px-3 py-1 text-sm">+ Move-out report</button>
          <button onClick={runAiDiff} className="bg-indigo-600 text-white rounded px-3 py-1 text-sm">AI wear vs damage diff</button>
        </div>
        <ul className="divide-y border rounded">
          {reports.map((r) => (
            <li key={r.id} className={`p-3 text-sm cursor-pointer ${selectedReport === r.id ? 'bg-slate-100' : ''}`} onClick={() => setSelectedReport(r.id)}>
              <div className="font-semibold">{r.type} · {r.status} · {new Date(r.conducted_at).toLocaleDateString()}</div>
              {r.ai_summary && <pre className="text-xs text-slate-600 mt-1 whitespace-pre-wrap">{JSON.stringify(r.ai_summary, null, 2)}</pre>}
            </li>
          ))}
          {reports.length === 0 && <li className="p-3 text-slate-500 text-sm">No reports yet.</li>}
        </ul>
        <SideBySideCompare propertyId={propertyId} reports={reports} />

        {selectedReport && (
          <div className="mt-3 border rounded p-3">
            <h3 className="font-semibold text-sm mb-2">Items for selected report</h3>
            <form onSubmit={async (e) => {
              e.preventDefault();
              const supabase = createClient();
              await supabase.from('condition_report_items').insert({
                report_id: selectedReport, area: riArea, item: riItem, condition: riCondition, notes: riNotes,
              });
              setRiArea(''); setRiItem(''); setRiNotes('');
              const { data } = await supabase.from('condition_report_items').select('*').eq('report_id', selectedReport).order('created_at') as { data: any };
              setReportItems(data ?? []);
            }} className="flex flex-wrap gap-2 mb-3">
              <input className="border rounded p-1 text-sm" placeholder="Area" value={riArea} onChange={(e) => setRiArea(e.target.value)} required />
              <input className="border rounded p-1 text-sm" placeholder="Item" value={riItem} onChange={(e) => setRiItem(e.target.value)} required />
              <select className="border rounded p-1 text-sm" value={riCondition} onChange={(e) => setRiCondition(e.target.value)} aria-label="Select condition">
                <option value="new">new</option><option value="good">good</option><option value="fair">fair</option><option value="poor">poor</option><option value="damaged">damaged</option>
              </select>
              <input className="border rounded p-1 text-sm flex-1" placeholder="Notes" value={riNotes} onChange={(e) => setRiNotes(e.target.value)} />
              <button className="bg-slate-900 text-white rounded px-3 text-sm">Add item</button>
            </form>
            <ul className="divide-y">
              {reportItems.map((it) => (
                <li key={it.id} className="py-2 text-sm">
                  <div className="flex justify-between items-start">
                    <div>
                      <span className="font-medium">{it.area}</span> — {it.item} · {it.condition}
                      {it.ai_flag && <span className={`ml-2 text-xs ${it.ai_flag === 'damage' ? 'text-red-600' : it.ai_flag === 'wear_and_tear' ? 'text-amber-600' : 'text-green-600'}`}>[{it.ai_flag}]</span>}
                      {it.notes && <span className="text-slate-500"> · {it.notes}</span>}
                    </div>
                    <label className="text-xs border rounded px-2 py-0.5 cursor-pointer">
                      +Photo
                      <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
                        const f = e.target.files?.[0]; if (!f) return;
                        const supabase = createClient();
                        const path = `${propertyId}/condition/${selectedReport}/${it.id}/${crypto.randomUUID()}-${f.name}`;
                        const { error: upErr } = await supabase.storage.from('condition-reports').upload(path, f);
                        if (upErr) { alert(upErr.message); return; }
                        const newPaths = [...(it.photo_paths ?? []), path];
                        await supabase.from('condition_report_items').update({ photo_paths: newPaths }).eq('id', it.id);
                        const { data } = await supabase.from('condition_report_items').select('*').eq('report_id', selectedReport).order('created_at') as { data: any };
                        setReportItems(data ?? []);
                        e.target.value = '';
                      }} />
                    </label>
                  </div>
                  {(it.photo_paths ?? []).length > 0 && (
                    <div className="flex gap-2 mt-1 flex-wrap">
                      {(it.photo_paths ?? []).map((p: string) => (
                        <ItemPhoto key={p} path={p} />
                      ))}
                    </div>
                  )}
                </li>
              ))}
              {reportItems.length === 0 && <li className="text-slate-500 text-sm">No items.</li>}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}

function ChoresTab({ propertyId }: { propertyId: string }) {
  const [chores, setChores] = useState<any[]>([]);
  const [title, setTitle] = useState('');
  const [members, setMembers] = useState('');
  const [rrule, setRrule] = useState('');

  async function load() {
    const supabase = createClient();
    const { data } = await supabase.from('chores').select('*').eq('property_id', propertyId).order('created_at', { ascending: false }) as { data: any };
    setChores(data ?? []);
  }
  useEffect(() => { load(); }, [propertyId]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const ids = members.split(',').map((s) => s.trim()).filter(Boolean);
    const { error } = await supabase.from('chores').insert({
      property_id: propertyId, title, rotation_member_ids: ids, current_assignee: ids[0] ?? null, rrule: rrule || null,
    });
    if (error) { alert(error.message); return; }
    setTitle(''); setMembers(''); setRrule('');
    load();
  }

  async function complete(choreId: string) {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const chore = chores.find((c) => c.id === choreId);
    const ids: string[] = chore?.rotation_member_ids ?? [];
    const idx = ids.indexOf(chore?.current_assignee);
    const next = ids.length ? ids[(idx + 1) % ids.length] : null;
    await supabase.from('chores').update({ status: 'done', completed_by: user?.id, completed_at: new Date().toISOString(), current_assignee: next }).eq('id', choreId);

    // Create next occurrence for recurring chores
    if (chore?.rrule) {
      const nextDate = getNextOccurrence(new Date().toISOString().split('T')[0] || '', (chore!.rrule || '') as string);
      await supabase.from('chores').insert({
        property_id: propertyId,
        title: chore.title,
        rotation_member_ids: ids,
        current_assignee: ids[0] ?? null,
        rrule: chore.rrule,
        due_date: nextDate,
        status: 'pending',
      });
    }
    load();
  }

  return (
    <div>
      <form onSubmit={add} className="flex flex-wrap gap-2 mb-4">
        <input className="border rounded p-2 flex-1" placeholder="Chore title" value={title} onChange={(e) => setTitle(e.target.value)} required />
        <input className="border rounded p-2 flex-1" placeholder="Member UUIDs (comma-separated)" value={members} onChange={(e) => setMembers(e.target.value)} />
        <select className="border rounded p-2" value={rrule} onChange={(e) => setRrule(e.target.value)} aria-label="Select recurrence frequency">
          <option value="">No repeat</option>
          <option value="FREQ=DAILY;INTERVAL=1">Daily</option>
          <option value="FREQ=WEEKLY;INTERVAL=1">Weekly</option>
          <option value="FREQ=MONTHLY;INTERVAL=1">Monthly</option>
          <option value="FREQ=YEARLY;INTERVAL=1">Yearly</option>
        </select>
        <button className="bg-slate-900 text-white rounded px-4 py-2">Add chore</button>
      </form>
      {chores.length === 0 ? (
        <p className="p-3 text-slate-500 text-sm">No chores yet.</p>
      ) : (
        <VirtualizedList
          items={chores}
          itemHeight={60}
          height={Math.min(chores.length * 60, 400)}
          renderItem={(c) => (
            <div className="p-3 flex justify-between items-center border-b">
              <div>
                <div className="font-semibold">{c.title} <span className="text-xs text-slate-500">· {c.status}</span>{c.rrule ? ' 🔄' : ''}</div>
                <div className="text-xs text-slate-500">Assignee: {c.current_assignee ?? '—'}{c.rrule ? ` · repeats ${c.rrule.split(';')[0].replace('FREQ=', '').toLowerCase()}` : ''}</div>
              </div>
              {c.status !== 'done' && <button onClick={() => complete(c.id)} className="border rounded px-2 py-1 text-xs">Mark done</button>}
            </div>
          )}
        />
      )}
    </div>
  );
}

function RulesTab({ propertyId }: { propertyId: string }) {
  const [rules, setRules] = useState<any[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [signed, setSigned] = useState<Record<string, boolean>>({});

  async function load() {
    const supabase = createClient();
    const { data } = await supabase.from('house_rules').select('*').eq('property_id', propertyId).order('created_at', { ascending: false }) as { data: any };
    setRules(data ?? []);
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const { data: sigs } = await supabase.from('rule_signatures').select('rule_id').eq('user_id', user.id) as { data: any };
      const map: Record<string, boolean> = {};
      (sigs ?? []).forEach((s: any) => { map[s.rule_id] = true; });
      setSigned(map);
    }
  }
  useEffect(() => { load(); }, [propertyId]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from('house_rules').insert({ property_id: propertyId, title, body, created_by: user?.id });
    if (error) { alert(error.message); return; }
    setTitle(''); setBody('');
    load();
  }

  async function sign(ruleId: string) {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase.from('rule_signatures').insert({ rule_id: ruleId, user_id: user.id });
    if (error) { alert(error.message); return; }
    setSigned((p) => ({ ...p, [ruleId]: true }));
  }

  return (
    <div>
      <form onSubmit={create} className="space-y-2 mb-4">
        <input className="w-full border rounded p-2" placeholder="Rule title" value={title} onChange={(e) => setTitle(e.target.value)} required />
        <textarea className="w-full border rounded p-2" placeholder="Rule body" value={body} onChange={(e) => setBody(e.target.value)} required rows={4} />
        <button className="bg-slate-900 text-white rounded px-4 py-2">Publish rule</button>
      </form>
      <ul className="space-y-3">
        {rules.map((r) => (
          <li key={r.id} className="border rounded p-3">
            <div className="font-semibold">{r.title} <span className="text-xs text-slate-500">v{r.version}</span></div>
            <p className="text-sm text-slate-600 whitespace-pre-wrap mt-1">{r.body}</p>
            <div className="mt-2">
              {signed[r.id]
                ? <span className="text-xs text-green-600">✓ Signed by you</span>
                : <button onClick={() => sign(r.id)} className="border rounded px-2 py-1 text-xs">Sign</button>}
            </div>
          </li>
        ))}
        {rules.length === 0 && <li className="text-slate-500 text-sm">No house rules yet.</li>}
      </ul>
    </div>
  );
}

function SideBySideCompare({ propertyId, reports }: { propertyId: string; reports: any[] }) {
  const moveIn = reports.find((r) => r.type === 'move_in');
  const moveOut = reports.find((r) => r.type === 'move_out');
  const [inItems, setInItems] = useState<any[]>([]);
  const [outItems, setOutItems] = useState<any[]>([]);

  useEffect(() => {
    const supabase = createClient();
    if (moveIn) supabase.from('condition_report_items').select('*').eq('report_id', moveIn.id).then(({ data }: { data: any }) => setInItems(data ?? []));
    if (moveOut) supabase.from('condition_report_items').select('*').eq('report_id', moveOut.id).then(({ data }: { data: any }) => setOutItems(data ?? []));
  }, [moveIn?.id, moveOut?.id]);

  if (!moveIn || !moveOut) return null;

  // pair by area+item
  const pairs: { key: string; a?: any; b?: any }[] = [];
  const used = new Set<string>();
  for (const a of inItems) {
    const b = outItems.find((o) => o.area === a.area && o.item === a.item);
    pairs.push({ key: `${a.area}|${a.item}`, a, b });
    if (b) used.add(b.id);
  }
  for (const b of outItems) {
    if (used.has(b.id)) continue;
    pairs.push({ key: `${b.area}|${b.item}`, a: undefined, b });
  }

  return (
    <div className="mt-4 border rounded p-3">
      <h3 className="font-semibold text-sm mb-2">Side-by-side comparison (move-in vs move-out)</h3>
      <div className="space-y-4">
        {pairs.map((p) => (
          <div key={p.key} className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-600 mb-1">Move-in: {p.key}</div>
              <div className="flex gap-1 flex-wrap">
                {(p.a?.photo_paths ?? []).map((ph: string) => <ItemPhoto key={ph} path={ph} />)}
                {!(p.a?.photo_paths ?? []).length && <span className="text-xs text-slate-400">no photos</span>}
              </div>
              {p.a && <div className="text-xs mt-1">{p.a.condition} {p.a.ai_flag ? `· ${p.a.ai_flag}` : ''}</div>}
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-600 mb-1">Move-out: {p.key}</div>
              <div className="flex gap-1 flex-wrap">
                {(p.b?.photo_paths ?? []).map((ph: string) => <ItemPhoto key={ph} path={ph} />)}
                {!(p.b?.photo_paths ?? []).length && <span className="text-xs text-slate-400">no photos</span>}
              </div>
              {p.b && <div className="text-xs mt-1">{p.b.condition} {p.b.ai_flag ? `· ${p.b.ai_flag}` : ''}</div>}
            </div>
          </div>
        ))}
        {pairs.length === 0 && <p className="text-slate-500 text-sm">No items in either report.</p>}
      </div>
    </div>
  );
}
