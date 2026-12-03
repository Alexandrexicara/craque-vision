import { useState, useEffect, useCallback } from 'react';
import api from '../services/api';

const CarouselBanner = () => {
  const [images, setImages] = useState([]);
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    api.get('/carousel')
      .then(res => setImages(res.data))
      .catch(() => {});
  }, []);

  const next = useCallback(() => {
    setCurrent(prev => (prev + 1) % images.length);
  }, [images.length]);

  useEffect(() => {
    if (images.length <= 1) return;
    const timer = setInterval(next, 4000);
    return () => clearInterval(timer);
  }, [images.length, next]);

  if (images.length === 0) return null;

  return (
    <section className="w-full bg-[#050807] px-3 pt-5 pb-4 sm:px-5">
      <style>{`
        @keyframes sponsor-neon-pulse {
          0%, 100% { box-shadow: 0 0 8px rgba(57,255,20,.28), 0 0 18px rgba(255,107,0,.12), inset 0 0 8px rgba(57,255,20,.08); }
          50% { box-shadow: 0 0 15px rgba(57,255,20,.62), 0 0 28px rgba(255,107,0,.28), inset 0 0 14px rgba(57,255,20,.14); }
        }
        @keyframes sponsor-title-glow {
          0%, 100% { text-shadow: 0 0 6px rgba(57,255,20,.65), 0 0 14px rgba(57,255,20,.3); }
          50% { text-shadow: 0 0 10px rgba(57,255,20,.95), 0 0 22px rgba(255,107,0,.55); }
        }
        .sponsor-neon-frame { border: 1px solid rgba(57,255,20,.8); animation: sponsor-neon-pulse 2.8s ease-in-out infinite; }
        .sponsor-neon-title { animation: sponsor-title-glow 2.8s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .sponsor-neon-frame, .sponsor-neon-title { animation: none; } }
        @keyframes ad-hand-tap {
          0%, 12%, 100% { opacity: 0; transform: translateY(-5px) scale(.88); }
          20%, 48% { opacity: 1; transform: translateY(0) scale(1); }
          34% { transform: translateY(5px) scale(.94); }
          58%, 88% { opacity: 0; transform: translateY(-3px) scale(.9); }
        }
        .ad-click-hint { animation: ad-hand-tap 4s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .ad-click-hint { animation: none; opacity: 1; transform: none; }
        }
      `}</style>
      <div className="sponsor-neon-frame mx-auto mb-4 flex max-w-5xl flex-col items-center justify-center rounded-xl bg-[#080e0a]/95 px-4 py-3 text-center sm:py-4">
        <div className="mb-1 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.28em] text-[#ff8a24] sm:text-xs">
          <span className="h-px w-7 bg-[#ff8a24] shadow-[0_0_8px_#ff8a24]" />Craque Vision<span className="h-px w-7 bg-[#ff8a24] shadow-[0_0_8px_#ff8a24]" />
        </div>
        <h2 className="sponsor-neon-title bg-gradient-to-r from-[#7dff4f] via-[#d7ffbd] to-[#ff9a3d] bg-clip-text text-xl font-black uppercase tracking-[.12em] text-transparent sm:text-2xl md:text-3xl">Nossos Patrocinadores</h2>
        <p className="mt-1 text-[11px] font-medium tracking-wide text-gray-300 sm:text-sm">Marcas que acreditam no talento e apoiam o futebol</p>
      </div>
      <div className="relative w-full overflow-hidden rounded-xl border border-[#39ff14]/40 bg-primary-dark shadow-[0_0_18px_rgba(57,255,20,.12)]" style={{ height: '280px' }}>
      {images.map((img, i) => (
        <div
          key={img.id}
          className={`absolute inset-0 transition-opacity duration-700 ${
            i === current ? 'opacity-100 z-10' : 'opacity-0 z-0'
          }`}
        >
          {img.link ? (
            <a
              href={img.link}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Acessar anúncio: ${img.title || 'Anúncio'}`}
              className="relative block w-full h-full cursor-pointer"
            >
              <img
                src={img.image_url}
                alt={img.title || 'Anúncio'}
                className="w-full h-full object-cover"
              />
              <span className="ad-click-hint pointer-events-none absolute bottom-5 right-5 flex items-center gap-2 rounded-full bg-black/75 px-3 py-2 text-white shadow-lg ring-1 ring-white/30">
                <span className="text-3xl leading-none" aria-hidden="true">👆</span>
                <span className="text-xs font-semibold tracking-wide">TOQUE PARA ACESSAR</span>
              </span>
            </a>
          ) : (
            <img
              src={img.image_url}
              alt={img.title || 'Anúncio'}
              className="w-full h-full object-cover"
            />
          )}
          {img.title && (
            <div className="pointer-events-none absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-4">
              <p className="text-white text-sm font-medium">{img.title}</p>
            </div>
          )}
        </div>
      ))}
      </div>
    </section>
  );
};

export default CarouselBanner;
