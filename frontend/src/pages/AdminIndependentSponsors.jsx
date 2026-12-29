import { useCallback, useEffect, useState } from 'react';
import api from '../services/api';

export default function AdminIndependentSponsors() {
  const [items, setItems] = useState([]);
  const [dates, setDates] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try { const r = await api.get('/independent-sponsors/admin'); setItems(r.data); }
    catch (e) { setError(e.response?.data?.error || 'Não foi possível carregar os patrocinadores.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const update = async (id, status) => {
    setBusy(id); setError('');
    try {
      const paid_until = dates[id] || new Date(Date.now() + 30 * 86400000).toISOString().slice(0,10);
      await api.patch(`/independent-sponsors/admin/${id}/status`, { status, paid_until: status === 'active' ? new Date(`${paid_until}T23:59:59`).toISOString() : null });
      await load();
    } catch (e) { setError(e.response?.data?.error || 'Não foi possível atualizar o patrocinador.'); }
    finally { setBusy(null); }
  };
  const statusLabel = { pending_payment: 'Aguardando pagamento', active: 'Ativo', suspended: 'Suspenso', expired: 'Expirado' };
  return <div className="min-h-[70vh] bg-primary px-4 py-10 text-white"><div className="mx-auto max-w-5xl">
    <h1 className="mb-2 text-3xl font-black">Patrocinadores independentes</h1>
    <p className="mb-6 text-gray-400">Controle a ativação após a confirmação do pagamento mensal de R$ 5.000.</p>
    {error && <div className="mb-4 rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-red-200">{error}</div>}
    {loading ? <p className="text-gray-400">Carregando...</p> : items.length === 0 ? <div className="card p-6 text-gray-300">Nenhum patrocinador cadastrado ainda.</div> :
      <div className="space-y-4">{items.map(s => <section key={s.id} className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-xl font-bold">{s.company_name}</h2><p className="text-sm text-gray-300">{s.name} · {s.email}</p><p className="mt-2 text-sm text-accent">{statusLabel[s.status] || s.status}</p>{s.paid_until && <p className="text-xs text-gray-400">Pago até {new Date(s.paid_until).toLocaleDateString('pt-BR')}</p>}</div>
          {s.image_url && <a href={s.destination_url} target="_blank" rel="noreferrer"><img src={s.image_url} alt={s.company_name} className="h-20 w-32 rounded-lg object-cover"/></a>}
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-white/10 pt-4">
          <label className="text-sm text-gray-300">Ativar até
            <input type="date" min={new Date().toISOString().slice(0,10)} value={dates[s.id] || new Date(Date.now()+30*86400000).toISOString().slice(0,10)} onChange={e => setDates(p => ({...p,[s.id]:e.target.value}))} className="mt-1 block rounded-lg border border-white/20 bg-black/30 p-2 text-white"/>
          </label>
          <button disabled={busy === s.id} onClick={() => update(s.id,'active')} className="rounded-lg bg-green-600 px-4 py-2 font-bold text-white disabled:opacity-50">{busy === s.id ? 'Salvando...' : 'Confirmar pagamento e ativar'}</button>
          <button disabled={busy === s.id} onClick={() => update(s.id,'suspended')} className="rounded-lg border border-red-400/50 px-4 py-2 text-red-200 disabled:opacity-50">Suspender</button>
        </div>
      </section>)}</div>}
  </div></div>;
}
