import { ContactFormData, ContactInquiry, ContactSubmissionResult } from '../types/contact';
import { db, OperationType, handleFirestoreError, stripUndefinedDeep } from './firebase';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';

/**
 * Service to handle Contact Us ("Fale Conosco") submissions via Firestore.
 */
export const contactService = {
  async submitInquiry(data: ContactFormData): Promise<ContactSubmissionResult> {
    const randomSuffix = Math.floor(100000 + Math.random() * 900000);
    const protocol = `#PSI-${randomSuffix}`;
    const nowIso = new Date().toISOString();

    const newInquiry: ContactInquiry = {
      id: `inq_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      name: data.name.trim(),
      email: data.email.trim().toLowerCase(),
      phone: data.phone.trim(),
      subject: data.subject,
      message: data.message.trim(),
      protocol,
      status: 'pending',
      createdAt: nowIso,
    };

    try {
      await addDoc(collection(db, 'contactInquiries'), {
        ...stripUndefinedDeep(newInquiry),
        firestoreTimestamp: serverTimestamp(),
      });
    } catch (fbErr) {
      handleFirestoreError(fbErr, OperationType.CREATE, 'contactInquiries');
    }

    return {
      success: true,
      protocol,
      createdAt: nowIso,
    };
  },
};
