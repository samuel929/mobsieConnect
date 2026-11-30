import { apiHandler, one } from "@/server/api";
import { applicationReference, nextAvailableReference } from "@/server/applicationReference";
import { requireApplicationAccess } from "@/server/applicationAccess";
import { query } from "@/server/db";
import { AppError } from "@/server/errors";
import { schoolPrice } from "@/server/schoolPackages";
import { preferencesSchema } from "@/server/validation";

const comparablePhoneNumber = (value: string | null) => {
  const digits = (value ?? "").replace(/\D/g, "");
  return digits.length >= 9 ? digits.slice(-9) : digits;
};

export default apiHandler<{ saved: true; reference: string }>(
  { methods: ["PUT"], auth: false },
  async (req, res) => {
    const applicationId = one(req.query.id);
    if (!applicationId) throw new AppError(400, "APPLICATION_ID_REQUIRED", "Application ID is required.");
    await requireApplicationAccess(req, applicationId);
    const body = req.body && typeof req.body === "object" ? req.body : {};
    // Accept the camelCase contract used by Expo and the snake_case aliases
    // used by older dashboard forms. This prevents a silent contract mismatch
    // from becoming an unhelpful 422 response.
    const input = preferencesSchema.parse({
      ...body,
      branchId: body.branchId ?? body.branch_id,
      schoolType: body.schoolType ?? body.school_type,
      schoolStage: body.schoolStage ?? body.school_stage,
      preferredStartDate: body.preferredStartDate ?? body.preferred_start_date,
      enrollmentType: body.enrollmentType ?? body.enrollment_type,
      aftercareRequested: body.aftercareRequested ?? body.aftercare_requested ?? false,
      aftercareOption: body.aftercareOption ?? body.aftercare_option ?? "",
      transportRequested: body.transportRequested ?? body.transport_requested ?? false,
      transportRoute: body.transportRoute ?? body.transport_route ?? "",
      previousSchool: body.previousSchool ?? body.previous_school,
      previousSchoolPhone: body.previousSchoolPhone ?? body.previous_school_phone,
      referralSource: body.referralSource ?? body.referral_source,
      attendedPreschool: body.attendedPreschool ?? body.attended_preschool,
      emergencyContactName: body.emergencyContactName ?? body.emergency_contact_name,
      emergencyContactPhone: body.emergencyContactPhone ?? body.emergency_contact_phone,
      feePayerFirstName: body.feePayerFirstName ?? body.fee_payer_first_name,
      feePayerLastName: body.feePayerLastName ?? body.fee_payer_last_name,
      feePayerEmail: body.feePayerEmail ?? body.fee_payer_email,
      feePayerPhone: body.feePayerPhone ?? body.fee_payer_phone,
      feePayerTermsAccepted:
        body.feePayerTermsAccepted ?? body.fee_payer_terms_accepted ?? false,
    });
    const applicationContacts = await query<{
      tenantId: string;
      parentPhone: string;
      additionalGuardianPhone: string | null;
      childName: string;
      childDateOfBirth: string;
    }>(
      `SELECT tenant_id AS "tenantId",parent_phone AS "parentPhone",
              additional_guardian_phone AS "additionalGuardianPhone",
              child_name AS "childName",child_date_of_birth::text AS "childDateOfBirth"
       FROM applications WHERE id=$1 LIMIT 1`,
      [applicationId],
    );
    const emergencyPhone = comparablePhoneNumber(input.emergencyContactPhone);
    const parentPhones = [
      applicationContacts.rows[0]?.parentPhone,
      applicationContacts.rows[0]?.additionalGuardianPhone,
    ]
      .filter((phone): phone is string => Boolean(phone))
      .map(comparablePhoneNumber);
    if (parentPhones.includes(emergencyPhone)) {
      throw new AppError(
        422,
        "EMERGENCY_CONTACT_MUST_BE_ALTERNATIVE",
        "Emergency contact must be someone other than an enrolling parent.",
      );
    }
    // Validate the selected campus before writing preferences. This gives the
    // mobile form a useful 422 instead of a database foreign-key failure.
    const branch = await query<{ name: string }>(
      `SELECT name FROM branches b
       JOIN applications a ON a.tenant_id=b.tenant_id
       WHERE b.id=$1 AND a.id=$2 LIMIT 1`,
      [input.branchId, applicationId],
    );
    if (!branch.rows[0]) throw new AppError(422, "BRANCH_NOT_FOUND", "Selected branch was not found.");
    const fees = schoolPrice(input.schoolType, input.schoolStage, branch.rows[0].name);
    await query(
      `INSERT INTO application_preferences (
        application_id, branch_id, reason, school_type, school_stage, preferred_start_date, enrollment_type,
        previous_school, previous_school_phone, referral_source, attended_preschool, allergies, emergency_contact_name,
        emergency_contact_phone, fee_payer_first_name, fee_payer_last_name, fee_payer_email, fee_payer_phone, fee_payer_terms_accepted,
        aftercare_requested, aftercare_option, transport_requested, transport_route,
        application_fee_cents, acceptance_fee_cents, monthly_fee_cents
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26)
      ON CONFLICT (application_id) DO UPDATE SET
        branch_id = EXCLUDED.branch_id, reason = EXCLUDED.reason,
        school_type = EXCLUDED.school_type, school_stage = EXCLUDED.school_stage,
        preferred_start_date = EXCLUDED.preferred_start_date,
        enrollment_type = EXCLUDED.enrollment_type,
        aftercare_requested = EXCLUDED.aftercare_requested,
        aftercare_option = EXCLUDED.aftercare_option,
        transport_requested = EXCLUDED.transport_requested,
        transport_route = EXCLUDED.transport_route,
        previous_school = EXCLUDED.previous_school,
        previous_school_phone = EXCLUDED.previous_school_phone,
        referral_source = EXCLUDED.referral_source,
        attended_preschool = EXCLUDED.attended_preschool,
        allergies = EXCLUDED.allergies,
        emergency_contact_name = EXCLUDED.emergency_contact_name,
        emergency_contact_phone = EXCLUDED.emergency_contact_phone,
        fee_payer_first_name = EXCLUDED.fee_payer_first_name,
        fee_payer_last_name = EXCLUDED.fee_payer_last_name,
        fee_payer_email = EXCLUDED.fee_payer_email,
        fee_payer_phone = EXCLUDED.fee_payer_phone,
        fee_payer_terms_accepted = EXCLUDED.fee_payer_terms_accepted,
        application_fee_cents = EXCLUDED.application_fee_cents,
        acceptance_fee_cents = EXCLUDED.acceptance_fee_cents,
        monthly_fee_cents = EXCLUDED.monthly_fee_cents,
        updated_at = now()`,
      [
        applicationId,
        input.branchId,
        input.reason ?? null,
        input.schoolType,
        input.schoolStage,
        input.preferredStartDate,
        input.enrollmentType,
        input.attendedPreschool ? input.previousSchool || null : null,
        input.attendedPreschool ? input.previousSchoolPhone || null : null,
        input.referralSource,
        input.attendedPreschool,
        input.allergies ?? null,
        input.emergencyContactName,
        input.emergencyContactPhone,
        input.feePayerFirstName ?? "",
        input.feePayerLastName ?? "",
        input.feePayerEmail ?? "",
        input.feePayerPhone ?? "",
        input.feePayerTermsAccepted,
        input.enrollmentType === "FULL_TIME" && input.aftercareRequested,
        input.aftercareRequested ? input.aftercareOption || null : null,
        input.transportRequested,
        input.transportRequested ? input.transportRoute || null : null,
        fees.applicationFeeCents,
        fees.acceptanceFeeCents,
        fees.monthlyFeeCents,
      ],
    );
    const application = applicationContacts.rows[0];
    if (!application) throw new AppError(404, "APPLICATION_NOT_FOUND", "Application not found.");
    const baseReference = applicationReference(branch.rows[0].name, application.childName, application.childDateOfBirth);
    const matchingReferences = await query<{ reference: string }>(
      `SELECT reference FROM applications
       WHERE tenant_id=$1 AND id<>$2 AND (reference=$3 OR reference LIKE $3||'-%')`,
      [application.tenantId, applicationId, baseReference],
    );
    const reference = nextAvailableReference(baseReference, matchingReferences.rows.map((row) => row.reference));
    const updated = await query<{ reference: string }>(
      `UPDATE applications SET reference=$2, updated_at=now()
       WHERE id=$1 AND status='DRAFT' RETURNING reference`,
      [applicationId, reference],
    );
    res.status(200).json({ ok: true, data: { saved: true, reference: updated.rows[0]?.reference ?? reference } });
  },
);
