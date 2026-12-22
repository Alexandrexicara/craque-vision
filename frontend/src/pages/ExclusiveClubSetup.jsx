import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Building2, Upload, Save, Copy, ArrowLeft, ShieldCheck } from 'lucide-react';
import api from '../services/api';

export default function ExclusiveClubSetup() {
  const { user } = useAuth();
  const adminAccessOverride = Boolean(user?.admin_access_override);
  const [tenant, setTenant] = useState(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [sponsorUrl, setSponsorUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [billing, setBilling] = useState(null);
  const [billingLoading, setBillingLoading] = useState(false);

  const load = async () => {
    try {
      const { data } = await api.get('/club-tenants/me');
      setTenant(data.tenant);
      if (data.tenant) {
        setName(data.tenant.name || '');
        setSlug(data.tenant.slug || '');
        setSponsorUrl(data.tenant.sponsor_url || '');
      }
    } catch (e) {
      setError(e.response?.data?.error || 'Não foi possível carregar sua configuração.');
    } finally { setLoading(false); }
  };

  const refreshBilling = async () => {
    setBillingLoading(true);
    try {
      const { data } = await api.get('/club-tenants/me/billing-status');
      setBilling(data);
      return data;
    } catch (e) {
      setError(e.response?.data?.error || 'Não foi possível consultar os pagamentos.');
      return null;
    } finally { setBillingLoading(false); }
  };

  const startSetupPayment = async () => {
    if (adminAccessOverride) return;
    setError(''); setMessage(''); setBillingLoading(true);
    try {
      const { data } = await api.post('/club-tenants/me/setup-checkout');
      if (data.checkout_url) window.location.assign(data.checkout_url);
      else setMessage('Checkout da SumUp criado, mas o link não foi retornado.');
    } catch (e) {
      setError(e.response?.data?.error || 'Não foi possível iniciar o pagamento da implantação.');
      setBillingLoading(false);
    }
  };

  const startMaintenance = async () => {
    if (adminAccessOverride) return;
    setError(''); setMessage(''); setBillingLoading(true);
    try {
      const { data } = await api.post('/club-tenants/me/maintenance-subscription');
      if (data.authorization_url) window.location.assign(data.authorization_url);
      else setMessage(data.message || 'Assinatura mensal consultada.');
    } catch (e) {
      setError(e.response?.data?.error || 'Não foi possível iniciar a assinatura mensal.');
      setBillingLoading(false);
    }
  };

  useEffect(() => { load(); }, []);
  useEffect(() => { if (tenant) refreshBilling(); }, [tenant?.id]);

  const save = async (event) => {
    event.preventDefault();
    setError(''); setMessage(''); setSaving(true);
    try {
      if (!tenant) {
        const { data } = await api.post('/club-tenants/me', { name, slug });
        setTenant(data.tenant);
        setMessage(data.message || 'Configuração inicial criada.');
      } else {
        const { data } = await api.patch('/club-tenants/me/branding', { name, sponsor_url: sponsorUrl || null });
        setTenant(data.tenant);
        setMessage(data.message || 'Dados salvos.');
      }
      await load();
    } catch (e) {
      setError(e.response?.data?.error || 'Não foi possível salvar os dados.');
    } finally { setSaving(false); }
  };

  const upload = async (kind, file) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setError('Cada imagem pode ter no máximo 5 MB.'); return; }
    setError(''); setMessage(''); setUploading(kind);
    try {
      const body = new FormData(); body.append('image', file);
      const { data } = await api.post('/club-tenants/me/assets/' + kind, body);
      setTenant(data.tenant);
      setMessage(data.message);
    } catch (e) {
      setError(e.response?.data?.error || 'Falha ao enviar a imagem.');
    } finally { setUploading(''); }
  };

  const copyAddress = async () => {
    if (!tenant?.slug) return;
    const address = window.location.origin + '/clube/' + tenant.slug;
    try { await navigator.clipboard.writeText(address); setMessage('Endereço copiado. A página pública só ficará disponível após ativação.'); }
    catch { setMessage(address); }
  };

  if (loading) return <div className="min-h-screen flex items-center justify-center text-gray-300">Carregando configuração...</div>;

  return <div className="min-h-screen py-10"><div className="container mx-auto px-4 max-w-4xl">
    <Link to="/planos" className="inline-flex items-center gap-2 text-accent mb-7"><ArrowLeft size={18}/> Voltar aos planos</Link>
    <div className="card p-7 md:p-9">
      <div className="flex items-center gap-3 mb-3"><Building2 className="text-accent" size={30}/><h1 className="text-3xl font-bold text-white">Configuração do clube</h1></div>
      <p className="text-gray-400 mb-3">Cadastre os dados e personalize a identidade visual do seu ambiente exclusivo.</p>
      {adminAccessOverride && <div role="status" className="rounded-lg border border-amber-400/40 bg-amber-500/10 p-4 mb-6 text-sm text-amber-100"><strong>Acesso administrativo sem cobrança.</strong> Esta página usa e grava no tenant real pertencente à sua conta. O estado financeiro abaixo é o que está guardado; esta sessão não inicia checkouts nem altera pagamentos.</div>}
      <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 text-emerald-200 p-4 mb-7 text-sm">Benefício da plataforma exclusiva: atletas que se cadastrarem pelo endereço do seu clube poderão enviar vídeos gratuitamente e sem limite de quantidade. Os vídeos ficam vinculados à base do seu clube.</div>
      {error && <div className="rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 p-3 mb-5">{error}</div>}
      {message && <div className="rounded-lg bg-green-500/10 border border-green-500/30 text-green-300 p-3 mb-5">{message}</div>}
      <form onSubmit={save} className="grid gap-4 md:grid-cols-2">
        <label className="text-gray-300 text-sm md:col-span-2">Nome do clube
          <input value={name} onChange={e=>setName(e.target.value)} required minLength={2} maxLength={180} disabled={!!tenant} className="mt-2 w-full rounded-lg bg-primary-dark border border-gray-600 p-3 text-white disabled:opacity-70" placeholder="Ex.: Grêmio" />
        </label>
        <label className="text-gray-300 text-sm md:col-span-2">Endereço exclusivo (slug)
          <input value={slug} onChange={e=>setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,''))} required minLength={3} maxLength={80} disabled={!!tenant} className="mt-2 w-full rounded-lg bg-primary-dark border border-gray-600 p-3 text-white disabled:opacity-70" placeholder="gremio" />
          <span className="block mt-1 text-xs text-gray-500">Será usado no endereço /clube/{slug || 'seu-clube'}. Depois de criado, não poderá ser alterado nesta tela.</span>
        </label>
        {tenant && <label className="text-gray-300 text-sm md:col-span-2">Link do patrocinador (opcional)
          <input type="url" value={sponsorUrl} onChange={e=>setSponsorUrl(e.target.value)} className="mt-2 w-full rounded-lg bg-primary-dark border border-gray-600 p-3 text-white" placeholder="https://site-do-patrocinador.com.br" />
        </label>}
        <div className="md:col-span-2"><button disabled={saving} className="btn-primary rounded-lg px-6 py-3 inline-flex items-center gap-2 disabled:opacity-50"><Save size={18}/>{saving ? 'Salvando...' : tenant ? 'Salvar dados' : 'Criar configuração'}</button></div>
      </form>
      {tenant && <div className="mt-8 border-t border-gray-700 pt-7">
        <h2 className="text-xl font-bold text-white mb-2">Identidade visual</h2>
        <p className="text-gray-400 text-sm mb-5">Imagens JPG, PNG ou WebP de até 5 MB. Cada arquivo é enviado para uma pasta própria do clube.</p>
        <div className="grid gap-5 md:grid-cols-3">
          {[['logo','Logotipo','logo_url'],['cover','Imagem de capa','cover_url'],['sponsor','Imagem do patrocinador','sponsor_image_url']].map(([kind,label,field])=><div key={kind} className="rounded-xl bg-primary-dark/60 border border-gray-700 p-4">
            <h3 className="text-white font-semibold mb-3">{label}</h3>
            {tenant[field] ? <img src={tenant[field]} alt={label} className="w-full h-32 object-contain rounded-lg mb-3 bg-black/20"/> : <div className="w-full h-32 rounded-lg border border-dashed border-gray-600 flex items-center justify-center text-gray-500 mb-3">Sem imagem</div>}
            <label className={`btn-secondary rounded-lg px-3 py-2 flex items-center justify-center gap-2 text-sm ${uploading ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>{uploading===kind ? 'Enviando...' : <><Upload size={16}/> Enviar imagem</>}<input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={uploading!==''} onChange={e=>upload(kind,e.target.files?.[0])}/></label>
          </div>)}
        </div>
        <div className="mt-6 rounded-lg border border-yellow-500/30 bg-yellow-500/5 p-4 text-yellow-200 text-sm flex gap-3"><ShieldCheck size={20} className="shrink-0"/><span>Status real do tenant: <strong>{tenant.status}</strong>. Esta configuração não altera automaticamente a ativação nem libera a captação pública de atletas.</span></div>
        <section className="mt-8 border-t border-gray-700 pt-7">
          <h2 className="text-xl font-bold text-white mb-2">Contratação e pagamentos</h2>
          <p className="text-gray-400 text-sm mb-5">Estado financeiro persistido na plataforma. A sessão administrativa não gera cobrança, checkout nem assinatura recorrente; o endereço público continua sujeito ao estado real de ativação.</p>
          {billing && <div className="grid gap-3 md:grid-cols-2 mb-5">
            <div className="rounded-lg border border-gray-700 bg-primary-dark/50 p-4">
              <p className="text-gray-400 text-sm">Implantação — SumUp</p>
              <p className="text-white text-2xl font-bold">R$ {Number(billing.setup.amount).toLocaleString('pt-BR', {minimumFractionDigits:2})}</p>
              <p className="text-sm text-gray-300 mt-1">Situação real: {billing.setup.status === 'paid' ? 'Pago' : billing.setup.status === 'review' ? 'Em análise' : billing.setup.status}</p>
              {billing.setup.status !== 'paid' && !adminAccessOverride && <button onClick={startSetupPayment} disabled={billingLoading} className="btn-primary rounded-lg px-4 py-2 mt-3 disabled:opacity-50">{billingLoading ? 'Aguarde...' : 'Pagar implantação pela SumUp'}</button>}
            </div>
            <div className="rounded-lg border border-gray-700 bg-primary-dark/50 p-4">
              <p className="text-gray-400 text-sm">Manutenção mensal — Mercado Pago</p>
              <p className="text-white text-2xl font-bold">R$ {Number(billing.maintenance.amount).toLocaleString('pt-BR', {minimumFractionDigits:2})}/mês</p>
              <p className="text-sm text-gray-300 mt-1">Situação real: {billing.maintenance.overdue ? 'Cobrança em atraso' : billing.maintenance.status}</p>
              {billing.maintenance.status !== 'authorized' && !adminAccessOverride && <button onClick={startMaintenance} disabled={billingLoading} className="btn-secondary rounded-lg px-4 py-2 mt-3 disabled:opacity-50">{billingLoading ? 'Aguarde...' : 'Autorizar manutenção no Mercado Pago'}</button>}
            </div>
          </div>}
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={refreshBilling} disabled={billingLoading} className="btn-secondary rounded-lg px-4 py-2 disabled:opacity-50">{billingLoading ? 'Consultando...' : 'Consultar estado financeiro real'}</button>
            {billing && <span className="text-sm text-gray-300">Status do ambiente: <strong className="text-white">{billing.status}</strong>{billing.activated ? ' — plataforma ativa' : ' — ainda não ativada'}{adminAccessOverride ? ' · acesso administrativo sem cobrança; nenhum pagamento foi iniciado' : ''}</span>}
          </div>
          <p className="text-gray-500 text-xs mt-3">Não informe nem compartilhe tokens bancários nesta tela. As credenciais ficam somente no ambiente seguro do backend.</p>
        </section>
        <button onClick={copyAddress} className="mt-5 btn-secondary rounded-lg px-5 py-3 inline-flex items-center gap-2"><Copy size={17}/> Copiar endereço reservado</button>
      </div>}
    </div>
  </div></div>;
}
