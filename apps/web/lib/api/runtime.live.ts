import { PortError } from "./errors";
import type { AppPorts, AppRuntime } from "./ports";

/**
 * Live runtime placeholder. No Go API contract has been approved in this FE mission, so this
 * adapter fails closed. It must never fall back to demo fixtures.
 */
function unavailable(method: string): never {
  throw new PortError(
    "unavailable",
    `${method} is not available: this build has no approved live API connection.`,
    { retryable: false },
  );
}

const livePorts: AppPorts = {
  session: {
    get: async () => unavailable("session.get"),
    switchTenant: async () => unavailable("session.switchTenant"),
    switchBranch: async () => unavailable("session.switchBranch"),
    switchMode: async () => unavailable("session.switchMode"),
    refresh: async () => unavailable("session.refresh"),
  },
  data: {
    get: async () => unavailable("data.get"),
  },
  actions: {
    startSignIn: async () => unavailable("actions.startSignIn"),
    verifyMfa: async () => unavailable("actions.verifyMfa"),
    requestPasswordReset: async () => unavailable("actions.requestPasswordReset"),
    completePasswordReset: async () => unavailable("actions.completePasswordReset"),
    updatePreferences: async () => unavailable("actions.updatePreferences"),
    revokeSession: async () => unavailable("actions.revokeSession"),
    requestAccountExport: async () => unavailable("actions.requestAccountExport"),
    requestAccountDeletion: async () => unavailable("actions.requestAccountDeletion"),
    acceptInvitation: async () => unavailable("actions.acceptInvitation"),
    declineInvitation: async () => unavailable("actions.declineInvitation"),
    checkSlug: async () => unavailable("actions.checkSlug"),
    provisionTenant: async () => unavailable("actions.provisionTenant"),
    toggleChecklistItem: async () => unavailable("actions.toggleChecklistItem"),
    saveBranch: async () => unavailable("actions.saveBranch"),
    inviteMember: async () => unavailable("actions.inviteMember"),
    importMembers: async () => unavailable("actions.importMembers"),
    saveBranding: async () => unavailable("actions.saveBranding"),
    requestTenantChange: async () => unavailable("actions.requestTenantChange"),
    requestPlatformChange: async () => unavailable("actions.requestPlatformChange"),
    saveCourseDraft: async () => unavailable("actions.saveCourseDraft"),
    publishCourseVersion: async () => unavailable("actions.publishCourseVersion"),
    saveOffering: async () => unavailable("actions.saveOffering"),
    enrollMember: async () => unavailable("actions.enrollMember"),
    saveAssessmentRules: async () => unavailable("actions.saveAssessmentRules"),
    saveAssignment: async () => unavailable("actions.saveAssignment"),
    gradeSubmission: async () => unavailable("actions.gradeSubmission"),
    publishGrades: async () => unavailable("actions.publishGrades"),
    saveAnnouncement: async () => unavailable("actions.saveAnnouncement"),
    requestMediaUpload: async () => unavailable("actions.requestMediaUpload"),
    issueCertificate: async () => unavailable("actions.issueCertificate"),
    enrollInOffering: async () => unavailable("actions.enrollInOffering"),
    submitAttempt: async () => unavailable("actions.submitAttempt"),
    saveLearnerAssignment: async () => unavailable("actions.saveLearnerAssignment"),
    updateNotificationPreference: async () => unavailable("actions.updateNotificationPreference"),
    markNotificationRead: async () => unavailable("actions.markNotificationRead"),
    scheduleExamSession: async () => unavailable("actions.scheduleExamSession"),
    decideExamIncident: async () => unavailable("actions.decideExamIncident"),
    grantExamAccommodation: async () => unavailable("actions.grantExamAccommodation"),
    signOut: async () => unavailable("actions.signOut"),

    sendTutorMessage: async () => unavailable("actions.sendTutorMessage"),
    stopTutorMessage: async () => unavailable("actions.stopTutorMessage"),
    runAuthoringJob: async () => unavailable("actions.runAuthoringJob"),
    insertDraft: async () => unavailable("actions.insertDraft"),
    decideSuggestion: async () => unavailable("actions.decideSuggestion"),
    updateAIProvider: async () => unavailable("actions.updateAIProvider"),
    updateAIRetention: async () => unavailable("actions.updateAIRetention"),
    updateAIConsent: async () => unavailable("actions.updateAIConsent"),
    correctAttendance: async () => unavailable("actions.correctAttendance"),
    submitCheckout: async () => unavailable("actions.submitCheckout"),
    reQuoteCheckout: async () => unavailable("actions.reQuoteCheckout"),
    requestRefund: async () => unavailable("actions.requestRefund"),
    saveListingPrice: async () => unavailable("actions.saveListingPrice"),
    exportCommerceReport: async () => unavailable("actions.exportCommerceReport"),
    correctSchoolAttendance: async () => unavailable("actions.correctSchoolAttendance"),
    publishReportCard: async () => unavailable("actions.publishReportCard"),
    revokeGuardianLink: async () => unavailable("actions.revokeGuardianLink"),
    lockHeGrades: async () => unavailable("actions.lockHeGrades"),
    reportCommunityPost: async () => unavailable("actions.reportCommunityPost"),
    decideModerationItem: async () => unavailable("actions.decideModerationItem"),
    overrideCompliance: async () => unavailable("actions.overrideCompliance"),
    requestReportExport: async () => unavailable("actions.requestReportExport"),
    toggleAutomationRule: async () => unavailable("actions.toggleAutomationRule"),
  },
};

export function createLiveRuntime(): AppRuntime {
  return { ports: livePorts, demo: false };
}
