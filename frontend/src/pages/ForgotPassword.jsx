import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, ArrowLeft, Trophy, CheckCircle, AlertCircle } from 'lucide-react';
import api from '../services/api';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const response = await api.post('/password-reset/forgot', { email });
      setMessage(response.data.message);
    } catch (err) {
      setError(err.response?.data?.error || 'Não foi possível solicitar a redefinição.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center py-12 px-4">
      <div className="w-full max-w-md card p-8">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-accent/10 rounded-full mb-4"><Trophy className="w-8 h-8 text-accent" /></div>
          <h1 className="text-2xl font-bold text-white mb-2">Esqueceu sua senha?</h1>
          <p className="text-gray-400">Informe o e-mail da sua conta. Enviaremos automaticamente um link seguro para redefinir sua senha. Verifique também a caixa de spam.</p>
        </div>
        {error && <div className="bg-red-500/10 border border-red-500/30 text-red-400 p-4 rounded-lg mb-6 flex items-center gap-2"><AlertCircle className="w-5 h-5" />{error}</div>}
        {message ? (
          <div className="bg-green-500/10 border border-green-500/30 text-green-300 p-4 rounded-lg flex items-start gap-3"><CheckCircle className="w-5 h-5 mt-0.5 shrink-0" /><p>{message}</p></div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">E-mail cadastrado</label>
              <div className="relative"><Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" /><input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" className="w-full bg-primary-dark border border-gray-600 rounded-lg py-3 pl-10 pr-4 text-white placeholder-gray-500 focus:border-accent focus:outline-none" placeholder="seu@email.com" /></div>
            </div>
            <button type="submit" disabled={loading} className="w-full btn-primary py-3 disabled:opacity-50">{loading ? 'Solicitando...' : 'Solicitar recuperação de senha'}</button>
          </form>
        )}
        <div className="mt-6 text-center"><Link to="/login" className="inline-flex items-center gap-2 text-accent hover:text-accent-light"><ArrowLeft className="w-4 h-4" />Voltar para entrar</Link></div>
      </div>
    </div>
  );
}
