import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageCircle, X, Send, Sparkles, Minus, Mic, MicOff, Volume2, VolumeX } from 'lucide-react';
import api from '../services/api';
import './FootballAssistant.css';

const welcome = {
  role: 'assistant',
  content: 'Fala, craque! ⚽ Sou o mascote do Craque Vision. Pode falar comigo pelo microfone ou escrever sua dúvida. Estou aqui para ajudar!'
};

function cleanSpeechText(value = '') {
  return String(value)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[*_~\x60#>|]/g, ' ')
    .replace(/^\s*[-+•]\s+/gm, '')
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D\u{1F3FB}-\u{1F3FF}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function FootballerMascot() {
  return (
    <svg className="cv-mascot-art" viewBox="0 0 160 190" role="img" aria-label="Robô jogador de futebol do Craque Vision">
      <defs>
        <linearGradient id="cv-metal" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#f5f7fa"/><stop offset=".48" stopColor="#64748b"/><stop offset="1" stopColor="#202938"/></linearGradient>
        <linearGradient id="cv-suit" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#253244"/><stop offset="1" stopColor="#080e18"/></linearGradient>
        <linearGradient id="cv-visor" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#142d2b"/><stop offset="1" stopColor="#020609"/></linearGradient>
      </defs>
      <ellipse cx="78" cy="183" rx="58" ry="5" fill="#000" opacity=".28"/>
      <g stroke="#111827" strokeWidth="2.5" strokeLinejoin="round">
        <path d="M48 115L43 151L57 158L72 128L85 158L101 151L96 113Z" fill="url(#cv-suit)"/>
        <path d="M43 146L59 151L55 169L39 168Z" fill="#111827"/><path d="M84 151L101 145L108 165L92 170Z" fill="#111827"/>
        <path d="M38 162L57 164L64 174L34 178Q26 177 29 170Z" fill="#101722"/>
        <path d="M91 164L108 160L126 171Q130 178 120 179L91 177Z" fill="#101722"/>
        <path d="M35 171L62 171L65 176L35 180L27 177Z" fill="#9cff00" stroke="#ff7a1a" strokeWidth="1.5"/>
        <path d="M94 171L121 170L130 176L122 181L93 178Z" fill="#9cff00" stroke="#ff7a1a" strokeWidth="1.5"/>
        <path d="M45 69L30 88L21 112L31 118L49 97L55 83Z" fill="url(#cv-metal)"/>
        <path d="M108 69L124 87L138 103L130 112L111 96L101 82Z" fill="url(#cv-metal)"/>
        <path d="M18 108L29 112L31 125L21 130L12 121Z" fill="url(#cv-metal)"/>
        <path d="M130 104L142 99L150 109L144 121L132 118Z" fill="url(#cv-metal)"/>
        <path d="M43 69Q78 55 112 69L119 119Q78 135 37 118Z" fill="url(#cv-suit)"/>
        <path d="M51 78L78 91L104 78L99 119L78 125L56 118Z" fill="#111e2c"/>
        <path d="M59 82L78 91L96 82" fill="none" stroke="#9cff00" strokeWidth="4"/>
        <path d="M69 97L78 104L87 97" fill="none" stroke="#ff7a1a" strokeWidth="3"/>
        <path d="M39 18Q42 3 78 4Q115 4 119 20L115 58Q111 76 78 78Q45 76 41 58Z" fill="url(#cv-metal)"/>
        <path d="M47 25Q78 13 111 25L108 53Q78 67 49 53Z" fill="url(#cv-visor)" stroke="#111827" strokeWidth="3"/>
        <path d="M58 39Q65 30 72 39M84 39Q92 30 99 39" fill="none" stroke="#9cff00" strokeWidth="4" strokeLinecap="round"/>
        <path d="M68 49Q78 57 89 49" fill="none" stroke="#9cff00" strokeWidth="3" strokeLinecap="round"/>
        <path d="M42 31L32 38L35 54L45 58M114 31L124 38L121 54L111 58" fill="none" stroke="#ff7a1a" strokeWidth="5"/>
        <path d="M59 7L78 1L98 7" fill="none" stroke="#9cff00" strokeWidth="4" strokeLinecap="round"/>
        <path d="M58 116L78 127L99 116" fill="none" stroke="#ff7a1a" strokeWidth="3"/>
      </g>
      <g className="cv-mascot-ball"><circle cx="136" cy="143" r="17" fill="#f8fafc" stroke="#111827" strokeWidth="2.5"/><path d="M131 130L141 130L147 139L140 148L130 145L126 137Z" fill="#111827"/><path d="M119 143L124 143M147 151L151 156M132 159L130 164" stroke="#111827" strokeWidth="2"/></g>
      <path d="M22 91L29 84L34 91" fill="none" stroke="#9cff00" strokeWidth="3" strokeLinecap="round"/>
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
  const voiceModeActiveRef = useRef(false);
  const speakingRef = useRef(false);
  const processingRef = useRef(false);
  const restartRecognitionRef = useRef(null);

  useEffect(() => { voiceEnabledRef.current = voiceEnabled; }, [voiceEnabled]);

  const speak = useCallback((text) => {
    if (!voiceEnabledRef.current || !('speechSynthesis' in window) || !text) {
      processingRef.current = false;
      if (voiceModeActiveRef.current) restartRecognitionRef.current?.();
      return;
    }
    window.speechSynthesis.cancel();
    const spokenText = cleanSpeechText(text);
    if (!spokenText) return;
    const utterance = new SpeechSynthesisUtterance(spokenText);
    utterance.lang = 'pt-BR';
    utterance.rate = 1;
    utterance.pitch = 1;
    utterance.onstart = () => { speakingRef.current = true; recognitionRef.current?.stop(); };
    utterance.onend = () => {
      speakingRef.current = false;
      processingRef.current = false;
      if (voiceModeActiveRef.current) restartRecognitionRef.current?.();
    };
    utterance.onerror = () => {
      speakingRef.current = false;
      processingRef.current = false;
      if (voiceModeActiveRef.current) restartRecognitionRef.current?.();
    };
    window.speechSynthesis.speak(utterance);
  }, []);

  useEffect(() => {
    if (open && !minimized) {
      listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
      inputRef.current?.focus();
    }
  }, [messages, open, minimized]);

  useEffect(() => () => {
    voiceModeActiveRef.current = false;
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
      processingRef.current = false;
      setError(err.response?.data?.error || 'Não consegui conectar ao atendimento. Tente novamente em instantes.');
      setVoiceStatus('');
      if (voiceModeActiveRef.current) restartRecognitionRef.current?.();
    } finally {
      setSending(false);
    }
  }

  function startRecognition() {
    if (!voiceModeActiveRef.current || speakingRef.current || processingRef.current) return;
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      voiceModeActiveRef.current = false;
      setListening(false);
      setError('O reconhecimento de voz não está disponível neste navegador. Você ainda pode escrever sua pergunta.');
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = 'pt-BR';
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => {
      setListening(true);
      setVoiceStatus('Estou ouvindo... pode falar');
    };
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript && voiceModeActiveRef.current) {
        processingRef.current = true;
        setDraft(transcript);
        setVoiceStatus('Entendi. Preparando a resposta...');
        sendMessage(transcript);
      }
    };
    recognition.onerror = (event) => {
      setListening(false);
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        voiceModeActiveRef.current = false;
        setListening(false);
        setVoiceStatus('');
        setError('Permita o acesso ao microfone nas configurações do navegador para conversar por voz.');
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setVoiceStatus('Tive uma falha momentânea no microfone. Tentando novamente...');
      }
    };
    recognition.onend = () => {
      setListening(false);
      if (voiceModeActiveRef.current && !speakingRef.current && !processingRef.current) {
        window.setTimeout(() => restartRecognitionRef.current?.(), 350);
      }
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setListening(false);
      if (voiceModeActiveRef.current) {
        window.setTimeout(() => restartRecognitionRef.current?.(), 700);
      }
    }
  }

  restartRecognitionRef.current = startRecognition;

  function startListening() {
    if (voiceModeActiveRef.current) {
      voiceModeActiveRef.current = false;
      processingRef.current = false;
      speakingRef.current = false;
      recognitionRef.current?.stop();
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      setListening(false);
      setVoiceStatus('Conversa por voz desligada');
      return;
    }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError('O reconhecimento de voz não está disponível neste navegador. Você ainda pode escrever sua pergunta.');
      return;
    }
    setError('');
    voiceModeActiveRef.current = true;
    processingRef.current = false;
    setVoiceStatus('Ativando conversa contínua...');
    startRecognition();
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
            <button className="cv-chat-icon-button" type="button" onClick={() => { setVoiceEnabled(value => !value); if (voiceEnabled && 'speechSynthesis' in window) { window.speechSynthesis.cancel(); speakingRef.current = false; processingRef.current = false; if (voiceModeActiveRef.current) restartRecognitionRef.current?.(); } }} aria-label={voiceEnabled ? 'Desativar voz' : 'Ativar voz'} title={voiceEnabled ? 'Desativar voz' : 'Ativar voz'}>{voiceEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}</button>
            <button className="cv-chat-icon-button" type="button" onClick={() => setMinimized(true)} aria-label="Minimizar conversa"><Minus size={18} /></button>
            <button className="cv-chat-icon-button" type="button" onClick={() => { setOpen(false); setMinimized(false); voiceModeActiveRef.current = false; processingRef.current = false; speakingRef.current = false; recognitionRef.current?.stop(); setListening(false); if ('speechSynthesis' in window) window.speechSynthesis.cancel(); }} aria-label="Fechar conversa"><X size={18} /></button>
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
            <button className={`cv-chat-mic ${voiceModeActiveRef.current ? 'is-listening' : ''}`} type="button" onClick={startListening} aria-label={voiceModeActiveRef.current ? 'Desligar conversa contínua' : 'Ativar conversa contínua'} title={voiceModeActiveRef.current ? 'Desligar conversa contínua' : 'Ativar conversa contínua'}>{voiceModeActiveRef.current ? <MicOff size={19} /> : <Mic size={19} />}</button>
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
        <FootballerMascot />
      </button>
    </div>
  );
}
