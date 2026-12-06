import { adminRepository } from '../repositories/admin.repository';
import { hashPassword } from '../lib/password';
import { generatePassword } from '../lib/tokens';
import { env } from '../config/env';
import { logger } from '../lib/logger';

/**
 * The platform administrator is the one account nobody can approve. It is
 * created on the first start with a random password that is printed once, and
 * changed afterwards through the normal email reset flow (a 60-minute link).
 *
 * Nothing is printed on later starts, so the password never sits in the log
 * after the operator has had a chance to save it.
 */
export async function ensurePlacenetAdmin(): Promise<void> {
  const password = env.PLACENET_ADMIN_PASSWORD ?? generatePassword(20);
  let created: boolean;
  try {
    created = await adminRepository.ensureAdmin({
      email: env.PLACENET_ADMIN_EMAIL,
      username: env.PLACENET_ADMIN_USERNAME,
      passwordHash: await hashPassword(password),
      fullName: 'Placenet Administrator',
    });
  } catch (error) {
    logger.error(
      'The Placenet administrator could not be created. Check that no other account already uses PLACENET_ADMIN_EMAIL.',
      { reason: error instanceof Error ? error.message : String(error) },
    );
    return;
  }

  if (!created) return;

  // Plain console output on purpose: this is a one-time handover to the
  // operator and must be readable in `journalctl` without log formatting.
  console.log('');
  console.log('====================================================================');
  console.log(' Placenet administrator created');
  console.log(`   Sign in at: ${env.appBaseUrl}/admin/login`);
  console.log(`   Username:   ${env.PLACENET_ADMIN_USERNAME}`);
  console.log(`   Email:      ${env.PLACENET_ADMIN_EMAIL}`);
  console.log(`   Password:   ${password}`);
  console.log('');
  console.log(' Save this password now. It is not shown again.');
  console.log(' Change it any time from the admin sign-in page (Forgot password).');
  console.log('====================================================================');
  console.log('');
}
