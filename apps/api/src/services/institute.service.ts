import type { InstituteSettings, InstituteSummary, StudentCodeResult, StudentCodeReveal } from '@placenet/shared';
import { instituteRepository } from '../repositories/institute.repository';
import { generateStudentCode } from '../lib/tokens';
import { decryptSecret } from '../lib/crypto';
import { notFound } from '../lib/errors';

export const instituteService = {
  /** Public list used by the student registration form. Never exposes codes. */
  async listPublic(): Promise<InstituteSummary[]> {
    return instituteRepository.listActive();
  },

  /** Settings view. The code itself is served by `revealStudentCode`. */
  async getSettings(instituteId: string): Promise<InstituteSettings> {
    const institute = await instituteRepository.findById(instituteId);
    if (!institute) throw notFound("We couldn't find that institute.");
    return {
      id: institute.id,
      aisheCode: institute.aisheCode,
      name: institute.name,
      state: institute.state,
      district: institute.district,
      website: institute.website,
      contactEmail: institute.contactEmail,
      contactPhone: institute.contactPhone,
      active: institute.active,
      studentCodeUpdatedAt: institute.studentCodeUpdatedAt,
    };
  },

  async updateProfile(
    instituteId: string,
    changes: { website: string | null; contactEmail: string | null; contactPhone: string | null },
  ): Promise<InstituteSettings> {
    const updated = await instituteRepository.updateProfile(instituteId, changes);
    if (!updated) throw notFound("We couldn't find that institute.");
    return this.getSettings(instituteId);
  },

  /**
   * Issues a new shared student code. The hash verifies it and an encrypted copy
   * lets an admin reveal it later. Students who already registered keep their
   * accounts and institute affiliation.
   */
  async rotateStudentCode(instituteId: string): Promise<StudentCodeResult> {
    const institute = await instituteRepository.findById(instituteId);
    if (!institute) throw notFound("We couldn't find that institute.");

    const code = generateStudentCode();
    await instituteRepository.setStudentCode(instituteId, code);
    const refreshed = await instituteRepository.findById(instituteId);

    return { code, updatedAt: refreshed?.studentCodeUpdatedAt ?? new Date().toISOString() };
  },

  /** Reveals the current code to an authenticated administrator. */
  async revealStudentCode(instituteId: string): Promise<StudentCodeReveal> {
    const institute = await instituteRepository.findById(instituteId);
    if (!institute) throw notFound("We couldn't find that institute.");

    return {
      code: decryptSecret(institute.studentCodeEnc),
      updatedAt: institute.studentCodeUpdatedAt,
    };
  },
};
