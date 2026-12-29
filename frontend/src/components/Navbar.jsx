import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Menu, X, User, LogOut, Search, Home, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';

const Navbar = () => {
  const { user, logout, isAuthenticated, stopAdminAccessSession } = useAuth();
  const navigate = useNavigate();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [accessSecondsLeft, setAccessSecondsLeft] = useState(null);

  useEffect(() => {
    if (!user?.admin_access_override) {
      setAccessSecondsLeft(null);
      return undefined;
    }
    const expiresAt = Number(sessionStorage.getItem('admin_access_expires_at'));
    if (!Number.isFinite(expiresAt) || expiresAt <= 0) {
      setAccessSecondsLeft(null);
      return undefined;
    }
    const updateRemaining = () => setAccessSecondsLeft(Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)));
    updateRemaining();
    const interval = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(interval);
  }, [user?.admin_access_override]);

  const handleLogout = () => {
    if (user?.admin_access_override) {
      stopAdminAccessSession();
      navigate('/admin');
      return;
    }
    logout();
    navigate('/');
  };

  const getDashboardLink = () => {
    if (!user) return '/login';
    switch (user.user_type) {
      case 'athlete': return '/dashboard';
      case 'scout':
      case 'club': return '/scout';
      case 'admin': return '/admin';
      default: return '/';
    }
  };

  return (
    <>
    <nav className="bg-primary-dark/95 backdrop-blur-md border-b border-accent/20 sticky top-0 z-50">
      <div className="container mx-auto px-4">
        <div className="flex items-center justify-between h-16">
          <Link to="/" className="flex items-center gap-2">
            <Trophy className="w-8 h-8 text-accent" />
            <span className="text-xl font-bold text-gradient">Craque Vision</span>
          </Link>

          <div className="hidden md:flex items-center gap-8">
            <Link to="/" className="text-gray-300 hover:text-accent transition-colors flex items-center gap-2">
              <Home className="w-4 h-4" />
              Início
            </Link>
            <Link to="/buscar" className="text-gray-300 hover:text-accent transition-colors flex items-center gap-2">
              <Search className="w-4 h-4" />
              Buscar
            </Link>
            <Link to="/planos" className="text-gray-300 hover:text-accent transition-colors">
              Planos
            </Link>
            <Link to="/patrocinador" className="text-gray-300 hover:text-accent transition-colors">
              Seja um patrocinador
            </Link>
            
            {isAuthenticated ? (
              <div className="flex items-center gap-4">
                {user?.user_type === 'club' && !user?.admin_access_override && <Link to="/clube/patrocinio" className="text-gray-300 hover:text-accent transition-colors">Área do patrocinador</Link>}
                {user?.user_type === 'admin' && <Link to="/admin/patrocinadores" className="text-gray-300 hover:text-accent transition-colors">Patrocinadores</Link>}
                <Link 
                  to={getDashboardLink()}
                  className="text-gray-300 hover:text-accent transition-colors flex items-center gap-2"
                >
                  {user?.avatar ? (
                    <img 
                      src={user.avatar} 
                      alt={user?.name}
                      className="w-8 h-8 rounded-full object-cover border-2 border-accent/50"
                    />
                  ) : (
                    <div className="w-8 h-8 bg-accent/10 rounded-full flex items-center justify-center border-2 border-accent/30">
                      <User className="w-4 h-4 text-accent" />
                    </div>
                  )}
                  <span className="hidden lg:inline">{user?.name}</span>
                </Link>
                <button 
                  onClick={handleLogout}
                  className="text-gray-300 hover:text-red-400 transition-colors flex items-center gap-2"
                >
                  <LogOut className="w-4 h-4" />
                  Sair
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-4">
                <Link to="/login" className="text-gray-300 hover:text-accent transition-colors">
                  Entrar
                </Link>
                <Link to="/register" className="btn-primary">
                  Cadastrar
                </Link>
              </div>
            )}
          </div>

          <button 
            className="md:hidden text-gray-300"
            onClick={() => setIsMenuOpen(!isMenuOpen)}
          >
            {isMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>

        {isMenuOpen && (
          <div className="md:hidden py-4 border-t border-accent/20">
            <div className="flex flex-col gap-4">
              <Link to="/" className="text-gray-300 hover:text-accent transition-colors">
                Início
              </Link>
              <Link to="/buscar" className="text-gray-300 hover:text-accent transition-colors">
                Buscar Atletas
              </Link>
              <Link to="/planos" className="text-gray-300 hover:text-accent transition-colors">
                Planos
              </Link>
              <Link to="/patrocinador" className="text-gray-300 hover:text-accent transition-colors">
                Seja um patrocinador
              </Link>
              
              {isAuthenticated ? (
                <>
                  {user?.user_type === 'club' && !user?.admin_access_override && <Link to="/clube/patrocinio" className="text-gray-300 hover:text-accent transition-colors">Área do patrocinador</Link>}
                  {user?.user_type === 'admin' && <Link to="/admin/patrocinadores" className="text-gray-300 hover:text-accent transition-colors">Patrocinadores</Link>}
                  <Link to={getDashboardLink()} className="text-gray-300 hover:text-accent transition-colors">
                    Meu Perfil
                  </Link>
                  <button 
                    onClick={handleLogout}
                    className="text-red-400 hover:text-red-300 transition-colors text-left"
                  >
                    Sair
                  </button>
                </>
              ) : (
                <>
                  <Link to="/login" className="text-gray-300 hover:text-accent transition-colors">
                    Entrar
                  </Link>
                  <Link to="/register" className="btn-primary text-center">
                    Cadastrar
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </nav>
    {user?.admin_access_override && (
      <div role="status" className="sticky top-16 z-40 border-b border-amber-400/40 bg-amber-950 px-4 py-3 text-amber-100">
        <div className="container mx-auto flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm"><strong>Acesso administrativo sem cobrança: {user.admin_access_role === 'scout' ? 'olheiro' : user.admin_access_role === 'club' ? 'clube normal' : 'clube personalizado'}.</strong> Funcionalidades reais; alterações feitas no tenant próprio ficam guardadas. Estado financeiro continua real; pagamentos e comprovativos estão bloqueados. {accessSecondsLeft === null ? 'Duração máxima de 20 minutos.' : accessSecondsLeft === 0 ? 'Sessão expirada; volte ao administrador.' : `Tempo restante: ${String(Math.floor(accessSecondsLeft / 60)).padStart(2, '0')}:${String(accessSecondsLeft % 60).padStart(2, '0')}.`}</p>
          <button onClick={handleLogout} className="shrink-0 rounded border border-amber-200/40 px-3 py-1 text-sm hover:bg-amber-900">Voltar ao administrador</button>
        </div>
      </div>
    )}
    </>
  );
};

export default Navbar;
