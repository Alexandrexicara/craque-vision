import { useEffect, useState } from 'react';
import api from '../services/api';

const labels = {
  pending_payment: 'Aguardando pagamento SumUp',
  active: 'Assinatura ativa',
  suspended: 'Suspenso',
  expired: 'Assinatura encerrada'
};

export default function AdminIndependentSponsors() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/independent-sponsors/admin')
      .then(r => setItems(Array.isArray(r.data) ? r.data : []))
      .catch(e => setError(e.response?.data?.error || 'Não foi possível carregar os patrocinadores.'))
      .finally(() => setLoading(false));
  }, []);

  return <div className="min-h-[70vh] bg-primary px-4 py-10 text-white">
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-2 text-3xl font-black">Patrocinadores independentes</h1>
      <p className="mb-6 text-gray-400">A confirmação, renovação mensal e suspensão são controladas pelos pagamentos SumUp.</p>
      {error && <div className="mb-4 rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-red-200">{error}</div>}
      {loading ? <p className="text-gray-400">Carregando...</p> : items.length === 0
        ? <div className="card p-6 text-gray-300">Nenhum patrocinador cadastrado ainda.</div>
        : <div className="space-y-4">{items.map(s => <section key={s.id} className="card p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold">{s.company_name}</h2>
              <p className="text-sm text-gray-300">{s.name} · {s.email}</p>
              <p className="mt-2 text-sm text-accent">{labels[s.status] || s.status}</p>
              {s.paid_until && <p className="text-xs text-gray-400">Pago até {new Date(s.paid_until).toLocaleDateString('pt-BR')}</p>}
              {s.sumup_subscription_status && <p className="text-xs text-gray-500">SumUp: {s.sumup_subscription_status}</p>}
              {s.sumup_payment_instrument_last4 && <p className="text-xs text-gray-500">Cartão terminado em {s.sumup_payment_instrument_last4}</p>}
              {s.payment_provider && <p className="text-xs text-gray-500">Provedor: {s.payment_provider}</p>}
            </div>
            {s.image_url && <a href={s.destination_url} target="_blank" rel="noreferrer"><img src={s.image_url} alt={s.company_name} className="h-20 w-32 rounded-lg object-cover"/></a>}
          </div>
        </section>)}</div>}
    </div>
  </div>;
}
