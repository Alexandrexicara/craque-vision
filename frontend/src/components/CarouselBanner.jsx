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
    <div className="relative w-full overflow-hidden bg-primary-dark border-b border-gray-800" style={{ height: '280px' }}>
      <style>{`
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
  );
};

export default CarouselBanner;
