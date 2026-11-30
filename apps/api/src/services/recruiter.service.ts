import type { RecruiterProfile } from '@placenet/shared';
import { companyNameKey } from '@placenet/shared';
import { recruiterRepository } from '../repositories/recruiter.repository';
import { conflict, notFound } from '../lib/errors';

export const recruiterService = {
  async getProfile(recruiterId: string): Promise<RecruiterProfile> {
    const profile = await recruiterRepository.findById(recruiterId);
    if (!profile) throw notFound("We couldn't find that recruiter.");
    return profile;
  },

  async updateProfile(
    recruiterId: string,
    input: {
      companyName: string;
      website: string | null;
      contactPersonName: string;
      contactPhone: string;
      description: string | null;
    },
  ): Promise<RecruiterProfile> {
    const result = await recruiterRepository.updateProfile(recruiterId, {
      ...input,
      companyNameKey: companyNameKey(input.companyName),
    });

    if (result === 'not_found') throw notFound("We couldn't find that recruiter.");
    if (result === 'conflict') {
      throw conflict('Another recruiter account already uses that company name.');
    }

    return this.getProfile(recruiterId);
  },
};
