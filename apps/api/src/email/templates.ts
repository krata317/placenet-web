/**
 * Email templates.
 *
 * Styles are inline because most mail clients strip <style> blocks. Every
 * template returns both an HTML body and a plain-text fallback.
 */

const COLORS = {
  ink: '#101218',
  body: '#3d4350',
  muted: '#6b7280',
  border: '#e5e3de',
  surface: '#f7f6f3',
  canvas: '#f1efea',
  accent: '#2233c4',
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

interface LayoutOptions {
  heading: string;
  intro: string;
  paragraphs?: string[];
  code?: { label: string; value: string };
  button?: { label: string; url: string };
  note?: string;
  footer?: string;
}

function layout(options: LayoutOptions): string {
  const paragraphs = (options.paragraphs ?? [])
    .filter(Boolean)
    .map((text) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:${COLORS.body};">${text}</p>`)
    .join('');

  const code = options.code
    ? `<div style="margin:22px 0;padding:18px;border:1px solid ${COLORS.border};border-radius:12px;background:${COLORS.surface};text-align:center;">
         <div style="font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:${COLORS.muted};margin-bottom:10px;">${escapeHtml(options.code.label)}</div>
         <div style="font-size:26px;letter-spacing:.16em;font-weight:700;color:${COLORS.ink};font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${escapeHtml(options.code.value)}</div>
       </div>`
    : '';

  const button = options.button
    ? `<div style="margin:26px 0 10px;">
         <a href="${escapeHtml(options.button.url)}" style="display:inline-block;background:${COLORS.accent};color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:13px 24px;border-radius:10px;">${escapeHtml(options.button.label)}</a>
       </div>
       <p style="margin:12px 0 0;font-size:12px;line-height:1.6;color:${COLORS.muted};word-break:break-all;">Or paste this link into your browser:<br />${escapeHtml(options.button.url)}</p>`
    : '';

  const note = options.note
    ? `<div style="margin-top:24px;padding:14px 16px;border-left:3px solid ${COLORS.accent};background:${COLORS.surface};border-radius:8px;font-size:13px;line-height:1.65;color:${COLORS.body};">${options.note}</div>`
    : '';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <meta name="color-scheme" content="light" />
    <title>${escapeHtml(options.heading)}</title>
  </head>
  <body style="margin:0;padding:0;background:${COLORS.canvas};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.canvas};padding:32px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid ${COLORS.border};border-radius:18px;overflow:hidden;">
            <tr>
              <td style="padding:26px 32px 0;">
                <table role="presentation" cellpadding="0" cellspacing="0">
                  <tr>
                    <td style="width:26px;height:26px;background:${COLORS.accent};border-radius:8px;text-align:center;vertical-align:middle;">
                      <span style="display:inline-block;color:#ffffff;font-size:13px;font-weight:700;line-height:26px;">P</span>
                    </td>
                    <td style="padding-left:9px;font-size:14px;font-weight:700;letter-spacing:-.02em;color:${COLORS.ink};">Placenet</td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:22px 32px 8px;">
                <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;letter-spacing:-.02em;color:${COLORS.ink};">${escapeHtml(options.heading)}</h1>
                <p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:${COLORS.body};">${options.intro}</p>
                ${paragraphs}
                ${code}
                ${button}
                ${note}
              </td>
            </tr>
            <tr>
              <td style="padding:24px 32px 28px;">
                <div style="border-top:1px solid ${COLORS.border};padding-top:16px;font-size:12px;line-height:1.65;color:${COLORS.muted};">
                  ${options.footer ?? 'Placenet · A shared workspace for campus hiring.'}
                </div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function otpEmail(params: { purpose: string; otp: string; expiresInMinutes: number }): RenderedEmail {
  const subject = 'Your Placenet verification code';
  const html = layout({
    heading: 'Your verification code',
    intro: `Enter this code to continue with your ${escapeHtml(params.purpose)}.`,
    code: { label: 'Verification code', value: params.otp },
    paragraphs: [`It expires in ${params.expiresInMinutes} minutes and can be used once.`],
    note: 'Placenet will never ask you for this code by phone, chat or email.',
  });
  const text = [
    'Your verification code',
    '',
    `${params.otp}`,
    '',
    `This code expires in ${params.expiresInMinutes} minutes and can be used once.`,
    'If you did not request it, you can ignore this email.',
  ].join('\n');
  return { subject, html, text };
}

export function registrationReceivedEmail(params: { name: string; kind: 'INSTITUTE' | 'RECRUITER' }): RenderedEmail {
  const subject = 'We have your Placenet request';
  const noun = params.kind === 'INSTITUTE' ? 'institute' : 'company';
  const html = layout({
    heading: 'Your request is with us',
    intro: `Thanks for registering <strong>${escapeHtml(params.name)}</strong>.`,
    paragraphs: [
      `The Placenet team reviews every new ${noun} before it goes live. You will get another email the moment there is a decision.`,
      'No account exists yet, so there is nothing to sign in to until then.',
    ],
    note: 'If you did not create this request, you can ignore this email.',
  });
  const text = [
    'Your request is with us',
    '',
    `Thanks for registering ${params.name}.`,
    `The Placenet team reviews every new ${noun} before it goes live. You will get another email the moment there is a decision.`,
  ].join('\n');
  return { subject, html, text };
}

export function registrationDecisionEmail(params: {
  name: string;
  kind: 'INSTITUTE' | 'RECRUITER';
  approved: boolean;
  remarks: string | null;
  loginUrl: string;
}): RenderedEmail {
  const subject = params.approved ? 'Your Placenet account is approved' : 'Your Placenet request was not approved';
  const remarks = params.remarks ? [`A note from the Placenet team: ${escapeHtml(params.remarks)}`] : [];
  const html = layout({
    heading: params.approved ? 'You are on Placenet' : 'Not approved this time',
    intro: params.approved
      ? `<strong>${escapeHtml(params.name)}</strong> has been approved.`
      : `We could not approve <strong>${escapeHtml(params.name)}</strong> this time.`,
    paragraphs: params.approved
      ? [
          'Sign in with the email and password you chose. The first sign-in asks you to pick a username and finish setting up.',
          ...remarks,
        ]
      : [
          'You can register again with more detail, or reply to this email if you think this was a mistake.',
          ...remarks,
        ],
    ...(params.approved ? { button: { label: 'Sign in', url: params.loginUrl } } : {}),
    note: params.approved ? 'Your username can be used to sign in next time.' : undefined,
  });
  const text = [
    params.approved ? 'You are on Placenet' : 'Not approved this time',
    '',
    params.approved
      ? `${params.name} has been approved. Sign in: ${params.loginUrl}`
      : `We could not approve ${params.name} this time. You can register again with more detail.`,
    ...(params.remarks ? [`Note from the Placenet team: ${params.remarks}`] : []),
  ].join('\n');
  return { subject, html, text };
}

/**
 * An institute or recruiter application that nobody answered in time. The
 * address is free again, so the email says so plainly.
 */
export function registrationExpiredEmail(params: {
  name: string;
  kind: 'INSTITUTE' | 'RECRUITER';
  days: number;
  registerUrl: string;
}): RenderedEmail {
  const subject = 'Your Placenet request has closed';
  const html = layout({
    heading: 'Your request expired',
    intro: `The Placenet team did not get to the request for <strong>${escapeHtml(params.name)}</strong> within ${params.days} days, so it has closed.`,
    paragraphs: [
      'This is not a rejection. The email address is free again, and you can send a fresh request whenever you like.',
    ],
    button: { label: 'Register again', url: params.registerUrl },
  });
  const text = [
    'Your request expired',
    '',
    `The Placenet team did not get to the request for ${params.name} within ${params.days} days, so it has closed.`,
    'This is not a rejection. You can send a fresh request whenever you like.',
    '',
    `Register again: ${params.registerUrl}`,
  ].join('\n');
  return { subject, html, text };
}

export function adminNewRequestEmail(params: { kind: 'INSTITUTE' | 'RECRUITER'; name: string; email: string; link: string }): RenderedEmail {
  const subject = `New ${params.kind === 'INSTITUTE' ? 'institute' : 'recruiter'} request: ${params.name}`;
  const html = layout({
    heading: 'A request is waiting',
    intro: `<strong>${escapeHtml(params.name)}</strong> has asked to join Placenet.`,
    paragraphs: [`Contact: ${escapeHtml(params.email)}`],
    button: { label: 'Review it', url: params.link },
  });
  const text = [
    'A request is waiting',
    '',
    `${params.name} (${params.email}) has asked to join Placenet.`,
    params.link,
  ].join('\n');
  return { subject, html, text };
}

export function passwordResetEmail(params: { link: string; expiresInMinutes: number }): RenderedEmail {
  const subject = 'Reset your Placenet password';
  const html = layout({
    heading: 'Reset your password',
    intro: 'Choose a new password using the button below.',
    paragraphs: [`The link is valid for ${params.expiresInMinutes} minutes and works once.`],
    button: { label: 'Choose a new password', url: params.link },
    note: 'If you did not ask for this, no action is needed — your password stays the same.',
  });
  const text = [
    'Reset your password',
    '',
    params.link,
    '',
    `This link is valid for ${params.expiresInMinutes} minutes and works once.`,
    'If you did not ask for this, ignore this email.',
  ].join('\n');
  return { subject, html, text };
}

export function accountDeletedEmail(params: { roleLabel: string; email: string; removedStudents: number }): RenderedEmail {
  const subject = 'Your Placenet account has been deleted';
  const paragraphs = [
    `The ${params.roleLabel} account registered to <strong>${escapeHtml(params.email)}</strong> and its profile data have been permanently deleted.`,
  ];
  if (params.removedStudents > 0) {
    paragraphs.push(
      `The ${params.removedStudents} student account${params.removedStudents === 1 ? '' : 's'} held by this institute ${
        params.removedStudents === 1 ? 'has' : 'have'
      } also been deleted, as described on the settings page.`,
    );
  }
  paragraphs.push(
    'Records other people rely on are kept for their history, but they no longer include your personal details.',
    'This cannot be undone, and the account cannot be restored.',
  );

  const html = layout({
    heading: 'Your account has been deleted',
    intro: 'This confirms that the deletion you requested is complete.',
    paragraphs,
    note: 'If you did not request this, contact your placement team immediately.',
  });

  const text = [
    'Your account has been deleted',
    '',
    `The ${params.roleLabel} account registered to ${params.email} and its profile data have been permanently deleted.`,
    ...(params.removedStudents > 0
      ? [
          `The ${params.removedStudents} student account${params.removedStudents === 1 ? '' : 's'} held by this institute ${
            params.removedStudents === 1 ? 'has' : 'have'
          } also been deleted.`,
        ]
      : []),
    'Records other people rely on are kept without your personal details.',
    'This cannot be undone, and the account cannot be restored.',
    '',
    'If you did not request this, contact your placement team immediately.',
  ].join('\n');

  return { subject, html, text };
}

export function hiringRequestInstituteEmail(params: {
  instituteName: string;
  recruiterName: string;
  requestTitle: string;
  link: string;
}): RenderedEmail {
  const subject = `New request from ${params.recruiterName}`;
  const html = layout({
    heading: 'New hiring request',
    intro: `<strong>${escapeHtml(params.recruiterName)}</strong> sent “${escapeHtml(params.requestTitle)}” to ${escapeHtml(params.instituteName)}.`,
    paragraphs: ['The academic criteria are ready for you to check before approving.'],
    button: { label: 'Review the request', url: params.link },
    note: 'Shortlisting opens once you approve the request.',
  });
  const text = [
    'New hiring request',
    '',
    `${params.recruiterName} sent "${params.requestTitle}" to ${params.instituteName}.`,
    '',
    `Review: ${params.link}`,
  ].join('\n');
  return { subject, html, text };
}

export function hiringRequestRecruiterEmail(params: {
  recruiterName: string;
  instituteName: string;
  requestTitle: string;
  link: string;
}): RenderedEmail {
  const subject = `Sent to ${params.instituteName}`;
  const html = layout({
    heading: 'Your request is on its way',
    intro: `“${escapeHtml(params.requestTitle)}” was sent to <strong>${escapeHtml(params.instituteName)}</strong>.`,
    paragraphs: ["We'll let you know as soon as they review it."],
    button: { label: 'Track the request', url: params.link },
  });
  const text = [
    'Your request is on its way',
    '',
    `"${params.requestTitle}" was sent to ${params.instituteName}.`,
    '',
    `Track it: ${params.link}`,
  ].join('\n');
  return { subject, html, text };
}

export function requestStatusRecruiterEmail(params: {
  instituteName: string;
  requestTitle: string;
  statusLabel: string;
  note: string | null;
  link: string;
}): RenderedEmail {
  const subject = `${params.instituteName}: “${params.requestTitle}” ${params.statusLabel.toLowerCase()}`;
  const html = layout({
    heading: `Your request was ${params.statusLabel.toLowerCase()}`,
    intro: `<strong>${escapeHtml(params.instituteName)}</strong> reviewed “${escapeHtml(params.requestTitle)}”.`,
    paragraphs: params.note ? [`Their note: ${escapeHtml(params.note)}`] : [],
    button: { label: 'Open the request', url: params.link },
  });
  const text = [
    `${params.instituteName}: "${params.requestTitle}" ${params.statusLabel.toLowerCase()}`,
    params.note ? `Note: ${params.note}` : '',
    '',
    params.link,
  ]
    .filter(Boolean)
    .join('\n');
  return { subject, html, text };
}

export function shortlistStudentEmail(params: {
  studentName: string;
  recruiterName: string;
  roleTitle: string;
  instituteName: string;
  message: string;
  registrationUrl: string;
  link: string;
}): RenderedEmail {
  const subject = `You've been shortlisted for ${params.roleTitle}`;
  const html = layout({
    heading: "You're on the shortlist",
    intro: `Hi ${escapeHtml(params.studentName)}, <strong>${escapeHtml(params.recruiterName)}</strong> has shortlisted you for ${escapeHtml(params.roleTitle)} through ${escapeHtml(params.instituteName)}.`,
    paragraphs: [`<span style="white-space:pre-line;">${escapeHtml(params.message)}</span>`],
    button: { label: 'View the details', url: params.link },
    note: "This is a nomination, not an offer. Apply through the recruiter's own link, which you'll find in your Placenet notification.",
  });
  const text = [
    `You've been shortlisted for ${params.roleTitle}`,
    '',
    params.message,
    '',
    `View the details: ${params.link}`,
    `Apply: ${params.registrationUrl}`,
  ].join('\n');
  return { subject, html, text };
}

export function onboardingReceivedEmail(params: { studentName: string; instituteName: string }): RenderedEmail {
  const subject = `Your request to join ${params.instituteName}`;
  const html = layout({
    heading: 'Your request is with the placement team',
    intro: `Thanks, ${escapeHtml(params.studentName)}. Your request to join <strong>${escapeHtml(params.instituteName)}</strong> has been sent.`,
    paragraphs: ["They'll review it and let you know as soon as there's a decision."],
    note: 'If nobody reviews it within 14 days, the request closes on its own and you can apply again.',
  });
  const text = [
    'Your request is with the placement team',
    '',
    `Your request to join ${params.instituteName} has been sent.`,
    "They'll review it and let you know as soon as there's a decision.",
    'If nobody reviews it within 14 days, the request closes on its own and you can apply again.',
  ].join('\n');
  return { subject, html, text };
}

export function onboardingApprovedEmail(params: {
  studentName: string;
  instituteName: string;
  loginUrl: string;
}): RenderedEmail {
  const subject = `You're in — ${params.instituteName}`;
  const html = layout({
    heading: 'Your account is ready',
    intro: `Welcome, ${escapeHtml(params.studentName)}. The placement team at <strong>${escapeHtml(params.instituteName)}</strong> approved your request.`,
    paragraphs: ['Sign in with your email address and the password you chose when you applied.'],
    button: { label: 'Sign in to Placenet', url: params.loginUrl },
    note: 'Your next step is to complete your profile so the placement team can put you forward for the right roles.',
  });
  const text = [
    'Your account is ready',
    '',
    `The placement team at ${params.instituteName} approved your request.`,
    'Sign in with your email address and the password you chose when you applied.',
    '',
    params.loginUrl,
  ].join('\n');
  return { subject, html, text };
}

export function onboardingRejectedEmail(params: { studentName: string; instituteName: string }): RenderedEmail {
  const subject = 'An update on your request';
  const html = layout({
    heading: "Your request wasn't approved",
    intro: `The placement team at <strong>${escapeHtml(params.instituteName)}</strong> reviewed your request and could not approve it this time.`,
    paragraphs: ['If you think this is a mistake, contact the placement team directly.'],
  });
  const text = [
    "Your request wasn't approved",
    '',
    `The placement team at ${params.instituteName} reviewed your request and could not approve it this time.`,
    'If you think this is a mistake, contact the placement team directly.',
  ].join('\n');
  return { subject, html, text };
}

export function onboardingExpiredEmail(params: { studentName: string; instituteName: string }): RenderedEmail {
  const subject = 'Your request has closed';
  const html = layout({
    heading: 'Your request expired',
    intro: `The placement team at <strong>${escapeHtml(params.instituteName)}</strong> didn't get to your request within 14 days, so it has closed.`,
    paragraphs: [`Nothing is wrong with your application, ${escapeHtml(params.studentName)} — you can apply again whenever you're ready.`],
  });
  const text = [
    'Your request expired',
    '',
    `The placement team at ${params.instituteName} didn't get to your request within 14 days, so it has closed.`,
    'You can apply again whenever you are ready.',
  ].join('\n');
  return { subject, html, text };
}

/** Sent when a placement cell bars a student from shortlists. */
export function studentBlacklistedEmail(params: {
  studentName: string;
  instituteName: string;
  until: string;
  reason: string | null;
}): RenderedEmail {
  const subject = 'Your placement cell has paused your shortlisting';
  const reason = params.reason
    ? [`A note from your placement cell: ${escapeHtml(params.reason)}`]
    : [];
  const html = layout({
    heading: 'Shortlisting paused',
    intro: `<strong>${escapeHtml(params.instituteName)}</strong> has paused shortlisting for you until <strong>${escapeHtml(params.until)}</strong>.`,
    paragraphs: [
      'Until then you will not be put forward for any hiring request, whatever your academic record.',
      ...reason,
      'Contact your placement cell if you think this is a mistake.',
    ],
    note: 'You can still sign in and keep your profile up to date.',
  });
  const text = [
    'Shortlisting paused',
    '',
    `${params.instituteName} has paused shortlisting for you until ${params.until}.`,
    'Until then you will not be put forward for any hiring request.',
    ...(params.reason ? [`Note from your placement cell: ${params.reason}`] : []),
    'Contact your placement cell if you think this is a mistake.',
  ].join('\n');
  return { subject, html, text };
}

export function deletionScheduledEmail(params: { roleLabel: string; deletionDate: string }): RenderedEmail {
  const subject = 'Your account is scheduled for deletion';
  const html = layout({
    heading: 'Deletion scheduled',
    intro: `Your ${escapeHtml(params.roleLabel)} account is scheduled for deletion on <strong>${escapeHtml(params.deletionDate)}</strong>.`,
    paragraphs: ['Nothing has been removed yet, and your data stays exactly as it is until that date.'],
    note: `Changed your mind? Sign in before ${escapeHtml(params.deletionDate)} and choose “Keep my account”.`,
  });
  const text = [
    'Deletion scheduled',
    '',
    `Your ${params.roleLabel} account is scheduled for deletion on ${params.deletionDate}.`,
    'Nothing has been removed yet, and your data stays exactly as it is until that date.',
    '',
    `Changed your mind? Sign in before ${params.deletionDate} and choose "Keep my account".`,
  ].join('\n');
  return { subject, html, text };
}

export function studentRemovalScheduledEmail(params: {
  studentName: string;
  instituteName: string;
  deletionDate: string;
}): RenderedEmail {
  const subject = 'Your student account is scheduled for removal';
  const html = layout({
    heading: 'Your account is scheduled for removal',
    intro: `The placement team at <strong>${escapeHtml(params.instituteName)}</strong> has scheduled your account for removal on <strong>${escapeHtml(params.deletionDate)}</strong>.`,
    paragraphs: [`Nothing has been removed yet, ${escapeHtml(params.studentName)}.`],
    note: `If this is unexpected, contact your placement team before ${escapeHtml(params.deletionDate)}. They can restore your account.`,
  });
  const text = [
    'Your account is scheduled for removal',
    '',
    `The placement team at ${params.instituteName} has scheduled your account for removal on ${params.deletionDate}.`,
    'Nothing has been removed yet.',
    '',
    `If this is unexpected, contact your placement team before ${params.deletionDate}. They can restore your account.`,
  ].join('\n');
  return { subject, html, text };
}

export function studentRemovalConfirmedEmail(params: { studentName: string; instituteName: string }): RenderedEmail {
  const subject = `${params.studentName}'s account has been removed`;
  const html = layout({
    heading: 'Student account removed',
    intro: `The scheduled removal of <strong>${escapeHtml(params.studentName)}</strong> from ${escapeHtml(params.instituteName)} is complete.`,
    paragraphs: ['Their profile and personal data have been deleted. Historical records keep the role they were part of, without their details.'],
  });
  const text = [
    'Student account removed',
    '',
    `The scheduled removal of ${params.studentName} from ${params.instituteName} is complete.`,
    'Their profile and personal data have been deleted. Historical records keep the role they were part of, without their details.',
  ].join('\n');
  return { subject, html, text };
}
