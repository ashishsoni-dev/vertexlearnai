export type StudentBadgeIconVariant = 'course' | 'streak' | 'quiz' | 'default';

export function getStudentBadgeIconVariant(name: string): StudentBadgeIconVariant {
  const normalized = name.trim().toLowerCase();
  if (normalized === 'first course completed') return 'course';
  if (normalized === '7-day learning streak') return 'streak';
  if (normalized === 'perfect quiz score') return 'quiz';
  return 'default';
}

export function getStudentCertificateFileName(certificateId: string): string {
  const safeId = certificateId.replace(/[^a-zA-Z0-9-]/g, '') || 'download';
  return `vertexlearn-certificate-${safeId}.pdf`;
}
