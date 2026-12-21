import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ArrowLeft, Building2, CheckCircle, Copy, ExternalLink, Image, Link2, ShieldCheck, Wrench } from 'lucide-react';

const ExclusivePlatform = () => {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();

  const copyExample = async () => {
    const url = 'https://craque-vision.netlify.app/clube/seu-clube';
    try {
      await navigator.clipboard.writeText(url);
      alert('Exemplo de endereço copiado.');
    } catch {
      alert(url);
    }
  };

  return (
    <div className="min-h-screen py-12">
      <div className="container mx-auto px-4 max-w-5xl">
        <Link to="/planos" className="inline-flex items-center gap-2 text-accent mb-8"><ArrowLeft className="w-4 h-4" /> Voltar aos planos</Link>
        <header className="text-center mb-12">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-accent/10 text-accent mb-5"><Building2 className="w-8 h-8" /></div>
          <p className="text-accent font-semibold mb-3">CRAQUE VISION CLUB</p>
          <h1 className="text-4xl md:text-5xl font-bold text-white mb-5">Sua plataforma de captação. Sua marca. Seus atletas.</h1>
          <p className="text-xl text-gray-300 max-w-3xl mx-auto">Contrate um ambiente exclusivo com a identidade do seu clube para divulgar seu próprio endereço e receber inscrições e vídeos diretamente no seu painel privado.</p>
        </header>

        <section className="card p-7 md:p-9 mb-8">
          <h2 className="text-2xl font-bold text-white mb-5">Como funciona</h2>
          <div className="grid md:grid-cols-2 gap-6">
            {[
              ['1. Contratação e cadastro', 'O representante informa os dados institucionais do clube e inicia a implantação da plataforma exclusiva.'],
              ['2. Personalização visual', 'O clube poderá enviar logotipo, imagem de capa e imagem de patrocinador. Também poderá informar um endereço externo para o patrocinador, se desejar.'],
              ['3. Endereço próprio', 'Será configurado um endereço exclusivo para o clube, que poderá ser copiado e compartilhado em redes sociais, site, campanhas e avaliações.'],
              ['4. Captação de atletas', 'Os atletas que entrarem pelo endereço exclusivo poderão preencher seus dados e enviar vídeos para análise daquele clube.']
            ].map(([title, description]) => (
              <div key={title} className="rounded-xl bg-primary-dark/60 border border-gray-700 p-5">
                <h3 className="font-bold text-accent mb-2">{title}</h3>
                <p className="text-gray-300">{description}</p>
              </div>
            ))}
          </div>
          <div className="mt-6 rounded-xl border border-accent/30 bg-accent/5 p-5">
            <p className="text-white font-semibold mb-2">Exemplo de endereço exclusivo</p>
            <div className="flex flex-wrap items-center gap-3">
              <code className="text-accent break-all">craque-vision.netlify.app/clube/seu-clube</code>
              <button onClick={copyExample} className="btn-secondary inline-flex items-center gap-2"><Copy className="w-4 h-4" /> Copiar exemplo</button>
            </div>
            <p className="text-gray-400 text-sm mt-2">O endereço definitivo será configurado conforme o nome disponível escolhido pelo clube.</p>
          </div>
        </section>

        <section className="card p-7 md:p-9 mb-8">
          <h2 className="text-2xl font-bold text-white mb-5">O que o clube poderá personalizar</h2>
          <div className="grid sm:grid-cols-2 gap-5">
            <div className="flex gap-3"><Image className="w-6 h-6 text-accent shrink-0" /><div><h3 className="text-white font-semibold">Identidade visual</h3><p className="text-gray-400 text-sm">Logotipo, imagem de capa e imagem institucional do clube.</p></div></div>
            <div className="flex gap-3"><ExternalLink className="w-6 h-6 text-accent shrink-0" /><div><h3 className="text-white font-semibold">Patrocinador</h3><p className="text-gray-400 text-sm">Imagem de divulgação e URL opcional para direcionar ao patrocinador.</p></div></div>
            <div className="flex gap-3"><Link2 className="w-6 h-6 text-accent shrink-0" /><div><h3 className="text-white font-semibold">Divulgação própria</h3><p className="text-gray-400 text-sm">O clube será responsável por divulgar seu endereço e atrair atletas.</p></div></div>
            <div className="flex gap-3"><ShieldCheck className="w-6 h-6 text-accent shrink-0" /><div><h3 className="text-white font-semibold">Base exclusiva e isolada</h3><p className="text-gray-400 text-sm">Os cadastros, perfis e consultas de atletas e vídeos ficam vinculados ao ambiente do clube, separados da base global e dos demais clubes.</p></div></div>
          </div>
          <div className="mt-6 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5">
            <h3 className="text-white font-bold mb-2">Recebimento de vídeos sem limite e sem cobrança por envio</h3>
            <p className="text-gray-300">A plataforma exclusiva inclui captação gratuita e ilimitada: os atletas que se cadastrarem pelo endereço do seu clube poderão enviar quantos vídeos quiserem, sem pagar por vídeo. Os envios ficam vinculados à base exclusiva do clube.</p>
          </div>
        </section>

        <section className="card p-7 md:p-9 mb-8">
          <h2 className="text-2xl font-bold text-white mb-5">O que está incluído na manutenção mensal?</h2>
          <p className="text-gray-300 mb-6">A divulgação do endereço e a captação dos atletas ficam sob responsabilidade do clube. O Craque Vision cuida da manutenção tecnológica do ambiente contratado.</p>
          <div className="grid sm:grid-cols-2 gap-5">
            <div className="flex gap-3"><Wrench className="w-6 h-6 text-accent shrink-0" /><div><h3 className="text-white font-semibold">Manutenção e correções</h3><p className="text-gray-400 text-sm">Correção de falhas técnicas identificadas no sistema.</p></div></div>
            <div className="flex gap-3"><ShieldCheck className="w-6 h-6 text-accent shrink-0" /><div><h3 className="text-white font-semibold">Segurança e proteção</h3><p className="text-gray-400 text-sm">Manutenção dos mecanismos de segurança e proteção da plataforma.</p></div></div>
            <div className="flex gap-3"><CheckCircle className="w-6 h-6 text-accent shrink-0" /><div><h3 className="text-white font-semibold">Atualizações</h3><p className="text-gray-400 text-sm">Atualizações técnicas e melhorias gerais disponibilizadas para o sistema.</p></div></div>
            <div className="flex gap-3"><Wrench className="w-6 h-6 text-accent shrink-0" /><div><h3 className="text-white font-semibold">Continuidade técnica</h3><p className="text-gray-400 text-sm">Acompanhamento e manutenção do ambiente contratado.</p></div></div>
          </div>
        </section>

        <section className="card p-8 text-center border-2 border-accent/40">
          <p className="text-gray-400">Implantação, aquisição e personalização</p>
          <p className="text-4xl md:text-5xl font-black text-accent my-2">R$ 10.000,00</p>
          <p className="text-gray-300 mb-5">Pagamento único pela implantação e personalização.</p>
          <p className="text-gray-400">Manutenção mensal</p>
          <p className="text-3xl font-bold text-white my-2">R$ 1.000,00/mês</p>
          <p className="text-gray-400 text-sm max-w-2xl mx-auto mb-7">A contratação e o início da implantação serão confirmados após análise dos dados do clube e formalização das condições comerciais.</p>
          <button onClick={() => navigate(isAuthenticated && user?.user_type === 'club' ? '/clube/configuracao' : '/register?tipo=club&plano=plataforma_exclusiva')} className="btn-primary px-8 py-4 inline-flex items-center justify-center gap-2">{isAuthenticated && user?.user_type === 'club' ? 'Configurar meu ambiente' : 'Tenho interesse em contratar'}</button>
          <p className="text-gray-500 text-xs mt-4">Este botão inicia o cadastro de interesse. A contratação, o pagamento e a ativação serão tratados após confirmação comercial.</p>
        </section>
      </div>
    </div>
  );
};

export default ExclusivePlatform;
