import { MoodEntry, MoodLevel, MoodConfig } from '../types/mood';
import { getLocalDateYYYYMMDD } from '../utils/dateUtils';
import { db, OperationType, handleFirestoreError, stripUndefinedDeep } from './firebase';
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  Unsubscribe,
} from 'firebase/firestore';

const LEGACY_STORAGE_KEY = 'psiconnect_mood_entries_v1';

export const MOOD_LEVELS_CONFIG: Record<MoodLevel, MoodConfig> = {
  5: {
    level: 5,
    label: 'Excelente',
    sublabel: 'Radiante, motivado e em alta energia',
    emoji: '✨',
    iconName: 'Laugh',
    color: '#10b981',
    bgColor: 'bg-emerald-50 text-emerald-800',
    borderColor: 'border-emerald-300',
    darkBgColor: 'dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
    score: 5,
  },
  4: {
    level: 4,
    label: 'Bem',
    sublabel: 'Positivo, tranquilo e equilibrado',
    emoji: '😊',
    iconName: 'Smile',
    color: '#0284c7',
    bgColor: 'bg-sky-50 text-sky-800',
    borderColor: 'border-sky-300',
    darkBgColor: 'dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
    score: 4,
  },
  3: {
    level: 3,
    label: 'Neutro',
    sublabel: 'Estável, dia normal sem grandes oscilações',
    emoji: '😐',
    iconName: 'Meh',
    color: '#6366f1',
    bgColor: 'bg-slate-100 text-slate-800',
    borderColor: 'border-slate-300',
    darkBgColor: 'dark:bg-slate-800/80 dark:text-slate-200 dark:border-slate-700',
    score: 3,
  },
  2: {
    level: 2,
    label: 'Para Baixo',
    sublabel: 'Cansaço, desânimo ou melancolia',
    emoji: '😔',
    iconName: 'Frown',
    color: '#f59e0b',
    bgColor: 'bg-amber-50 text-amber-800',
    borderColor: 'border-amber-300',
    darkBgColor: 'dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
    score: 2,
  },
  1: {
    level: 1,
    label: 'Muito Difícil',
    sublabel: 'Ansiedade intensa, angústia ou crise',
    emoji: '🌧️',
    iconName: 'CloudRain',
    color: '#ef4444',
    bgColor: 'bg-rose-50 text-rose-800',
    borderColor: 'border-rose-300',
    darkBgColor: 'dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
    score: 1,
  },
};

export const COMMON_FEELINGS = [
  'Em Paz',
  'Grato',
  'Esperançoso',
  'Confiante',
  'Ansioso',
  'Cansado',
  'Sobrecarregado',
  'Estressado',
  'Focado',
  'Triste',
  'Irritado',
  'Solitário',
  'Aliviado',
  'Acolhido',
];

export const INFLUENCE_FACTORS = [
  'Terapia / Aconselhamento',
  'Sono',
  'Trabalho / Estudos',
  'Família',
  'Relacionamento',
  'Espiritualidade / Oração',
  'Atividade Física',
  'Alimentação',
  'Lazer / Descanso',
  'Finanças',
];

type MoodListener = (entries: MoodEntry[]) => void;

class MoodTrackerStorage {
  private entriesCache: MoodEntry[] = [];
  private listeners: MoodListener[] = [];
  private unsub: Unsubscribe | null = null;
  private activeUid: string | null = null;

  constructor() {
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // ignore
    }
  }

  public startAuthSync(uid: string): void {
    if (this.activeUid === uid && this.unsub) return;
    this.stopAuthSync();
    this.activeUid = uid;

    const q = query(collection(db, 'moodEntries'), where('patientId', '==', uid));
    this.unsub = onSnapshot(
      q,
      snapshot => {
        const list: MoodEntry[] = [];
        snapshot.forEach(d => list.push(d.data() as MoodEntry));
        this.entriesCache = list;
        this.notify();
      },
      err => handleFirestoreError(err, OperationType.LIST, 'moodEntries')
    );
  }

  public stopAuthSync(): void {
    if (this.unsub) {
      try {
        this.unsub();
      } catch {
        // ignore
      }
      this.unsub = null;
    }
    this.activeUid = null;
    this.entriesCache = [];
    this.notify();
  }

  public subscribe(listener: MoodListener): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  private notify() {
    const all = this.getAllEntries();
    this.listeners.forEach(l => {
      try {
        l(all);
      } catch {
        // ignore isolated subscriber errors
      }
    });
  }

  public getAllEntries(): MoodEntry[] {
    return [...this.entriesCache];
  }

  public getEntriesByPatient(patientId: string): MoodEntry[] {
    if (!patientId) return [];
    return this.entriesCache
      .filter(e => e.patientId === patientId)
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  public getEntryForDate(patientId: string, dateStr: string): MoodEntry | undefined {
    return this.getEntriesByPatient(patientId).find(e => e.date === dateStr);
  }

  public saveEntry(entry: Omit<MoodEntry, 'id' | 'createdAt'> & { id?: string }): MoodEntry {
    const existingIndex = this.entriesCache.findIndex(
      e => (entry.id && e.id === entry.id) || (e.patientId === entry.patientId && e.date === entry.date)
    );

    const now = new Date().toISOString();
    const normalizedPayload = {
      ...entry,
      date: entry.date.slice(0, 10),
      timestamp: (entry.timestamp || now).slice(0, 60),
      energy: entry.energy || 'moderate',
      feelings: Array.isArray(entry.feelings) ? entry.feelings.slice(0, 30) : [],
      factors: Array.isArray(entry.factors) ? entry.factors.slice(0, 30) : [],
      note: typeof entry.note === 'string' && entry.note.trim() ? entry.note.trim().slice(0, 2000) : undefined,
    };

    let saved: MoodEntry;

    if (existingIndex >= 0) {
      saved = stripUndefinedDeep({
        ...this.entriesCache[existingIndex],
        ...normalizedPayload,
        updatedAt: now,
      });
      this.entriesCache = this.entriesCache.map((item, idx) => (idx === existingIndex ? saved : item));
    } else {
      saved = stripUndefinedDeep({
        id: entry.id || `mood_${entry.patientId}_${normalizedPayload.date}`,
        createdAt: now,
        ...normalizedPayload,
      });
      this.entriesCache = [...this.entriesCache, saved];
    }

    this.notify();

    setDoc(doc(db, 'moodEntries', saved.id), saved).catch(err => {
      handleFirestoreError(err, OperationType.WRITE, `moodEntries/${saved.id}`);
    });

    return saved;
  }

  public deleteEntry(id: string): void {
    this.entriesCache = this.entriesCache.filter(e => e.id !== id);
    this.notify();

    deleteDoc(doc(db, 'moodEntries', id)).catch(err => {
      handleFirestoreError(err, OperationType.DELETE, `moodEntries/${id}`);
    });
  }

  public calculateStreak(patientId: string): number {
    const entries = this.getEntriesByPatient(patientId);
    if (!entries.length) return 0;

    const dates = new Set(entries.map(e => e.date));
    let streak = 0;

    const today = new Date();
    const todayStr = getLocalDateYYYYMMDD(today);
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    const yesterdayStr = getLocalDateYYYYMMDD(yesterday);

    if (!dates.has(todayStr) && !dates.has(yesterdayStr)) {
      return 0;
    }

    const current = dates.has(todayStr)
      ? new Date(today.getFullYear(), today.getMonth(), today.getDate())
      : yesterday;

    while (true) {
      const str = getLocalDateYYYYMMDD(current);
      if (dates.has(str)) {
        streak++;
        current.setDate(current.getDate() - 1);
      } else {
        break;
      }
    }

    return streak;
  }
}

export const moodTrackerStorage = new MoodTrackerStorage();
