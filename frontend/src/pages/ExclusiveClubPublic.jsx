import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Building2, ShieldCheck, UserPlus } from 'lucide-react';
import api from '../services/api';

export default function ExclusiveClubPublic() {
  const { slug } = useParams();
  const [tenant, setTenant] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    api.get('/club-tenants/public/' + encodeURIComponent(slug))
      .then(({ data }) => { if (active) setTenant(data.tenant); })
      .catch((e) => { if (active) setError(e.response?.data?.error || 'Não foi possível carregar o ambiente do clube.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [slug]);

  if (loading) return <div className="min-h-[60vh] flex items-center justify-center text-gray-300">Carregando ambiente do clube...</div>;
  if (error || !tenant) return <div className="min-h-[60vh] flex flex-col items-center justify-center px-4 text-center"><Building2 className="text-accent mb-4" size={42}/><h1 className="text-2xl font-bold text-white mb-2">Ambiente indisponível</h1><p className="text-gray-400 max-w-xl">{error || 'Este ambiente ainda não está disponível publicamente.'}</p><Link to="/planos" className="btn-secondary rounded-lg px-5 py-3 mt-6">Conhecer o Craque Vision</Link></div>;

  const signupUrl = '/register?tipo=athlete&clube=' + encodeURIComponent(tenant.slug);
  return <div className="min-h-[70vh] pb-12">
    <div className="relative h-56 md:h-80 bg-primary-dark overflow-hidden">
      {tenant.cover_url && <img src={tenant.cover_url} alt="" className="absolute inset-0 w-full h-full object-cover"/>}
      <div className="absolute inset-0 bg-gradient-to-t from-primary-dark via-primary-dark/40 to-black/20"/>
      <div className="relative z-10 container mx-auto px-4 h-full flex items-end pb-8">
        <div className="flex items-center gap-4">
          {tenant.logo_url ? <img src={tenant.logo_url} alt={'Logotipo ' + tenant.name} className="w-20 h-20 md:w-28 md:h-28 rounded-xl object-contain bg-white p-2"/> : <div className="w-20 h-20 md:w-28 md:h-28 rounded-xl bg-accent/20 flex items-center justify-center"><Building2 className="text-accent" size={42}/></div>}
          <div><p className="text-accent text-sm font-semibold uppercase tracking-wider">Ambiente oficial do clube</p><h1 className="text-3xl md:text-5xl font-bold text-white">{tenant.name}</h1></div>
        </div>
      </div>
    </div>
    <div className="container mx-auto px-4 max-w-4xl mt-8">
      <div className="card p-6 md:p-8">
        <div className="flex items-start gap-3 mb-5"><ShieldCheck className="text-accent shrink-0 mt-1" size={24}/><div><h2 className="text-xl font-bold text-white">Envie seu perfil diretamente ao clube</h2><p className="text-gray-300 mt-2">Cadastre-se por esta página para que seu perfil e seus vídeos sejam vinculados ao ambiente exclusivo de {tenant.name}. Os dados deste ambiente ficam separados da base global do Craque Vision.</p></div></div>
        <Link to={signupUrl} className="btn-primary rounded-lg px-6 py-3 inline-flex items-center gap-2"><UserPlus size={19}/> Cadastrar como atleta</Link>
        {tenant.sponsor_image_url && <div className="mt-8 border-t border-gray-700 pt-6"><p className="text-xs text-gray-400 uppercase tracking-wider mb-3">Patrocinador</p>{tenant.sponsor_url ? <a href={tenant.sponsor_url} target="_blank" rel="noreferrer"><img src={tenant.sponsor_image_url} alt="Patrocinador" className="max-h-32 max-w-full object-contain"/></a> : <img src={tenant.sponsor_image_url} alt="Patrocinador" className="max-h-32 max-w-full object-contain"/>}</div>}
      </div>
    </div>
  </div>;
}
