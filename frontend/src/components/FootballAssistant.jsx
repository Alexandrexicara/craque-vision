import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageCircle, X, Send, Sparkles, Minus, Mic, MicOff, Volume2, VolumeX } from 'lucide-react';
import api from '../services/api';
import './FootballAssistant.css';

const welcome = {
  role: 'assistant',
  content: 'Fala, craque! ⚽ Sou o mascote do Craque Vision. Pode falar comigo pelo microfone ou escrever sua dúvida. Estou aqui para ajudar!'
};

function FootballerMascot() {
  return (
    <svg className="cv-mascot-art" viewBox="0 0 120 144" role="img" aria-label="Mascote jogador de futebol do Craque Vision">
      <ellipse cx="61" cy="137" rx="35" ry="5" fill="rgba(0,0,0,.24)" />
      <path d="M39 83 L34 119 L48 122 L58 94 L69 122 L84 119 L78 82Z" fill="#202735" stroke="#111827" strokeWidth="2" />
      <path d="M35 115 L49 116 L48 130 L31 132 Q26 131 29 126Z" fill="#f4f5f7" stroke="#17202c" strokeWidth="2" />
      <path d="M68 115 L83 114 L91 127 Q93 132 87 133 L69 130Z" fill="#f4f5f7" stroke="#17202c" strokeWidth="2" />
      <path d="M28 128 L49 128 L53 135 L26 137 Q20 136 23 132Z" fill="#ff7a1a" stroke="#111827" strokeWidth="2" />
      <path d="M71 127 L90 128 L99 134 Q101 138 94 138 L69 136Z" fill="#ff7a1a" stroke="#111827" strokeWidth="2" />
      <path d="M31 49 Q30 42 39 39 L80 39 Q90 43 88 53 L81 91 Q59 100 36 90Z" fill="#0b9b65" stroke="#073e35" strokeWidth="3" />
      <path d="M53 42 L61 52 L69 42 L66 91 L57 91Z" fill="#f4f5f7" opacity=".95" />
      <path d="M38 51 L24 66 L31 73 L44 61 M83 51 L96 65 L89 73 L77 61" fill="none" stroke="#e8b58b" strokeWidth="9" strokeLinecap="round" />
      <path d="M49 40 Q60 48 72 40 L68 34 L52 34Z" fill="#e8b58b" />
      <ellipse cx="60" cy="25" rx="21" ry="23" fill="#e8b58b" stroke="#9c6040" strokeWidth="1.5" />
      <path d="M39 25 Q36 2 60 3 Q83 2 82 26 L76 17 Q62 22 43 16Z" fill="#202735" />
      <path d="M44 29 Q49 25 54 29 M66 29 Q72 25 77 29" fill="none" stroke="#202735" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="50" cy="32" r="2" fill="#202735" /><circle cx="70" cy="32" r="2" fill="#202735" />
      <path d="M54 40 Q61 45 68 39" fill="none" stroke="#8b4538" strokeWidth="2" strokeLinecap="round" />
      <path d="M43 13 Q59 5 77 13" fill="none" stroke="#ff7a1a" strokeWidth="5" strokeLinecap="round" />
      <path d="M44 68 L51 74 L44 80 M77 68 L70 74 L77 80" fill="none" stroke="#ff7a1a" strokeWidth="3" />
      <text x="60" y="65" textAnchor="middle" fontSize="8" fontWeight="900" fill="white">CV</text>
      <g className="cv-mascot-ball">
        <circle cx="101" cy="111" r="12" fill="#fff" stroke="#18202c" strokeWidth="2" />
        <path d="M97 101 L104 102 L108 108 L103 114 L96 112 L93 106Z" fill="#18202c" />
        <path d="M101 99 L101 92 M111 111 L117 113 M91 116 L87 121" stroke="#18202c" strokeWidth="1.5" />
      </g>
    </svg>
  );
}

export default function FootballAssistant() {
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [messages, setMessages] = useState([welcome]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voiceStatus, setVoiceStatus] = useState('');
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const recognitionRef = useRef(null);
  const voiceEnabledRef = useRef(true);

  useEffect(() => { voiceEnabledRef.current = voiceEnabled; }, [voiceEnabled]);

  const speak = useCallback((text) => {
    if (!voiceEnabledRef.current || !('speechSynthesis' in window) || !text) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'pt-BR';
    utterance.rate = 1;
    utterance.pitch = 1;
    window.speechSynthesis.speak(utterance);
  }, []);

  useEffect(() => {
    if (open && !minimized) {
      listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
      inputRef.current?.focus();
    }
  }, [messages, open, minimized]);

  useEffect(() => () => {
    recognitionRef.current?.stop();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }, []);

  async function sendMessage(text = draft) {
    const question = text.trim();
    if (!question || sending) return;
    const nextMessages = [...messages, { role: 'user', content: question }];
    setMessages(nextMessages);
    setDraft('');
    setError('');
    setVoiceStatus('Pensando na resposta...');
    setSending(true);
    try {
      const response = await api.post('/assistant/chat', {
        messages: nextMessages.slice(-16).map(({ role, content }) => ({ role, content }))
      });
      const answer = response.data?.reply || 'Não consegui formular uma resposta agora. Pode repetir?';
      setMessages(current => [...current, { role: 'assistant', content: answer }]);
      setVoiceStatus(voiceEnabledRef.current ? 'Respondendo por voz' : 'Resposta enviada');
      speak(answer);
    } catch (err) {
      setError(err.response?.data?.error || 'Não consegui conectar ao atendimento. Tente novamente em instantes.');
      setVoiceStatus('');
    } finally {
      setSending(false);
    }
  }

  function startListening() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError('O reconhecimento de voz não está disponível neste navegador. Você ainda pode escrever sua pergunta.');
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }
    setError('');
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    const recognition = new SpeechRecognition();
    recognition.lang = 'pt-BR';
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => { setListening(true); setVoiceStatus('Estou ouvindo... fale sua pergunta'); };
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setDraft(transcript);
        setVoiceStatus('Entendi. Enviando sua pergunta...');
        sendMessage(transcript);
      }
    };
    recognition.onerror = (event) => {
      setListening(false);
      setVoiceStatus('');
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') setError('Permita o acesso ao microfone nas configurações do navegador para conversar por voz.');
      else if (event.error !== 'no-speech' && event.error !== 'aborted') setError('Não consegui ouvir. Toque no microfone e tente novamente.');
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    try { recognition.start(); }
    catch { setListening(false); setError('Não foi possível iniciar o microfone. Tente novamente.'); }
  }

  function handleSubmit(event) {
    event.preventDefault();
    sendMessage();
  }

  return (
    <div className="cv-assistant-root">
      {open && !minimized && (
        <section className="cv-chat-panel" aria-label="Conversa por voz com o Craque Vision">
          <header className="cv-chat-header">
            <div className="cv-chat-avatar"><FootballerMascot /></div>
            <div className="cv-chat-heading">
              <strong>Craque Vision</strong>
              <span><i /> {listening ? 'Estou ouvindo você' : 'Converse comigo por voz'}</span>
            </div>
            <button className="cv-chat-icon-button" type="button" onClick={() => { setVoiceEnabled(value => !value); if (voiceEnabled && 'speechSynthesis' in window) window.speechSynthesis.cancel(); }} aria-label={voiceEnabled ? 'Desativar voz' : 'Ativar voz'} title={voiceEnabled ? 'Desativar voz' : 'Ativar voz'}>{voiceEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}</button>
            <button className="cv-chat-icon-button" type="button" onClick={() => setMinimized(true)} aria-label="Minimizar conversa"><Minus size={18} /></button>
            <button className="cv-chat-icon-button" type="button" onClick={() => { setOpen(false); setMinimized(false); recognitionRef.current?.stop(); if ('speechSynthesis' in window) window.speechSynthesis.cancel(); }} aria-label="Fechar conversa"><X size={18} /></button>
          </header>
          <div className="cv-chat-messages" ref={listRef} aria-live="polite">
            {messages.map((message, index) => (
              <div className={`cv-chat-message cv-chat-${message.role}`} key={index}>{message.content}</div>
            ))}
            {sending && <div className="cv-chat-message cv-chat-assistant cv-chat-typing"><span /><span /><span /></div>}
            {error && <p className="cv-chat-error">{error}</p>}
          </div>
          <div className="cv-chat-voice-status" aria-live="polite">{voiceStatus || 'Toque no microfone e fale normalmente'}</div>
          <form className="cv-chat-compose" onSubmit={handleSubmit}>
            <button className={`cv-chat-mic ${listening ? 'is-listening' : ''}`} type="button" onClick={startListening} disabled={sending} aria-label={listening ? 'Parar de ouvir' : 'Falar com o assistente'} title="Falar com o assistente">{listening ? <MicOff size={19} /> : <Mic size={19} />}</button>
            <input ref={inputRef} value={draft} onChange={event => setDraft(event.target.value)} placeholder="Ou escreva aqui..." maxLength={1200} aria-label="Escreva sua mensagem" />
            <button className="cv-chat-send" type="submit" disabled={!draft.trim() || sending} aria-label="Enviar mensagem"><Send size={17} /></button>
          </form>
          <div className="cv-chat-footnote"><Sparkles size={12} /> Pode falar; eu respondo em voz alta</div>
        </section>
      )}
      {open && minimized && (
        <button className="cv-chat-resume" type="button" onClick={() => setMinimized(false)}>
          <MessageCircle size={18} /> Continuar conversa
        </button>
      )}
      <button className={`cv-mascot-launcher ${open ? 'cv-mascot-open' : ''}`} type="button" onClick={() => { setOpen(value => !value); setMinimized(false); }} aria-label={open ? 'Fechar assistente' : 'Abrir assistente Craque Vision'}>
        <span className="cv-mascot-speech">{open ? 'Até já!' : 'Fale comigo!'} <b>⚽</b></span>
        <FootballerMascot />
      </button>
    </div>
  );
}
