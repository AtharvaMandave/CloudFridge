import type { AssessmentSnapshot } from '../types/api';

export function buildAssessmentExportPayload(assessment: AssessmentSnapshot) {
  return {
    exportedAt: new Date().toISOString(),
    platform: 'SunsetOps',
    tagline: 'Know before you decommission.',
    advisoryOnly: true,
    requiresHumanReview: true,
    automaticShutdownAllowed: false,
    assessment,
  };
}

export function downloadAssessmentJsonReport(assessment: AssessmentSnapshot): void {
  const payload = buildAssessmentExportPayload(assessment);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `sunsetops-assessment-${assessment.service.serviceId}-${assessment.assessmentId.slice(0, 8)}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
