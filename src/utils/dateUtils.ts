/**
 * Utilitários de formatação de datas e horas no padrão oficial brasileiro (dd/mm/aaaa).
 * Garante compatibilidade sem desvios de fuso horário em strings ISO ou 'aaaa-mm-dd'.
 */

/**
 * Converte data no formato 'aaaa-mm-dd', 'aaaa/mm/dd', ISO timestamp ou Date
 * para o formato brasileiro 'dd/mm/aaaa'.
 */
export function formatDateBR(dateVal?: string | Date | null): string {
  if (!dateVal) return '';

  if (dateVal instanceof Date) {
    if (isNaN(dateVal.getTime())) return '';
    return dateVal.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }

  const str = String(dateVal).trim();
  if (!str) return '';

  // Se já estiver no formato dd/mm/aaaa
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(str)) {
    return str;
  }

  // Se começar com aaaa-mm-dd ou aaaa/mm/dd (evita desvio de timezone UTC em new Date('YYYY-MM-DD'))
  const isoMatch = str.match(/^(\d{4})[-/](\d{2})[-/](\d{2})/);
  if (isoMatch) {
    const [_, year, month, day] = isoMatch;
    return `${day}/${month}/${year}`;
  }

  // Tenta parse nativo se for formato com timestamp
  try {
    const parsed = new Date(str);
    if (!isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
    }
  } catch {
    // fallback
  }

  return str;
}

/**
 * Converte data e hora para o formato brasileiro 'dd/mm/aaaa às HH:mm'
 * ou 'dd/mm/aaaa às HH:mm:ss'.
 */
export function formatDateTimeBR(dateVal?: string | Date | null, includeSeconds = false): string {
  if (!dateVal) return '';

  try {
    const parsed = typeof dateVal === 'string' ? new Date(dateVal) : dateVal;
    if (!(parsed instanceof Date) || isNaN(parsed.getTime())) {
      return formatDateBR(dateVal);
    }

    const d = parsed.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    const t = parsed.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      ...(includeSeconds ? { second: '2-digit' } : {}),
    });

    return `${d} às ${t}`;
  } catch {
    return formatDateBR(dateVal);
  }
}

/**
 * Retorna a data local no formato 'YYYY-MM-DD' sem deslocamento de fuso UTC.
 */
export function getLocalDateYYYYMMDD(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Soma ou subtrai dias em horário local e retorna no formato 'YYYY-MM-DD'.
 */
export function addLocalDaysYYYYMMDD(days: number, from: Date = new Date()): string {
  const copy = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days);
  return getLocalDateYYYYMMDD(copy);
}

/**
 * Verifica se um horário ('HH:mm') em uma data ('YYYY-MM-DD') respeita a antecedência mínima
 * configurada pelo profissional (em minutos).
 * - Datas futuras: sempre permitidas (retorna true).
 * - Datas passadas: nunca permitidas (retorna false).
 * - Mesmo dia (hoje): retorna true somente se o horário for estritamente maior que agora + antecedência mínima.
 */
export function isSlotAllowedByMinNotice(
  dateStr: string,
  startTime: string,
  minNoticeMinutes: number,
  now: Date = new Date()
): boolean {
  const todayStr = getLocalDateYYYYMMDD(now);

  if (dateStr > todayStr) return true;
  if (dateStr < todayStr) return false;

  const match = String(startTime).trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return false;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return false;
  }

  const slotDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes, 0, 0);
  const safeNotice = Number.isFinite(minNoticeMinutes) && minNoticeMinutes > 0 ? minNoticeMinutes : 0;
  const thresholdMs = now.getTime() + safeNotice * 60 * 1000;

  return slotDate.getTime() > thresholdMs;
}

export function getMinBookingNoticeExpiredMessage(minNoticeMinutes: number): string {
  if (!minNoticeMinutes || minNoticeMinutes <= 0) {
    return 'Este horário já passou ou não está mais disponível para agendamento. Por favor, escolha um horário futuro.';
  }
  return `Este horário não está mais disponível pois exige antecedência mínima de ${minNoticeMinutes} minutos para agendamento. Por favor, escolha outro horário.`;
}
