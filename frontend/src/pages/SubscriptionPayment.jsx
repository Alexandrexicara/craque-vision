import { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  CreditCard, Upload, CheckCircle, XCircle, Clock,
  AlertCircle, Crown, Copy, Check, ArrowRight, Shield
} from 'lucide-react';
import api from '../services/api';

const PLAN_NAMES = {
  scout_pro: 'Olheiro',
  elite_club: 'Clube Profissional',
  club_sponsor: 'Clube Patrocinador'
};

const PLAN_PRICES = {
  scout_pro: 'R$2.000',
  elite_club: 'R$5.000',
  club_sponsor: 'R$10.000'
};

const SubscriptionPayment = () => {
  const { user, isAuthenticated } = useAuth();
  const adminAccessOverride = Boolean(user?.admin_access_override);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const planKey = searchParams.get('plano') || 'scout_pro';

  const [subscription, setSubscription] = useState(null);
  const [proofFile, setProofFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [sumupLoading, setSumupLoading] = useState(false);
  const [paymentRegion, setPaymentRegion] = useState(() => (navigator.language || 'pt-BR').toUpperCase().endsWith('-BR') ? 'brazil' : 'international');
  const [paypalReady, setPaypalReady] = useState(false);
  const [paypalConfigured, setPaypalConfigured] = useState(false);
  const paypalContainerRef = useRef(null);

  const PIX_KEY = 'santossilvac990@gmail.com';
  const PIX_BANK = 'PagBank';

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/register');
      return;
    }
    if (user?.user_type === 'athlete' || user?.user_type === 'admin') {
      navigate('/');
      return;
    }
    checkExistingSubscription();
    if (adminAccessOverride) return;
    if (searchParams.get('sumup') === 'return') {
      let attempts = 0;
      const verify = async () => {
        attempts += 1;
        try {
          const result = await api.get('/payments/subscription/sumup/status');
          if (result.data.subscription) setSubscription(result.data.subscription);
          if (result.data.subscription?.status === 'active') {
            setSuccess('Pagamento confirmado pela SumUp! Sua assinatura está ativa.');
            return true;
          }
        } catch (err) {
          setError(err.response?.data?.error || 'Não foi possível consultar a confirmação do pagamento.');
        }
        return attempts >= 12;
      };
      let timer;
      verify().then(done => {
        if (!done) {
          timer = setInterval(async () => {
            const finished = await verify();
            if (finished && timer) clearInterval(timer);
          }, 5000);
        }
      });
      return () => { if (timer) clearInterval(timer); };
    }
  }, []);

  useEffect(() => {
    if (paymentRegion !== 'international' || isActive || adminAccessOverride) return undefined;
    let cancelled = false;
    let renderedButtons = null;
    const loadPayPal = async () => {
      try {
        const configResponse = await api.get('/payments/paypal/config');
        const config = configResponse.data;
        if (!config.configured || !config.client_id) {
          if (!cancelled) setPaypalConfigured(false);
          return;
        }
        if (cancelled) return;
        setPaypalConfigured(true);
        const existing = document.getElementById('craque-paypal-sdk');
        if (window.paypal) {
          setPaypalReady(true);
        } else if (existing) {
          await new Promise((resolve, reject) => {
            existing.addEventListener('load', resolve, { once: true });
            existing.addEventListener('error', reject, { once: true });
          });
          if (!window.paypal) throw new Error('O SDK do PayPal não carregou.');
          setPaypalReady(true);
        } else {
          await new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.id = 'craque-paypal-sdk';
            script.src = 'https://www.paypal.com/sdk/js?client-id=' + encodeURIComponent(config.client_id) + '&currency=EUR&intent=capture&components=buttons';
            script.onload = resolve;
            script.onerror = reject;
            document.body.appendChild(script);
          });
          if (!window.paypal) throw new Error('O SDK do PayPal não carregou.');
          setPaypalReady(true);
        }
      } catch (err) {
        if (!cancelled) setError(err.response?.data?.error || err.message || 'Não foi possível carregar o PayPal.');
      }
    };
    loadPayPal();
    return () => { cancelled = true; if (renderedButtons?.close) renderedButtons.close(); };
  }, [paymentRegion, planKey, isActive, adminAccessOverride]);

  useEffect(() => {
    if (paymentRegion !== 'international' || !paypalReady || !paypalConfigured || !paypalContainerRef.current || isActive) return undefined;
    let cancelled = false;
    paypalContainerRef.current.innerHTML = '';
    const buttons = window.paypal.Buttons({
      style: { layout: 'vertical', shape: 'rect', label: 'paypal', tagline: false },
      createOrder: async () => {
        const response = await api.post('/payments/paypal/create-order', { plan_name: planKey });
        return response.data.order_id;
      },
      onApprove: async (data) => {
        const response = await api.post('/payments/paypal/capture-order', { order_id: data.orderID });
        if (!cancelled && ['active', 'already_processed'].includes(response.data.status)) {
          setSuccess('Pagamento confirmado pelo PayPal! Sua assinatura está ativa.');
          await checkExistingSubscription();
        } else if (!cancelled) {
          setSuccess('Pagamento recebido pelo PayPal. Estamos aguardando a confirmação final para liberar o acesso.');
        }
      },
      onError: (err) => {
        if (!cancelled) setError(err?.message || 'O PayPal não conseguiu concluir o pagamento. Tente novamente.');
      },
      onCancel: () => {
        if (!cancelled) setError('Pagamento cancelado. Nenhuma assinatura foi ativada.');
      }
    });
    buttons.render(paypalContainerRef.current).catch(err => {
      if (!cancelled) setError(err.message || 'Não foi possível abrir o checkout PayPal.');
    });
    return () => { cancelled = true; if (buttons.close) buttons.close(); };
  }, [paymentRegion, paypalReady, paypalConfigured, planKey, isActive]);

  const checkExistingSubscription = async () => {
    try {
      const res = await api.get('/payments/subscription/status');
      if (res.data.has_subscription && res.data.subscription) {
        setSubscription(res.data.subscription);
      }
    } catch (err) {
      console.error('Erro ao verificar assinatura:', err);
    }
  };

  const handleCreateSubscription = async () => {
    if (adminAccessOverride) return;
    try {
      setError('');
      const res = await api.post('/payments/subscription', { plan_name: planKey });
      setSubscription(res.data.subscription);
      setSuccess('Assinatura criada! Agora envie o comprovante PIX abaixo.');
    } catch (err) {
      setError(err.response?.data?.error || 'Erro ao criar assinatura.');
    }
  };

  const handleSumupPayment = async () => {
    if (adminAccessOverride) return;
    try {
      setSumupLoading(true);
      setError('');
      const res = await api.post('/payments/subscription/sumup', { plan_name: planKey });
      if (!res.data.checkout_url) throw new Error('A SumUp não retornou o link de pagamento.');
      window.location.assign(res.data.checkout_url);
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Não foi possível iniciar o pagamento com cartão.');
      setSumupLoading(false);
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file && file.size > 5 * 1024 * 1024) {
      setError('O arquivo deve ter no máximo 5MB.');
      return;
    }
    setProofFile(file);
    setError('');
  };

  const handleUploadProof = async () => {
    if (adminAccessOverride) return;
    if (!proofFile) {
      setError('Selecione o comprovante primeiro.');
      return;
    }

    setUploading(true);
    setError('');

    try {
      const formData = new FormData();
      formData.append('proof', proofFile);
      if (subscription) {
        formData.append('subscription_id', subscription.id);
      }

      const res = await api.post('/payments/subscription/proof', formData);
      setSubscription(res.data.subscription);
      setSuccess('✅ Comprovante enviado! Aguardando aprovação do administrador.');
      setProofFile(null);
    } catch (err) {
      setError(err.response?.data?.error || 'Erro ao enviar comprovante.');
    } finally {
      setUploading(false);
    }
  };

  const handleCopyPix = () => {
    navigator.clipboard.writeText(PIX_KEY);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const planName = PLAN_NAMES[planKey] || 'Olheiro';
  const planPrice = PLAN_PRICES[planKey] || 'R$2.000';
  const internationalPlanPrice = ({ scout_pro: '€2.000', elite_club: '€5.000', club_sponsor: '€10.000' })[planKey] || '€2.000';
  const displayPlanPrice = paymentRegion === 'international' ? internationalPlanPrice : planPrice;

  // Status da assinatura
  const subStatus = subscription?.status;
  const paymentStatus = subscription?.payment_status;
  const isPendingApproval = paymentStatus === 'pending' && subscription?.payment_proof;
  const isActive = subStatus === 'active';
  const isRejected = subStatus === 'cancelled' || paymentStatus === 'rejected';

  if (adminAccessOverride) {
    return (
      <div className="min-h-screen py-12">
        <div className="container mx-auto px-4 max-w-3xl">
          <div className="card p-8">
            <h1 className="text-3xl font-bold text-white mb-4">Acesso administrativo sem cobrança</h1>
            <p className="text-gray-300 mb-5">O acesso a esta área foi concedido ao perfil administrativo. Isso não cria uma assinatura nem altera pagamentos.</p>
            <div className="rounded-lg border border-gray-700 bg-primary-dark/50 p-4 mb-6">
              <p className="text-gray-400 text-sm">Estado financeiro real da conta</p>
              {subscription ? <p className="text-white mt-1">Assinatura registada: {subscription.status} · pagamento: {subscription.payment_status || 'sem estado de pagamento'}{subscription.expires_at ? ` · expira em ${new Date(subscription.expires_at).toLocaleDateString('pt-BR')}` : ''}</p> : <p className="text-white mt-1">Não existe assinatura registada para esta conta.</p>}
            </div>
            <p className="text-amber-200 text-sm mb-6">Checkout, criação de assinatura e envio de comprovativos estão indisponíveis nesta sessão administrativa.</p>
            <Link to={user?.admin_access_role === 'exclusive_club' ? '/clube/configuracao' : '/scout'} className="btn-primary inline-flex items-center gap-2">Voltar à área <ArrowRight className="w-4 h-4" /></Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-12">
      <div className="container mx-auto px-4 max-w-3xl">
        <div className="text-center mb-8">
          <h1 className="text-3xl md:text-4xl font-bold text-white mb-3">
            Pagamento da <span className="text-gradient">Assinatura</span>
          </h1>
          <p className="text-gray-400 text-lg">
            Finalize o pagamento para acessar a plataforma
          </p>
        </div>
        {/* Card do Plano */}
        <div className="card p-6 mb-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 bg-accent/10 rounded-full flex items-center justify-center">
                <Crown className="w-7 h-7 text-accent" />
              </div>
              <div>
                <h3 className="text-xl font-bold text-white">{planName}</h3>
                <p className="text-gray-400">Acesso mensal à plataforma</p>
              </div>
            </div>
            <div className="text-right">
              <span className="text-3xl font-bold text-accent">{displayPlanPrice}</span>
              <span className="text-gray-400 text-sm">/mês</span>
            </div>
          </div>
        </div>

        {/* Status ativo */}
        {isActive && (
          <div className="card p-6 mb-6 border-green-500/30">
            <div className="flex items-center gap-3">
              <CheckCircle className="w-8 h-8 text-green-400" />
              <div>
                <h3 className="text-lg font-bold text-green-400">Assinatura Ativa!</h3>
                <p className="text-gray-400">
                  Expira em: {new Date(subscription.expires_at).toLocaleDateString('pt-BR')}
                </p>
              </div>
            </div>
            <div className="mt-4">
              <Link to="/scout" className="btn-primary inline-flex items-center gap-2">
                Ir para o Dashboard <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        )}

        {/* Aguardando aprovação */}
        {isPendingApproval && (
          <div className="card p-6 mb-6 border-yellow-500/30">
            <div className="flex items-center gap-3">
              <Clock className="w-8 h-8 text-yellow-400" />
              <div>
                <h3 className="text-lg font-bold text-yellow-400">Aguardando Aprovação</h3>
                <p className="text-gray-400">
                  Seu comprovante foi enviado e está sendo analisado pelo administrador.
                  A aprovação pode levar até 24h.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Rejeitado */}
        {isRejected && (
          <div className="card p-6 mb-6 border-red-500/30">
            <div className="flex items-center gap-3">
              <XCircle className="w-8 h-8 text-red-400" />
              <div>
                <h3 className="text-lg font-bold text-red-400">Assinatura Rejeitada</h3>
                <p className="text-gray-400">
                  Seu comprovante foi rejeitado. Entre em contato com o suporte ou tente novamente.
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="card p-5 mb-6">
          <h3 className="text-lg font-bold text-white mb-3">País de pagamento</h3>
          <p className="text-gray-400 text-sm mb-3">Escolha conforme o país de cobrança do comprador.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button type="button" onClick={() => setPaymentRegion('brazil')} className={`rounded-lg border p-3 text-left ${paymentRegion === 'brazil' ? 'border-accent bg-accent/10 text-white' : 'border-gray-700 text-gray-300'}`}>
              <span className="block font-semibold">Brasil</span><span className="text-sm">Pix em reais (BRL)</span>
            </button>
            <button type="button" onClick={() => setPaymentRegion('international')} className={`rounded-lg border p-3 text-left ${paymentRegion === 'international' ? 'border-accent bg-accent/10 text-white' : 'border-gray-700 text-gray-300'}`}>
              <span className="block font-semibold">Outro país</span><span className="text-sm">PayPal — referência em euros (EUR)</span>
            </button>
          </div>
        </div>
        {paymentRegion === 'international' && !isActive && (
          <div className="card p-5 mb-6 border border-accent/40">
            <h3 className="text-lg font-bold text-white mb-2">Pagamento internacional com PayPal</h3>
            <p className="text-gray-300 text-sm mb-3">Preço de referência: <strong>{internationalPlanPrice}</strong>. O PayPal apresenta as opções de pagamento e, quando disponível para o país e método escolhido, mostra a conversão para a moeda local. As tarifas de processamento são descontadas do recebimento do Craque Vision.</p>
            {!paypalConfigured && <p className="text-amber-300 text-sm">Checkout PayPal aguardando a configuração segura das credenciais no Render.</p>}
            {paypalConfigured && !paypalReady && <p className="text-gray-400 text-sm">Carregando checkout seguro do PayPal...</p>}
            <div ref={paypalContainerRef} className="min-h-[48px]" />
            <p className="text-gray-500 text-xs mt-3">A assinatura só será ativada após confirmação do pagamento pelo servidor e pelo PayPal.</p>
          </div>
        )}
        {/* Pagamento por cartão SumUp: sempre visível enquanto a assinatura não estiver ativa */}
        {paymentRegion === 'brazil' && !isActive && (
          <div className="card p-5 mb-6 border border-accent/40">
            <h3 className="text-lg font-bold text-white mb-2">Pagar com cartão</h3>
            <p className="text-gray-400 text-sm mb-4">Pague com cartão de crédito ou débito pela SumUp. A assinatura será liberada após a confirmação do pagamento.</p>
            <button onClick={handleSumupPayment} disabled={sumupLoading} className="btn-primary w-full py-4 text-base font-bold disabled:opacity-50">
              <CreditCard className="w-5 h-5 inline mr-2" />
              {sumupLoading ? 'Conectando à SumUp...' : 'PAGAR COM CARTÃO — SUMUP'}
            </button>
          </div>
        )}

        {/* Criar assinatura (se não tiver nenhuma) */}
        {paymentRegion === 'brazil' && !subscription && !isActive && (
          <div className="card p-6 mb-6">
            <h3 className="text-lg font-bold text-white mb-4">Iniciar Assinatura</h3>
            <p className="text-gray-400 mb-4">
              Clique no botão abaixo para gerar sua assinatura e depois enviar o comprovante PIX.
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
              <button onClick={handleCreateSubscription} className="btn-secondary">
                Continuar com PIX manual
              </button>
            </div>
          </div>
        )}

        {/* PIX + Upload (se pendente ou sem comprovante) */}
        {paymentRegion === 'brazil' && subscription && !isActive && !isPendingApproval && !isRejected && (
          <>
            {/* Dados PIX manual - permanece disponível */}
            <div className="card p-6 mb-6">
              <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-accent" />
                Dados para PIX
              </h3>

              <div className="bg-primary-dark/50 rounded-lg p-4 mb-4">
                <p className="text-gray-400 text-sm mb-2">Chave PIX (Email)</p>
                <div className="flex items-center justify-between">
                  <code className="text-white text-lg font-mono">{PIX_KEY}</code>
                  <button
                    onClick={handleCopyPix}
                    className="text-accent hover:text-accent-light transition-colors flex items-center gap-1 text-sm"
                  >
                    {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                    {copied ? 'Copiado!' : 'Copiar'}
                  </button>
                </div>
              </div>

              <div className="bg-primary-dark/50 rounded-lg p-4 mb-4">
                <p className="text-gray-400 text-sm mb-1">Banco</p>
                <p className="text-white font-medium">{PIX_BANK}</p>
              </div>

              <div className="bg-primary-dark/50 rounded-lg p-4">
                <p className="text-gray-400 text-sm mb-1">Valor</p>
                <p className="text-accent text-2xl font-bold">{planPrice}</p>
              </div>
            </div>

            {/* Upload comprovante */}
            <div className="card p-6 mb-6">
              <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                <Upload className="w-5 h-5 text-accent" />
                Enviar Comprovante
              </h3>

              <div className="space-y-4">
                <div className="border-2 border-dashed border-gray-600 rounded-lg p-8 text-center hover:border-accent/50 transition-colors cursor-pointer"
                  onClick={() => document.getElementById('proof-input').click()}>
                  <Upload className="w-10 h-10 text-gray-500 mx-auto mb-3" />
                  <p className="text-white font-medium mb-1">
                    {proofFile ? proofFile.name : 'Clique para anexar o comprovante'}
                  </p>
                  <p className="text-gray-500 text-sm">JPG, PNG ou PDF (máx. 5MB)</p>
                  <input
                    id="proof-input"
                    type="file"
                    accept="image/jpeg,image/png,image/gif,image/webp,application/pdf"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </div>

                <button
                  onClick={handleUploadProof}
                  disabled={uploading || !proofFile}
                  className="btn-primary w-full disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {uploading ? (
                    <span className="flex items-center justify-center gap-2">
                      <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></span>
                      Enviando...
                    </span>
                  ) : (
                    'Enviar Comprovante'
                  )}
                </button>
              </div>
            </div>
          </>
        )}

        {/* Mensagens */}
        {success && (
          <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-4 mb-6 flex items-center gap-3">
            <CheckCircle className="w-5 h-5 text-green-400 flex-shrink-0" />
            <p className="text-green-400">{success}</p>
          </div>
        )}

        {error && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4 mb-6 flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-red-400 flex-shrink-0" />
            <p className="text-red-400">{error}</p>
          </div>
        )}

        {/* Passo a passo */}
        <div className="card p-6">
          <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
            <Shield className="w-5 h-5 text-accent" />
            Como funciona?
          </h3>
          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <span className="w-6 h-6 bg-accent/20 text-accent rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0">1</span>
              <p className="text-gray-300">Escolha seu plano e clique em "Gerar Assinatura"</p>
            </div>
            <div className="flex items-start gap-3">
              <span className="w-6 h-6 bg-accent/20 text-accent rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0">2</span>
              <p className="text-gray-300">Faça o PIX para a chave indicada acima</p>
            </div>
            <div className="flex items-start gap-3">
              <span className="w-6 h-6 bg-accent/20 text-accent rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0">3</span>
              <p className="text-gray-300">Tire print do comprovante e envie aqui</p>
            </div>
            <div className="flex items-start gap-3">
              <span className="w-6 h-6 bg-accent/20 text-accent rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0">4</span>
              <p className="text-gray-300">O administrador aprovará seu pagamento e liberará o acesso</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SubscriptionPayment;
