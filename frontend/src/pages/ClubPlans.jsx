import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { 
  Check, Crown, Star, Zap, AlertCircle, CheckCircle,
  Shield, Users, Search, Video, Building2
} from 'lucide-react';
import api from '../services/api';

const ClubPlans = () => {
  const { user, isAuthenticated } = useAuth();
  const [plans, setPlans] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    fetchPlans();
  }, []);

  const fetchPlans = async () => {
    try {
      const response = await api.get('/clubs/plans');
      setPlans(response.data);
    } catch (error) {
      console.error('Erro ao carregar planos:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubscribe = (planKey) => {
    if (!isAuthenticated) {
      navigate(planKey === 'scout_pro' ? '/register?tipo=scout' : '/register?tipo=club');
      return;
    }
    // Se for atleta, não pode assinar planos de scout/clube
    if (user?.user_type === 'athlete') {
      alert('Planos de clube/olheiro exigem conta do tipo "Olheiro" ou "Clube". Crie uma nova conta com o tipo correto.');
      return;
    }
    if (planKey === 'scout_pro' && user?.user_type !== 'scout') {
      alert('O plano Olheiro é exclusivo para contas do tipo Olheiro.');
      return;
    }
    if (['elite_club', 'club_sponsor'].includes(planKey) && user?.user_type !== 'club') {
      alert('Os planos de clube são exclusivos para contas do tipo Clube.');
      return;
    }
    navigate(`/pagamento?plano=${planKey}`);
  };

  const planFeatures = {
    scout_pro: [
      'Acesso completo à busca de atletas',
      'Filtros avançados por esporte e localização',
      'Atletas e favoritos ilimitados',
      'Acesso aos vídeos da plataforma',
      'Contato direto com atletas',
      'Suporte prioritário para olheiros'
    ],
    elite_club: [
      'Todos os recursos do plano Olheiro',
      'Vídeos em PRIMEIRA MÃO (sem espera)',
      'Exclusividade de 24h nos vídeos',
      'Dashboard exclusivo',
      'Relatórios personalizados',
      'API de integração',
      'Gerente de conta dedicado',
      'Suporte 24/7'
    ],
    club_sponsor: [
      'Todos os recursos do Clube Profissional',
      'Recebimento gratuito de vídeos enviados por atletas',
      'Caixa de entrada privada e exclusiva do clube',
      'Decida publicar ou descartar cada vídeo',
      'Banner publicado no carrossel após ativação',
      'Link direto para o site oficial do clube'
    ]
  };

  const planIcons = {
    scout_basic: Search,
    scout_pro: Star,
    elite_club: Crown,
    club_sponsor: Shield
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-12">
      <div className="container mx-auto px-4">
        <div className="text-center mb-12">
          <h1 className="text-4xl md:text-5xl font-bold text-white mb-4">
            Planos para <span className="text-gradient">Atletas, Olheiros e Clubes</span>
          </h1>
          <p className="text-xl text-gray-400 max-w-2xl mx-auto">
            Escolha o plano ideal para encontrar os melhores talentos esportivos do Brasil
          </p>
          <div className="mt-4 inline-flex items-center gap-2 bg-accent/10 border border-accent/30 rounded-full px-4 py-2">
            <Zap className="w-4 h-4 text-accent" />
            <span className="text-accent text-sm">Atletas: 50 primeiros vídeos gratuitos; depois, R$ 10 por vídeo</span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-8 max-w-7xl mx-auto">
          <div className="card p-8 relative border border-green-500/40">
            <div className="text-center mb-6">
              <div className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 bg-green-500/10 text-green-400">
                <Video className="w-8 h-8" />
              </div>
              <h3 className="text-2xl font-bold text-white mb-2">Atleta</h3>
              <div className="flex items-baseline justify-center gap-1">
                <span className="text-4xl font-bold text-green-400">R$10</span>
                <span className="text-gray-400">/vídeo</span>
              </div>
              <p className="text-gray-300 text-sm mt-3">Os primeiros 50 vídeos enviados são gratuitos. Após essa cota, cada vídeo custa R$ 10.</p>
            </div>
            <ul className="space-y-3 mb-8">
              <li className="flex items-start gap-3"><Check className="w-5 h-5 text-green-400 flex-shrink-0 mt-0.5" /><span className="text-gray-300">Perfil esportivo e divulgação de desempenho</span></li>
              <li className="flex items-start gap-3"><Check className="w-5 h-5 text-green-400 flex-shrink-0 mt-0.5" /><span className="text-gray-300">50 primeiros envios sem cobrança</span></li>
              <li className="flex items-start gap-3"><Check className="w-5 h-5 text-green-400 flex-shrink-0 mt-0.5" /><span className="text-gray-300">Depois, R$ 10 por vídeo, com comprovante PIX</span></li>
            </ul>
            <button onClick={() => navigate(user?.user_type === 'athlete' ? '/upload' : '/register?tipo=athlete')} className="btn-secondary w-full py-3 rounded-lg font-semibold">
              {user?.user_type === 'athlete' ? 'Enviar vídeo' : 'Cadastrar como atleta'}
            </button>
          </div>
          {Object.entries(plans).filter(([key]) => key !== 'scout_basic').map(([key, plan]) => {
            const Icon = planIcons[key] || Star;
            const features = planFeatures[key] || [];
            const isPopular = key === 'scout_pro';

            return (
              <div 
                key={key}
                className={`card p-8 relative ${isPopular ? 'border-accent scale-105' : ''}`}
              >
                {isPopular && (
                  <div className="absolute -top-4 left-1/2 -translate-x-1/2">
                    <span className="bg-accent text-primary-dark text-sm font-bold px-4 py-1 rounded-full">
                      Mais Popular
                    </span>
                  </div>
                )}

                <div className="text-center mb-6">
                  <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 ${
                    isPopular ? 'bg-accent text-primary-dark' : 'bg-accent/10 text-accent'
                  }`}>
                    <Icon className="w-8 h-8" />
                  </div>
                  <h3 className="text-2xl font-bold text-white mb-2">{plan.name}</h3>
                  <div className="flex items-baseline justify-center gap-1">
                    <span className="text-4xl font-bold text-accent">
                      {key === 'club_sponsor' ? 'R$10.000' : key === 'elite_club' ? 'R$5.000' : 'R$2.000'}
                    </span>
                    <span className="text-gray-400">/mês</span>
                  </div>
                </div>

                <ul className="space-y-3 mb-8">
                  {features.map((feature, index) => (
                    <li key={index} className="flex items-start gap-3">
                      <Check className="w-5 h-5 text-accent flex-shrink-0 mt-0.5" />
                      <span className="text-gray-300">{feature}</span>
                    </li>
                  ))}
                </ul>

                <button
                  onClick={() => handleSubscribe(key)}
                  className={`w-full py-3 rounded-lg font-semibold transition-colors ${
                    isPopular
                      ? 'btn-primary'
                      : 'btn-secondary'
                  }`}
                >
                  {isAuthenticated ? 'Assinar Agora' : 'Criar Conta'}
                </button>
              </div>
            );
          })}
        </div>

        <section className="mt-12 card p-8 max-w-5xl mx-auto border-2 border-accent/50">
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-8 items-center">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-accent/10 border border-accent/30 px-3 py-1 text-accent text-sm mb-4">
                <Building2 className="w-4 h-4" /> Nova modalidade
              </div>
              <h2 className="text-3xl font-bold text-white mb-3">Plataforma Exclusiva Personalizada</h2>
              <p className="text-gray-300 mb-4">Tenha um ambiente próprio do Craque Vision com a identidade visual do seu clube, endereço exclusivo e recebimento isolado de cadastros e vídeos de atletas.</p>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-gray-300 text-sm">
                <li className="flex gap-2"><Check className="w-4 h-4 text-accent shrink-0" /> Marca, logotipo e capa do clube</li>
                <li className="flex gap-2"><Check className="w-4 h-4 text-accent shrink-0" /> URL exclusiva para divulgação</li>
                <li className="flex gap-2"><Check className="w-4 h-4 text-accent shrink-0" /> Base exclusiva de atletas e vídeos</li>
                <li className="flex gap-2"><Check className="w-4 h-4 text-accent shrink-0" /> Espaço de patrocinador opcional</li>
              </ul>
            </div>
            <div className="md:min-w-[230px] text-center rounded-xl bg-primary-dark/70 border border-accent/30 p-5">
              <p className="text-gray-400 text-sm">Implantação e personalização</p>
              <p className="text-3xl font-black text-accent mt-1">R$ 10.000</p>
              <p className="text-gray-400 text-sm mt-3">Manutenção mensal</p>
              <p className="text-2xl font-bold text-white">R$ 1.000/mês</p>
              <Link to="/plataforma-exclusiva" className="btn-primary w-full mt-5 py-3 inline-flex justify-center">Entenda como funciona</Link>
              <Link to="/plataforma-exclusiva" className="text-accent text-sm underline mt-3 inline-block">Conhecer e contratar</Link>
              {isAuthenticated && user?.user_type === 'club' && <Link to="/clube/configuracao" className="btn-secondary w-full mt-3 py-3 inline-flex justify-center">Configurar meu ambiente</Link>}
            </div>
          </div>
        </section>

        <div className="mt-16 card p-8 max-w-5xl mx-auto">
          <h2 className="text-2xl font-bold text-white mb-6 text-center">Resumo dos valores</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl bg-primary-dark/60 border border-green-500/30 p-5"><h3 className="text-white font-bold">Atleta</h3><p className="text-green-400 text-2xl font-black mt-1">R$ 10 por vídeo</p><p className="text-gray-400 text-sm mt-2">Primeiros 50 vídeos gratuitos; cobrança somente a partir do 51º envio.</p></div>
            <div className="rounded-xl bg-primary-dark/60 border border-accent/30 p-5"><h3 className="text-white font-bold">Olheiro</h3><p className="text-accent text-2xl font-black mt-1">R$ 2.000/mês</p><p className="text-gray-400 text-sm mt-2">Acesso profissional à busca e avaliação de atletas.</p></div>
            <div className="rounded-xl bg-primary-dark/60 border border-accent/30 p-5"><h3 className="text-white font-bold">Clube Profissional</h3><p className="text-accent text-2xl font-black mt-1">R$ 5.000/mês</p><p className="text-gray-400 text-sm mt-2">Recursos profissionais para clubes.</p></div>
            <div className="rounded-xl bg-primary-dark/60 border border-accent/30 p-5"><h3 className="text-white font-bold">Clube Patrocinador</h3><p className="text-accent text-2xl font-black mt-1">R$ 10.000/mês</p><p className="text-gray-400 text-sm mt-2">Inclui caixa privada de vídeos e divulgação no carrossel.</p></div>
          </div>
        </div>

        <div className="mt-12 text-center">
          <div className="inline-flex items-center gap-2 text-gray-400">
            <Shield className="w-5 h-5 text-accent" />
            <span>Cancele a qualquer momento. Sem taxas ocultas.</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ClubPlans;
