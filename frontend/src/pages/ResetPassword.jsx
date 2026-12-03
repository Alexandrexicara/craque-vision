import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Lock, Trophy, CheckCircle, AlertCircle, Eye, EyeOff } from 'lucide-react';
import api from '../services/api';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (password.length < 8) return setError('A senha deve ter pelo menos 8 caracteres.');
    if (password !== confirmPassword) return setError('As senhas não coincidem.');
    setLoading(true);
    try {
      const response = await api.post('/password-reset/reset', { token, password });
      setSuccess(response.data.message);
      setTimeout(() => navigate('/login'), 1800);
    } catch (err) {
      setError(err.response?.data?.error || 'Link inválido ou expirado. Solicite outro.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center py-12 px-4">
      <div className="w-full max-w-md card p-8">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-accent/10 rounded-full mb-4"><Trophy className="w-8 h-8 text-accent" /></div>
          <h1 className="text-2xl font-bold text-white mb-2">Criar nova senha</h1>
          <p className="text-gray-400">Escolha uma senha segura com pelo menos 8 caracteres.</p>
        </div>
        {!token && <div className="bg-red-500/10 border border-red-500/30 text-red-400 p-4 rounded-lg mb-6">Link sem token. Solicite uma nova recuperação.</div>}
        {error && <div className="bg-red-500/10 border border-red-500/30 text-red-400 p-4 rounded-lg mb-6 flex items-center gap-2"><AlertCircle className="w-5 h-5" />{error}</div>}
        {success ? (
          <div className="bg-green-500/10 border border-green-500/30 text-green-300 p-4 rounded-lg flex items-center gap-3"><CheckCircle className="w-5 h-5" />{success}</div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">Nova senha</label>
              <div className="relative"><Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" /><input type={showPassword ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" className="w-full bg-primary-dark border border-gray-600 rounded-lg py-3 pl-10 pr-12 text-white focus:border-accent focus:outline-none" placeholder="Mínimo de 8 caracteres" /><button type="button" onClick={() => setShowPassword(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">{showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}</button></div>
            </div>
            <div><label className="block text-sm font-medium text-gray-300 mb-2">Confirmar nova senha</label><input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required autoComplete="new-password" className="w-full bg-primary-dark border border-gray-600 rounded-lg py-3 px-4 text-white focus:border-accent focus:outline-none" placeholder="Digite novamente" /></div>
            <button type="submit" disabled={loading || !token || !!success} className="w-full btn-primary py-3 disabled:opacity-50">{loading ? 'Salvando...' : 'Salvar nova senha'}</button>
          </form>
        )}
        <div className="mt-6 text-center"><Link to="/login" className="text-accent hover:text-accent-light">Voltar para entrar</Link></div>
      </div>
    </div>
  );
}
