interface SampleCertificatePdfOptions {
  learnerName: string;
  courseTitle: string;
  generatedAt?: Date;
}

const PAGE_WIDTH = 842;
const PAGE_HEIGHT = 595;

function toSafePdfText(value: string) {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapePdfText(value: string) {
  return toSafePdfText(value).replace(/([\\()])/g, '\\$1');
}

function drawCenteredText(
  value: string,
  y: number,
  font: 'F1' | 'F2' | 'F3',
  fontSize: number,
  color: string,
) {
  const safeText = escapePdfText(value);
  const widthFactor = font === 'F3' ? 0.52 : 0.55;
  const estimatedWidth = toSafePdfText(value).length * fontSize * widthFactor;
  const x = Math.max(48, (PAGE_WIDTH - estimatedWidth) / 2);
  return `${color} rg\nBT /${font} ${fontSize} Tf 1 0 0 1 ${x.toFixed(2)} ${y} Tm (${safeText}) Tj ET`;
}

export function buildSampleCertificatePdf(courseTitle: string, learnerName: string, generatedAt: Date) {
  const safeCourseTitle = toSafePdfText(courseTitle) || 'Sample learning course';
  const safeLearnerName = toSafePdfText(learnerName) || 'Current demo learner';
  const dateLabel = generatedAt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const demoReference = `VLAI-DEMO-${generatedAt.getTime().toString(36).toUpperCase()}`;
  const courseFontSize = safeCourseTitle.length > 42 ? 17 : safeCourseTitle.length > 30 ? 20 : 23;
  const learnerFontSize = safeLearnerName.length > 28 ? 22 : 28;

  const commands = [
    'q',
    '0.035 0.047 0.105 rg',
    '0 0 842 595 re f',
    '0.965 0.955 0.91 rg',
    '22 22 798 551 re f',
    '0.73 0.59 0.31 RG 2.2 w',
    '35 35 772 525 re S',
    '0.73 0.59 0.31 RG 0.8 w',
    '47 47 748 501 re S',
    'q',
    '0.91 0.89 0.84 rg',
    'BT /F2 51 Tf 0.866 0.5 -0.5 0.866 286 255 Tm (DEMO COPY) Tj ET',
    'Q',
    drawCenteredText('VERTEXLEARN AI', 511, 'F2', 13, '0.18 0.17 0.30'),
    drawCenteredText('SAMPLE CERTIFICATE', 478, 'F2', 10, '0.61 0.45 0.20'),
    drawCenteredText('Certificate of Completion', 435, 'F3', 32, '0.16 0.16 0.27'),
    drawCenteredText('This sample is presented to', 390, 'F1', 13, '0.34 0.34 0.39'),
    drawCenteredText(safeLearnerName, 350, 'F3', learnerFontSize, '0.23 0.19 0.36'),
    '0.73 0.59 0.31 RG 1.1 w 215 332 m 627 332 l S',
    drawCenteredText('for completing the sample learning course', 305, 'F1', 12, '0.34 0.34 0.39'),
    drawCenteredText(safeCourseTitle, 269, 'F3', courseFontSize, '0.20 0.25 0.39'),
    '0.78 0.64 0.34 rg',
    '421 204 m 440 204 455 219 455 238 c 455 257 440 272 421 272 c 402 272 387 257 387 238 c 387 219 402 204 421 204 c f',
    '0.965 0.955 0.91 rg',
    '421 212 m 436 212 447 223 447 238 c 447 253 436 264 421 264 c 406 264 395 253 395 238 c 395 223 406 212 421 212 c f',
    drawCenteredText('DEMO', 234, 'F2', 12, '0.54 0.39 0.17'),
    drawCenteredText(`Demo generated on ${dateLabel}`, 164, 'F1', 11, '0.34 0.34 0.39'),
    drawCenteredText(`DEMO REF: ${demoReference}`, 137, 'F2', 9, '0.45 0.42 0.39'),
    drawCenteredText('This PDF demonstrates the Phase 1 certificate download experience.', 83, 'F1', 9, '0.39 0.38 0.39'),
    drawCenteredText('NOT AN OFFICIAL CREDENTIAL - COURSE COMPLETION HAS NOT BEEN VERIFIED.', 62, 'F2', 8, '0.61 0.28 0.22'),
    'Q',
  ].join('\n');

  const streamContents = `${commands}\n`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> >> /Contents 7 0 R >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>',
    `<< /Length ${new TextEncoder().encode(streamContents).length} >>\nstream\n${streamContents}endstream`,
  ];

  let pdf = '%PDF-1.4\n%VERTEXLEARNAI\n';
  const offsets = [0];
  const encoder = new TextEncoder();

  objects.forEach((object, index) => {
    offsets.push(encoder.encode(pdf).length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });

  const xrefOffset = encoder.encode(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  offsets.slice(1).forEach((offset) => {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return pdf;
}

export function downloadSampleCertificatePdf({ learnerName, courseTitle, generatedAt = new Date() }: SampleCertificatePdfOptions) {
  const pdf = buildSampleCertificatePdf(courseTitle, learnerName, generatedAt);
  const fileBlob = new Blob([pdf], { type: 'application/pdf' });
  const objectUrl = URL.createObjectURL(fileBlob);
  const courseSlug = toSafePdfText(courseTitle)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'sample-course';
  const downloadLink = document.createElement('a');

  downloadLink.href = objectUrl;
  downloadLink.download = `vertexlearn-ai-sample-certificate-${courseSlug}.pdf`;
  document.body.appendChild(downloadLink);
  downloadLink.click();
  downloadLink.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
