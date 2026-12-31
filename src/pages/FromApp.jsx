import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { cancelBuyRequest, getBuyRequest, getOrder, getPricing, getVtpassServices, getVtpassVariations, purchase } from '../api';
import { clearAfterLogin } from '../lib/afterLogin';
import { cached } from '../lib/cache';
import { detectNetwork, networkOf, NETWORK_STYLE } from '../lib/network';
import { useAuth } from '../context/AuthContext';
import PinConfirm from '../components/PinConfirm';
import PlanGrid, { friendlyPlanName, planWarning } from '../components/PlanGrid';
import ServiceNotices, { useAppInfo, pausedFor } from '../components/ServiceNotices';
import TestModeBanner from '../components/TestModeBanner';
import { BalanceCheck, NetChips, Summary, SvcHero, naira, useWalletBalance } from '../components/ServiceKit';
import { priceFor } from './Buy';

const NOT_PHONE_DATA = ['spectranet', 'smile-direct', 'swift-4g', 'ipnx'];
const END = {
  DONE: ['Sent ✓', 'var(--green-500)', 'It was delivered.'],
  PROCESSING: ['On its way…', 'var(--gold)', 'The network is still confirming it. If it fails, the money comes back to your wallet by itself.'],
  FAILED: ['It did not go through', 'var(--red-500)', 'Your money is back in your wallet.'],
  CANCELLED: ['Cancelled', 'var(--slate-300)', 'Nothing was paid.'],
  EXPIRED: ['This request has expired', 'var(--red-500)', 'Nothing was paid. Start again in the app.'],
};

// /from-app/:id: another app of ours (Oreh) asked for airtime or data.
// The number and the airtime amount can't be changed here, and nothing is
// paid until the person confirms with their PIN.
export default function FromApp() {
  const { id } = useParams();
  const { refreshCustomer } = useAuth();
  const appInfo = useAppInfo();
  const [r, setR] = useState(null);
  const [err, setErr] = useState('');
  const [nets, setNets] = useState([]);
  const [net, setNet] = useState('');
  const [plans, setPlans] = useState([]);
  const [code, setCode] = useState('');
  const [pricing, setPricing] = useState(null);
  const [pinOpen, setPinOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [balance, reloadBalance] = useWalletBalance();
  const data = r?.service === 'DATA';
  const open = r?.status === 'OPEN';

  const load = () => getBuyRequest(id).then((d) => { setR(d.request); setErr(''); }).catch((e) => setErr(e.message));
  useEffect(() => { clearAfterLogin(); load(); getPricing().then(setPricing).catch(() => setErr('The price could not be loaded. Check your network and open this page again.')); }, [id]);

  // Still being confirmed by the network: look again every few seconds.
  useEffect(() => {
    if (r?.status !== 'PROCESSING') return undefined;
    const t = setInterval(() => { if (r.orderId) getOrder(r.orderId).catch(() => {}).then(load); }, 6000);
    return () => clearInterval(t);
  }, [r?.status, r?.orderId]);

  useEffect(() => {
    if (!open) return;
    const kind = data ? 'data' : 'airtime';
    cached(`services:${kind}:${kind}`, () => getVtpassServices(kind), (d) => {
      const list = (Array.isArray(d.content) ? d.content : []).filter((p) => networkOf(p.serviceID) && !NOT_PHONE_DATA.includes(p.serviceID));
      setNets(list);
      const want = r.network || detectNetwork(r.phone);
      const best = list.find((p) => networkOf(p.serviceID) === want && !/sme|gift|corporate/i.test(p.serviceID)) || list.find((p) => networkOf(p.serviceID) === want);
      setNet((n) => n || best?.serviceID || '');
    }, 24 * 60 * 60 * 1000).catch((e) => setErr(e.message));
  }, [open, data]);

  useEffect(() => {
    setCode(''); setPlans([]);
    if (!open || !data || !net) return undefined;
    let live = true;
    cached(`plans:${net}`, () => getVtpassVariations(net), (d) => { if (live) setPlans((d.content?.varations || d.content?.variations || []).filter((v) => Number(v.variation_amount) > 0)); }, 6 * 60 * 60 * 1000).catch((e) => { if (live) setErr(e.message); });
    return () => { live = false; };
  }, [open, data, net]);

  const plan = plans.find((v) => v.variation_code === code);
  const face = data ? Number(plan?.variation_amount || 0) : Number(r?.amount || 0);
  const price = priceFor(face, r?.service, pricing);
  const need = price.total;
  const short = balance != null && need > balance;
  const paused = r ? pausedFor(appInfo, r.service) : null;
  const style = NETWORK_STYLE[networkOf(net)];
  const what = r ? `${data ? (plan ? friendlyPlanName(plan) : 'Data') : `${naira(face)} airtime`} for ${r.phone}` : '';

  async function pay(auth) {
    try {
      await purchase({ service: r.service, serviceID: net, variationCode: data ? code : undefined, billersCode: r.phone, phone: r.phone, amount: face, buyRequest: r.id, ...auth });
      setPinOpen(false);
    } finally { reloadBalance(); refreshCustomer?.(); await load(); }
  }
  async function cancel() {
    setErr(''); setBusy(true);
    try { await cancelBuyRequest(r.id); await load(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  const end = r && !open ? END[r.status] || END.PROCESSING : null;
  return (
    <div className="app-shell" style={{ paddingBottom: 40 }}>
      <SvcHero back="/" backLabel="Home" icon={data ? '📶' : '📱'} color="#0D9488" title={r ? `${data ? 'Data' : 'Airtime'} for ${r.phone}` : 'Request'} sub={r ? `${r.app} sent you here to pay. It comes from your ZAPPI PAY wallet.` : err ? '' : 'Loading…'} />
      <TestModeBanner />
      {r && open && <ServiceNotices service={r.service} />}
      {err && <p className="error-text" role="alert" style={{ margin: '0 16px 10px' }}>{err}</p>}
      {!r && err && <Link to="/" className="btn" style={{ margin: '0 16px', display: 'block', textAlign: 'center', textDecoration: 'none' }}>Go home</Link>}

      {r && open && (
        <>
          <div className="card">
            {nets.length > 0 && <div className="field"><label>Network</label><NetChips items={nets.map((p) => ({ key: p.serviceID, net: networkOf(p.serviceID), label: p.name.replace(/\s*\b(Airtime|VTU|Data)\b/gi, '').trim() || p.name }))} value={net} onChange={setNet} /></div>}
            {data && net && (plans.length ? <div className="field" style={{ marginBottom: 0 }}><label>Data plan</label><PlanGrid variations={plans} value={code} onChange={setCode} priceOf={(b) => ({ base: Number(b), total: priceFor(b, 'DATA', pricing).total })} /></div> : <p className="empty-state">Loading plans…</p>)}
          </div>
          {face > 0 && (
            <div style={{ margin: '0 16px 12px' }}>
              <Summary rows={[['Phone number', r.phone], style && ['Network', style.name], data ? ['Plan', friendlyPlanName(plan)] : ['Airtime', naira(face)], price.markedUp > face && ['Service charge', naira(price.markedUp - face)], price.discount > 0 && [`Discount (${price.discountPct}%)`, `−${naira(price.discount)}`, 'good']]} total={naira(need)} />
              <BalanceCheck balance={balance} need={need} />
            </div>
          )}
          <div style={{ margin: '0 16px', display: 'grid', gap: 8 }}>
            <button type="button" className="btn" disabled={!pricing || !net || !face || short || busy || Boolean(paused)} onClick={() => { setErr(''); setPinOpen(true); }}>{paused ? 'Paused for maintenance' : face ? `Pay ${naira(need)}` : 'Choose a plan'}</button>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={cancel}>Cancel</button>
            {short && <p style={{ fontSize: 13, color: 'var(--slate-400)', margin: 0 }}>Add money to your wallet, then open this page again from {r.app}. The request waits for 24 hours.</p>}
          </div>
        </>
      )}

      {end && (
        <>
          <div className="card" role="status">
            <b style={{ fontSize: 18, color: end[1] }}>{end[0]}</b>
            <p style={{ margin: '6px 0 0', color: 'var(--slate-300)' }}>{r.amount ? `${naira(r.amount)} ${data ? 'data' : 'airtime'} for ${r.phone}. ` : ''}{end[2]}</p>
          </div>
          <div style={{ margin: '0 16px', display: 'grid', gap: 8 }}>
            <a className="btn" href={r.returnUrl} style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }}>Back to {r.app}</a>
            {r.orderId && <Link to={`/orders/${r.orderId}`} className="btn btn-secondary" style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }}>See receipt</Link>}
          </div>
        </>
      )}

      <PinConfirm
        open={pinOpen}
        summary={`Pay ${naira(need)} · ${what}`}
        details={r ? { rows: [['Phone number', r.phone], ['Network', style?.name || net], data ? ['Plan', plan ? friendlyPlanName(plan) : ''] : ['Airtime', naira(face)]], total: naira(need) } : undefined}
        notice={plan && planWarning(plan.name, plan) ? <div className="plan-warn-box" role="alert">⚠️ {planWarning(plan.name, plan)}. Check this is the plan you want.</div> : null}
        onSubmit={pay}
        onError={(e) => setErr(e.message || 'It was not paid.')}
        onClose={() => setPinOpen(false)}
      />
    </div>
  );
}
