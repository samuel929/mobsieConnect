import { z } from "zod";

import { apiHandler, one } from "@/server/api";
import { query } from "@/server/db";
import { AppError } from "@/server/errors";
import {
  sendApplicationApprovedEmail,
  sendApplicationDeclinedEmail,
  sendApplicationInterviewEmail,
  sendApplicationWaitingListEmail,
} from "@/server/admissionsMailer";
import { ensureAcceptanceInvoice, ensureFirstSchoolFeeInvoice } from "@/server/schoolFeeBilling";

const statusSchema = z.object({
  status: z.enum([
    "DRAFT",
    "PENDING_REVIEW",
    "DOCUMENTS_REQUIRED",
    "INTERVIEW_SCHEDULED",
    "APPROVED",
    "REJECTED",
    "WAITLISTED",
    "ENROLLED",
  ]),
  interviewDate: z.string().trim().max(80).nullable().optional(),
  interviewTime: z.string().trim().max(40).nullable().optional(),
  teamName: z.string().trim().max(120).nullable().optional(),
  consents: z.object({
    informationAccurate: z.literal(true),
    privacyAccepted: z.literal(true),
    termsAccepted: z.literal(true),
    enrolmentTermsAccepted: z.literal(true),
    photoConsent: z.boolean(),
  }).optional(),
});

type ApplicationStatusRow = {
  id: string;
  reference: string;
  status: string;
  parentName: string;
  parentEmail: string;
  childName: string;
  branchName: string | null;
  approvalEmailSentAt: string | null;
  waitingListEmailSentAt: string | null;
  interviewEmailSentAt: string | null;
  declinedEmailSentAt: string | null;
  tenantId: string;
  parentAccountId: string | null;
  childDateOfBirth: string;
  currentGrade: string;
  branchId: string | null;
  acceptanceFeeCents: number | null;
  monthlyFeeCents: number | null;
};

export default apiHandler<Record<string, unknown>>(
  { methods: ["PUT"], roles: ["PRINCIPAL"] },
  async (req, res, { user }) => {
    const identifier = one(req.query.id);
    if (!identifier) {
      throw new AppError(
        400,
        "APPLICATION_ID_REQUIRED",
        "Application ID is required.",
      );
    }
    const input = statusSchema.parse(req.body);

    const existing = await query<ApplicationStatusRow>(
      `SELECT
         a.id,
         a.tenant_id AS "tenantId",
         a.parent_account_id AS "parentAccountId",
         a.reference,
         a.status::text,
         a.parent_name AS "parentName",
         a.parent_email::text AS "parentEmail",
         a.child_name AS "childName",
         a.child_date_of_birth::text AS "childDateOfBirth",
         a.current_grade AS "currentGrade",
         p.branch_id AS "branchId",
         p.acceptance_fee_cents AS "acceptanceFeeCents",
         p.monthly_fee_cents AS "monthlyFeeCents",
         b.name AS "branchName",
         a.approval_email_sent_at::text AS "approvalEmailSentAt",
         a.waiting_list_email_sent_at::text AS "waitingListEmailSentAt"
         ,a.interview_email_sent_at::text AS "interviewEmailSentAt"
         ,a.declined_email_sent_at::text AS "declinedEmailSentAt"
       FROM applications a
       LEFT JOIN application_preferences p ON p.application_id = a.id
       LEFT JOIN branches b ON b.id = p.branch_id
       WHERE a.tenant_id = $1
         AND (a.id::text = $2 OR a.reference = $2)
       LIMIT 1`,
      [user!.tenantId, identifier],
    );
    const application = existing.rows[0];
    if (!application) {
      throw new AppError(
        404,
        "APPLICATION_NOT_FOUND",
        "Application not found.",
      );
    }

    let approvedParentAccountId = application.parentAccountId;
    if (input.status === "APPROVED") {
      const readiness = await query<{
        submitted: boolean;
        paymentComplete: boolean;
        missingDocuments: string[];
      }>(
        `SELECT
           a.submitted_at IS NOT NULL AS submitted,
           (a.application_type='REREGISTRATION' OR EXISTS (
             SELECT 1 FROM application_payments p
             WHERE p.application_id=a.id AND p.status='COMPLETE'
           )) AS "paymentComplete",
           ARRAY(
             SELECT required.kind
             FROM unnest(ARRAY['LEARNER_PHOTO','BIRTH_CERTIFICATE','PARENT_ID','CLINIC_CARD','PROOF_OF_ADDRESS','PROOF_OF_INCOME']) required(kind)
             WHERE NOT EXISTS (
               SELECT 1 FROM application_documents d
               WHERE d.application_id=a.id AND d.kind::text=required.kind
                 AND d.review_status='APPROVED'
             )
           ) AS "missingDocuments"
         FROM applications a WHERE a.id=$1`,
        [application.id],
      );
      const state = readiness.rows[0];
      const blockers = [
        !state?.submitted ? "submit the application" : null,
        !state?.paymentComplete ? "confirm the PayFast payment" : null,
        ...(state?.missingDocuments?.length
          ? [`approve required documents: ${state.missingDocuments.map((kind) => kind.toLowerCase().replaceAll("_", " ")).join(", ")}`]
          : []),
      ].filter((blocker): blocker is string => Boolean(blocker));
      if (blockers.length) {
        throw new AppError(
          422,
          "APPLICATION_NOT_READY",
          `Before approving this child, ${blockers.join("; ")}.`,
        );
      }
    }

    await query(
      `UPDATE applications
       SET status = $2::application_status,
           submitted_at = CASE
             WHEN $2 = 'PENDING_REVIEW' THEN COALESCE(submitted_at, now())
             ELSE submitted_at
           END,
           approval_email_sent_at = CASE
             WHEN $2 = 'APPROVED' THEN approval_email_sent_at
             ELSE NULL
           END,
           waiting_list_email_sent_at = CASE
             WHEN $2 = 'WAITLISTED' THEN waiting_list_email_sent_at
             ELSE NULL
           END,
           interview_email_sent_at = CASE
             WHEN $2 = 'INTERVIEW_SCHEDULED' THEN interview_email_sent_at
             ELSE NULL
           END,
           declined_email_sent_at = CASE
             WHEN $2 = 'REJECTED' THEN declined_email_sent_at
             ELSE NULL
           END
       WHERE id = $1`,
      [application.id, input.status],
    );

    if (input.status === "APPROVED") {
      if (!application.branchId) {
        throw new AppError(422, "BRANCH_REQUIRED", "Choose a branch before approving this application.");
      }
      if (!approvedParentAccountId) {
        const matchingParent = await query<{ id: string }>(
          `SELECT id FROM parent_accounts
            WHERE tenant_id=$1 AND lower(trim(email::text))=lower(trim($2::text))
            LIMIT 1`,
          [application.tenantId, application.parentEmail],
        );
        approvedParentAccountId = matchingParent.rows[0]?.id ?? null;
        if (approvedParentAccountId) {
          await query(
            `UPDATE applications SET parent_account_id=$2,updated_at=now() WHERE id=$1`,
            [application.id, approvedParentAccountId],
          );
        }
      }
      await query(
        `INSERT INTO students (
           tenant_id, branch_id, application_id, parent_account_id,
           name, date_of_birth, grade, class_name, parent_name, enrollment_status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$8,'ENROLLED')
         ON CONFLICT (application_id) DO UPDATE SET
           branch_id=EXCLUDED.branch_id,
           parent_account_id=EXCLUDED.parent_account_id,
           name=EXCLUDED.name,
           date_of_birth=EXCLUDED.date_of_birth,
           grade=EXCLUDED.grade,
           class_name=EXCLUDED.class_name,
           parent_name=EXCLUDED.parent_name,
           enrollment_status='ENROLLED',
           updated_at=now()`,
        [
          application.tenantId,
          application.branchId,
          application.id,
          approvedParentAccountId,
          application.childName,
          application.childDateOfBirth,
          application.currentGrade,
          application.parentName,
        ],
      );
      if (approvedParentAccountId) {
        await query(
          `UPDATE parent_accounts
              SET preferred_branch_id=$2,updated_at=now()
            WHERE id=$1 AND tenant_id=$3`,
          [approvedParentAccountId, application.branchId, application.tenantId],
        );
      }
    }

    if (input.consents) {
      await query(
        `INSERT INTO application_consents (
           application_id, information_accurate, privacy_accepted, terms_accepted,
           enrolment_terms_accepted, photo_consent, accepted_at, ip_address, user_agent
         ) VALUES ($1,$2,$3,$4,$5,$6,now(),$7,$8)
         ON CONFLICT (application_id) DO UPDATE SET
           information_accurate=EXCLUDED.information_accurate,
           privacy_accepted=EXCLUDED.privacy_accepted,
           terms_accepted=EXCLUDED.terms_accepted,
           enrolment_terms_accepted=EXCLUDED.enrolment_terms_accepted,
           photo_consent=EXCLUDED.photo_consent,
           accepted_at=now(), ip_address=EXCLUDED.ip_address,
           user_agent=EXCLUDED.user_agent`,
        [application.id, input.consents.informationAccurate, input.consents.privacyAccepted,
          input.consents.termsAccepted, input.consents.enrolmentTermsAccepted,
          input.consents.photoConsent, req.socket.remoteAddress ?? null,
          req.headers["user-agent"] ?? null],
      );
    }

    if (input.status === "APPROVED" && approvedParentAccountId) {
      // Safe to call on retries: the invoice's application + billing-period
      // unique key guarantees one first installment only.
      await ensureFirstSchoolFeeInvoice(application.tenantId, application.id);
    }

    let emailSent = Boolean(application.approvalEmailSentAt);
    if (input.status === "APPROVED" && !application.approvalEmailSentAt) {
      const registration = await query<{ paidCents: number }>(
        `SELECT COALESCE(SUM(amount_cents),0)::int AS "paidCents"
         FROM application_payments WHERE application_id=$1 AND status='COMPLETE'`,
        [application.id],
      );
      const acceptanceInvoice = approvedParentAccountId
        ? await ensureAcceptanceInvoice({
          tenantId: application.tenantId,
          applicationId: application.id,
          parentAccountId: approvedParentAccountId,
          branchId: application.branchId,
          childName: application.childName,
          amountCents: Number(application.acceptanceFeeCents ?? 0),
          createdBy: user!.id,
        })
        : null;
      await sendApplicationApprovedEmail({
        to: application.parentEmail,
        parentName: application.parentName,
        childName: application.childName,
        remainingBalanceCents: application.acceptanceFeeCents,
        registrationFeePaidCents: Number(registration.rows[0]?.paidCents ?? 0),
        monthlySchoolFeeCents: application.monthlyFeeCents,
        acceptanceInvoiceNumber: acceptanceInvoice?.invoiceNumber ?? null,
      });
      await query(
        "UPDATE applications SET approval_email_sent_at = now() WHERE id = $1",
        [application.id],
      );
      emailSent = true;
    }
    if (input.status === "WAITLISTED" && !application.waitingListEmailSentAt) {
      const waitingList = await query<{ position: number; total: number }>(
        `SELECT
           1 + COUNT(*) FILTER (WHERE COALESCE(submitted_at,created_at) < COALESCE($3::timestamptz,now()))::int AS position,
           COUNT(*)::int AS total
         FROM applications
         WHERE tenant_id=$1 AND status='WAITLISTED' AND id<>$2`,
        [user!.tenantId, application.id, null],
      );
      const position = Number(waitingList.rows[0]?.position ?? 1);
      const total = Number(waitingList.rows[0]?.total ?? 0) + 1;
      await sendApplicationWaitingListEmail({
        to: application.parentEmail,
        parentName: application.parentName,
        childName: application.childName,
        position,
        total,
      });
      await query(
        "UPDATE applications SET waiting_list_email_sent_at = now() WHERE id = $1",
        [application.id],
      );
      emailSent = true;
    }
    if (
      input.status === "INTERVIEW_SCHEDULED" &&
      !application.interviewEmailSentAt
    ) {
      await sendApplicationInterviewEmail({
        to: application.parentEmail,
        parentName: application.parentName,
        childName: application.childName,
        interviewDate: input.interviewDate,
        interviewTime: input.interviewTime,
        teamName: input.teamName,
      });
      await query(
        "UPDATE applications SET interview_email_sent_at=now() WHERE id=$1",
        [application.id],
      );
      emailSent = true;
    }
    if (input.status === "REJECTED" && !application.declinedEmailSentAt) {
      await sendApplicationDeclinedEmail({
        to: application.parentEmail,
        parentName: application.parentName,
        childName: application.childName,
      });
      await query(
        "UPDATE applications SET declined_email_sent_at=now() WHERE id=$1",
        [application.id],
      );
      emailSent = true;
    }

    res.status(200).json({
      ok: true,
      data: {
        id: application.id,
        reference: application.reference,
        status: input.status,
        emailSent,
      },
    });
  },
);
