import { useEffect, useState } from 'react';
import api from '../services/api';

export default function ClubSponsorInbox() {
  const [videos, setVideos] = useState([]);
  const [preferredVideos, setPreferredVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [title, setTitle] = useState('');
  const [link, setLink] = useState('');
  const [image, setImage] = useState(null);
  const [savingAd, setSavingAd] = useState(false);
  const [selectedVideo, setSelectedVideo] = useState(null);

  const load = async () => {
    try { const [r, p] = await Promise.all([api.get('/sponsorship/inbox'), api.get('/sponsorship/preferred-videos')]); setVideos(r.data || []); setPreferredVideos(p.data || []); }
    catch (e) { setError(e.response?.data?.error || 'Não foi possível carregar a caixa privada.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const handlePlay = async (video) => {
    setError('');
    try {
      const { data } = await api.get('/videos/' + video.id + '/playback');
      setSelectedVideo({ ...video, video_url: data.playback_url });
    } catch (e) {
      setError(e.response?.data?.error || 'Não foi possível liberar este vídeo.');
    }
  };

  const resolve = async (id, action) => {
    setError(''); setMessage('');
    try {
      await api.patch('/sponsorship/videos/' + id, { action });
      setMessage(action === 'publish' ? 'Vídeo publicado para a rede.' : 'Vídeo descartado.');
      await load();
    } catch (e) { setError(e.response?.data?.error || 'Falha ao atualizar vídeo.'); }
  };

  const submitAd = async (e) => {
    e.preventDefault(); setSavingAd(true); setError(''); setMessage('');
    try {
      if (!image) throw new Error('Selecione a imagem do banner.');
      const fd = new FormData(); fd.append('thumbnail', image);
      const uploaded = await api.post('/upload/thumbnail', fd);
      await api.post('/sponsorship/advertisement', { image_url: uploaded.data.thumbnail_url, title, link });
      setMessage('Banner enviado ao carrossel.'); setImage(null); setTitle(''); setLink('');
    } catch (e) { setError(e.response?.data?.error || e.message || 'Falha ao publicar banner.'); }
    finally { setSavingAd(false); }
  };

  return <div className="min-h-screen py-10"><div className="container mx-auto px-4 max-w-6xl">
    <h1 className="text-3xl font-bold text-white mb-2">Área do Clube Patrocinador</h1>
    <p className="text-gray-400 mb-8">Vídeos enviados em privado ao seu clube. Você decide quando publicar ou descartar.</p>
    {error && <div className="mb-4 rounded-lg bg-red-500/10 p-3 text-red-300">{error}</div>}
    {message && <div className="mb-4 rounded-lg bg-green-500/10 p-3 text-green-300">{message}</div>}
    <section className="card p-6 mb-8"><h2 className="text-xl font-semibold text-white mb-4">Anunciar no carrossel</h2>
      <form onSubmit={submitAd} className="grid gap-3 md:grid-cols-2">
        <input value={title} onChange={e=>setTitle(e.target.value)} placeholder="Nome do clube / título" className="rounded-lg bg-primary-dark border border-gray-600 p-3 text-white" required />
        <input value={link} onChange={e=>setLink(e.target.value)} placeholder="Link do site oficial" type="url" className="rounded-lg bg-primary-dark border border-gray-600 p-3 text-white" required />
        <input type="file" accept="image/*" onChange={e=>setImage(e.target.files?.[0] || null)} className="text-gray-300" required />
        <button disabled={savingAd} className="btn-primary rounded-lg p-3">{savingAd ? 'Enviando...' : 'Publicar banner'}</button>
      </form>
      <p className="text-xs text-gray-500 mt-2">Disponível somente com patrocínio ativo e pagamento aprovado.</p>
    </section>
    <section><h2 className="text-xl font-semibold text-white mb-4">Caixa privada ({videos.length})</h2>
      {loading ? <p className="text-gray-400">Carregando...</p> : videos.length === 0 ? <p className="text-gray-400">Nenhum vídeo privado recebido ainda.</p> :
      <div className="grid gap-5 md:grid-cols-2">{videos.map(v=><article key={v.id} className="card p-5">
        <h3 className="text-lg font-semibold text-white">{v.title}</h3><p className="text-sm text-gray-400">{v.athlete_name} · {v.sport || 'Esporte não informado'}</p>
        {v.athlete_note && <p className="my-3 text-gray-300">Mensagem: {v.athlete_note}</p>}
        <button onClick={() => handlePlay(v)} className="btn-secondary rounded-lg px-4 py-2 my-3">Assistir vídeo</button>
        <div className="flex gap-3"><button onClick={()=>resolve(v.id,'publish')} className="btn-primary flex-1 rounded-lg p-2">Publicar</button><button onClick={()=>resolve(v.id,'discard')} className="btn-secondary flex-1 rounded-lg p-2">Descartar</button></div>
      </article>)}</div>}
    </section>
    <section className="mt-10"><h2 className="text-xl font-semibold text-white mb-4">Vídeos públicos que escolheram seu clube ({preferredVideos.length})</h2>
      <p className="text-sm text-gray-400 mb-4">Estes vídeos continuam no catálogo geral e também podem ser encontrados por outros clubes.</p>
      {preferredVideos.length === 0 ? <p className="text-gray-400">Nenhum atleta indicou seu clube ainda.</p> :
      <div className="grid gap-5 md:grid-cols-2">{preferredVideos.map(v=><article key={v.id} className="card p-5">
        <h3 className="text-lg font-semibold text-white">{v.title}</h3><p className="text-sm text-gray-400">{v.athlete_name} · {v.sport || 'Esporte não informado'}</p>
        {v.athlete_note && <p className="my-3 text-gray-300">Mensagem: {v.athlete_note}</p>}
        <button onClick={() => handlePlay(v)} className="btn-secondary rounded-lg px-4 py-2 my-3">Assistir vídeo</button>
      </article>)}</div>}
    </section>
      {selectedVideo && <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4" onClick={() => setSelectedVideo(null)}>
      <div className="w-full max-w-4xl bg-primary-dark rounded-xl overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-4 border-b border-gray-700"><h3 className="text-white font-semibold">{selectedVideo.title}</h3><button onClick={() => setSelectedVideo(null)} className="text-gray-300">Fechar</button></div>
        <video controls autoPlay playsInline className="w-full max-h-[75vh] bg-black" src={selectedVideo.video_url} poster={selectedVideo.thumbnail || undefined} />
      </div>
    </div>}
  </div></div>;
}
