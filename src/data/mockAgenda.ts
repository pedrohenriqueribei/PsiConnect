import { AgendaSlotItem } from '../types/agenda';
import { addLocalDaysYYYYMMDD, getLocalDateYYYYMMDD } from '../utils/dateUtils';

function getMondayOfCurrentWeek(reference: Date = new Date()): Date {
  const day = reference.getDay(); // 0 = Sun, 1 = Mon, ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  return new Date(reference.getFullYear(), reference.getMonth(), reference.getDate() + diffToMonday);
}

export function createInitialMockAgenda(reference: Date = new Date()): AgendaSlotItem[] {
  const today = getLocalDateYYYYMMDD(reference);
  const monday = getMondayOfCurrentWeek(reference);

  const dayStr = (offsetFromMonday: number): string => addLocalDaysYYYYMMDD(offsetFromMonday, monday);

  const items: AgendaSlotItem[] = [];

  // Preenche Segunda (0) a Sábado (5) com rotina clínica realista.
  // Domingo (6) permanece intencionalmente vazio para demonstrar o estado vazio na navegação.
  for (let offset = 0; offset <= 5; offset++) {
    const date = dayStr(offset);
    const isToday = date === today;
    const isPastDay = date < today;

    if (isToday) {
      // Hoje: demonstra claramente os três estados (Realizados, Agendados/Confirmados e Horários Vagos) + bloqueio de almoço
      items.push(
        {
          id: `mock-${date}-0800`,
          date,
          startTime: '08:00',
          endTime: '08:50',
          status: 'completed',
          clientName: 'Mariana Costa Ribeiro',
          clientPhone: '(11) 98412-3309',
          clientEmail: 'mariana.ribeiro@email.com',
          service: 'Psicoterapia Individual (TCC)',
          modality: 'online',
          notes:
            'Sessão focada em reestruturação cognitiva diante de gatilhos no trabalho. Paciente relatou melhora na qualidade do sono após aplicar o registro de pensamentos.',
        },
        {
          id: `mock-${date}-0900`,
          date,
          startTime: '09:00',
          endTime: '09:50',
          status: 'completed',
          clientName: 'Rafael Henrique Almeida',
          clientPhone: '(11) 97230-4418',
          clientEmail: 'rafael.almeida@email.com',
          service: 'Sessão de Retorno',
          modality: 'presencial',
          notes:
            'Revisão das metas semanais de regulação emocional. Mantido plano de exposição gradual e respiração diafragmática antes de reuniões.',
        },
        {
          id: `mock-${date}-1000`,
          date,
          startTime: '10:00',
          endTime: '10:50',
          status: 'available',
        },
        {
          id: `mock-${date}-1100`,
          date,
          startTime: '11:00',
          endTime: '11:50',
          status: 'confirmed',
          clientName: 'Camila Ferreira Duarte',
          clientPhone: '(11) 99145-8820',
          clientEmail: 'camila.duarte@email.com',
          service: 'Avaliação Psicológica Inicial',
          modality: 'online',
          notes: 'Primeira entrevista clínica. Queixa principal relacionada a transição de carreira e ansiedade.',
        },
        {
          id: `mock-${date}-1200`,
          date,
          startTime: '12:00',
          endTime: '13:00',
          status: 'blocked',
          blockReason: 'Intervalo de almoço',
        },
        {
          id: `mock-${date}-1400`,
          date,
          startTime: '14:00',
          endTime: '14:50',
          status: 'confirmed',
          clientName: 'Lucas & Beatriz Mendonça',
          clientPhone: '(11) 98874-1902',
          clientEmail: 'mendonca.casal@email.com',
          service: 'Terapia de Casal',
          modality: 'presencial',
          notes: 'Continuidade do protocolo de comunicação assertiva e alinhamento de rotina familiar.',
        },
        {
          id: `mock-${date}-1500`,
          date,
          startTime: '15:00',
          endTime: '15:50',
          status: 'scheduled',
          clientName: 'Juliana Nogueira Lima',
          clientPhone: '(21) 99561-0734',
          clientEmail: 'juliana.lima@email.com',
          service: 'Psicoterapia Individual (TCC)',
          modality: 'online',
          notes: 'Aguardando confirmação de presença por mensagem.',
        },
        {
          id: `mock-${date}-1600`,
          date,
          startTime: '16:00',
          endTime: '16:50',
          status: 'available',
        },
        {
          id: `mock-${date}-1700`,
          date,
          startTime: '17:00',
          endTime: '17:50',
          status: 'scheduled',
          clientName: 'Eduardo Tavares Prado',
          clientPhone: '(11) 96320-5511',
          clientEmail: 'eduardo.prado@email.com',
          service: 'Regulação Emocional & Estresse',
          modality: 'online',
        },
        {
          id: `mock-${date}-1800`,
          date,
          startTime: '18:00',
          endTime: '18:50',
          status: 'available',
        }
      );
    } else if (isPastDay) {
      if (offset === 0) {
        items.push(
          {
            id: `mock-${date}-0900`,
            date,
            startTime: '09:00',
            endTime: '09:50',
            status: 'completed',
            clientName: 'Fernanda Oliveira Santos',
            service: 'Psicoterapia Individual (TCC)',
            modality: 'online',
            notes: 'Trabalhado luto antecipatório e rede de apoio familiar. Boa adesão às tarefas intersessão.',
          },
          {
            id: `mock-${date}-1000`,
            date,
            startTime: '10:00',
            endTime: '10:50',
            status: 'completed',
            clientName: 'Thiago Moreira Campos',
            service: 'Sessão de Retorno',
            modality: 'presencial',
            notes: 'Redução percebida nos episódios de taquicardia. Próxima sessão em 7 dias.',
          },
          {
            id: `mock-${date}-1400`,
            date,
            startTime: '14:00',
            endTime: '14:50',
            status: 'completed',
            clientName: 'Patrícia Azevedo',
            service: 'Devolutiva de Avaliação',
            modality: 'presencial',
            notes: 'Entrega de parecer psicológico e plano terapêutico de 12 semanas.',
          }
        );
      } else if (offset === 1) {
        items.push(
          {
            id: `mock-${date}-0830`,
            date,
            startTime: '08:30',
            endTime: '09:20',
            status: 'completed',
            clientName: 'Gabriel Rocha Pires',
            service: 'Psicoterapia Individual (TCC)',
            modality: 'online',
            notes: 'Consolidada técnica de manejo de procrastinação em ambiente acadêmico.',
          },
          {
            id: `mock-${date}-1100`,
            date,
            startTime: '11:00',
            endTime: '11:50',
            status: 'completed',
            clientName: 'Larissa & André Vieira',
            service: 'Terapia de Casal',
            modality: 'online',
            notes: 'Acordo de divisão de tarefas domésticas estabelecido sem escalada de conflito.',
          },
          {
            id: `mock-${date}-1500`,
            date,
            startTime: '15:00',
            endTime: '15:50',
            status: 'available',
          },
          {
            id: `mock-${date}-1630`,
            date,
            startTime: '16:30',
            endTime: '17:20',
            status: 'completed',
            clientName: 'Helena Monteiro Braga',
            service: 'Aconselhamento Pastoral',
            modality: 'online',
            notes: 'Escuta acolhedora sobre conciliação entre vocação profissional e vida comunitária.',
          }
        );
      } else {
        items.push(
          {
            id: `mock-${date}-0900`,
            date,
            startTime: '09:00',
            endTime: '09:50',
            status: 'completed',
            clientName: 'Bruno Carvalho Neves',
            service: 'Sessão de Retorno',
            modality: 'presencial',
            notes: 'Evolução estável; foco em limites saudáveis nas relações interpessoais.',
          },
          {
            id: `mock-${date}-1400`,
            date,
            startTime: '14:00',
            endTime: '14:50',
            status: 'completed',
            clientName: 'Sofia Alencar Martins',
            service: 'Psicanálise Clínica',
            modality: 'online',
            notes: 'Associação livre sobre mudanças recentes no núcleo familiar.',
          },
          {
            id: `mock-${date}-1600`,
            date,
            startTime: '16:00',
            endTime: '16:50',
            status: 'available',
          }
        );
      }
    } else {
      // Dias futuros da semana (Sexta / Sábado)
      if (offset === 4) {
        items.push(
          {
            id: `mock-${date}-0900`,
            date,
            startTime: '09:00',
            endTime: '09:50',
            status: 'confirmed',
            clientName: 'Ana Paula Teixeira',
            clientPhone: '(11) 99214-7080',
            service: 'Psicoterapia Individual (TCC)',
            modality: 'online',
            notes: 'Sessão semanal regular.',
          },
          {
            id: `mock-${date}-1000`,
            date,
            startTime: '10:00',
            endTime: '10:50',
            status: 'available',
          },
          {
            id: `mock-${date}-1100`,
            date,
            startTime: '11:00',
            endTime: '11:50',
            status: 'scheduled',
            clientName: 'Marcos Vinícius Lopes',
            clientPhone: '(11) 98103-2244',
            service: 'Avaliação Psicológica Inicial',
            modality: 'presencial',
          },
          {
            id: `mock-${date}-1400`,
            date,
            startTime: '14:00',
            endTime: '14:50',
            status: 'available',
          },
          {
            id: `mock-${date}-1500`,
            date,
            startTime: '15:00',
            endTime: '15:50',
            status: 'confirmed',
            clientName: 'Beatriz Cardoso Nunes',
            service: 'Sessão de Retorno',
            modality: 'online',
          }
        );
      } else if (offset === 5) {
        // Sábado - turno da manhã
        items.push(
          {
            id: `mock-${date}-0900`,
            date,
            startTime: '09:00',
            endTime: '09:50',
            status: 'confirmed',
            clientName: 'Daniela & Igor Freitas',
            service: 'Terapia de Casal',
            modality: 'presencial',
          },
          {
            id: `mock-${date}-1000`,
            date,
            startTime: '10:00',
            endTime: '10:50',
            status: 'available',
          },
          {
            id: `mock-${date}-1100`,
            date,
            startTime: '11:00',
            endTime: '11:50',
            status: 'available',
          }
        );
      } else {
        // Caso hoje seja antes de sexta (ex: segunda/terça/quarta), popula outros dias futuros também
        items.push(
          {
            id: `mock-${date}-0900`,
            date,
            startTime: '09:00',
            endTime: '09:50',
            status: 'confirmed',
            clientName: 'Renata Vasconcelos',
            service: 'Psicoterapia Individual (TCC)',
            modality: 'online',
          },
          {
            id: `mock-${date}-1000`,
            date,
            startTime: '10:00',
            endTime: '10:50',
            status: 'available',
          },
          {
            id: `mock-${date}-1400`,
            date,
            startTime: '14:00',
            endTime: '14:50',
            status: 'scheduled',
            clientName: 'Gustavo Henrique Moraes',
            service: 'Sessão de Retorno',
            modality: 'presencial',
          }
        );
      }
    }
  }

  return items;
}
