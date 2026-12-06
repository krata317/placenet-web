import type { InstituteSettings, InstituteSummary } from '@placenet/shared';
import { instituteRepository } from '../repositories/institute.repository';
import { completeInstituteSetup } from './setup.service';
import { notFound } from '../lib/errors';

export const instituteService = {
  /** Public list used by the student registration form. */
  async listPublic(q = ''): Promise<InstituteSummary[]> {
    // Registered institutes are few, but the picker still searches rather than
    // shipping every one of them.
    return instituteRepository.listActive(q, 200);
  },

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
      scoreType: institute.scoreType,
      scoreScale: institute.scoreScale,
      active: institute.active,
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
   * The one-time setup an administrator completes on their first sign-in:
   * username, contact details, the scoring system and the course catalogue.
   */
  async completeSetup(
    instituteId: string,
    adminId: string,
    input: {
      fullName: string;
      username: string;
      contactPhone: string | null;
      website: string | null;
      scoreType: 'PERCENTAGE' | 'CGPA';
      scoreScale: number | null;
      courses: string[];
    },
  ): Promise<void> {
    const institute = await instituteRepository.findById(instituteId);
    if (!institute) throw notFound("We couldn't find that institute.");

    await completeInstituteSetup({ instituteId, adminId, ...input });
  },
};
