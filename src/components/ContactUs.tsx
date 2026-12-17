import React, { useEffect, useState } from 'react';
import { 
  Mail, 
  Phone, 
  MapPin, 
  Clock, 
  Send, 
  CheckCircle2, 
  AlertCircle, 
  Loader2, 
  MessageSquare, 
  ShieldCheck, 
  Copy, 
  Check, 
  PhoneCall,
  Globe,
} from 'lucide-react';
import {
  CONTACT_SUBJECT_OPTIONS,
  ContactChannel,
  ContactChannelType,
  ContactFormData,
  ContactFormErrors,
  buildDefaultContactChannels,
  getSafeContactChannelHref,
} from '../types/contact';
import { contactService } from '../services/contactService';
import { maskPhone } from '../utils/maskUtils';
import { useAuth } from '../context/AuthContext';

interface ContactUsProps {
  id?: string;
  onNavigateHome?: () => void;
  isStandalonePage?: boolean;
  supportEmail?: string;
}

const MAX_MESSAGE_LENGTH = 1000;

const CHANNEL_STYLE_MAP: Record<
  ContactChannelType,
  {
    icon: React.ComponentType<{ className?: string }>;
    iconBox: string;
    hoverBox: string;
    linkHover: string;
  }
> = {
  email: {
    icon: Mail,
    iconBox: 'bg-sky-100 dark:bg-sky-950/80 text-sky-800 dark:text-sky-300 group-hover:bg-sky-700 group-hover:text-white',
    hoverBox: 'hover:border-sky-200 dark:hover:border-sky-700 hover:bg-sky-50/40 dark:hover:bg-slate-800',
    linkHover: 'hover:text-sky-700 dark:hover:text-sky-400',
  },
  whatsapp: {
    icon: PhoneCall,
    iconBox: 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 group-hover:bg-emerald-700 group-hover:text-white',
    hoverBox: 'hover:border-emerald-200 dark:hover:border-emerald-700 hover:bg-emerald-50/40 dark:hover:bg-slate-800',
    linkHover: 'hover:text-emerald-700 dark:hover:text-emerald-400',
  },
  phone: {
    icon: Phone,
    iconBox: 'bg-indigo-100 dark:bg-indigo-950/80 text-indigo-800 dark:text-indigo-300 group-hover:bg-indigo-700 group-hover:text-white',
    hoverBox: 'hover:border-indigo-200 dark:hover:border-indigo-700 hover:bg-indigo-50/40 dark:hover:bg-slate-800',
    linkHover: 'hover:text-indigo-700 dark:hover:text-indigo-400',
  },
  hours: {
    icon: Clock,
    iconBox: 'bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300',
    hoverBox: '',
    linkHover: 'hover:text-amber-700 dark:hover:text-amber-400',
  },
  location: {
    icon: MapPin,
    iconBox: 'bg-purple-100 dark:bg-purple-950/80 text-purple-800 dark:text-purple-300',
    hoverBox: '',
    linkHover: 'hover:text-purple-700 dark:hover:text-purple-400',
  },
  link: {
    icon: Globe,
    iconBox: 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 group-hover:bg-sky-700 group-hover:text-white',
    hoverBox: 'hover:border-sky-200 dark:hover:border-sky-700 hover:bg-sky-50/40 dark:hover:bg-slate-800',
    linkHover: 'hover:text-sky-700 dark:hover:text-sky-400',
  },
};

export const ContactUs: React.FC<ContactUsProps> = ({ 
  id = 'fale-conosco',
  onNavigateHome,
  isStandalonePage = false,
  supportEmail = 'suporte@psiconnect.com.br',
}) => {
  const { user } = useAuth();

  // Configured public contact channels loaded from Firestore
  const [contactChannels, setContactChannels] = useState<ContactChannel[]>(() =>
    buildDefaultContactChannels(supportEmail).filter(c => c.isActive)
  );
  const [loadingChannels, setLoadingChannels] = useState(true);

  // Form State
  const [formData, setFormData] = useState<ContactFormData>({
    name: '',
    email: '',
    phone: '',
    subject: '',
    message: ''
  });

  const [errors, setErrors] = useState<ContactFormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionSuccess, setSubmissionSuccess] = useState<{
    protocol: string;
    createdAt: string;
  } | null>(null);

  // Quick feedback for copying channel value to clipboard
  const [copiedChannelId, setCopiedChannelId] = useState<string | null>(null);

  // Load admin-configured contact channels on mount and when returning to window
  useEffect(() => {
    let active = true;
    const loadChannels = async () => {
      try {
        const res = await contactService.fetchPublicContactChannels(supportEmail);
        if (active) {
          setContactChannels(res.channels);
        }
      } catch {
        // Fallback already populated cleanly on initial state
      } finally {
        if (active) {
          setLoadingChannels(false);
        }
      }
    };
    void loadChannels();
    const onFocus = () => {
      void loadChannels();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
    };
  }, [supportEmail]);

  // Prefill contact fields when user is authenticated and fields are still blank
  useEffect(() => {
    if (!user) return;
    setFormData(prev => ({
      ...prev,
      name: prev.name || user.name || '',
      email: prev.email || user.email || '',
      phone: prev.phone || (user.phone ? maskPhone(user.phone) : ''),
    }));
  }, [user]);

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = maskPhone(e.target.value);
    setFormData(prev => ({ ...prev, phone: formatted }));
    if (errors.phone) {
      setErrors(prev => ({ ...prev, phone: undefined }));
    }
    if (submitError) setSubmitError(null);
  };

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;

    if (name === 'message' && value.length > MAX_MESSAGE_LENGTH) {
      return; // Respect character limit
    }

    setFormData(prev => ({ ...prev, [name]: value }));

    // Clear error for field upon typing
    if (errors[name as keyof ContactFormErrors]) {
      setErrors(prev => ({ ...prev, [name]: undefined }));
    }
    if (submitError) setSubmitError(null);
  };

  const validateForm = (): boolean => {
    const newErrors: ContactFormErrors = {};

    // Validate Name
    if (!formData.name.trim()) {
      newErrors.name = 'Por favor, informe seu nome completo.';
    } else if (formData.name.trim().length < 3) {
      newErrors.name = 'O nome deve ter no mínimo 3 caracteres.';
    }

    // Validate Email
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    if (!formData.email.trim()) {
      newErrors.email = 'O e-mail é obrigatório para retornarmos o contato.';
    } else if (!emailRegex.test(formData.email.trim())) {
      newErrors.email = 'Insira um endereço de e-mail válido (ex: seuemail@exemplo.com).';
    }

    // Validate Phone (optional, but if filled, validate minimum length)
    const rawPhoneDigits = formData.phone.replace(/\D/g, '');
    if (rawPhoneDigits.length > 0 && rawPhoneDigits.length < 10) {
      newErrors.phone = 'Informe um telefone completo com DDD válido.';
    }

    // Validate Subject
    if (!formData.subject) {
      newErrors.subject = 'Por favor, selecione um assunto ou categoria.';
    }

    // Validate Message
    if (!formData.message.trim()) {
      newErrors.message = 'Por favor, descreva sua mensagem ou dúvida.';
    } else if (formData.message.trim().length < 10) {
      newErrors.message = 'A mensagem deve conter pelo menos 10 caracteres.';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!validateForm()) {
      return;
    }

    setIsSubmitting(true);

    try {
      const result = await contactService.submitInquiry(formData, {
        source: '/contato',
        senderRole: user?.role,
      });
      if (result.success) {
        setSubmissionSuccess({
          protocol: result.protocol,
          createdAt: result.createdAt
        });
      }
    } catch {
      setSubmitError(
        'Não foi possível registrar sua mensagem no momento. Verifique sua conexão e tente novamente.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetForm = () => {
    setFormData({
      name: user?.name || '',
      email: user?.email || '',
      phone: user?.phone ? maskPhone(user.phone) : '',
      subject: '',
      message: ''
    });
    setErrors({});
    setSubmitError(null);
    setSubmissionSuccess(null);
  };

  const handleCopyChannelValue = (channelId: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedChannelId(channelId);
    window.setTimeout(() => {
      setCopiedChannelId(prev => (prev === channelId ? null : prev));
    }, 2500);
  };

  const charsRemaining = MAX_MESSAGE_LENGTH - formData.message.length;
  const isNearLimit = charsRemaining <= 100;

  return (
    <section 
      id={id} 
      className={`relative w-full ${isStandalonePage ? 'py-10 sm:py-16' : 'py-12 sm:py-20'} bg-slate-50 dark:bg-slate-950 border-t border-slate-200/80 dark:border-slate-800 transition-colors`}
      aria-labelledby="contact-heading"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-14">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-sky-50 dark:bg-sky-950/60 border border-sky-200/80 dark:border-sky-800/80 rounded-full text-xs font-semibold text-sky-800 dark:text-sky-300 mb-3 shadow-2xs">
            <MessageSquare className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            <span>Fale Conosco</span>
            <span aria-hidden="true" className="text-sky-300 dark:text-sky-600">·</span>
            <span className="text-slate-600 dark:text-slate-400 font-normal">Canal Oficial de Atendimento</span>
          </div>

          <h2 id="contact-heading" className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
            Estamos prontos para acolher você e esclarecer suas dúvidas
          </h2>

          <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl mx-auto">
            Dúvidas sobre consultas, credenciamento profissional, sigilo ético ou suporte técnico? Nossa equipe está à disposição para ajudar.
          </p>
        </div>

        {/* 2-Column Responsive Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          
          {/* ========================================================== */}
          {/* COLUNA ESQUERDA: Informações de Contato & Canais           */}
          {/* ========================================================== */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-xs">
              <div className="space-y-2 mb-6">
                <span className="text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                  Canais de Atendimento
                </span>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                  Fale com nossa equipe
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Escolha o canal mais conveniente para você. Prezamos pela agilidade, discrição e respeito em todas as interações.
                </p>
              </div>

              {/* Dynamic Configured Contact Channels */}
              <div className="space-y-4">
                {loadingChannels && contactChannels.length === 0 ? (
                  <div className="space-y-3" aria-busy="true">
                    {[1, 2, 3].map(n => (
                      <div
                        key={n}
                        className="h-20 rounded-2xl bg-slate-100 dark:bg-slate-800/60 animate-pulse"
                      />
                    ))}
                  </div>
                ) : contactChannels.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Utilize o formulário direto ao lado para enviar sua solicitação à nossa equipe.
                  </div>
                ) : (
                  contactChannels.map(channel => {
                    const style = CHANNEL_STYLE_MAP[channel.type] || CHANNEL_STYLE_MAP.link;
                    const IconComp = style.icon;
                    const href = getSafeContactChannelHref(channel);
                    const isExternal = Boolean(href && href.startsWith('http'));
                    const canCopy =
                      channel.type === 'email' ||
                      channel.type === 'whatsapp' ||
                      channel.type === 'phone';

                    return (
                      <div
                        key={channel.id}
                        className={`flex items-start gap-3.5 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 transition-colors group ${style.hoverBox}`}
                      >
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${style.iconBox}`}
                        >
                          <IconComp className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide block">
                              {channel.title}
                            </span>
                            {channel.badgeText && (
                              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                · {channel.badgeText}
                              </span>
                            )}
                          </div>

                          {href ? (
                            <a
                              href={href}
                              target={isExternal ? '_blank' : undefined}
                              rel={isExternal ? 'noopener noreferrer' : undefined}
                              className={`text-xs sm:text-sm font-bold text-slate-900 dark:text-white transition-colors block truncate mt-0.5 ${style.linkHover}`}
                            >
                              {channel.value}
                            </a>
                          ) : (
                            <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white mt-0.5 break-words">
                              {channel.value}
                            </p>
                          )}

                          {channel.subtitle && (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                              {channel.subtitle}
                            </span>
                          )}
                        </div>

                        {canCopy && (
                          <button
                            type="button"
                            onClick={() => handleCopyChannelValue(channel.id, channel.value)}
                            className="p-2 text-slate-400 hover:text-sky-700 dark:hover:text-sky-400 hover:bg-white dark:hover:bg-slate-700 rounded-lg transition-colors border border-transparent hover:border-slate-200 dark:hover:border-slate-600 cursor-pointer shrink-0"
                            title={`Copiar ${channel.title}`}
                            aria-label={`Copiar ${channel.title}`}
                          >
                            {copiedChannelId === channel.id ? (
                              <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Copy className="w-4 h-4" />
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Ethical & Security Commitment Banner */}
              <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Sigilo Absoluto & Proteção de Dados</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Suas mensagens e dados pessoais são tratados sob estrita confidencialidade, em total conformidade com a LGPD e o Código de Ética Profissional (Res. CFP nº 011/2018).
                </p>
              </div>
            </div>

            {/* Emergency Support Card (Ethical Duty in Psychological Health) */}
            <div className="bg-amber-50/90 dark:bg-amber-950/50 rounded-2xl border border-amber-200/90 dark:border-amber-800 p-4 sm:p-5 text-amber-950 dark:text-amber-200 shadow-2xs">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-amber-200/80 dark:bg-amber-900 text-amber-900 dark:text-amber-200 flex items-center justify-center shrink-0 font-bold text-xs mt-0.5">
                  188
                </div>
                <div className="space-y-1">
                  <h4 className="text-xs font-bold text-amber-900 dark:text-amber-300 uppercase tracking-wider">
                    Apoio Emocional de Emergência
                  </h4>
                  <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                    Se você ou alguém próximo estiver vivenciando uma crise aguda de saúde mental ou pensamentos autodestrutivos, ligue para o <strong>CVV (Centro de Valorização da Vida)</strong> pelo número <strong>188</strong> (ligação gratuita, sigilosa e 24 horas por dia).
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* ========================================================== */}
          {/* COLUNA DIREITA: Formulário Funcional & Validações          */}
          {/* ========================================================== */}
          <div className="lg:col-span-7">
            <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 md:p-10 shadow-xs relative overflow-hidden">
              
              {/* Decorative subtle ambient accent */}
              <div className="absolute top-0 right-0 w-48 h-48 bg-gradient-to-bl from-sky-100/50 dark:from-sky-900/20 via-sky-50/20 to-transparent rounded-bl-full pointer-events-none -mr-6 -mt-6" />

              {submissionSuccess ? (
                /* ========================================================== */
                /* Feedback Visual de Sucesso Após Envio                      */
                /* ========================================================== */
                <div className="py-8 sm:py-12 flex flex-col items-center text-center space-y-6 animate-in fade-in zoom-in-95 duration-200">
                  <div className="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shadow-xs ring-8 ring-emerald-50 dark:ring-emerald-950/30">
                    <CheckCircle2 className="w-9 h-9" />
                  </div>

                  <div className="space-y-2 max-w-md">
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                      Envio Confirmado
                    </span>
                    <h3 className="text-2xl font-bold text-slate-900 dark:text-white">
                      Mensagem enviada com sucesso!
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      Recebemos sua solicitação. Nossa equipe administrativa já recebeu o chamado e entrará em contato através do e-mail ou telefone informados.
                    </p>
                  </div>

                  {/* Protocol Card */}
                  <div className="w-full max-w-md bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 text-left space-y-2">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Protocolo de Atendimento</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {new Date(submissionSuccess.createdAt).toLocaleDateString('pt-BR')} às {new Date(submissionSuccess.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-lg font-mono font-bold text-sky-800 dark:text-sky-300">
                        {submissionSuccess.protocol}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 rounded-full">
                        <Check className="w-3 h-3" /> Registrado no Sistema
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
                      Guarde este número para acompanhar seu chamado com nosso suporte.
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-3 pt-2 w-full max-w-md">
                    <button
                      type="button"
                      onClick={handleResetForm}
                      className="w-full sm:w-auto flex-1 px-5 py-3 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors"
                    >
                      Enviar Outra Mensagem
                    </button>
                    {onNavigateHome && (
                      <button
                        type="button"
                        onClick={onNavigateHome}
                        className="w-full sm:w-auto flex-1 px-5 py-3 text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 rounded-xl transition-colors shadow-xs"
                      >
                        Voltar ao Início
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                /* ========================================================== */
                /* Formulário Direto e Funcional                              */
                /* ========================================================== */
                <form onSubmit={handleSubmit} noValidate className="space-y-5">
                  <div className="space-y-1">
                    <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                      Envie uma mensagem direta
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                      Preencha os campos abaixo com seus dados para receber um retorno ágil da nossa equipe.
                    </p>
                  </div>

                  {/* Nome Completo */}
                  <div>
                    <label 
                      htmlFor="contact-name" 
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Nome Completo <span className="text-red-500 font-bold">*</span>
                    </label>
                    <input
                      id="contact-name"
                      type="text"
                      name="name"
                      value={formData.name}
                      onChange={handleInputChange}
                      placeholder="Ex: Seu Nome Completo"
                      disabled={isSubmitting}
                      aria-invalid={!!errors.name}
                      aria-describedby={errors.name ? 'contact-name-error' : undefined}
                      className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-all outline-none focus:ring-3 ${
                        errors.name
                          ? 'border-red-400 dark:border-red-500 focus:border-red-500 focus:ring-red-100 dark:focus:ring-red-950/40 bg-red-50/20 dark:bg-red-950/20'
                          : 'border-slate-300 dark:border-slate-700 focus:border-sky-600 dark:focus:border-sky-400 focus:ring-sky-100 dark:focus:ring-sky-950/40'
                      }`}
                    />
                    {errors.name && (
                      <p id="contact-name-error" className="mt-1.5 flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400 font-medium">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{errors.name}</span>
                      </p>
                    )}
                  </div>

                  {/* Grid de E-mail e Telefone */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* E-mail */}
                    <div>
                      <label 
                        htmlFor="contact-email" 
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        E-mail de Contato <span className="text-red-500 font-bold">*</span>
                      </label>
                      <input
                        id="contact-email"
                        type="email"
                        name="email"
                        value={formData.email}
                        onChange={handleInputChange}
                        placeholder="seuemail@exemplo.com"
                        disabled={isSubmitting}
                        aria-invalid={!!errors.email}
                        aria-describedby={errors.email ? 'contact-email-error' : undefined}
                        className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-all outline-none focus:ring-3 ${
                          errors.email
                            ? 'border-red-400 dark:border-red-500 focus:border-red-500 focus:ring-red-100 dark:focus:ring-red-950/40 bg-red-50/20 dark:bg-red-950/20'
                            : 'border-slate-300 dark:border-slate-700 focus:border-sky-600 dark:focus:border-sky-400 focus:ring-sky-100 dark:focus:ring-sky-950/40'
                        }`}
                      />
                      {errors.email && (
                        <p id="contact-email-error" className="mt-1.5 flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400 font-medium">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{errors.email}</span>
                        </p>
                      )}
                    </div>

                    {/* Telefone / WhatsApp */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label 
                          htmlFor="contact-phone" 
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Telefone / WhatsApp
                        </label>
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium">Opcional</span>
                      </div>
                      <input
                        id="contact-phone"
                        type="tel"
                        name="phone"
                        value={formData.phone}
                        onChange={handlePhoneChange}
                        placeholder="(11) 98765-4321"
                        disabled={isSubmitting}
                        aria-invalid={!!errors.phone}
                        aria-describedby={errors.phone ? 'contact-phone-error' : undefined}
                        className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-all outline-none focus:ring-3 ${
                          errors.phone
                            ? 'border-red-400 dark:border-red-500 focus:border-red-500 focus:ring-red-100 dark:focus:ring-red-950/40 bg-red-50/20 dark:bg-red-950/20'
                            : 'border-slate-300 dark:border-slate-700 focus:border-sky-600 dark:focus:border-sky-400 focus:ring-sky-100 dark:focus:ring-sky-950/40'
                        }`}
                      />
                      {errors.phone && (
                        <p id="contact-phone-error" className="mt-1.5 flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400 font-medium">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{errors.phone}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Assunto / Categoria */}
                  <div>
                    <label 
                      htmlFor="contact-subject" 
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Assunto / Categoria <span className="text-red-500 font-bold">*</span>
                    </label>
                    <div className="relative">
                      <select
                        id="contact-subject"
                        name="subject"
                        value={formData.subject}
                        onChange={handleInputChange}
                        disabled={isSubmitting}
                        aria-invalid={!!errors.subject}
                        aria-describedby={errors.subject ? 'contact-subject-error' : undefined}
                        className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-800 text-slate-900 dark:text-white transition-all outline-none focus:ring-3 appearance-none cursor-pointer ${
                          !formData.subject ? 'text-slate-400 dark:text-slate-500' : 'text-slate-900 dark:text-white'
                        } ${
                          errors.subject
                            ? 'border-red-400 dark:border-red-500 focus:border-red-500 focus:ring-red-100 dark:focus:ring-red-950/40 bg-red-50/20 dark:bg-red-950/20'
                            : 'border-slate-300 dark:border-slate-700 focus:border-sky-600 dark:focus:border-sky-400 focus:ring-sky-100 dark:focus:ring-sky-950/40'
                        }`}
                      >
                        <option value="" disabled className="text-slate-400 dark:text-slate-500">Selecione o assunto da sua mensagem...</option>
                        {CONTACT_SUBJECT_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value} className="text-slate-900 dark:text-white bg-white dark:bg-slate-800">
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      {/* Custom dropdown arrow */}
                      <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3.5 text-slate-400">
                        <svg className="w-4 h-4 fill-current" viewBox="0 0 20 20">
                          <path d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" />
                        </svg>
                      </div>
                    </div>
                    {errors.subject && (
                      <p id="contact-subject-error" className="mt-1.5 flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400 font-medium">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{errors.subject}</span>
                      </p>
                    )}
                  </div>

                  {/* Mensagem */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label 
                        htmlFor="contact-message" 
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Mensagem <span className="text-red-500 font-bold">*</span>
                      </label>
                      <span 
                        className={`text-[11px] font-mono font-medium ${
                          isNearLimit ? 'text-amber-600 dark:text-amber-400 font-bold' : 'text-slate-400 dark:text-slate-500'
                        }`}
                        title="Limite visual de caracteres"
                      >
                        {formData.message.length} / {MAX_MESSAGE_LENGTH} caracteres
                      </span>
                    </div>
                    <textarea
                      id="contact-message"
                      name="message"
                      rows={5}
                      value={formData.message}
                      onChange={handleInputChange}
                      placeholder="Descreva detalhadamente como podemos ajudar você..."
                      disabled={isSubmitting}
                      aria-invalid={!!errors.message}
                      aria-describedby={errors.message ? 'contact-message-error' : undefined}
                      className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-all outline-none focus:ring-3 resize-y min-h-[120px] ${
                        errors.message
                          ? 'border-red-400 dark:border-red-500 focus:border-red-500 focus:ring-red-100 dark:focus:ring-red-950/40 bg-red-50/20 dark:bg-red-950/20'
                          : 'border-slate-300 dark:border-slate-700 focus:border-sky-600 dark:focus:border-sky-400 focus:ring-sky-100 dark:focus:ring-sky-950/40'
                      }`}
                    />
                    {errors.message && (
                      <p id="contact-message-error" className="mt-1.5 flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400 font-medium">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{errors.message}</span>
                      </p>
                    )}
                  </div>

                  {submitError && (
                    <div
                      role="alert"
                      className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                      <span>{submitError}</span>
                    </div>
                  )}

                  {/* Botão de Envio */}
                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className={`w-full flex items-center justify-center gap-2 py-3 px-6 text-sm font-semibold rounded-xl text-white transition-all shadow-xs cursor-pointer ${
                        isSubmitting
                          ? 'bg-sky-400 cursor-not-allowed opacity-80'
                          : 'bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 active:scale-[0.99] focus:ring-4 focus:ring-sky-200 dark:focus:ring-sky-900 focus:outline-none'
                      }`}
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Enviando mensagem...</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-4 h-4" />
                          <span>Enviar Mensagem</span>
                        </>
                      )}
                    </button>
                    <p className="text-center text-[11px] text-slate-400 dark:text-slate-500 mt-2">
                      Ao enviar, você concorda com o contato da nossa equipe para atendimento ao seu chamado.
                    </p>
                  </div>
                </form>
              )}
            </div>
          </div>

        </div>
      </div>
    </section>
  );
};
