import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Eye, EyeOff, ImagePlus, LogIn, Megaphone, UploadCloud } from 'lucide-react';
import api from '../services/api';

const TOKEN_KEY = 'independent_sponsor_token';
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const SUMUP_SDK = 'https://gateway.sumup.com/gateway/ecom/card/v2/sdk.js';

export default function IndependentSponsor() {
  const [mode, setMode] = useState('register');
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || '');
  const [sponsor, setSponsor] = useState(null);
  const [form, setForm] = useState({ name: '', company_name: '', email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [ad, setAd] = useState({ title: '', destination_url: '' });
  const [image, setImage] = useState(null);
  const [checkoutId, setCheckoutId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const widgetRef = useRef(null);
  const auth = { headers: { Authorization: `Bearer ${token}` } };

  useEffect(() => {
    if (!token) return;
    api.get('/independent-sponsors/me', auth)
      .then(r => setSponsor(r.data.sponsor))
      .catch(() => { localStorage.removeItem(TOKEN_KEY); setToken(''); setSponsor(null); });
  }, []);

  useEffect(() => {
    if (!checkoutId) return undefined;
    let cancelled = false;
    const mount = () => {
      if (cancelled || !window.SumUpCard || !widgetRef.current) return;
      widgetRef.current.innerHTML = '';
      window.SumUpCard.mount({
        id: 'sumup-card', checkoutId, email: sponsor?.email, country: 'BR', locale: 'pt-BR',
        amount: '1.00', currency: 'BRL',
        onResponse: async (type) => {
          if (type === 'sent') { setBusy(true); setError(''); setMessage('Aguarde a confirmação segura da SumUp...'); }
          if (type === 'error' || type === 'fail') { setBusy(false); setError('Não foi possível autorizar o cartão. Confira os dados ou tente novamente.'); }
          if (type === 'success') {
            setBusy(true); setError(''); setMessage('Autorização recebida. Confirmando o cartão e o primeiro pagamento de R$ 5.000...');
            try {
              const r = await api.get(`/independent-sponsors/checkout/${encodeURIComponent(checkoutId)}/confirm`, auth);
              if (r.data.sponsor) setSponsor(r.data.sponsor);
              if (r.data.status === 'active') { setMessage('Pagamento confirmado. Seu patrocínio mensal está ativo.'); setCheckoutId(''); }
              else if (r.data.status === 'failed') { setError('A SumUp não confirmou o pagamento. Você pode tentar novamente.'); setCheckoutId(''); }
              else setMessage('Pagamento em processamento pela SumUp. Use “Atualizar status do pagamento” em instantes.');
            } catch (e) { setError(e.response?.data?.error || 'Não foi possível confirmar o pagamento. Atualize o status em instantes.'); }
            finally { setBusy(false); }
          }
        }
      });
    };
    if (window.SumUpCard) mount();
    else {
      let script = document.querySelector(`script[src="${SUMUP_SDK}"]`);
      if (!script) { script = document.createElement('script'); script.src = SUMUP_SDK; script.async = true; document.body.appendChild(script); }
      script.addEventListener('load', mount);
      script.addEventListener('error', () => setError('Não foi possível carregar o checkout seguro da SumUp. Atualize a página e tente novamente.'));
    }
    return () => { cancelled = true; try { widgetRef.current?.querySelector('iframe')?.remove(); } catch {} };
  }, [checkoutId]);

  const change = e => setForm(p => ({ ...p, [e.target.name]: e.target.value }));
  const startCheckout = async authToken => {
    const r = await api.post('/independent-sponsors/checkout', {}, { headers: { Authorization: 'Bearer ' + authToken } });
    if (r.data.status === 'active') {
      const updated = await api.get('/independent-sponsors/me', { headers: { Authorization: 'Bearer ' + authToken } });
      setSponsor(updated.data.sponsor); setMessage('Pagamento confirmado. Seu patrocínio mensal está ativo.'); return;
    }
    if (r.data.status === 'processing') { setMessage('Pagamento em processamento pela SumUp. Atualize o status em instantes.'); return; }
    setCheckoutId(r.data.checkout_id);
    setMessage('Preencha o formulário seguro da SumUp. A autorização de R$ 1 para salvar o cartão é estornada pela SumUp; depois será feita a primeira cobrança mensal de R$ 5.000.');
  };

  const submitAccount = async e => {
    e.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const endpoint = mode === 'register' ? '/independent-sponsors/register' : '/independent-sponsors/login';
      const payload = mode === 'register' ? form : { email: form.email, password: form.password };
      const r = await api.post(endpoint, payload);
      localStorage.setItem(TOKEN_KEY, r.data.token); setToken(r.data.token); setSponsor(r.data.sponsor);
      if (mode === 'register') { setMessage('Cadastro criado. Preparando o checkout seguro da SumUp...'); await startCheckout(r.data.token); }
      else setMessage(r.data.message || 'Acesso realizado.');
    } catch (e) { setError(e.response?.data?.error || 'Não foi possível concluir. Tente novamente.'); }
    finally { setBusy(false); }
  };

  const saveAd = async e => {
    e.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const data = new FormData(); data.append('image', image); data.append('title', ad.title); data.append('destination_url', ad.destination_url);
      const r = await api.put('/independent-sponsors/advertisement', data, auth);
      setSponsor(r.data.sponsor); setMessage(r.data.message);
    } catch (e) { setError(e.response?.data?.error || 'Não foi possível publicar o anúncio.'); }
    finally { setBusy(false); }
  };

  const refreshStatus = async () => {
    try {
      const r = await api.get('/independent-sponsors/me', auth); setSponsor(r.data.sponsor);
      if (r.data.sponsor.status === 'active') setMessage('Pagamento confirmado. Seu patrocínio mensal está ativo.');
    } catch { setError('Não foi possível atualizar o status.'); }
  };
  const logout = () => { localStorage.removeItem(TOKEN_KEY); setToken(''); setSponsor(null); setCheckoutId(''); setMode('login'); setMessage(''); setError(''); };
  const active = sponsor?.status === 'active' && sponsor?.paid_until && new Date(sponsor.paid_until) > new Date();

  return <div className="min-h-[70vh] bg-primary px-4 py-12 text-white">
    <div className="mx-auto max-w-3xl">
      <div className="mb-8 text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/10 text-accent"><Megaphone size={30}/></div>
        <h1 className="text-3xl font-black sm:text-4xl">Seja um patrocinador</h1>
        <p className="mt-3 text-gray-300">Divulgue sua empresa para a comunidade Craque Vision.</p>
        <p className="mt-4 text-3xl font-black text-accent">{money.format(5000)} <span className="text-base font-medium text-gray-300">/ mês</span></p>
      </div>

      {message && <div role="status" className="mb-5 rounded-xl border border-green-500/40 bg-green-950/40 p-4 text-green-200">{message}</div>}
      {error && <div role="alert" className="mb-5 rounded-xl border border-red-500/40 bg-red-950/40 p-4 text-red-200">{error}</div>}

      {!sponsor ? <div className="card mx-auto max-w-xl p-6 sm:p-8">
        <div className="mb-6 flex gap-2">
          <button onClick={() => setMode('register')} className={`flex-1 rounded-lg px-3 py-3 font-bold ${mode === 'register' ? 'bg-accent text-black' : 'bg-white/5 text-gray-300'}`}>Criar cadastro</button>
          <button onClick={() => setMode('login')} className={`flex-1 rounded-lg px-3 py-3 font-bold ${mode === 'login' ? 'bg-accent text-black' : 'bg-white/5 text-gray-300'}`}>Já tenho conta</button>
        </div>
        <form onSubmit={submitAccount} className="space-y-4">
          {mode === 'register' && <>
            <label className="block text-sm text-gray-300">Nome do responsável<input name="name" value={form.name} onChange={change} required className="mt-1 w-full rounded-lg border border-white/15 bg-black/30 p-3 text-white"/></label>
            <label className="block text-sm text-gray-300">Nome da empresa<input name="company_name" value={form.company_name} onChange={change} required className="mt-1 w-full rounded-lg border border-white/15 bg-black/30 p-3 text-white"/></label>
          </>}
          <label className="block text-sm text-gray-300">E-mail<input type="email" name="email" value={form.email} onChange={change} required autoComplete="email" className="mt-1 w-full rounded-lg border border-white/15 bg-black/30 p-3 text-white"/></label>
          <label className="block text-sm text-gray-300">Senha<div className="relative mt-1"><input type={showPassword ? 'text' : 'password'} name="password" value={form.password} onChange={change} minLength={8} required autoComplete={mode === 'register' ? 'new-password' : 'current-password'} className="w-full rounded-lg border border-white/15 bg-black/30 p-3 pr-12 text-white"/><button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} aria-pressed={showPassword} className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-lg text-gray-300 transition hover:text-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">{showPassword ? <EyeOff size={20}/> : <Eye size={20}/>}</button></div></label>
          <button disabled={busy} className="btn-primary flex w-full items-center justify-center gap-2 py-3 disabled:opacity-50">{mode === 'register' ? <Building2 size={18}/> : <LogIn size={18}/>} {busy ? 'Aguarde...' : mode === 'register' ? 'Criar cadastro de patrocinador' : 'Entrar'}</button>
        </form>
        <p className="mt-4 text-xs text-gray-400">Após criar seu cadastro, você autorizará o cartão no checkout seguro SumUp para o patrocínio mensal recorrente de R$ 5.000.</p>
      </div> : <div className="card p-6 sm:p-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-sm text-gray-400">Conta de patrocinador</p><h2 className="text-2xl font-bold">{sponsor.company_name}</h2><p className="text-sm text-gray-400">{sponsor.email}</p></div>
          <button onClick={logout} className="rounded-lg border border-white/20 px-4 py-2 text-sm text-gray-200 hover:bg-white/5">Sair</button>
        </div>
        <div className={`mb-6 rounded-xl border p-4 ${active ? 'border-green-500/40 bg-green-950/30' : 'border-amber-500/40 bg-amber-950/30'}`}>
          <p className="font-bold">{active ? 'Patrocínio ativo' : 'Aguardando confirmação do pagamento'}</p>
          <p className="mt-1 text-sm text-gray-300">{active ? `Seu anúncio pode ser publicado. Período pago até ${new Date(sponsor.paid_until).toLocaleDateString('pt-BR')}.` : 'Autorize seu cartão pela SumUp para concluir a cobrança mensal de R$ 5.000.'}</p>
          {active && sponsor.card_last4 && <p className="mt-1 text-xs text-gray-400">Cartão SumUp terminado em {sponsor.card_last4}</p>}
        </div>
        {!active && !checkoutId && <button type="button" disabled={busy} onClick={async () => { setBusy(true); setError(''); try { await startCheckout(token); } catch (e) { setError(e.response?.data?.error || 'Não foi possível iniciar o checkout SumUp.'); } finally { setBusy(false); } }} className="btn-primary mb-3 w-full py-3 disabled:opacity-50">{busy ? 'Preparando SumUp...' : 'Pagar R$ 5.000/mês com SumUp'}</button>}
        {checkoutId && <div className="mb-5 rounded-xl border border-white/15 bg-black/20 p-4"><p className="mb-3 text-sm text-gray-300">Checkout seguro da SumUp. A autorização de R$ 1 para salvar o cartão é estornada pela SumUp; a primeira cobrança do patrocínio é de R$ 5.000.</p><div id="sumup-card" ref={widgetRef} className="min-h-24"/><button type="button" onClick={() => setCheckoutId('')} className="mt-3 text-sm text-gray-400 underline">Cancelar</button></div>}
        {!active && <button type="button" onClick={refreshStatus} className="mb-5 w-full rounded-lg border border-white/20 px-4 py-2 text-sm">Atualizar status do pagamento</button>}
        {active && <form onSubmit={saveAd} className="space-y-4">
          <h3 className="flex items-center gap-2 text-xl font-bold"><ImagePlus size={21}/> Anúncio da empresa</h3>
          <label className="block text-sm text-gray-300">Título (opcional)<input value={ad.title} onChange={e => setAd(p => ({...p,title:e.target.value}))} className="mt-1 w-full rounded-lg border border-white/15 bg-black/30 p-3 text-white" placeholder={sponsor.company_name}/></label>
          <label className="block text-sm text-gray-300">Link de destino (site, rede social ou WhatsApp)<input type="url" value={ad.destination_url} onChange={e => setAd(p => ({...p,destination_url:e.target.value}))} required className="mt-1 w-full rounded-lg border border-white/15 bg-black/30 p-3 text-white" placeholder="https://wa.me/55..."/></label>
          <label className="block text-sm text-gray-300">Imagem de divulgação (JPG, PNG, WebP ou GIF; até 5 MB)<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e => setImage(e.target.files?.[0] || null)} required className="mt-2 block w-full text-sm text-gray-300 file:mr-3 file:rounded-lg file:border-0 file:bg-accent file:px-4 file:py-2 file:font-bold file:text-black"/></label>
          <button disabled={busy || !image} className="btn-primary flex w-full items-center justify-center gap-2 py-3 disabled:opacity-50"><UploadCloud size={18}/>{busy ? 'Enviando...' : 'Salvar e publicar anúncio'}</button>
          {sponsor.image_url && <div className="mt-4"><p className="mb-2 text-sm text-gray-400">Imagem cadastrada</p><a href={sponsor.destination_url} target="_blank" rel="noreferrer"><img src={sponsor.image_url} alt={sponsor.company_name} className="max-h-56 rounded-xl object-contain"/></a></div>}
        </form>}
      </div>}
      <p className="mt-8 text-center text-sm text-gray-400">Dúvidas? <Link to="/contato" className="text-accent underline">Fale com a Craque Vision</Link>.</p>
    </div>
  </div>;
}
