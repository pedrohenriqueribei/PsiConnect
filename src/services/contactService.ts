import {
  ContactChannel,
  ContactFormData,
  ContactInquiry,
  ContactSubmissionResult,
  buildDefaultContactChannels,
} from '../types/contact';
import { DEFAULT_PLATFORM_CONFIG, PlatformConfig } from '../types/admin';
import { auth, db, OperationType, handleFirestoreError, stripUndefinedDeep } from './firebase';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';

export interface SubmitInquiryOptions {
  source?: string;
  senderRole?: string;
}

/**
 * Service to handle Contact Us ("Fale Conosco" /contato) submissions and public contact info via Firestore.
 */
export const contactService = {
  async fetchPublicContactChannels(
    fallbackSupportEmail?: string
  ): Promise<{ channels: ContactChannel[]; initialized: boolean; supportEmail: string }> {
    try {
      const [channelsSnap, configSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'contactChannels'),
            orderBy('displayOrder', 'asc'),
            limit(50)
          )
        ),
        getDoc(doc(db, 'platformConfig', 'global')),
      ]);

      const configData = configSnap.exists()
        ? (configSnap.data() as Partial<PlatformConfig>)
        : undefined;
      const resolvedSupportEmail =
        (configData?.supportEmail || fallbackSupportEmail || DEFAULT_PLATFORM_CONFIG.supportEmail).trim();
      const initialized =
        Boolean(configData?.contactChannelsInitialized) || !channelsSnap.empty;

      if (!initialized && channelsSnap.empty) {
        return {
          channels: buildDefaultContactChannels(resolvedSupportEmail).filter(c => c.isActive),
          initialized: false,
          supportEmail: resolvedSupportEmail,
        };
      }

      const docs = channelsSnap.docs
        .map(d => d.data() as ContactChannel)
        .filter(c => c.isActive)
        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));

      return {
        channels: docs,
        initialized: true,
        supportEmail: resolvedSupportEmail,
      };
    } catch (fbErr) {
      handleFirestoreError(fbErr, OperationType.LIST, 'contactChannels');
    }
  },

  async submitInquiry(
    data: ContactFormData,
    options?: SubmitInquiryOptions
  ): Promise<ContactSubmissionResult> {
    const randomSuffix = Math.floor(100000 + Math.random() * 900000);
    const protocol = `#PSI-${randomSuffix}`;
    const nowIso = new Date().toISOString();
    const inquiryId = `inq_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const currentFbUser = auth.currentUser;

    const cleanPhone = data.phone.trim().slice(0, 30);

    const newInquiry: ContactInquiry = {
      id: inquiryId,
      name: data.name.trim().slice(0, 120),
      email: data.email.trim().toLowerCase().slice(0, 150),
      phone: cleanPhone,
      subject: data.subject.trim().slice(0, 120) as ContactInquiry['subject'],
      message: data.message.trim().slice(0, 3000),
      protocol: protocol.slice(0, 30),
      status: 'pending',
      source: (options?.source || '/contato').slice(0, 60),
      ...(currentFbUser?.uid ? { senderUid: currentFbUser.uid.slice(0, 128) } : {}),
      ...(currentFbUser?.uid && options?.senderRole
        ? { senderRole: options.senderRole.slice(0, 40) }
        : {}),
      createdAt: nowIso,
    };

    try {
      await setDoc(doc(db, 'contactInquiries', inquiryId), {
        ...stripUndefinedDeep(newInquiry),
        firestoreTimestamp: serverTimestamp(),
      });
    } catch (fbErr) {
      handleFirestoreError(fbErr, OperationType.CREATE, `contactInquiries/${inquiryId}`);
    }

    return {
      success: true,
      protocol,
      createdAt: nowIso,
    };
  },
};
