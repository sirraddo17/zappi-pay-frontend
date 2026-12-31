import { useEffect, useState } from 'react';
import { addBuyPartner, getBuyPartners, removeBuyPartner } from '../../api';

const small = { width: 'auto', padding: '8px 12px' };
// Admin → New features: apps of the owner (Oreh) that may send people here
// to buy airtime or data. The key and the signing secret show only once.
export default function BuyPartnersPanel() {
  const [list, setList] = useState([]);
  const [f, setF] = useState({ name: 'Oreh', siteUrl: 'https://oreh.vercel.app', callbackUrl: 'https://oreh-api.sirraddo.com.ng/api/zappi/result' });
  const [made, setMade] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState('');
  useEffect(() => { getBuyPartners().then((d) => setList(d.partners)).catch((e) => setErr(e.message)); }, []);
  const run = async (fn) => { setErr(''); setBusy(true); try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const add = (e) => { e.preventDefault(); run(async () => { const d = await addBuyPartner(f); setMade(d); setList((l) => [d.partner, ...l]); }); };
  const copy = async (k, v) => { try { await navigator.clipboard.writeText(v); setCopied(k); } catch { /* select it by hand */ } };
  const field = (k, label) => <div className="field"><label htmlFor={`bp-${k}`}>{label}</label><input id={`bp-${k}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} required /></div>;
  return (
    <div className="card" style={{ margin: '0 0 16px' }}>
      <b>💬 Apps that can ask for airtime and data</b>
      <p style={{ fontSize: 13, color: 'var(--slate-400)' }}>Connect Oreh here, then paste both keys into Oreh → Admin → Keys → ZAPPI PAY. The app can only ask. People pay here with their own PIN.</p>
      {err && <p className="error-text" role="alert">{err}</p>}
      {list.map((p) => (
        <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderTop: '1px solid var(--slate-800)', alignItems: 'center' }}>
          <span style={{ minWidth: 0 }}><b>{p.name}</b> <small style={{ color: 'var(--slate-400)' }}>key …{p.keyHint} · {p.lastUsedAt ? `last used ${new Date(p.lastUsedAt).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}` : 'not used yet'}</small></span>
          <button type="button" className="btn btn-secondary" style={small} disabled={busy} onClick={() => { if (window.confirm(`Disconnect ${p.name}? People can no longer buy from it, and its key stops working.`)) run(async () => { setList((await removeBuyPartner(p.id)).partners); setMade(null); }); }}>Disconnect</button>
        </div>
      ))}
      {made ? (
        <div role="status" style={{ border: '1px solid var(--gold)', borderRadius: 10, padding: 12, marginTop: 8 }}>
          <b>Copy both now. They are shown only once.</b>
          {[['API key', made.apiKey], ['Signing secret', made.signingSecret]].map(([k, v]) => (
            <div key={k} style={{ marginTop: 10 }}><div style={{ fontSize: 13 }}>{k}</div><code style={{ wordBreak: 'break-all', fontSize: 12 }}>{v}</code><div><button type="button" className="btn btn-secondary" style={{ ...small, marginTop: 6 }} onClick={() => copy(k, v)}>{copied === k ? 'Copied ✓' : `Copy ${k.toLowerCase()}`}</button></div></div>
          ))}
          <p style={{ fontSize: 12, color: 'var(--slate-400)' }}>Never send these in a chat or a screenshot.</p>
          <button type="button" className="btn" style={small} onClick={() => setMade(null)}>I have saved them</button>
        </div>
      ) : (
        <form onSubmit={add} style={{ marginTop: 10 }}>{field('name', 'App name')}{field('siteUrl', 'Web address')}{field('callbackUrl', 'Where results are sent')}<button className="btn" style={small} disabled={busy}>Connect app</button></form>
      )}
    </div>
  );
}
