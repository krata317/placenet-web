import { accountRepository } from '../repositories/account.repository';
import { courseRepository } from '../repositories/course.repository';
import { instituteRepository } from '../repositories/institute.repository';
import { recruiterRepository } from '../repositories/recruiter.repository';
import { conflict, forbidden, notFound } from '../lib/errors';
import { normalizeCourseKey } from '../lib/ids';
import { invalidateUser } from '../lib/userCache';

/** Trims, drops blanks and removes case-insensitive duplicates, keeping the first spelling. */
const uniqueCourseNames = (names: string[]): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of names) {
    const name = raw.trim().replace(/\s+/g, ' ');
    if (name.length < 2) continue;
    const key = normalizeCourseKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(name);
  }
  return result;
};

/**
 * The institute administrator's first sign-in. Nothing here is optional except
 * the contact details: a catalogue and a scoring system are what make student
 * profiles possible, so both are required before the workspace opens.
 */
export async function completeInstituteSetup(input: {
  instituteId: string;
  adminId: string;
  fullName: string;
  username: string;
  contactPhone: string | null;
  website: string | null;
  scoreType: 'PERCENTAGE' | 'CGPA';
  scoreScale: number | null;
  courses: string[];
}): Promise<void> {
  const admin = await accountRepository.findById('INSTITUTE_ADMIN', input.adminId);
  if (!admin || admin.instituteId !== input.instituteId) throw forbidden('This account does not administer that institute.');
  if (admin.onboardingCompletedAt) throw conflict('This workspace is already set up.');

  if (await accountRepository.usernameExists(input.username)) {
    throw conflict('That username is taken. Choose another one.');
  }

  const courses = uniqueCourseNames(input.courses);
  if (courses.length === 0) throw conflict('Add at least one course.');

  // Creating a course that already exists is a no-op, so a retry after a failed
  // username check does not leave duplicates behind.
  for (const name of courses) {
    const existing = await courseRepository.findByNameKey(normalizeCourseKey(name), input.instituteId);
    if (!existing) await courseRepository.create(name, input.instituteId);
  }

  await instituteRepository.setScoring(
    input.instituteId,
    input.scoreType,
    input.scoreType === 'CGPA' ? input.scoreScale : null,
  );
  await instituteRepository.updateProfile(input.instituteId, {
    website: input.website,
    contactPhone: input.contactPhone,
  });

  const completed = await accountRepository.completeInstituteAdminSetup(input.adminId, {
    username: input.username,
    fullName: input.fullName,
  });
  if (!completed) throw conflict('That username is taken. Choose another one.');
  // The session reloads the account on every request from this cache.
  invalidateUser('INSTITUTE_ADMIN', input.adminId);
}

/**
 * The recruiter's first sign-in: a username and the person the placement cell
 * should call. Both contact fields are required here; they can be corrected
 * later from the company profile.
 */
export async function completeRecruiterSetup(
  recruiterId: string,
  input: { username: string; contactPersonName: string; contactPhone: string; description: string | null },
): Promise<void> {
  const account = await accountRepository.findById('RECRUITER', recruiterId);
  if (!account) throw notFound("We couldn't find that account.");
  if (account.onboardingCompletedAt) throw conflict('This account is already set up.');

  const completed = await recruiterRepository.completeSetup(recruiterId, input);
  if (!completed) throw conflict('That username is taken. Choose another one.');
  invalidateUser('RECRUITER', recruiterId);
}
