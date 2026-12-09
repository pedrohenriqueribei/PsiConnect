import {
  User,
  UserRole,
  ProfessionalType,
  AvailabilitySlot,
  Appointment,
  MedicalRecord,
  ChatMessage,
  PatientMatchingProfile,
  ProfessionalMatchingProfile,
  PatientTestimonial,
  PublicProfessional,
  MatchingProfile,
  PatientInvite,
  ClinicCheckin,
  ADMIN_BOOTSTRAP_EMAIL,
  isProfessionalRole,
} from '../types';
import { db, auth, OperationType, handleFirestoreError, stripUndefinedDeep } from './firebase';
import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  updateDoc,
  deleteField,
  onSnapshot,
  query,
  where,
  runTransaction,
  Unsubscribe,
} from 'firebase/firestore';

const STORAGE_KEYS = {
  USERS: 'serpsi_users_v2',
  CURRENT_USER: 'serpsi_current_user_v2',
  SLOTS: 'serpsi_slots_v1',
  APPOINTMENTS: 'serpsi_appointments_v1',
  RECORDS: 'serpsi_medical_records_v1',
  CHAT: 'serpsi_chat_messages_v1',
};

const REMOVED_DEMO_USER_IDS = new Set([
  'psy_clara',
  'psy_marcos',
  'psy_renata',
  'ther_camila',
  'pas_david',
  'pat_luciana',
  'pat_patricia',
  'pat_lucas',
  'pat_mariana',
  'pat_roberto',
  'pat_enzo',
  'pat_eduardo',
]);

function sanitizeUserForSession(user: User): User {
  const copy = { ...user } as User & { passwordHash?: unknown };
  delete copy.passwordHash;
  return copy;
}

function isExcludedAdminAccount(user: Partial<User>): boolean {
  if (!user) return false;
  if (user.role === 'admin' || user.isAdmin === true) return true;
  if (user.email && user.email.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase()) return true;
  return false;
}

function buildPublicProfessionalPayload(user: User): PublicProfessional | null {
  if (!isProfessionalRole(user.role) || isExcludedAdminAccount(user)) return null;
  const profType: ProfessionalType = (user.professionalType ||
    (user.role === 'pastor' || user.role === 'therapist' || user.role === 'psychoanalyst'
      ? user.role
      : 'psychologist')) as ProfessionalType;
  const publicRole = (user.role === 'patient' ? profType : user.role) as Exclude<UserRole, 'patient' | 'admin'>;

  return stripUndefinedDeep({
    id: user.id,
    name: user.name,
    role: publicRole,
    professionalType: profType,
    careCategory: user.careCategory || (profType === 'pastor' ? 'biblical' : 'therapy'),
    crp: user.crp,
    registrationNumber: user.registrationNumber,
    ministryOrChurch: user.ministryOrChurch,
    bio: user.bio,
    hourlyRate: user.hourlyRate,
    sessionDuration: user.sessionDuration,
    approaches: user.approaches,
    formations: user.formations,
    specializations: user.specializations,
    clinicalTags: user.clinicalTags,
    avatar: user.avatar,
    city: user.city,
    state: user.state,
    defaultMeetingType: user.defaultMeetingType,
    externalMeetingUrl: user.externalMeetingUrl,
    professionalProfile: user.professionalProfile,
    isAcceptingNewPatients: user.isAcceptingNewPatients,
    clinicUnitId: user.clinicUnitId,
    galleryPhotos: user.galleryPhotos,
    professionalReferences: user.professionalReferences,
    onlineTools: user.onlineTools,
    customOnlineTools: user.customOnlineTools,
    inPersonLocation: user.inPersonLocation,
    verifiedAt: user.verifiedAt,
    joinedAt: user.joinedAt,
  });
}

function mapPublicProfessionalToUser(pub: PublicProfessional): User {
  return {
    id: pub.id,
    name: pub.name,
    email: '',
    role: pub.role,
    professionalType: pub.professionalType,
    careCategory: pub.careCategory,
    crp: pub.crp,
    registrationNumber: pub.registrationNumber,
    ministryOrChurch: pub.ministryOrChurch,
    bio: pub.bio,
    hourlyRate: pub.hourlyRate,
    sessionDuration: pub.sessionDuration,
    approaches: pub.approaches,
    formations: pub.formations,
    specializations: pub.specializations,
    clinicalTags: pub.clinicalTags,
    avatar: pub.avatar,
    city: pub.city,
    state: pub.state,
    defaultMeetingType: pub.defaultMeetingType,
    externalMeetingUrl: pub.externalMeetingUrl,
    professionalProfile: pub.professionalProfile,
    isAcceptingNewPatients: pub.isAcceptingNewPatients,
    clinicUnitId: pub.clinicUnitId,
    galleryPhotos: pub.galleryPhotos,
    professionalReferences: pub.professionalReferences,
    onlineTools: pub.onlineTools,
    customOnlineTools: pub.customOnlineTools,
    inPersonLocation: pub.inPersonLocation,
    verifiedAt: pub.verifiedAt,
    joinedAt: pub.joinedAt,
    verificationStatus: 'approved',
  };
}

function getInitialsLabel(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Paciente';
  if (parts.length === 1) return `${parts[0].charAt(0).toUpperCase()}.`;
  return `${parts[0]} ${parts[parts.length - 1].charAt(0).toUpperCase()}.`;
}

class StorageService {
  private usersCache: User[] = [];
  private publicProfessionalsCache: PublicProfessional[] = [];
  private matchingProfilesCache: MatchingProfile[] = [];
  private slotsCache: AvailabilitySlot[] = [];
  private appointmentsCache: Appointment[] = [];
  private recordsCache: MedicalRecord[] = [];
  private messagesCache: ChatMessage[] = [];
  private testimonialsCache: PatientTestimonial[] = [];
  private invitesCache: PatientInvite[] = [];
  private checkinsCache: ClinicCheckin[] = [];

  private listeners: Set<() => void> = new Set();
  private publicUnsubs: Unsubscribe[] = [];
  private authUnsubs: Unsubscribe[] = [];
  private activeAuthUid: string | null = null;
  private activeAuthRole: UserRole | null = null;
  private activeAuthAdmin = false;
  private usersLoaded = false;

  constructor() {
    try {
      localStorage.removeItem(STORAGE_KEYS.USERS);
      localStorage.removeItem(STORAGE_KEYS.SLOTS);
      localStorage.removeItem(STORAGE_KEYS.APPOINTMENTS);
      localStorage.removeItem(STORAGE_KEYS.RECORDS);
      localStorage.removeItem(STORAGE_KEYS.CHAT);

      const storedUser = localStorage.getItem(STORAGE_KEYS.CURRENT_USER);
      if (storedUser) {
        const parsed = JSON.parse(storedUser) as Partial<User> & { passwordHash?: unknown };
        if (!parsed?.id || REMOVED_DEMO_USER_IDS.has(parsed.id)) {
          localStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
        } else if ('passwordHash' in parsed) {
          delete parsed.passwordHash;
          localStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(parsed));
        }
      }
    } catch {
      // ignore storage availability errors
    }

    // Only public PII-free catalog listeners are active before login
    this.initPublicCatalogSync();
  }

  private initPublicCatalogSync(): void {
    try {
      this.publicUnsubs.push(
        onSnapshot(
          collection(db, 'publicProfessionals'),
          snapshot => {
            const list: PublicProfessional[] = [];
            snapshot.forEach(d => list.push(d.data() as PublicProfessional));
            this.publicProfessionalsCache = list;
            this.notifyListeners();
          },
          () => {
            // Non-blocking fallback when public catalog is offline
          }
        )
      );

      this.publicUnsubs.push(
        onSnapshot(
          collection(db, 'slots'),
          snapshot => {
            const list: AvailabilitySlot[] = [];
            snapshot.forEach(d => list.push(d.data() as AvailabilitySlot));
            this.slotsCache = list;
            this.notifyListeners();
          },
          () => {}
        )
      );

      this.publicUnsubs.push(
        onSnapshot(
          collection(db, 'testimonials'),
          snapshot => {
            const list: PatientTestimonial[] = [];
            snapshot.forEach(d => list.push(d.data() as PatientTestimonial));
            this.testimonialsCache = list;
            this.notifyListeners();
          },
          () => {}
        )
      );
    } catch {
      // Ignore boot sync errors in offline mode
    }
  }

  /**
   * Starts strictly scoped Firestore listeners for the authenticated user.
   */
  public startAuthSync(uid: string, role: UserRole, isAdmin = false): void {
    if (
      this.activeAuthUid === uid &&
      this.activeAuthRole === role &&
      this.activeAuthAdmin === isAdmin &&
      this.authUnsubs.length > 0
    ) {
      return;
    }
    this.stopAuthSync();
    this.activeAuthUid = uid;
    this.activeAuthRole = role;
    this.activeAuthAdmin = isAdmin;

    const isProf = isProfessionalRole(role);
    const isAdminAccount = isAdmin || role === 'admin';

    // 1. User's own document (or production users list strictly for verified admin, excluding admin accounts)
    if (isAdminAccount) {
      this.authUnsubs.push(
        onSnapshot(
          collection(db, 'users'),
          snapshot => {
            const list: User[] = [];
            snapshot.forEach(d => {
              const sanitized = sanitizeUserForSession(d.data() as User);
              if (!isExcludedAdminAccount(sanitized)) {
                list.push(sanitized);
              }
            });
            this.usersCache = list;
            this.usersLoaded = true;
            this.notifyListeners();
          },
          err => handleFirestoreError(err, OperationType.LIST, 'users')
        )
      );
    } else {
      this.authUnsubs.push(
        onSnapshot(
          doc(db, 'users', uid),
          snap => {
            if (snap.exists()) {
              const userObj = sanitizeUserForSession(snap.data() as User);
              this.usersCache = [userObj, ...this.usersCache.filter(u => u.id !== userObj.id)];
              this.usersLoaded = true;
              this.notifyListeners();
            }
          },
          err => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
        )
      );
    }

    // 2. Scoped Appointments (admin receives operational platform overview; patient/prof receive own)
    const aptQuery = isAdminAccount
      ? collection(db, 'appointments')
      : isProf
      ? query(collection(db, 'appointments'), where('psychologistId', '==', uid))
      : query(collection(db, 'appointments'), where('patientId', '==', uid));

    this.authUnsubs.push(
      onSnapshot(
        aptQuery,
        snapshot => {
          const list: Appointment[] = [];
          snapshot.forEach(d => list.push(d.data() as Appointment));
          this.appointmentsCache = list;
          this.notifyListeners();
        },
        err => handleFirestoreError(err, OperationType.LIST, 'appointments')
      )
    );

    // Admin is isolated from patient care, mood check-ins, and confidential clinical notes
    if (isAdminAccount) {
      return;
    }

    // 3. Medical Records (only for professionals — CFP confidentiality)
    if (isProf) {
      const recQuery = query(collection(db, 'medicalRecords'), where('psychologistId', '==', uid));

      this.authUnsubs.push(
        onSnapshot(
          recQuery,
          snapshot => {
            const list: MedicalRecord[] = [];
            snapshot.forEach(d => list.push(d.data() as MedicalRecord));
            this.recordsCache = list;
            this.notifyListeners();
          },
          err => handleFirestoreError(err, OperationType.LIST, 'medicalRecords')
        )
      );

      // Anonymized matching profiles (no email/phone)
      this.authUnsubs.push(
        onSnapshot(
          collection(db, 'matchingProfiles'),
          snapshot => {
            const list: MatchingProfile[] = [];
            snapshot.forEach(d => list.push(d.data() as MatchingProfile));
            this.matchingProfilesCache = list;
            this.notifyListeners();
          },
          err => handleFirestoreError(err, OperationType.LIST, 'matchingProfiles')
        )
      );

      // Professional's clinic check-ins (scoped to units owned by this professional)
      const checkinQuery = query(collection(db, 'clinicCheckins'), where('unitOwnerId', '==', uid));
      this.authUnsubs.push(
        onSnapshot(
          checkinQuery,
          snapshot => {
            const list: ClinicCheckin[] = [];
            snapshot.forEach(d => list.push(d.data() as ClinicCheckin));
            this.checkinsCache = list;
            this.notifyListeners();
          },
          () => {}
        )
      );
    } else {
      // Patient's own matching profile
      this.authUnsubs.push(
        onSnapshot(
          doc(db, 'matchingProfiles', uid),
          snap => {
            if (snap.exists()) {
              const mp = snap.data() as MatchingProfile;
              this.matchingProfilesCache = [mp];
              this.notifyListeners();
            }
          },
          () => {}
        )
      );
    }

    // 4. Scoped Patient Invites
    const inviteQuery = isProf
      ? query(collection(db, 'patientInvites'), where('professionalId', '==', uid))
      : query(collection(db, 'patientInvites'), where('patientId', '==', uid));

    this.authUnsubs.push(
      onSnapshot(
        inviteQuery,
        snapshot => {
          const list: PatientInvite[] = [];
          snapshot.forEach(d => list.push(d.data() as PatientInvite));
          this.invitesCache = list;
          this.notifyListeners();
        },
        err => handleFirestoreError(err, OperationType.LIST, 'patientInvites')
      )
    );
  }

  public stopAuthSync(): void {
    this.authUnsubs.forEach(u => {
      try {
        u();
      } catch {
        // ignore unsubscribe errors
      }
    });
    this.authUnsubs = [];
    this.activeAuthUid = null;
    this.activeAuthRole = null;
    this.activeAuthAdmin = false;
    this.usersCache = [];
    this.matchingProfilesCache = [];
    this.appointmentsCache = [];
    this.recordsCache = [];
    this.messagesCache = [];
    this.invitesCache = [];
    this.checkinsCache = [];
    this.usersLoaded = false;
    this.notifyListeners();
  }

  private notifyListeners(): void {
    this.listeners.forEach(cb => {
      try {
        cb();
      } catch {
        // ignore isolated subscriber errors
      }
    });
  }

  subscribe(callback: () => void): () => void {
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  }

  isUsersLoaded(): boolean {
    return this.usersLoaded;
  }

  // --- Auth & Users ---
  getUsers(): User[] {
    return this.usersCache;
  }

  getUserById(uid: string): User | undefined {
    const privateUser = this.usersCache.find(u => u.id === uid);
    if (privateUser) return privateUser;
    const pub = this.publicProfessionalsCache.find(p => p.id === uid);
    return pub ? mapPublicProfessionalToUser(pub) : undefined;
  }

  async fetchUserByIdFromFirestore(uid: string): Promise<User | null> {
    const cachedPrivate = this.usersCache.find(u => u.id === uid);
    if (cachedPrivate) return cachedPrivate;
    try {
      const snap = await getDoc(doc(db, 'users', uid));
      if (snap.exists()) {
        const user = sanitizeUserForSession(snap.data() as User);
        this.usersCache = [user, ...this.usersCache.filter(u => u.id !== user.id)];
        this.usersLoaded = true;
        this.notifyListeners();
        return user;
      }
      return null;
    } catch {
      return null;
    }
  }

  async fetchPublicProfessionalById(uid: string): Promise<User | null> {
    const cached = this.publicProfessionalsCache.find(p => p.id === uid);
    if (cached) return mapPublicProfessionalToUser(cached);
    try {
      const snap = await getDoc(doc(db, 'publicProfessionals', uid));
      if (snap.exists()) {
        const pub = snap.data() as PublicProfessional;
        this.publicProfessionalsCache = [pub, ...this.publicProfessionalsCache.filter(p => p.id !== pub.id)];
        this.notifyListeners();
        return mapPublicProfessionalToUser(pub);
      }
      return null;
    } catch {
      return null;
    }
  }

  async saveUserToFirestore(user: User): Promise<void> {
    const sanitized = sanitizeUserForSession(user);
    const path = `users/${sanitized.id}`;
    try {
      const cleanData = stripUndefinedDeep(sanitized);
      await setDoc(doc(db, 'users', sanitized.id), cleanData, { merge: true });
      this.usersCache = [sanitized, ...this.usersCache.filter(u => u.id !== sanitized.id)];

      // Sync PII-free public profile when professional is active
      if (isProfessionalRole(sanitized.role)) {
        const pub = buildPublicProfessionalPayload(sanitized);
        if (pub) {
          await setDoc(doc(db, 'publicProfessionals', sanitized.id), pub, { merge: true });
          this.publicProfessionalsCache = [pub, ...this.publicProfessionalsCache.filter(p => p.id !== pub.id)];
        }
      }

      // Sync anonymized matching profile if patient completed onboarding
      if (sanitized.role === 'patient' && sanitized.patientProfile) {
        const mp: MatchingProfile = {
          id: sanitized.id,
          patientId: sanitized.id,
          displayInitials: getInitialsLabel(sanitized.name),
          patientProfile: sanitized.patientProfile,
          updatedAt: sanitized.patientProfile.completedAt || new Date().toISOString(),
        };
        await setDoc(doc(db, 'matchingProfiles', sanitized.id), stripUndefinedDeep(mp), { merge: true });
      }

      this.notifyListeners();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  updateUser(updated: User): void {
    const sanitized = sanitizeUserForSession(updated);
    const existsInCache = this.usersCache.some(u => u.id === sanitized.id);
    this.usersCache = existsInCache
      ? this.usersCache.map(u => (u.id === sanitized.id ? sanitized : u))
      : [sanitized, ...this.usersCache];
    this.notifyListeners();

    const currentUser = this.getCurrentUser();
    if (currentUser && currentUser.id === sanitized.id) {
      this.setCurrentUser(sanitized);
    }

    const path = `users/${sanitized.id}`;
    const cleanData = stripUndefinedDeep(sanitized);
    setDoc(doc(db, 'users', sanitized.id), cleanData, { merge: true }).catch(error => {
      handleFirestoreError(error, OperationType.UPDATE, path);
    });

    if (isProfessionalRole(sanitized.role)) {
      const pub = buildPublicProfessionalPayload(sanitized);
      if (pub) {
        this.publicProfessionalsCache = [pub, ...this.publicProfessionalsCache.filter(p => p.id !== pub.id)];
        setDoc(doc(db, 'publicProfessionals', sanitized.id), pub, { merge: true }).catch(error => {
          handleFirestoreError(error, OperationType.WRITE, `publicProfessionals/${sanitized.id}`);
        });
      }
    }

    if (sanitized.role === 'patient' && sanitized.patientProfile) {
      const mp: MatchingProfile = {
        id: sanitized.id,
        patientId: sanitized.id,
        displayInitials: getInitialsLabel(sanitized.name),
        patientProfile: sanitized.patientProfile,
        updatedAt: sanitized.patientProfile.completedAt || new Date().toISOString(),
      };
      setDoc(doc(db, 'matchingProfiles', sanitized.id), stripUndefinedDeep(mp), { merge: true }).catch(error => {
        handleFirestoreError(error, OperationType.WRITE, `matchingProfiles/${sanitized.id}`);
      });
    }
  }

  /**
   * Admin-only: fetches pending professional verification requests (excludes admin accounts).
   */
  async fetchPendingProfessionalsForAdmin(): Promise<User[]> {
    try {
      const q = query(collection(db, 'users'), where('verificationStatus', '==', 'pending'));
      const snap = await getDocs(q);
      return snap.docs
        .map(d => sanitizeUserForSession(d.data() as User))
        .filter(u => !isExcludedAdminAccount(u));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'users');
    }
  }

  /**
   * Admin-only: fetches all registered production user accounts (strictly excludes admin accounts).
   */
  async fetchAllUsersForAdmin(): Promise<User[]> {
    try {
      const snap = await getDocs(collection(db, 'users'));
      const list = snap.docs
        .map(d => sanitizeUserForSession(d.data() as User))
        .filter(u => !isExcludedAdminAccount(u));
      this.usersCache = list;
      this.usersLoaded = true;
      this.notifyListeners();
      return list;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'users');
    }
  }

  getPendingVerificationsCount(): number {
    return this.usersCache.filter(u => !isExcludedAdminAccount(u) && u.verificationStatus === 'pending').length;
  }

  /**
   * Admin-only: approves a pending professional account and publishes public catalog card.
   */
  async approveProfessionalVerification(
    targetUser: User,
    adminUid: string,
    overrideRole?: ProfessionalType
  ): Promise<User> {
    const rawCandidate = overrideRole || targetUser.requestedRole || targetUser.professionalType || 'psychologist';
    const promotedRole: ProfessionalType =
      rawCandidate === 'pastor' ||
      rawCandidate === 'therapist' ||
      rawCandidate === 'psychoanalyst' ||
      rawCandidate === 'psychologist'
        ? rawCandidate
        : 'psychologist';
    const now = new Date().toISOString();
    const updated: User = sanitizeUserForSession({
      ...targetUser,
      role: promotedRole,
      requestedRole: promotedRole,
      professionalType: promotedRole,
      careCategory: promotedRole === 'pastor' ? 'biblical' : 'therapy',
      verificationStatus: 'approved',
      verifiedAt: now,
      verifiedBy: adminUid,
      verificationRejectionReason: undefined,
    });
    const firestorePayload = {
      ...stripUndefinedDeep(updated),
      verificationRejectionReason: deleteField(),
    };
    await setDoc(doc(db, 'users', updated.id), firestorePayload, { merge: true });
    const pub = buildPublicProfessionalPayload(updated);
    if (pub) {
      await setDoc(doc(db, 'publicProfessionals', updated.id), pub, { merge: true });
      this.publicProfessionalsCache = [pub, ...this.publicProfessionalsCache.filter(p => p.id !== pub.id)];
    }
    this.usersCache = [updated, ...this.usersCache.filter(u => u.id !== updated.id)];
    this.notifyListeners();
    return updated;
  }

  async rejectProfessionalVerification(targetUser: User, adminUid: string, reason: string): Promise<User> {
    const updated: User = sanitizeUserForSession({
      ...targetUser,
      role: 'patient',
      verificationStatus: 'rejected',
      verifiedAt: new Date().toISOString(),
      verifiedBy: adminUid,
      verificationRejectionReason: reason.trim() || 'Registro profissional não validado.',
    });
    await setDoc(doc(db, 'users', updated.id), stripUndefinedDeep(updated), { merge: true });
    this.usersCache = [updated, ...this.usersCache.filter(u => u.id !== updated.id)];
    this.notifyListeners();
    return updated;
  }

  getCurrentUser(): User | null {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.CURRENT_USER);
      if (!stored) return null;
      const parsed = sanitizeUserForSession(JSON.parse(stored) as User);
      if (!parsed?.id || REMOVED_DEMO_USER_IDS.has(parsed.id)) {
        localStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  setCurrentUser(user: User | null): void {
    if (user) {
      try {
        localStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(sanitizeUserForSession(user)));
      } catch {
        // ignore
      }
    } else {
      try {
        localStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
      } catch {
        // ignore
      }
    }
  }

  getProfessionals(careCategory?: 'therapy' | 'biblical', professionalType?: string): User[] {
    let list = this.publicProfessionalsCache.map(mapPublicProfessionalToUser);
    if (careCategory) {
      list = list.filter(u => u.careCategory === careCategory);
    }
    if (professionalType && professionalType !== 'all') {
      list = list.filter(u => u.professionalType === professionalType || u.role === professionalType);
    }
    return list;
  }

  getPsychologists(): User[] {
    return this.getProfessionals();
  }

  /**
   * Returns anonymized patient matching profiles merged with patients already bound to this professional's appointments.
   * Never leaks unrelated patients' emails/phones.
   */
  getAllPatients(): User[] {
    const byId = new Map<string, User>();

    // 1. Patients with appointments linked to the signed-in professional
    this.appointmentsCache.forEach(apt => {
      if (!byId.has(apt.patientId)) {
        byId.set(apt.patientId, {
          id: apt.patientId,
          name: apt.patientName,
          email: apt.patientEmail,
          phone: apt.patientPhone,
          role: 'patient',
          joinedAt: apt.createdAt,
        });
      }
    });

    // 2. Anonymized matching profiles (no email/phone)
    this.matchingProfilesCache.forEach(mp => {
      const existing = byId.get(mp.patientId);
      if (existing) {
        existing.patientProfile = mp.patientProfile;
      } else {
        byId.set(mp.patientId, {
          id: mp.patientId,
          name: mp.displayInitials,
          email: '',
          role: 'patient',
          patientProfile: mp.patientProfile,
          joinedAt: mp.updatedAt,
        });
      }
    });

    return Array.from(byId.values());
  }

  savePatientMatchingProfile(patientId: string, profile: PatientMatchingProfile): User | null {
    const user = this.usersCache.find(u => u.id === patientId) || this.getCurrentUser();
    if (!user || user.id !== patientId) return null;
    const updatedUser: User = {
      ...user,
      patientProfile: profile,
    };
    this.updateUser(updatedUser);
    return updatedUser;
  }

  saveProfessionalMatchingProfile(profId: string, profile: ProfessionalMatchingProfile): User | null {
    const user = this.usersCache.find(u => u.id === profId) || this.getCurrentUser();
    if (!user || user.id !== profId) return null;
    const updatedUser: User = {
      ...user,
      professionalProfile: profile,
      isAcceptingNewPatients:
        typeof profile.acceptsNewMatchedPatients === 'boolean'
          ? profile.acceptsNewMatchedPatients
          : user.isAcceptingNewPatients ?? true,
    };
    this.updateUser(updatedUser);
    return updatedUser;
  }

  updateProfessionalAvailabilityStatus(profId: string, isAccepting: boolean): User | null {
    const user = this.usersCache.find(u => u.id === profId) || this.getCurrentUser();
    if (!user || user.id !== profId) return null;
    const updatedProfile: ProfessionalMatchingProfile = {
      ageGroup: user.professionalProfile?.ageGroup || '36-50',
      affinityTags: user.professionalProfile?.affinityTags || user.clinicalTags || [],
      ...user.professionalProfile,
      acceptsNewMatchedPatients: isAccepting,
      updatedAt: new Date().toISOString(),
    };
    const updatedUser: User = {
      ...user,
      isAcceptingNewPatients: isAccepting,
      professionalProfile: updatedProfile,
    };
    this.updateUser(updatedUser);
    return updatedUser;
  }

  // --- Disponibilidade e Horários ---
  getAvailabilitySlots(psychologistId?: string): AvailabilitySlot[] {
    const all = this.slotsCache;
    if (!psychologistId) return all;
    return all.filter(s => s.psychologistId === psychologistId);
  }

  addAvailabilitySlot(slot: Omit<AvailabilitySlot, 'id'>): AvailabilitySlot {
    const newSlot: AvailabilitySlot = {
      ...slot,
      id: 'slot_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 5),
    };
    this.slotsCache = [...this.slotsCache, newSlot];
    this.notifyListeners();

    const path = `slots/${newSlot.id}`;
    setDoc(doc(db, 'slots', newSlot.id), stripUndefinedDeep(newSlot)).catch(err => {
      handleFirestoreError(err, OperationType.CREATE, path);
    });

    return newSlot;
  }

  addAvailabilitySlotsBatch(newSlotsData: Omit<AvailabilitySlot, 'id'>[]): AvailabilitySlot[] {
    if (newSlotsData.length === 0) return [];
    const createdList: AvailabilitySlot[] = [];

    newSlotsData.forEach((slot, index) => {
      const newSlot: AvailabilitySlot = {
        ...slot,
        id: 'slot_' + Date.now().toString(36) + '_' + index + '_' + Math.random().toString(36).substring(2, 5),
      };
      createdList.push(newSlot);
      this.slotsCache.push(newSlot);

      const path = `slots/${newSlot.id}`;
      setDoc(doc(db, 'slots', newSlot.id), stripUndefinedDeep(newSlot)).catch(err => {
        handleFirestoreError(err, OperationType.CREATE, path);
      });
    });

    this.notifyListeners();
    return createdList;
  }

  removeAvailabilitySlot(slotId: string): void {
    this.slotsCache = this.slotsCache.filter(s => s.id !== slotId);
    this.notifyListeners();

    const path = `slots/${slotId}`;
    deleteDoc(doc(db, 'slots', slotId)).catch(err => {
      handleFirestoreError(err, OperationType.DELETE, path);
    });
  }

  removeAvailabilitySlotsBatch(slotIds: string[]): void {
    const set = new Set(slotIds);
    this.slotsCache = this.slotsCache.filter(s => !set.has(s.id));
    this.notifyListeners();

    slotIds.forEach(slotId => {
      const path = `slots/${slotId}`;
      deleteDoc(doc(db, 'slots', slotId)).catch(err => {
        handleFirestoreError(err, OperationType.DELETE, path);
      });
    });
  }

  toggleAvailabilitySlot(slotId: string): void {
    const target = this.slotsCache.find(s => s.id === slotId);
    if (!target) return;
    const newActive = !target.isActive;
    this.slotsCache = this.slotsCache.map(s => (s.id === slotId ? { ...s, isActive: newActive } : s));
    this.notifyListeners();

    const path = `slots/${slotId}`;
    updateDoc(doc(db, 'slots', slotId), { isActive: newActive }).catch(err => {
      handleFirestoreError(err, OperationType.UPDATE, path);
    });
  }

  // --- Agendamentos (Atômicos via runTransaction) ---
  getAppointments(userId?: string, role?: 'psychologist' | 'patient'): Appointment[] {
    const all = this.appointmentsCache;
    if (!userId) return all;
    if (role === 'psychologist') {
      return all.filter(a => a.psychologistId === userId);
    } else if (role === 'patient') {
      return all.filter(a => a.patientId === userId);
    }
    return all.filter(a => a.psychologistId === userId || a.patientId === userId);
  }

  getAppointmentById(id: string): Appointment | undefined {
    return this.getAppointments().find(a => a.id === id);
  }

  async createAppointment(apt: Omit<Appointment, 'id' | 'createdAt' | 'status'>): Promise<Appointment> {
    const now = new Date().toISOString();
    const newApt: Appointment = stripUndefinedDeep({
      ...apt,
      id: 'apt_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6),
      status: 'scheduled',
      createdAt: now,
    });

    const lockId = `${apt.psychologistId}_${apt.date}_${apt.time.replace(/:/g, '-')}`;
    const lockRef = doc(db, 'appointmentLocks', lockId);
    const aptRef = doc(db, 'appointments', newApt.id);

    try {
      await runTransaction(db, async tx => {
        let lockSnap;
        try {
          lockSnap = await tx.get(lockRef);
        } catch (lockErr: unknown) {
          const code = (lockErr as { code?: string })?.code;
          if (code === 'permission-denied') {
            throw new Error('Este horário acabou de ser reservado por outro paciente. Escolha outro horário.');
          }
          throw lockErr;
        }
        if (lockSnap.exists()) {
          const lockData = lockSnap.data() as { status?: string };
          if (lockData.status && lockData.status !== 'cancelled') {
            throw new Error('Este horário acabou de ser reservado por outro paciente. Escolha outro horário.');
          }
        }
        tx.set(lockRef, {
          id: lockId,
          appointmentId: newApt.id,
          psychologistId: newApt.psychologistId,
          patientId: newApt.patientId,
          date: newApt.date,
          time: newApt.time,
          status: 'scheduled',
          updatedAt: now,
        });
        tx.set(aptRef, newApt);
      });
    } catch (err) {
      if (err instanceof Error && err.message.includes('acabou de ser reservado')) {
        throw err;
      }
      handleFirestoreError(err, OperationType.CREATE, `appointments/${newApt.id}`);
    }

    this.appointmentsCache = [newApt, ...this.appointmentsCache.filter(a => a.id !== newApt.id)];
    this.notifyListeners();
    return newApt;
  }

  updateAppointmentStatus(id: string, status: Appointment['status']): void {
    const existingApt = this.appointmentsCache.find(a => a.id === id);
    this.appointmentsCache = this.appointmentsCache.map(a =>
      a.id === id ? { ...a, status } : a
    );
    this.notifyListeners();

    const path = `appointments/${id}`;
    updateDoc(doc(db, 'appointments', id), { status }).catch(err => {
      handleFirestoreError(err, OperationType.UPDATE, path);
    });

    if (existingApt) {
      const lockId = `${existingApt.psychologistId}_${existingApt.date}_${existingApt.time.replace(/:/g, '-')}`;
      updateDoc(doc(db, 'appointmentLocks', lockId), {
        status,
        updatedAt: new Date().toISOString(),
      }).catch(() => {});
    }
  }

  // --- Prontuário Eletrônico do Paciente (PEP) ---
  getMedicalRecords(psychologistId?: string, patientId?: string): MedicalRecord[] {
    let records = this.recordsCache;
    if (psychologistId) {
      records = records.filter(r => r.psychologistId === psychologistId);
    }
    if (patientId) {
      records = records.filter(r => r.patientId === patientId);
    }
    return records;
  }

  getRecordByAppointment(appointmentId: string): MedicalRecord | undefined {
    return this.getMedicalRecords().find(r => r.appointmentId === appointmentId);
  }

  saveMedicalRecord(recordData: Omit<MedicalRecord, 'id' | 'updatedAt'> & { id?: string }): MedicalRecord {
    const existingIndex = this.recordsCache.findIndex(
      r => r.id === recordData.id || r.appointmentId === recordData.appointmentId
    );

    if (existingIndex >= 0) {
      const updated: MedicalRecord = {
        ...this.recordsCache[existingIndex],
        ...recordData,
        updatedAt: new Date().toISOString(),
      };
      this.recordsCache[existingIndex] = updated;
      this.notifyListeners();

      const path = `medicalRecords/${updated.id}`;
      setDoc(doc(db, 'medicalRecords', updated.id), stripUndefinedDeep(updated)).catch(err => {
        handleFirestoreError(err, OperationType.UPDATE, path);
      });
      return updated;
    } else {
      const created: MedicalRecord = {
        ...recordData,
        id: recordData.id || ('rec_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6)),
        updatedAt: new Date().toISOString(),
      };
      this.recordsCache = [created, ...this.recordsCache];
      this.notifyListeners();

      const path = `medicalRecords/${created.id}`;
      setDoc(doc(db, 'medicalRecords', created.id), stripUndefinedDeep(created)).catch(err => {
        handleFirestoreError(err, OperationType.CREATE, path);
      });
      return created;
    }
  }

  // --- Chat de Consulta em Tempo Real (Timestamps ISO para ordenação determinística) ---
  getChatMessages(appointmentId: string): ChatMessage[] {
    return this.messagesCache
      .filter(m => m.appointmentId === appointmentId)
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  }

  sendChatMessage(message: Omit<ChatMessage, 'id' | 'timestamp'>): ChatMessage {
    const newMsg: ChatMessage = {
      ...message,
      id: 'msg_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6),
      timestamp: new Date().toISOString(),
    };
    this.messagesCache.push(newMsg);
    this.notifyListeners();

    const path = `messages/${newMsg.id}`;
    setDoc(doc(db, 'messages', newMsg.id), stripUndefinedDeep(newMsg)).catch(err => {
      handleFirestoreError(err, OperationType.CREATE, path);
    });

    return newMsg;
  }

  subscribeChat(appointmentId: string, onUpdate: (messages: ChatMessage[]) => void): Unsubscribe {
    const path = 'messages';
    const uid = auth.currentUser?.uid;
    if (!uid) {
      onUpdate(this.getChatMessages(appointmentId));
      return () => {};
    }
    try {
      const q = query(collection(db, path), where('participantIds', 'array-contains', uid));
      return onSnapshot(
        q,
        snapshot => {
          const list: ChatMessage[] = [];
          snapshot.forEach(d => {
            const msg = d.data() as ChatMessage;
            if (msg.appointmentId === appointmentId) {
              list.push(msg);
            }
          });
          list.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
          onUpdate(list);
        },
        error => {
          handleFirestoreError(error, OperationType.LIST, path);
        }
      );
    } catch {
      onUpdate(this.getChatMessages(appointmentId));
      return () => {};
    }
  }

  // --- Convites de Acolhimento (Firestore) ---
  getPatientInvitesForPatient(patientId: string): PatientInvite[] {
    return this.invitesCache
      .filter(i => i.patientId === patientId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  getPatientInvitesByProfessional(professionalId: string): PatientInvite[] {
    return this.invitesCache
      .filter(i => i.professionalId === professionalId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async createPatientInvite(input: Omit<PatientInvite, 'id' | 'createdAt' | 'status'>): Promise<PatientInvite> {
    const invite: PatientInvite = stripUndefinedDeep({
      ...input,
      id: 'inv_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6),
      status: 'pending',
      createdAt: new Date().toISOString(),
    });
    this.invitesCache = [invite, ...this.invitesCache];
    this.notifyListeners();

    try {
      await setDoc(doc(db, 'patientInvites', invite.id), invite);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `patientInvites/${invite.id}`);
    }
    return invite;
  }

  async updatePatientInviteStatus(inviteId: string, status: PatientInvite['status']): Promise<void> {
    this.invitesCache = this.invitesCache.map(i => (i.id === inviteId ? { ...i, status } : i));
    this.notifyListeners();
    try {
      await updateDoc(doc(db, 'patientInvites', inviteId), { status });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `patientInvites/${inviteId}`);
    }
  }

  // --- Check-ins de Recepção Digital (Firestore) ---
  getClinicCheckins(unitId?: string): ClinicCheckin[] {
    const list = unitId ? this.checkinsCache.filter(c => c.unitId === unitId) : this.checkinsCache;
    return [...list].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async createClinicCheckin(input: Omit<ClinicCheckin, 'id' | 'createdAt'>): Promise<ClinicCheckin> {
    const checkin: ClinicCheckin = stripUndefinedDeep({
      ...input,
      id: 'chk_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6),
      patientId: auth.currentUser?.uid || input.patientId,
      createdAt: new Date().toISOString(),
    });
    this.checkinsCache = [checkin, ...this.checkinsCache];
    this.notifyListeners();

    try {
      await setDoc(doc(db, 'clinicCheckins', checkin.id), checkin);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `clinicCheckins/${checkin.id}`);
    }
    return checkin;
  }

  // --- Depoimentos de Pacientes ---
  getTestimonials(professionalId?: string): PatientTestimonial[] {
    const list = professionalId
      ? this.testimonialsCache.filter(t => t.professionalId === professionalId)
      : this.testimonialsCache;
    return [...list].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async fetchTestimonialsByProfessional(professionalId: string): Promise<PatientTestimonial[]> {
    try {
      const q = query(collection(db, 'testimonials'), where('professionalId', '==', professionalId));
      const snapshot = await getDocs(q);
      const fetched: PatientTestimonial[] = [];
      snapshot.forEach(d => fetched.push(d.data() as PatientTestimonial));
      const others = this.testimonialsCache.filter(t => t.professionalId !== professionalId);
      this.testimonialsCache = [...fetched, ...others];
      this.notifyListeners();
      return this.getTestimonials(professionalId);
    } catch {
      return this.getTestimonials(professionalId);
    }
  }

  async addTestimonial(data: Omit<PatientTestimonial, 'id' | 'createdAt'>): Promise<PatientTestimonial> {
    const created: PatientTestimonial = {
      ...data,
      id: 'tst_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6),
      createdAt: new Date().toISOString(),
    };
    this.testimonialsCache = [created, ...this.testimonialsCache];
    this.notifyListeners();

    const path = `testimonials/${created.id}`;
    try {
      await setDoc(doc(db, 'testimonials', created.id), stripUndefinedDeep(created));
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
    return created;
  }

  async deleteTestimonial(id: string): Promise<void> {
    this.testimonialsCache = this.testimonialsCache.filter(t => t.id !== id);
    this.notifyListeners();
    const path = `testimonials/${id}`;
    try {
      await deleteDoc(doc(db, 'testimonials', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }
}

export const storage = new StorageService();
