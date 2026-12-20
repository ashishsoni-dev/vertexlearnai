import { apiClient } from './client';

export interface StudentCertificateRecord {
  id: string;
  verification_id: string;
  course_id: string;
  course_title: string;
  issued_at: string;
  download_url: string;
}

export interface StudentCertificatesResponse {
  certificates: StudentCertificateRecord[];
}

export interface StudentBadgeRecord {
  id: string;
  name: string;
  description: string;
  icon_object_key: string | null;
  earned_at: string;
}

export interface StudentBadgesResponse {
  badges: StudentBadgeRecord[];
}

export const studentOutcomesQueryKeys = {
  all: ['student-outcomes'] as const,
  certificates: (userId: string) => [...studentOutcomesQueryKeys.all, userId, 'certificates'] as const,
  badges: (userId: string) => [...studentOutcomesQueryKeys.all, userId, 'badges'] as const,
};

export async function getMyCertificates(): Promise<StudentCertificatesResponse> {
  const { data } = await apiClient.get<StudentCertificatesResponse>('/certificates/me');
  return data;
}

export async function getMyBadges(): Promise<StudentBadgesResponse> {
  const { data } = await apiClient.get<StudentBadgesResponse>('/users/me/badges');
  return data;
}

export interface StudentCertificateDownload {
  blob: Blob;
  fileName: string;
}

export async function downloadMyCertificate(certificateId: string): Promise<StudentCertificateDownload> {
  const { data, headers } = await apiClient.get<Blob>(
    `/certificates/${encodeURIComponent(certificateId)}/download`,
    { responseType: 'blob' },
  );
  const disposition = headers['content-disposition'];
  const match = typeof disposition === 'string'
    ? disposition.match(/filename\s*=\s*"?([^";]+)"?/i)
    : null;
  const candidate = match?.[1]?.trim();
  const fileName = candidate && /^[a-zA-Z0-9._-]+\.pdf$/i.test(candidate)
    ? candidate
    : `vertexlearn-certificate-${certificateId.replace(/[^a-zA-Z0-9-]/g, '') || 'download'}.pdf`;

  return { blob: data, fileName };
}
