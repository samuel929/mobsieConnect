import { stageLabel } from '../stage-label';

/* Mobsie Connect — Admissions: Applications, Interviews, Waiting List */
window.Pages=window.Pages||{};
(function(){
  const esc=UI.esc, F=DB.fmtN;
  const schoolGradeOf=branchName=>{const value=String(branchName||'').trim();return !value||value==='—'?'—':/soshanguve/i.test(value)?'Grade A':'Grade B';};
  const applicationDocumentFields=[
    ['LEARNER_PHOTO','Recent clear learner photo',true],
    ['BIRTH_CERTIFICATE','Child’s birth certificate',true],
    ['PARENT_ID','ID copies (both parents)',true],
    ['CLINIC_CARD','Child’s full clinic card',true],
    ['PROOF_OF_ADDRESS','Proof of residence',true],
    ['PROOF_OF_INCOME','Proof of income / employment confirmation',true],
    ['FEE_PAYER_ID','Fee payer ID copy',true],
    ['MEDICAL_AID','Medical aid copy',false],
  ];
  const stageOptions=[['STAGE_1','Stage 1 · Baby class'],['STAGE_2','Stage 2 · Toddler class'],['STAGE_3','Stage 3'],['STAGE_4','Stage 4 · Grade 0'],['GRADE_R','Grade R']];
  const stageLabels=Object.fromEntries(stageOptions);
  const branchFees2027={
    mamelodi:{application:95000,monthly:{STAGE_1:150000,STAGE_2:130000,STAGE_3:130000,STAGE_4:110000,GRADE_R:110000},annual:{STAGE_1:1450000,STAGE_2:1285000,STAGE_3:1285000,STAGE_4:1050000,GRADE_R:1050000},sibling:{STAGE_1:135000,STAGE_2:120000,STAGE_3:120000,STAGE_4:100000,GRADE_R:100000}},
    soshanguve:{application:95000,monthly:{STAGE_1:220000,STAGE_2:220000,STAGE_3:210000,STAGE_4:210000,GRADE_R:205000},annual:{STAGE_1:2180000,STAGE_2:2180000,STAGE_3:2105000,STAGE_4:2105000,GRADE_R:2100000},sibling:{STAGE_1:205000,STAGE_2:205000,STAGE_3:195000,STAGE_4:195000,GRADE_R:190000}},
    hebron:{application:95000,monthly:{STAGE_1:120000,STAGE_2:110000,STAGE_3:110000,STAGE_4:100000,GRADE_R:100000},annual:{STAGE_1:1150000,STAGE_2:1050000,STAGE_3:1050000,STAGE_4:950000,GRADE_R:950000},sibling:{STAGE_1:105000,STAGE_2:95000,STAGE_3:95000,STAGE_4:85000,GRADE_R:85000}}
  };
  const fallbackFees={PRIVATE_PRESCHOOL:{application:50000,acceptance:130000,monthly:{STAGE_1:185000,STAGE_2:185000,STAGE_3:175000,STAGE_4:170000,GRADE_R:170000}},CHILD_DAY_CARE:{application:95000,acceptance:0,monthly:{STAGE_1:100000,STAGE_2:95000,STAGE_3:95000,STAGE_4:90000,GRADE_R:90000}},NPO_PRESCHOOL:{application:55000,acceptance:0,monthly:{STAGE_1:85000,STAGE_2:80000,STAGE_3:80000,STAGE_4:75000,GRADE_R:75000}}};
  const aftercareFees={AD_HOC:{label:'Ad-hoc aftercare',description:'R 50,00 / 30 min or R 80,00 / hour · paid directly to teachers',monthly:0},FULL_TIME:{label:'Full-time aftercare',description:'17:00–18:00',monthly:70000},PRIMARY_SCHOOL:{label:'Primary School aftercare',description:'Includes lunch and homework assistance',monthly:80000}};
  const transportFees=[['Ext 1',80000,145000],['Ext 2',90000,160000],['Ext 10',90000,160000],['Block VV',55000,95000],['Block L, K, M',70000,125000],['Block XX',70000,125000],['Mabopane',90000,165000],['Itsoseng',95000,175000],['Hebron',100000,180000],['Block H',95000,175000],['Extension',80000,145000],['Block UU, WW',65000,120000]];
  const cents=value=>new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR'}).format((Number(value)||0)/100);
  const normalizedBranch=value=>String(value||'').toLowerCase().replace(/[^a-z]/g,'');
  const schoolTypeForBranch=name=>normalizedBranch(name).includes('soshanguve')?'PRIVATE_PRESCHOOL':'CHILD_DAY_CARE';
  const feeFor=(branchName,schoolType,stage)=>{const branch=normalizedBranch(branchName);const key=Object.keys(branchFees2027).find(name=>branch.includes(name));const official=key?branchFees2027[key]:null;const fallback=fallbackFees[schoolType]||fallbackFees.CHILD_DAY_CARE;return{year:official?2027:2026,application:official?.application??fallback.application,acceptance:official?0:fallback.acceptance,monthly:official?.monthly[stage]??fallback.monthly[stage]??0,annual:official?.annual[stage]??null,sibling:official?.sibling[stage]??null};};
  const comparablePhone=value=>{const digits=String(value||'').replace(/\D/g,'');return digits.length>=9?digits.slice(-9):digits;};
  const stageForDateOfBirth=value=>{const birth=new Date(`${value}T00:00:00Z`);if(Number.isNaN(birth.getTime()))return'';const today=new Date();let months=(today.getUTCFullYear()-birth.getUTCFullYear())*12+today.getUTCMonth()-birth.getUTCMonth();if(today.getUTCDate()<birth.getUTCDate())months--;return months<6||months>=84?'':months<24?'STAGE_1':months<36?'STAGE_2':months<48?'STAGE_3':months<60?'STAGE_4':'GRADE_R';};
  const readApplicationFile=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error(`Could not read ${file.name}.`));reader.readAsDataURL(file);});

  /* ---------- Applications ---------- */
  // Move an application through the pipeline, keeping donut + badges consistent
  function setAppStatus(a,st){
    const old=DB.APP_STATUS.indexOf(a.status), nw=DB.APP_STATUS.indexOf(st);
    if(old>=0&&DB.appCounts[old]>0) DB.appCounts[old]--;
    if(nw>=0) DB.appCounts[nw]++;
    if(a.status==='Pending Review'&&st!=='Pending Review'&&DB.counters.pendingReview>0) DB.counters.pendingReview--;
    a.status=st;
  }

  function scheduleInterviewModal(a,existing){
    UI.modal({
      title:existing?'Reschedule Interview':'Schedule Interview',
      body:`
        ${a?`<p class="small muted" style="margin-bottom:14px">For <b>${esc(a.child)}</b> · ${esc(a.grade)} · ${esc(a.school)}</p>`
           :existing?'':`<div class="field"><label>Application</label><select data-f="app">${DB.applications.filter(x=>x.status==='Pending Review'||x.status==='Documents Required').map(x=>`<option value="${x.id}">${esc(x.child)} — ${esc(x.school)}</option>`).join('')}</select></div>`}
        <div class="form-row">
          <div class="field"><label>Date</label><input type="text" data-f="date" value="${existing?esc(existing.date):'May 25, 2026'}"></div>
          <div class="field"><label>Time</label><input type="text" data-f="time" value="${existing?esc(existing.time):'09:00'}"></div>
        </div>
        <div class="form-row">
          <div class="field"><label>Mode</label><select data-f="mode"><option ${existing&&existing.mode==='In-person'?'selected':''}>In-person</option><option ${existing&&existing.mode==='Virtual'?'selected':''}>Virtual</option></select></div>
          <div class="field"><label>Interviewer</label><input type="text" data-f="interviewer" value="${existing?esc(existing.interviewer):'Mpho Baloyi'}"></div>
        </div>`,
      foot:`<button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-primary" data-s>${existing?'Save New Time':'Schedule & Notify Parent'}</button>`,
      mount(r,close){
        r.querySelector('[data-x]').addEventListener('click',close);
        r.querySelector('[data-s]').addEventListener('click',async(event)=>{
          const saveButton=event.currentTarget;
          const v=UI.formVals(r);
          if(existing){
            Object.assign(existing,{date:v.date,time:v.time,mode:v.mode,interviewer:v.interviewer,status:'Scheduled'});
            UI.toast('Interview rescheduled — parent notified');
          }else{
            const app=a||DB.applications.find(x=>x.id===v.app);
            if(!app){UI.toast('Pick an application first','alert');return;}
            const identifier=app.dbId||app.databaseId||app.applicationId||app.id;
            saveButton.disabled=true;
            try{
              await MobsieApi.mutate('/api/applications/'+encodeURIComponent(identifier)+'/status',{
                method:'PUT',
                body:JSON.stringify({
                  status:'INTERVIEW_SCHEDULED',
                  interviewDate:v.date,
                  interviewTime:v.time,
                  teamName:v.interviewer?`${v.interviewer} and the admissions team`:'Mobsie Kids admissions team'
                })
              });
            }catch(error){
              saveButton.disabled=false;
              UI.toast(error.message||'Could not schedule the interview','alert');
              return;
            }
            DB.interviews.unshift({id:'INT-'+(200+DB.interviews.length+1),child:app.child,parent:app.parent,
              school:app.school,branch:app.branch,grade:app.grade,date:v.date,time:v.time,
              interviewer:v.interviewer||'Mpho Baloyi',mode:v.mode,status:'Scheduled'});
            setAppStatus(app,'Interview Scheduled');
            DB.log('Scheduled interview',app.child+' — '+v.date,'ok');
            UI.toast('Interview scheduled — email sent to '+app.parent);
          }
          close();App.refresh();
        });
      }
    });
  }

  async function openApplication(a, deregistration = null, context = {}) {
  let detail = null;
  const isDeregisteredRecord = Boolean(deregistration);
  const learnerContext = context?.learner || null;

  /**
   * The real database UUID must be available.
   */
  const applicationIdentifier =
    a.dbId ||
    a.databaseId ||
    a.applicationId ||
    a.id;

  if (applicationIdentifier && window.MobsieApi) {
    try {
      const response = await MobsieApi.request(
        "/api/applications/" +
          encodeURIComponent(applicationIdentifier)
      );

      detail =
        response?.data ||
        null;

      console.log(
        "APPLICATION DETAIL:",
        detail
      );

      console.log(
        "DOCUMENTS:",
        detail?.documents
      );
    } catch (error) {
      console.error(
        "Could not load application:",
        error
      );

      UI.toast(
        "Could not load the complete application record: " +
          (error?.message || "Unknown error"),
        "alert"
      );
    }
  }

  const preferences =
    detail?.preferences || null;

  const payment = detail?.payment || null;
  const enrollment = detail?.enrollment || null;
  const submissionConsents = detail?.submissionConsents || null;
  const shown = value => value === null || value === undefined || value === ''
    ? '—'
    : esc(String(value).replace(/_/g, ' '));
  const yesNo = value => value === null || value === undefined ? '—' : value ? 'Yes' : 'No';
  const dateTime = value => {
    if (!value) return '—';
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? shown(value) : esc(parsed.toLocaleString('en-ZA'));
  };
  const money = cents => cents === null || cents === undefined
    ? '—'
    : esc(new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR'}).format(Number(cents)/100));
  const detailSection = (title, rows, subtitle='') => `
    <div class="divider"></div>
    <h4 style="margin:0 0 4px">${esc(title)}</h4>
    ${subtitle ? `<div class="small muted" style="margin-bottom:10px">${esc(subtitle)}</div>` : '<div style="height:6px"></div>'}
    ${UI.dl(rows)}
  `;

  /**
   * Documents returned from PostgreSQL / API.
   */
  const uploadedDocuments =
    Array.isArray(detail?.documents)
      ? detail.documents
      : Array.isArray(a.documents)
        ? a.documents
        : [];

  const documentCount =
    uploadedDocuments.length ||
    Number(a.docs) ||
    0;

  const requiredConsentForms = [
    {id:'excursion-consent',title:'Excursion Consent'},
    {id:'photography-consent',title:'Photography & Media Consent'},
    {id:'medical-consent',title:'Medical Information & Treatment Consent'},
    {id:'transport-consent',title:'Transport Consent'},
    {id:'general-consent',title:'General Consent & School Policies'},
  ];
  const signedConsentForms = Array.isArray(detail?.consentForms) ? detail.consentForms : [];
  const signedConsentByTemplate = new Map(
    signedConsentForms.map(form=>[String(form.templateId||''),form])
  );
  const consentSignedCount = requiredConsentForms.filter(form=>signedConsentByTemplate.has(form.id)).length;
  const allConsentFormsSigned = consentSignedCount === requiredConsentForms.length;

  const preferenceDetails = detailSection('School preferences', [
    ['Preferred branch', shown(preferences?.branchName || a.branch)],
    ['School grade', shown(schoolGradeOf(preferences?.branchName || a.branch))],
    ['Reason for branch', shown(preferences?.reason)],
    ['Type of school', shown(preferences?.schoolType)],
    ['Stage', shown(preferences?.schoolStage)],
    ['Preferred start date', shown(preferences?.preferredStartDate)],
    ['Enrolment type', shown(preferences?.enrollmentType)],
    ['Aftercare requested', yesNo(preferences?.aftercareRequested)],
    ['Aftercare option', preferences?.aftercareRequested ? shown(preferences?.aftercareOption) : 'Not requested'],
    ['Transport requested', yesNo(preferences?.transportRequested)],
    ['Transport location', preferences?.transportRequested ? shown(preferences?.transportRoute) : 'Not requested'],
    ['Attended preschool', yesNo(preferences?.attendedPreschool)],
    ['Previous school', shown(preferences?.previousSchool)],
    ['Previous school phone', shown(preferences?.previousSchoolPhone)],
    ['Referral source', shown(preferences?.referralSource)],
  ]);

  const medicalDetails = detailSection('Medical & emergency information', [
    ['Allergies / medical information', shown(preferences?.allergies)],
    ['Disability disclosed', yesNo(detail?.childHasDisability ?? a.childHasDisability)],
    ['Disability details', shown(detail?.disabilityDetails || a.disabilityDetails)],
    ['Emergency contact name', shown(preferences?.emergencyContactName)],
    ['Emergency contact phone', shown(preferences?.emergencyContactPhone)],
  ]);

  const paymentDetails = detailSection('Fee payer & payment', [
    ['Fee payer first name', shown(preferences?.feePayerFirstName)],
    ['Fee payer surname', shown(preferences?.feePayerLastName)],
    ['Fee payer email', shown(preferences?.feePayerEmail)],
    ['Fee payer mobile', shown(preferences?.feePayerPhone)],
    ['Fee payer terms accepted', yesNo(preferences?.feePayerTermsAccepted)],
    ['Registration fee', detail?.registrationFeeWaived ? 'Waived for re-registration' : 'Required'],
    ['Payment status', shown(payment?.status)],
    ['Provider', shown(payment?.provider)],
    ['Amount requested', money(payment?.amountCents)],
    ['Gross amount paid', money(payment?.amountGrossCents)],
    ['Transaction fee', money(payment?.amountFeeCents)],
    ['Net amount', money(payment?.amountNetCents)],
    ['Payment method', shown(payment?.paymentMethod)],
    ['Merchant payment reference', shown(payment?.merchantPaymentId)],
    ['PayFast payment ID', shown(payment?.payfastPaymentId)],
    ['Payer name', shown([payment?.payerFirstName,payment?.payerLastName].filter(Boolean).join(' '))],
    ['Payer email', shown(payment?.payerEmail)],
    ['Paid at', dateTime(payment?.paidAt)],
    ['Payment created', dateTime(payment?.createdAt)],
  ], payment ? 'Latest PayFast transaction for this application' : 'No payment transaction has been recorded yet');

  const submissionConsentDetails = detailSection('Onboarding declarations & consent', [
    ['Information confirmed accurate', yesNo(submissionConsents?.informationAccurate)],
    ['Privacy policy accepted', yesNo(submissionConsents?.privacyAccepted)],
    ['Terms accepted', yesNo(submissionConsents?.termsAccepted)],
    ['Enrolment terms accepted', yesNo(submissionConsents?.enrolmentTermsAccepted)],
    ['Social media consent', yesNo(submissionConsents?.photoConsent)],
    ['Accepted at', dateTime(submissionConsents?.acceptedAt)],
  ]);

  const collectionDetails = detailSection('Collection & mobile enrolment', [
    ['Mobile enrolment completed', yesNo(Boolean(enrollment))],
    ['Pickup password configured', yesNo(enrollment?.pickupPasswordConfigured)],
    ['Primary authorised collector', shown(enrollment?.primaryCollector)],
    ['Secondary authorised collector', shown(enrollment?.secondaryCollector)],
    ['Confirmed at', dateTime(enrollment?.confirmedAt)],
  ], 'For security, the pickup password itself is never displayed');

  /**
   * Uploaded documents UI.
   */
  const documentsPanel =
    uploadedDocuments.length > 0
      ? `
        <div class="divider"></div>

        <div
          style="
            display:flex;
            align-items:center;
            justify-content:space-between;
            gap:10px;
            margin-bottom:12px;
          "
        >
          <div>
            <h4 style="margin:0">
              Uploaded documents
            </h4>

            <div class="small muted">
              ${uploadedDocuments.length}
              file${
                uploadedDocuments.length === 1
                  ? ""
                  : "s"
              } uploaded
            </div>
          </div>

          ${UI.badge(
            String(
              uploadedDocuments.length
            ),
            "blue"
          )}
        </div>

        <div
          style="
            display:flex;
            flex-direction:column;
            gap:10px;
          "
        >
          ${uploadedDocuments
            .map((document, index) => {
              const fileUrl =
                document.fileUrl ||
                document.url ||
                document.secureUrl ||
                document.secure_url ||
                "";

              const originalName =
                document.originalName ||
                document.fileName ||
                document.filename ||
                `Document ${index + 1}`;

              const documentKind =
                String(
                  document.kind ||
                    document.type ||
                    "Document"
                ).replace(/_/g, " ");

              const mimeType =
                document.mimeType ||
                document.mime_type ||
                "";

              const isImage =
                mimeType.startsWith(
                  "image/"
                ) ||
                /\.(jpg|jpeg|png|gif|webp)$/i.test(
                  fileUrl
                );

              const isPdf =
                mimeType ===
                  "application/pdf" ||
                /\.pdf($|\?)/i.test(
                  fileUrl
                );

              const fileSize =
                document.fileSize ||
                document.bytes ||
                document.size ||
                null;

              const reviewStatus = String(document.reviewStatus || "PENDING").toUpperCase();
              const uploadedAt = document.uploadedAt || document.uploaded_at || null;

              const formattedSize =
                fileSize
                  ? formatDocumentSize(
                      Number(fileSize)
                    )
                  : "";

              const documentEndpoint = document.id
                ? `/api/applications/${encodeURIComponent(applicationIdentifier)}/documents/${encodeURIComponent(document.id)}`
                : "";

              const cleanOriginalName = String(originalName || `document-${index + 1}`)
                .split(/[\\/]/)
                .pop()
                .replace(/[^A-Za-z0-9._ -]/g, "-") || `document-${index + 1}`;

              const downloadableName = isPdf
                ? `${cleanOriginalName.replace(/\.[^.]+$/, "") || `document-${index + 1}`}.pdf`
                : cleanOriginalName;

              return `
                <div
                  class="application-document-row"
                >
                  ${
                    isImage && fileUrl
                      ? `
                        <div
                          style="
                            width:48px;
                            height:48px;
                            border-radius:10px;
                            overflow:hidden;
                            flex:none;
                            background:var(--ink-50);
                          "
                        >
                          <img
                            src="${esc(
                              fileUrl
                            )}"
                            alt="${esc(
                              originalName
                            )}"
                            style="
                              width:100%;
                              height:100%;
                              object-fit:cover;
                            "
                            onerror="this.style.display='none'"
                          >
                        </div>
                      `
                      : `
                        <span
                          class="f-ic ${
                            isPdf
                              ? "t-red"
                              : "t-blue"
                          }"
                        >
                          ${MCIcon("file")}
                        </span>
                      `
                  }

                  <div
                    class="application-document-copy"
                  >
                    <div class="f-main">
                      ${esc(
                        documentKind
                      )}
                    </div>

                    <div
                      class="f-sub"
                      style="
                        overflow:hidden;
                        text-overflow:ellipsis;
                        white-space:nowrap;
                      "
                    >
                      ${esc(
                        originalName
                      )}

                      ${
                        formattedSize
                          ? ` · ${esc(
                              formattedSize
                            )}`
                          : ""
                      }
                      ${uploadedAt ? ` · Uploaded ${dateTime(uploadedAt)}` : ""}
                    </div>
                  </div>

                  <div class="application-document-status">
                    ${UI.badge(
                      reviewStatus === "APPROVED" ? "Approved" : reviewStatus === "REJECTED" ? "Rejected" : "Pending review",
                      reviewStatus === "APPROVED" ? "green" : reviewStatus === "REJECTED" ? "red" : "amber"
                    )}
                    ${
                      reviewStatus === "REJECTED" && document.rejectionReason
                        ? `<div class="small" style="color:var(--red-600,#dc2626);margin-top:8px;max-width:280px;line-height:1.4"><strong>Replacement requested:</strong> ${esc(document.rejectionReason)}</div>`
                        : ""
                    }
                  </div>

                  <div class="application-document-actions">
                    ${
                      fileUrl && documentEndpoint
                        ? `
                        <a
                          class="btn btn-ghost btn-sm"
                          href="${esc(documentEndpoint)}?disposition=inline"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          ${MCIcon(
                            "eye"
                          )}
                          View
                        </a>
                        <a
                          class="btn btn-ghost btn-sm"
                          href="${esc(documentEndpoint)}?disposition=attachment"
                          download="${esc(downloadableName)}"
                        >
                          ${MCIcon("download")}
                          Download
                        </a>
                      `
                        : `
                        <span
                          class="small muted"
                        >
                          File unavailable
                        </span>
                      `
                    }
                    ${isDeregisteredRecord ? '' : `
                      <button class="btn btn-ghost btn-sm" data-doc-review="APPROVED" data-doc-id="${esc(document.id || "")}">${MCIcon("check")} Approve</button>
                      <button class="btn btn-ghost btn-sm" data-doc-review="REJECTED" data-doc-id="${esc(document.id || "")}">${MCIcon("x")} Reject &amp; request replacement</button>
                    `}
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      `
      : `
        <div class="divider"></div>

        <div
          style="
            padding:20px;
            border:1px dashed var(--ink-200);
            border-radius:12px;
            text-align:center;
          "
        >
          <div
            style="
              display:flex;
              justify-content:center;
              margin-bottom:8px;
            "
          >
            <span class="f-ic t-blue">
              ${MCIcon("file")}
            </span>
          </div>

          <div
            style="
              font-weight:700;
              color:var(--ink-800);
              margin-bottom:4px;
            "
          >
            No uploaded documents
          </div>

          <p
            class="small muted"
            style="margin:0"
          >
            Documents uploaded by the parent
            will appear here.
          </p>
        </div>
      `;

  const consentPanel = `
    <div class="divider"></div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px">
      <div>
        <h4 style="margin:0">Forms & consent</h4>
        <div class="small muted">Parent signature status for this application</div>
      </div>
      ${UI.badge(
        allConsentFormsSigned ? 'All forms signed' : consentSignedCount + ' of ' + requiredConsentForms.length + ' signed',
        allConsentFormsSigned ? 'green' : 'amber'
      )}
    </div>
    <div style="display:flex;flex-direction:column;gap:8px">
      ${requiredConsentForms.map(requiredForm=>{
        const completion=signedConsentByTemplate.get(requiredForm.id);
        const signedDate=completion?.signedAt
          ? new Date(completion.signedAt).toLocaleString('en-ZA')
          : '';
        return `<div class="feed-item" style="border:1px solid var(--ink-100);border-radius:12px;padding:11px;align-items:center">
          <span class="f-ic ${completion?'t-green':'t-amber'}">${MCIcon(completion?'check':'waiting')}</span>
          <div class="f-txt" style="min-width:0;flex:1">
            <div class="f-main">${esc(requiredForm.title)}</div>
            <div class="f-sub">${completion
              ? 'Signed by '+esc(completion.guardianName||detail?.parentName||a.parent||'Parent')+(signedDate?' · '+esc(signedDate):'')
              : 'Awaiting parent signature'}</div>
          </div>
          ${UI.badge(completion?'Signed':'Not signed',completion?'green':'amber')}
        </div>`;
      }).join('')}
    </div>
  `;

  UI.drawer({
    cls: "application-details-drawer",
    title: context?.title || (
      (isDeregisteredRecord ? "Deregistered learner — " : "Application ") +
      (detail?.reference || a.id || "")
    ),

    headIcon: `
      <span
        class="s-ic t-orange"
        style="
          width:38px;
          height:38px;
          border-radius:12px;
          display:grid;
          place-items:center;
        "
      >
        ${MCIcon(
          "applications"
        )}
      </span>
    `,

    body: `
      <div class="application-detail-hero"
        style="
          display:flex;
          align-items:center;
          gap:14px;
          margin-bottom:18px;
        "
      >
        ${UI.avatar(
          detail?.childName || a.child,
          "xl"
        )}

        <div class="application-detail-identity">
          <div
            style="
              font-size:17px;
              font-weight:800;
              color:var(--ink-900);
            "
          >
            ${esc(
              detail?.childName || a.child
            )}
          </div>

          <div class="muted small">
            ${isDeregisteredRecord ? 'Historical enrolment record' : 'Applying for'}
            ${esc(stageLabel(detail?.currentGrade || a.grade))}
            · ${esc(a.school || DB.SCHOOL_NAME || '')}
          </div>
        </div>

        <span class="application-detail-status" style="margin-left:auto">
          ${UI.status(
            isDeregisteredRecord ? 'Deregistered' : a.status
          )}
        </span>
      </div>

      ${learnerContext ? `
        <div class="learner-profile__stats" style="margin-bottom:18px">
          <div class="mini-stat"><span class="ms-ic t-green">${MCIcon('attendance')}</span><div><div class="ms-val">${Number(learnerContext.attendance)||0}%</div><div class="ms-lbl">Attendance</div></div></div>
          <div class="mini-stat"><span class="ms-ic t-purple">${MCIcon('school')}</span><div><div class="ms-val">${shown(learnerContext.grade)}</div><div class="ms-lbl">Stage / grade</div></div></div>
          <div class="mini-stat"><span class="ms-ic ${learnerContext.fees==='Paid'?'t-green':'t-red'}">${MCIcon('payments')}</span><div><div class="ms-val">${shown(learnerContext.fees)}</div><div class="ms-lbl">Fees status</div></div></div>
        </div>
      ` : ''}

      ${detailSection('Application record', [
        ['Application reference', shown(detail?.reference || a.id)],
        ['Database ID', shown(detail?.id || a.databaseId || a.applicationId)],
        ['Status', shown(isDeregisteredRecord ? 'DEREGISTERED' : (detail?.status || a.status))],
        ['Application type', shown(detail?.applicationType || a.applicationType || 'NEW')],
        ['Created', dateTime(detail?.createdAt)],
        ['Submitted', dateTime(detail?.submittedAt || a.date)],
        ['Last updated', dateTime(detail?.updatedAt)],
        ['Documents uploaded', `${documentCount}`],
      ])}

      ${isDeregisteredRecord ? detailSection('Deregistration record', [
        ['Deregistration status', shown(deregistration.status || 'DEREGISTERED')],
        ['Last attendance date', shown(deregistration.lastDay)],
        ['Effective removal date', shown(deregistration.removalDate)],
        ['Reason', shown(deregistration.reason)],
        ['Comments', shown(deregistration.comments)],
        ['Request submitted', dateTime(deregistration.submittedAt)],
        ['Learner enrolment status', shown(deregistration.enrollmentStatus || 'DEREGISTERED')],
      ], 'This information is retained as a historical record and is not counted as an active enrolment') : ''}

      ${detailSection('Parent / guardian information', [
        ['Full name', shown(detail?.parentName || a.parent)],
        ['Relationship to child', shown(detail?.relationship)],
        ['Email address', shown(detail?.parentEmail || a.email)],
        ['Mobile number', shown(detail?.parentPhone || a.phone)],
      ])}

      ${detail?.additionalGuardianName ? detailSection('Additional guardian information', [
        ['Full name', shown(detail.additionalGuardianName)],
        ['Relationship to child', shown(detail.additionalGuardianRelationship)],
        ['Email address', shown(detail.additionalGuardianEmail)],
        ['Mobile number', shown(detail.additionalGuardianPhone)],
      ]) : ''}

      ${detailSection('Child information', [
        ['Full name', shown(detail?.childName || a.child)],
        ['ID / passport number', shown(detail?.childIdNumber)],
        ['Date of birth', shown(detail?.childDateOfBirth || deregistration?.dateOfBirth)],
        ['Gender', shown(detail?.childGender || deregistration?.gender)],
        ['Current grade', shown(stageLabel(detail?.currentGrade || a.grade))],
      ])}

      <div style="margin-top:10px">
        ${UI.meterRow(
          "Documents",
          Math.min(
            100,
            Math.round(
              (documentCount / 10) *
                100
            )
          ),
          "orange"
        )}
      </div>

      ${preferenceDetails}

      ${medicalDetails}

      ${paymentDetails}

      ${submissionConsentDetails}

      ${collectionDetails}

      ${documentsPanel}

      ${consentPanel}

      <div class="divider"></div>

      <h4 style="margin-bottom:10px">
        Application timeline
      </h4>

      <div class="feed">

        <div class="feed-item">
          <span class="f-ic t-green">
            ${MCIcon("check")}
          </span>

          <div class="f-txt">
            <div class="f-main">
              Application submitted via
              parent app
            </div>

            <div class="f-sub">
              ${esc(
                a.date ||
                  ""
              )}
            </div>
          </div>
        </div>

        <div class="feed-item">
          <span class="f-ic t-blue">
            ${MCIcon("file")}
          </span>

          <div class="f-txt">
            <div class="f-main">
              ${documentCount}
              document${
                documentCount === 1
                  ? ""
                  : "s"
              }
              uploaded
            </div>

            <div class="f-sub">
              Application documents
            </div>
          </div>
        </div>

        <div class="feed-item">
          <span class="f-ic t-amber">
            ${MCIcon("waiting")}
          </span>

          <div class="f-txt">
            <div class="f-main">
              Awaiting admissions review
            </div>

            <div class="f-sub">
              Assigned to Mpho Baloyi
            </div>
          </div>
        </div>

      </div>
    `,

    foot: learnerContext ? `
      ${applicationIdentifier ? `<a class="btn btn-ghost" href="/api/applications/${encodeURIComponent(applicationIdentifier)}/pdf" download>
        ${MCIcon("download")} Download PDF
      </a>` : ''}
      <button class="btn btn-ghost" id="learnerProfileEdit">${MCIcon('edit')} Edit learner</button>
      <button class="btn btn-danger" id="learnerProfileDeregister">${MCIcon('applications')} Deregister</button>
    ` : isDeregisteredRecord ? `
      ${applicationIdentifier ? `<a class="btn btn-ghost" href="/api/applications/${encodeURIComponent(applicationIdentifier)}/pdf" download>
        ${MCIcon("download")} Download historical PDF
      </a>` : ''}
      <span class="small muted" style="margin-left:auto">Deregistered learner record</span>
    ` : `
      <a
        class="btn btn-ghost"
        href="/api/applications/${encodeURIComponent(applicationIdentifier)}/pdf"
        download
      >
        ${MCIcon("download")}
        Download PDF
      </a>
      <button class="btn btn-danger" id="apDelete">
        ${MCIcon("x")}
        Delete application
      </button>
      ${['APPROVED','ENROLLED'].includes(String(detail?.status||a.status||'').toUpperCase().replaceAll(' ','_')) ? `
      <button class="btn btn-danger" id="apDeregister">
        ${MCIcon("x")}
        Deregister
      </button>` : `
      <button
        class="btn btn-danger"
        id="apWaitlist"
      >
        ${MCIcon("x")}
        Add to Waiting List
      </button>

      <button
        class="btn btn-green"
        id="apApprove"
      >
        ${MCIcon("check")}
        Approve
      </button>`}
    `,

    mount(root, close) {
      root.querySelector('#learnerProfileEdit')?.addEventListener('click',()=>{
        close();
        context.onEdit?.();
      });
      root.querySelector('#learnerProfileDeregister')?.addEventListener('click',()=>{
        close();
        context.onDeregister?.();
      });
      root.querySelector('#apDelete')?.addEventListener('click',()=>UI.modal({
        title:'Delete application',
        body:`<p>This permanently deletes application <b>${esc(detail?.reference||a.id||'')}</b> and its onboarding documents, payment attempts and form data.</p>
          <p class="small muted">Any learner already created from an approved application will be kept. This action cannot be undone.</p>`,
        foot:`<button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-danger" data-s>Delete permanently</button>`,
        mount(modal,closeModal){
          modal.querySelector('[data-x]').addEventListener('click',closeModal);
          modal.querySelector('[data-s]').addEventListener('click',async event=>{
            const button=event.currentTarget;
            button.disabled=true;
            button.textContent='Deleting…';
            try{
              await MobsieApi.mutate('/api/applications/'+encodeURIComponent(applicationIdentifier),{method:'DELETE'});
              closeModal();
              close();
              await MobsieApi.load();
              UI.toast('Application deleted');
              App.refresh();
            }catch(error){
              button.disabled=false;
              button.textContent='Delete permanently';
              UI.toast((error.message||'Could not delete the application')+(error.requestId?` · Reference ${error.requestId}`:''),'alert');
            }
          });
        }
      }));
      root.querySelector('#apDeregister')?.addEventListener('click',()=>UI.modal({
        title:'Deregister '+(detail?.childName||a.child),
        body:`<div class="field"><label>Last day of attendance</label><input type="date" data-f="lastDayOfAttendance" required></div>
          <div class="field"><label>Reason</label><select data-f="reason"><option value="MOVING_SCHOOLS">Moving schools</option><option value="RELOCATING">Relocating</option><option value="FINANCIAL_REASONS">Financial reasons</option><option value="PERSONAL_REASONS">Personal reasons</option><option value="OTHER">Other</option></select></div>
          <div class="field"><label>Comments</label><textarea data-f="comments" placeholder="Optional notes"></textarea></div>
          <p class="small muted">The learner will be scheduled for removal at year end.</p>`,
        foot:`<button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-danger" data-s>Confirm Deregistration</button>`,
        mount(modal,closeModal){
          modal.querySelector('[data-x]').addEventListener('click',closeModal);
          modal.querySelector('[data-s]').addEventListener('click',async event=>{
            const values=UI.formVals(modal),button=event.currentTarget;
            if(!values.lastDayOfAttendance){UI.toast('Choose the last day of attendance','alert');return;}
            button.disabled=true;
            try{
              await MobsieApi.mutate('/api/deregistrations',{method:'POST',body:JSON.stringify({applicationId:detail?.id||applicationIdentifier,lastDayOfAttendance:values.lastDayOfAttendance,reason:values.reason,comments:values.comments||''})});
              closeModal();close();await MobsieApi.load();UI.toast('Deregistration scheduled for year end');App.refresh();
            }catch(error){button.disabled=false;UI.toast(error.message||'Could not deregister the learner','alert');}
          });
        }
      }));
      const reviewDocument = async (button, reason) => {
          const documentId = button.dataset.docId;
          if (!documentId) return;
          button.disabled = true;
          try {
            await MobsieApi.mutate(
              "/api/applications/" + encodeURIComponent(applicationIdentifier) + "/documents/" + encodeURIComponent(documentId),
              { method: "PUT", body: JSON.stringify({ reviewStatus: button.dataset.docReview, reason }) }
            );
            UI.toast(button.dataset.docReview === "REJECTED" ? "Parent notified to upload the correct document" : "Document approved");
            close();
            await openApplication(a);
          } catch (error) {
            button.disabled = false;
            UI.toast(error.message || "Could not review the document", "alert");
          }
      };
      root.querySelectorAll("[data-doc-review]").forEach((reviewButton) =>
        reviewButton.addEventListener("click", async (event) => {
          const button = event.currentTarget;
          if (button.dataset.docReview !== "REJECTED") {
            await reviewDocument(button);
            return;
          }
          UI.modal({
            title: "Request a replacement document",
            body: `<p class="muted">Tell the parent exactly what is wrong and what they need to upload.</p>
              <label class="field"><span>Reason for rejection</span><textarea data-rejection-reason rows="4" maxlength="500" placeholder="For example: The ID copy is blurred. Please upload a clear, full-colour copy showing all four corners."></textarea></label>`,
            foot: `<button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-danger" data-s>Reject &amp; notify parent</button>`,
            mount(modal, closeModal) {
              modal.querySelector("[data-x]").addEventListener("click", closeModal);
              modal.querySelector("[data-s]").addEventListener("click", async (submitEvent) => {
                const reason = modal.querySelector("[data-rejection-reason]").value.trim();
                if (reason.length < 5) {
                  UI.toast("Add a clear reason for the parent", "alert");
                  return;
                }
                submitEvent.currentTarget.disabled = true;
                closeModal();
                await reviewDocument(button, reason);
              });
            },
          });
        })
      );
      root
        .querySelector(
          "#apApprove"
        )
        ?.addEventListener(
          "click",
          async (event) => {
            const button = event.currentTarget;
            const identifier = a.dbId || a.databaseId || a.applicationId || a.id;
            button.disabled = true;
            try {
              await MobsieApi.mutate(
                "/api/applications/" + encodeURIComponent(identifier) + "/status",
                {
                  method: "PUT",
                  body: JSON.stringify({ status: "APPROVED" }),
                }
              );
              setAppStatus(a, "Approved");
              DB.log("Approved application", a.id + " — " + a.child, "ok");
              close();
              UI.toast("Application approved and email sent to " + a.parent);
              await MobsieApi.load();
              App.refresh();
            } catch (error) {
              button.disabled = false;
              UI.toast(error.message || "Could not approve the application", "alert");
            }
          }
        );

      root
        .querySelector(
          "#apWaitlist"
        )
        ?.addEventListener(
          "click",
          async (event) => {
            const button = event.currentTarget;
            const identifier = a.dbId || a.databaseId || a.applicationId || a.id;
            button.disabled = true;
            try {
              await MobsieApi.mutate(
                "/api/applications/" + encodeURIComponent(identifier) + "/status",
                {
                  method: "PUT",
                  body: JSON.stringify({ status: "WAITLISTED" }),
                }
              );
              setAppStatus(a, "Waitlisted");
              if (!DB.waitingList.some((item) => item.applicationId === identifier)) {
                DB.waitingList.push({
                  id:'WL-'+String(104+DB.waitingList.length),applicationId:identifier,
                  child:a.child,parent:a.parent,school:a.school,schoolId:a.schoolId,
                  branch:a.branch,grade:a.grade,position:DB.waitingList.length+1,
                  since:new Date().toLocaleDateString('en-ZA'),priority:'Standard',offered:false
                });
              }
              DB.save();
              DB.log("Added application to waiting list", a.id + " — " + a.child, "warn");
              close();
              UI.toast("Application added to the waiting list");
              App.refresh();
            } catch (error) {
              button.disabled = false;
              UI.toast(error.message || "Could not add the application to the waiting list", "alert");
            }
          }
        );

    },
  });
}

  window.MobsieOpenApplicationDetails = openApplication;

  function openDeregistrationRecord(record) {
    const application = (DB.applications || []).find(item =>
      String(item.dbId || item.databaseId || item.applicationId || '') === String(record.applicationId || '')
    );
    const historicalApplication = application || {
      dbId: record.applicationId || '',
      applicationId: record.applicationId || '',
      id: record.applicationReference || record.id,
      child: record.learner,
      parent: record.parent,
      email: record.email,
      phone: record.phone,
      school: record.school || DB.SCHOOL_NAME,
      branch: record.branch,
      grade: record.grade || record.className,
      status: 'Deregistered',
      applicationType: record.applicationType,
      date: record.applicationSubmittedAt || record.submittedAt,
    };
    return openApplication(historicalApplication, record);
  }

function formatDocumentSize(bytes) {
  if (
    !bytes ||
    Number.isNaN(bytes)
  ) {
    return "";
  }

  if (bytes < 1024) {
    return bytes + " B";
  }

  if (
    bytes <
    1024 * 1024
  ) {
    return (
      (
        bytes /
        1024
      ).toFixed(1) +
      " KB"
    );
  }

  return (
    (
      bytes /
      (1024 * 1024)
    ).toFixed(1) +
    " MB"
  );
}

  const aState={tab:'All',socialConsent:'all'};
  function renderApplications(){
    const stats=DB.applicationStats||{};
    const hasLiveStats=stats.source==='database'&&Boolean(stats.generatedAt)&&Boolean(stats.totals);
    const totals=stats.totals||{};
    const total=Number(totals.applications||0);
    const stages=[
      {label:'Applications',value:total},
      {label:'Docs complete',value:Number(totals.documentsComplete||0)},
      {label:'Approved',value:Number(totals.approved||0)},
      {label:'Enrolled',value:Number(totals.enrolled||0)},
    ];
    const campuses=Array.isArray(stats.campuses)?stats.campuses:[];
    const maxCampus=Math.max(1,...campuses.map(campus=>Number(campus.applications||0)));
    const decision=stats.decisions||{};
    const isDeregistrations=aState.tab==='Deregistrations';
    const baseRows=isDeregistrations
      ? App.scoped(DB.deregistrations||[])
      : App.scoped(DB.applications).filter(r=>aState.tab==='All'||(aState.tab==='Waiting List'?r.status==='Waitlisted':r.status===aState.tab));
    const rows=isDeregistrations?baseRows:baseRows.filter(row=>
      aState.socialConsent==='all' ||
      (aState.socialConsent==='no' && row.photoConsent===false) ||
      (aState.socialConsent==='yes' && row.photoConsent===true) ||
      (aState.socialConsent==='unknown' && row.photoConsent===null)
    );
    const tbl=isDeregistrations?UI.table({
      pageSize:9,rows,tableCls:'applications-responsive-table',
      onRow:openDeregistrationRecord,
      columns:[
        {key:'learner',label:'Learner',render:r=>UI.personCell(r.learner,r.branch)},
        {key:'parent',label:'Parent / guardian',render:r=>`<div>${esc(r.parent)}</div><div class="cell-sub">${esc(r.email||'')}</div>`},
        {key:'lastDay',label:'Last attendance',render:r=>esc(r.lastDay||'—')},
        {key:'removalDate',label:'Removal date',render:r=>esc(r.removalDate||'—')},
        {key:'reason',label:'Reason'},
        {key:'status',label:'Status',render:r=>UI.status(r.status)},
        {label:'',sortable:false,render:()=>`<button class="icon-btn">${MCIcon('chevRight')}</button>`},
      ],
    }):UI.table({
      pageSize:9, rows, onRow:openApplication, tableCls:'applications-responsive-table',
      columns:[
        {key:'id',label:'ID',render:r=>`<span class="cell-main" style="font-variant-numeric:tabular-nums">${r.id}</span>`},
        {key:'child',label:'Child',render:r=>UI.personCell(r.child,r.grade)},
        {key:'parent',label:'Parent',render:r=>`<div>${esc(r.parent)}</div><div class="cell-sub">${esc(r.phone)}</div>`},
        {key:'school',label:'School',render:r=>`<div>${esc(r.school)}</div><div class="cell-sub">${esc(r.branch)} · ${esc(r.schoolGrade||schoolGradeOf(r.branch))}</div>`},
        {key:'date',label:'Submitted'},
        {key:'docs',label:'Docs',num:true,render:r=>`${r.docs}/10`},
        {key:'consentSignedCount',label:'Consent',render:r=>UI.badge(
          Number(r.consentSignedCount||0)>=5?'Signed':`${Number(r.consentSignedCount||0)}/5 signed`,
          Number(r.consentSignedCount||0)>=5?'green':'amber'
        )},
        {key:'photoConsent',label:'Social media',render:r=>r.photoConsent===false?UI.badge('No consent','red'):r.photoConsent===true?UI.badge('Consent granted','green'):UI.badge('Not recorded','ink')},
        {key:'status',label:'Status',render:r=>UI.status(r.status)},
        {label:'Actions',sortable:false,render:r=>{
          const identifier=r.dbId||r.databaseId||r.applicationId||r.id;
          return `<span style="display:inline-flex;align-items:center;gap:6px;white-space:nowrap">
            <button class="btn btn-ghost btn-sm" data-app-view="${esc(identifier)}">${MCIcon('eye')} View</button>
            <a class="btn btn-ghost btn-sm" data-app-pdf href="/api/applications/${encodeURIComponent(identifier)}/pdf" download>${MCIcon('download')} PDF</a>
          </span>`;
        }},
      ],
    });
    Pages.applications._tid=UI.lastTableId();
    const tabs=['All','Pending Review','Documents Required','Approved','Waiting List'];
    const counts={All:DB.applications.length};
    tabs.slice(1).forEach(t=>counts[t]=DB.applications.filter(a=>a.status===(t==='Waiting List'?'Waitlisted':t)).length);
    return `
      ${UI.pageHead('Applications','Every admission application across your campuses, from first click to enrolment.',
        `<button class="btn btn-ghost" id="refreshApplicationStats">${MCIcon('refresh')} Refresh live figures</button>
         <button class="btn btn-ghost">${MCIcon('download')} Export</button>
         <button class="btn btn-primary" id="newApp">${MCIcon('plus')} New Application</button>`)}
      ${hasLiveStats?`<div class="small muted" style="display:flex;align-items:center;gap:7px;margin:-10px 0 14px">${UI.badge('Live database','green')} Updated ${esc(new Date(stats.generatedAt).toLocaleString('en-ZA'))}</div>`:`<div class="notice error" style="margin-bottom:16px"><b>Live admissions figures are unavailable.</b> Refresh to reconnect to the database. No placeholder figures are being shown.</div>`}
      ${hasLiveStats?`<div class="grid" style="grid-template-columns:1.3fr 1fr 1fr;margin-bottom:20px" id="admTop">
        ${UI.card('Admissions funnel',Charts.funnel({stages}),{sub:'This month · conversion from application to enrolment'})}
        ${UI.card('This month',`
          <div class="grid cards-2" style="gap:10px">
            <div class="mini-stat"><span class="ms-ic t-orange">${MCIcon('applications')}</span><div><div class="ms-val">${total}</div><div class="ms-lbl">New applications</div></div></div>
            <div class="mini-stat"><span class="ms-ic t-amber">${MCIcon('waiting')}</span><div><div class="ms-val">${Number(totals.pendingReview||0)}</div><div class="ms-lbl">Pending review</div></div></div>
            <div class="mini-stat"><span class="ms-ic t-green">${MCIcon('check')}</span><div><div class="ms-val">${Number(totals.approved||0)}</div><div class="ms-lbl">Approved</div></div></div>
          </div>
          <div class="divider"></div>
          <div class="small muted">${decision.averageDecisionDays==null?'No completed decisions this month':`Average time to decision <b style="color:var(--ink-900)">${Number(decision.averageDecisionDays).toFixed(1)} days</b>${decision.fastestCampus?` · fastest campus <b style="color:var(--ink-900)">${esc(decision.fastestCampus)} (${Number(decision.fastestCampusDays||0).toFixed(1)} d)</b>`:''}`}</div>`)}
        ${UI.card('Intake by campus',`<div class="rank-list">${campuses.map((b,i)=>`
          <div class="rank-item"><span class="rk">${i+1}</span>
          <span class="r-txt"><div class="r-nm">${esc(b.branchName)}</div><div class="r-sub">${esc(b.city)}</div></span>
          <span class="meter orange" style="flex:1"><i style="width:${Math.round(Number(b.applications||0)/maxCampus*100)}%"></i></span>
          <span class="r-val">${Number(b.applications||0)}</span></div>`).join('')}</div>`,{sub:'Applications this month'})}
      </div>`:''}
      <div class="card">
        <div class="card-body" style="padding-bottom:0">
          <div class="tabs" style="margin-bottom:0">${tabs.map(t=>`<button class="${aState.tab===t?'on':''}" data-tab="${t}">${t}<span class="cnt">${counts[t]}</span></button>`).join('')}</div>
          ${isDeregistrations?'':`<div class="toolbar" style="margin:14px 0 0;display:flex;gap:10px;flex-wrap:wrap">
            <select class="modern-filter-select" id="applicationSocialConsent" aria-label="Filter applications by social media consent">
              <option value="all" ${aState.socialConsent==='all'?'selected':''}>All social media consent</option>
              <option value="no" ${aState.socialConsent==='no'?'selected':''}>No social media consent</option>
              <option value="yes" ${aState.socialConsent==='yes'?'selected':''}>Consent granted</option>
              <option value="unknown" ${aState.socialConsent==='unknown'?'selected':''}>Not recorded</option>
            </select>
            <button class="btn btn-ghost btn-sm" id="exportApplicationConsent">${MCIcon('download')} Export current list</button>
          </div>`}
        </div>
        <div class="card-body" style="padding-top:10px;padding-left:0;padding-right:0">${tbl}</div>
      </div>
      <style>@media(max-width:1280px){#admTop{grid-template-columns:1fr 1fr}}@media(max-width:860px){#admTop{grid-template-columns:1fr}}</style>`;
  }
  Pages.applications={
    render:renderApplications,
    mount(root){
      root.querySelector('#refreshApplicationStats')?.addEventListener('click',async event=>{
        const button=event.currentTarget;
        button.disabled=true;
        try{
          const period=new Date().toISOString().slice(0,7);
          const response=await MobsieApi.request(`/api/applications/stats?period=${encodeURIComponent(period)}&refresh=${Date.now()}`);
          DB.applicationStats=response.data;
          UI.toast('Admissions figures refreshed from the database');
          App.refresh();
        }catch(error){
          button.disabled=false;
          UI.toast(error.message||'Could not refresh admissions figures','alert');
        }
      });
      root.querySelector('#applicationSocialConsent')?.addEventListener('change',event=>{aState.socialConsent=event.target.value;App.refresh();});
      root.querySelector('#exportApplicationConsent')?.addEventListener('click',()=>{
        const rows=App.scoped(DB.applications||[]).filter(row=>aState.socialConsent==='all'||(aState.socialConsent==='no'&&row.photoConsent===false)||(aState.socialConsent==='yes'&&row.photoConsent===true)||(aState.socialConsent==='unknown'&&row.photoConsent===null));
        UI.downloadCSV('mobsie-social-media-consent-applications.csv',['Application','Child','Parent / guardian','Email','Phone','Campus','Class','Social media consent'],rows.map(row=>[row.id,row.child,row.parent,row.email,row.phone,row.branch,row.grade,row.photoConsent===false?'No consent':row.photoConsent===true?'Consent granted':'Not recorded']));
      });
      root.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{aState.tab=b.dataset.tab;App.route='applications';document.getElementById('content').innerHTML=renderApplications();UI.hydrate();Pages.applications.mount(document.getElementById('content'));}));
      root.querySelectorAll('[data-app-view]').forEach(button=>button.addEventListener('click',(event)=>{
        event.preventDefault();event.stopPropagation();
        const application=(DB.applications||[]).find(item=>String(item.dbId||item.databaseId||item.applicationId||item.id)===String(button.dataset.appView));
        if(application) openApplication(application);
      }));
      root.querySelectorAll('[data-app-pdf]').forEach(link=>link.addEventListener('click',(event)=>event.stopPropagation()));
      const na=root.querySelector('#newApp');
      if(na) na.addEventListener('click',()=>UI.modal({
        title:'New Application',
        body:`<div class="people-edit-form learner-enrol-form dashboard-application-form">
          <p class="people-edit-form__intro">Capture the same complete application collected by the mobile onboarding flow.</p>
          <div class="people-edit-form__section"><div class="people-edit-form__section-title">Application and parent / guardian</div>
            <div class="form-row"><div class="field"><label>Application type</label><select data-f="applicationType"><option value="NEW">New application</option><option value="REREGISTRATION">Re-registration</option></select></div><div class="field"><label>Relationship</label><select data-f="relationship"><option>Mother</option><option>Father</option><option>Guardian</option><option>Other</option></select></div></div>
            <div class="field"><label>Parent / guardian full name</label><input data-f="parentName" placeholder="Full name"></div>
            <div class="form-row"><div class="field"><label>Parent email</label><input type="email" data-f="parentEmail" placeholder="parent@email.com"></div><div class="field"><label>Parent phone</label><input type="tel" data-f="parentPhone" placeholder="082 555 0182"></div></div>
            <label class="application-consent"><input type="checkbox" data-additional-guardian> Add another guardian (if applicable)</label>
            <div data-additional-guardian-fields hidden>
              <div class="field"><label>Additional guardian full name</label><input data-f="additionalGuardianName" placeholder="Full name"></div>
              <div class="form-row"><div class="field"><label>Relationship</label><select data-f="additionalGuardianRelationship"><option value="Mother">Mother</option><option value="Father">Father</option><option value="Guardian">Guardian</option></select></div><div class="field"><label>Email</label><input type="email" data-f="additionalGuardianEmail" placeholder="guardian@email.com"></div></div>
              <div class="field"><label>Phone</label><input type="tel" data-f="additionalGuardianPhone" placeholder="082 555 0182"></div>
            </div>
          </div>
          <div class="people-edit-form__section"><div class="people-edit-form__section-title">Child details</div>
            <div class="field"><label>Child’s full name</label><input data-f="childName" placeholder="Full name"></div>
            <div class="form-row"><div class="field"><label>South African ID number</label><input inputmode="numeric" maxlength="13" data-f="childIdNumber" placeholder="13-digit ID number"></div><div class="field"><label>Date of birth</label><input type="date" data-f="childDateOfBirth"></div></div>
            <div class="form-row"><div class="field"><label>Gender</label><select data-f="childGender"><option value="BOY">Boy</option><option value="GIRL">Girl</option><option value="OTHER">Other</option></select></div><div class="field"><label>Current stage</label><select data-f="currentGrade">${stageOptions.map(([value,label])=>`<option value="${value}">${label}</option>`).join('')}</select><small class="muted">Automatically matched to the verified date of birth.</small></div></div>
            <div class="form-row"><div class="field"><label>Support needs?</label><select data-f="childHasDisability"><option value="false">No</option><option value="true">Yes</option></select></div><div class="field"><label>Support details</label><textarea data-f="disabilityDetails" placeholder="Describe learning or physical support needs"></textarea></div></div>
          </div>
          <div class="people-edit-form__section"><div class="people-edit-form__section-title">School preferences</div>
            <div class="form-row"><div class="field"><label>Preferred branch</label><select data-f="branchId"><option value="">Select a branch</option>${DB.liveBranches().map(b=>`<option value="${esc(b.id)}">${esc(b.name)} — ${esc(b.schoolGrade||schoolGradeOf(b.name))}</option>`).join('')}</select></div><div class="field"><label>Why this branch?</label><select data-f="reason"><option value="">Select a reason</option><option value="CLOSE_TO_HOME">Close to home</option><option value="CLOSE_TO_WORK">Close to work</option><option value="CONVENIENT">Convenient location</option><option value="AFFORDABLE">Affordable fees</option><option value="RECOMMENDED">Recommended</option><option value="REPUTATION">School reputation and programme</option><option value="OTHER">Other</option></select></div></div>
            <div class="form-row"><div class="field"><label>Type of school</label><select data-f="schoolType"><option value="PRIVATE_PRESCHOOL">Grade A School</option><option value="CHILD_DAY_CARE">Grade B School</option></select><small class="muted">Assigned automatically from the selected branch.</small></div><div class="field"><label>School stage</label><select data-f="schoolStage">${stageOptions.map(([value,label])=>`<option value="${value}">${label}</option>`).join('')}</select><small class="muted">Matched to the child’s verified age.</small></div></div>
            <div class="application-fee-preview" data-fee-preview></div>
            <div class="form-row"><div class="field"><label>Preferred start date</label><input type="date" data-f="preferredStartDate"></div><div class="field"><label>Attendance option</label><select data-f="enrollmentType"><option value="FULL_TIME">Full time</option><option value="PART_TIME">Part time</option></select></div></div>
            <div class="form-row"><div class="field"><label>Aftercare (optional)</label><select data-f="aftercareRequested"><option value="false">No aftercare</option><option value="true">Yes, include aftercare</option></select></div><div class="field"><label>Transport (optional)</label><select data-f="transportRequested"><option value="false">No transport required</option><option value="true">Yes, choose transport</option></select></div></div>
            <div data-aftercare-fields hidden><div class="field"><label>Choose an aftercare option</label><select data-f="aftercareOption"><option value="">Select aftercare</option>${Object.entries(aftercareFees).map(([value,item])=>`<option value="${value}">${esc(item.label)} · ${esc(item.description)}${item.monthly?` · ${cents(item.monthly)} / month`:''}</option>`).join('')}</select></div></div>
            <div data-transport-fields hidden><div class="field"><label>Choose a transport location</label><select data-f="transportRoute"><option value="">Select a route</option>${transportFees.map(([location,monthly,sibling])=>`<option value="${esc(location)}">${esc(location)} · ${cents(monthly)} / month · sibling ${cents(sibling)}</option>`).join('')}</select><small class="muted" data-transport-note>Official routes are currently available for Soshanguve branches.</small></div></div>
            <div class="field"><label>Has the child attended this school before?</label><select data-f="attendedPreschool"><option value="false">No</option><option value="true">Yes</option></select></div>
            <div class="form-row" data-previous-school-fields hidden><div class="field"><label>Previous school name</label><input data-f="previousSchool"></div><div class="field"><label>Previous school phone</label><input type="tel" data-f="previousSchoolPhone"></div></div>
            <div class="field"><label>How did they hear about Mobsie?</label><select data-f="referralSource"><option value="">Select a source</option><option value="SOCIAL_MEDIA">Social media</option><option value="WORD_OF_MOUTH">Word of mouth</option><option value="RADIO">Radio</option><option value="STREET_BOARDS">Street boards</option><option value="WEBSITE">Website</option><option value="VEHICLE_BRANDING">Vehicle branding</option><option value="OTHER">Other</option></select></div>
          </div>
          <div class="people-edit-form__section"><div class="people-edit-form__section-title">Medical, emergency and fee payer</div>
            <div class="field"><label>Allergies / medical information</label><textarea data-f="allergies" placeholder="Enter details or leave blank"></textarea></div>
            <div class="form-row"><div class="field"><label>Emergency contact name</label><input data-f="emergencyContactName"></div><div class="field"><label>Emergency contact phone</label><input type="tel" data-f="emergencyContactPhone"></div></div>
            <div class="form-row"><div class="field"><label>Fee payer first name</label><input data-f="feePayerFirstName"></div><div class="field"><label>Fee payer surname</label><input data-f="feePayerLastName"></div></div>
            <div class="form-row"><div class="field"><label>Fee payer email address</label><input type="email" data-f="feePayerEmail"></div><div class="field"><label>Fee payer mobile number</label><input type="tel" data-f="feePayerPhone"></div></div>
            <label class="application-consent"><input type="checkbox" data-consent="feePayerTermsAccepted"> I am responsible for school fees and accept the fee-payer terms.</label>
            <div class="application-payment-summary" data-payment-summary></div>
          </div>
          <div class="people-edit-form__section"><div class="people-edit-form__section-title">Required documents</div>
            <p class="small muted">PDF, JPG or PNG · maximum 8 MB per file.</p>
            <div class="application-document-upload-grid">${applicationDocumentFields.map(([kind,label,required])=>`<label class="application-document-upload"><span><strong>${esc(label)}</strong><small>${required?'Required':'Optional'}</small></span><input type="file" data-application-document="${kind}" accept="application/pdf,image/jpeg,image/png" ${required?'required':''}></label>`).join('')}</div>
          </div>
          <div class="people-edit-form__section"><div class="people-edit-form__section-title">Terms and consent</div>
            <div class="application-consents">
              <div class="field"><label>Photography and media consent</label><select data-f="photoConsent"><option value="true">Yes, consent is given</option><option value="false">No, consent is not given</option></select></div>
              <label class="application-consent"><input type="checkbox" data-consent="informationAccurate"> I confirm that all information is accurate.</label>
              <label class="application-consent"><input type="checkbox" data-consent="privacyAccepted"> I accept the privacy policy.</label>
              <label class="application-consent"><input type="checkbox" data-consent="termsAccepted"> I accept the application terms and conditions.</label>
              <label class="application-consent"><input type="checkbox" data-consent="enrolmentTermsAccepted"> I accept the enrolment terms and conditions.</label>
            </div>
          </div>
        </div>`,
        foot:`<button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-primary" data-s>Create Application</button>`,
        mount(r,close){
          const dateInput=r.querySelector('[data-f="childDateOfBirth"]');
          const field=name=>r.querySelector(`[data-f="${name}"]`);
          const clearApplicationErrors=()=>{
            r.querySelectorAll('.application-field-error').forEach(item=>item.remove());
            r.querySelectorAll('.application-invalid').forEach(item=>{
              item.classList.remove('application-invalid');
              item.removeAttribute('aria-invalid');
            });
          };
          const fieldLabel=element=>element?.closest('.field')?.querySelector('label')?.textContent?.trim()
            || element?.closest('.application-document-upload')?.querySelector('strong')?.textContent?.trim()
            || element?.closest('.application-consent')?.textContent?.trim()
            || 'Required field';
          const markApplicationError=(element,message)=>{
            if(!element)return;
            element.classList.add('application-invalid');
            element.setAttribute('aria-invalid','true');
            const container=element.closest('.field,.application-document-upload,.application-consent')||element.parentElement;
            if(!container.querySelector(':scope > .application-field-error')){
              const note=document.createElement('small');
              note.className='application-field-error';
              note.textContent=message||`${fieldLabel(element)} is required.`;
              container.appendChild(note);
            }
          };
          const revealApplicationErrors=(errors,summary)=>{
            clearApplicationErrors();
            const invalid=[];
            Object.entries(errors||{}).forEach(([name,messages])=>{
              const element=field(name)||r.querySelector(`[data-consent="${name}"]`)||r.querySelector(`[data-application-document="${name}"]`);
              if(!element)return;
              markApplicationError(element,Array.isArray(messages)?messages[0]:messages);
              invalid.push(element);
            });
            const first=invalid[0];
            if(first){
              first.closest('.field,.application-document-upload,.application-consent')?.scrollIntoView({behavior:'smooth',block:'center'});
              setTimeout(()=>first.focus({preventScroll:true}),250);
            }
            const names=[...new Set(invalid.map(fieldLabel))];
            UI.toast(names.length?`${summary}: ${names.slice(0,4).join(', ')}${names.length>4?` and ${names.length-4} more`:''}`:summary,'alert');
            return invalid.length>0;
          };
          const clearChangedError=event=>{
            const element=event.target;
            if(!element.matches('[data-f],[data-consent],[data-application-document]'))return;
            element.classList.remove('application-invalid');
            element.removeAttribute('aria-invalid');
            element.closest('.field,.application-document-upload,.application-consent')?.querySelector(':scope > .application-field-error')?.remove();
          };
          r.addEventListener('input',clearChangedError);
          r.addEventListener('change',clearChangedError);
          const updateConditionalFields=()=>{
            r.querySelector('[data-additional-guardian-fields]').hidden=!r.querySelector('[data-additional-guardian]').checked;
            r.querySelector('[data-aftercare-fields]').hidden=field('aftercareRequested').value!=='true';
            const wantsTransport=field('transportRequested').value==='true';
            r.querySelector('[data-transport-fields]').hidden=!wantsTransport;
            r.querySelector('[data-previous-school-fields]').hidden=field('attendedPreschool').value!=='true';
          };
          const updatePricing=()=>{
            const branch=DB.branches.find(item=>String(item.id)===String(field('branchId').value));
            const branchName=branch?.name||'';
            const schoolType=schoolTypeForBranch(branchName);
            field('schoolType').value=schoolType;
            field('schoolType').disabled=Boolean(branch);
            const stage=field('schoolStage').value;
            const price=feeFor(branchName,schoolType,stage);
            const aftercare=field('aftercareRequested').value==='true'?aftercareFees[field('aftercareOption').value]:null;
            const transport=field('transportRequested').value==='true'?transportFees.find(item=>item[0]===field('transportRoute').value):null;
            const finalMonthly=price.monthly+(aftercare?.monthly||0)+(transport?.[1]||0);
            const registrationWaived=field('applicationType').value==='REREGISTRATION';
            const grade=schoolType==='PRIVATE_PRESCHOOL'?'Grade A School':'Grade B School';
            r.querySelector('[data-fee-preview]').innerHTML=branch?`<div class="application-fee-preview__heading"><strong>${price.year} Fee Structure</strong><span>${esc(stageLabel(grade))} · ${esc(stageLabels[stage]||stage)}</span></div><div class="application-fee-preview__grid"><span>Application fee <b>${cents(price.application)}</b></span><span>Monthly fee <b>${cents(price.monthly)}</b></span>${price.annual!==null?`<span>Annual discounted (11 months) <b>${cents(price.annual)}</b></span>`:''}${price.sibling!==null?`<span>Sibling monthly (11 months) <b>${cents(price.sibling)}</b></span>`:''}</div>`:'<div class="small muted">Select a preferred branch to view its fee structure.</div>';
            r.querySelector('[data-payment-summary]').innerHTML=branch?`<div class="application-payment-summary__heading">Estimated payment summary</div><div class="application-payment-summary__row"><span>Application fee</span><b>${registrationWaived?'Waived for re-registration':cents(price.application)}</b></div>${price.acceptance?`<div class="application-payment-summary__row"><span>Acceptance fee after approval</span><b>${cents(price.acceptance)}</b></div>`:''}<div class="application-payment-summary__row"><span>Monthly school fee</span><b>${cents(price.monthly)}</b></div>${aftercare?`<div class="application-payment-summary__row"><span>${esc(aftercare.label)}</span><b>${aftercare.monthly?`${cents(aftercare.monthly)} / month`:'Pay as used'}</b></div>`:''}${transport?`<div class="application-payment-summary__row"><span>Transport · ${esc(transport[0])}</span><b>${cents(transport[1])} / month</b></div><div class="application-payment-summary__row"><span>Published sibling transport price</span><b>${cents(transport[2])}</b></div>`:''}<div class="application-payment-summary__row total"><span>Estimated monthly total</span><b>${cents(finalMonthly)}</b></div>`:'';
            const soshanguve=normalizedBranch(branchName).includes('soshanguve');
            field('transportRoute').disabled=Boolean(branch)&&!soshanguve;
            r.querySelector('[data-transport-note]').textContent=soshanguve?'Select the location required. The selected monthly transport fee is added to the total.':'Transport routes and prices are not configured for this branch; the branch must confirm them.';
            if(branch&&!soshanguve)field('transportRoute').value='';
          };
          dateInput.addEventListener('change',()=>{const stage=stageForDateOfBirth(dateInput.value);if(stage){field('currentGrade').value=stage;field('schoolStage').value=stage;}updatePricing();});
          r.querySelector('[data-additional-guardian]').addEventListener('change',updateConditionalFields);
          ['applicationType','aftercareRequested','aftercareOption','transportRequested','transportRoute','attendedPreschool','branchId','schoolStage'].forEach(name=>field(name).addEventListener('change',()=>{updateConditionalFields();updatePricing();}));
          updateConditionalFields();updatePricing();
          r.querySelectorAll('[data-application-document]').forEach(input=>input.addEventListener('change',()=>input.closest('label').classList.toggle('has-file',Boolean(input.files[0]))));
          r.querySelector('[data-x]').addEventListener('click',close);
          r.querySelector('[data-s]').addEventListener('click',async(event)=>{
            clearApplicationErrors();
            const v=UI.formVals(r);
            const required=['parentName','parentEmail','parentPhone','childName','childIdNumber','childDateOfBirth','currentGrade','branchId','reason','schoolType','schoolStage','preferredStartDate','referralSource','emergencyContactName','emergencyContactPhone','feePayerFirstName','feePayerLastName','feePayerEmail','feePayerPhone'];
            if(v.attendedPreschool==='true')required.push('previousSchool','previousSchoolPhone');
            if(v.aftercareRequested==='true')required.push('aftercareOption');
            const branch=DB.branches.find(item=>item.id===v.branchId);
            if(v.transportRequested==='true'&&normalizedBranch(branch?.name).includes('soshanguve'))required.push('transportRoute');
            const additionalGuardianEnabled=r.querySelector('[data-additional-guardian]').checked;
            if(additionalGuardianEnabled)required.push('additionalGuardianName','additionalGuardianRelationship','additionalGuardianEmail','additionalGuardianPhone');
            const missing=required.filter(key=>!String(v[key]??'').trim());
            if(missing.length){revealApplicationErrors(Object.fromEntries(missing.map(key=>[key,[`${fieldLabel(field(key))} is required.`]])),'Complete the required fields');return;}
            const formatErrors={};
            ['parentEmail',...(additionalGuardianEnabled?['additionalGuardianEmail']:[])].forEach(key=>{if(!field(key).checkValidity())formatErrors[key]=['Enter a valid email address.'];});
            if(!/^\d{13}$/.test(String(v.childIdNumber||'').trim()))formatErrors.childIdNumber=['Enter a 13-digit South African ID number.'];
            if(Object.keys(formatErrors).length){revealApplicationErrors(formatErrors,'Correct the highlighted fields');return;}
            const emergency=comparablePhone(v.emergencyContactPhone),parentPhones=[v.parentPhone,additionalGuardianEnabled?v.additionalGuardianPhone:''].filter(Boolean).map(comparablePhone);
            if(parentPhones.includes(emergency)){revealApplicationErrors({emergencyContactPhone:['Use the number of an alternative emergency contact, not an enrolling parent.']},'Emergency contact needs attention');return;}
            const consentKeys=['feePayerTermsAccepted','informationAccurate','privacyAccepted','termsAccepted','enrolmentTermsAccepted'];
            const consents=Object.fromEntries(consentKeys.map(key=>[key,Boolean(r.querySelector(`[data-consent="${key}"]`)?.checked)]));
            const missingConsents=consentKeys.filter(key=>!consents[key]);
            if(missingConsents.length){revealApplicationErrors(Object.fromEntries(missingConsents.map(key=>[key,['This consent is required.']])),'Accept the required consent statements');return;}
            const documentInputs=[...r.querySelectorAll('[data-application-document]')];
            const missingDocuments=documentInputs.filter(input=>input.required&&!input.files[0]);
            if(missingDocuments.length){revealApplicationErrors(Object.fromEntries(missingDocuments.map(input=>[input.dataset.applicationDocument,['Upload this required document.']])),'Upload the required documents');return;}
            const largeDocuments=documentInputs.filter(input=>input.files[0]?.size>8*1024*1024);
            if(largeDocuments.length){revealApplicationErrors(Object.fromEntries(largeDocuments.map(input=>[input.dataset.applicationDocument,['This file must be smaller than 8 MB.']])),'Choose smaller documents');return;}
            if(!branch){revealApplicationErrors({branchId:['Select a valid preferred branch.']},'Select a valid campus');return;}
            const button=event.currentTarget;button.disabled=true;button.textContent='Creating…';
            try{
              const created=await MobsieApi.mutate('/api/applications?tenantId='+encodeURIComponent(MobsieSession.tenantId),{method:'POST',body:JSON.stringify({
                applicationType:v.applicationType,parentName:v.parentName,parentEmail:v.parentEmail,parentPhone:v.parentPhone,relationship:v.relationship,
                additionalGuardianEnabled,additionalGuardianName:v.additionalGuardianName,additionalGuardianRelationship:v.additionalGuardianRelationship,
                additionalGuardianEmail:v.additionalGuardianEmail,additionalGuardianPhone:v.additionalGuardianPhone,
                childName:v.childName,childIdNumber:v.childIdNumber,childDateOfBirth:v.childDateOfBirth,childGender:v.childGender,currentGrade:v.currentGrade,
                childHasDisability:v.childHasDisability==='true',disabilityDetails:v.disabilityDetails
              })});
              const application=created.data.application,authHeaders={'X-Application-Token':created.data.accessToken};
              const preferences=await MobsieApi.mutate(`/api/applications/${encodeURIComponent(application.id)}/preferences`,{method:'PUT',headers:authHeaders,body:JSON.stringify({
                branchId:v.branchId,reason:v.reason,schoolType:v.schoolType,schoolStage:v.schoolStage,preferredStartDate:v.preferredStartDate,enrollmentType:v.enrollmentType,
                aftercareRequested:v.aftercareRequested==='true',aftercareOption:v.aftercareRequested==='true'?v.aftercareOption:'',
                transportRequested:v.transportRequested==='true',transportRoute:v.transportRequested==='true'?v.transportRoute:'',
                previousSchool:v.attendedPreschool==='true'?v.previousSchool:'',previousSchoolPhone:v.attendedPreschool==='true'?v.previousSchoolPhone:'',referralSource:v.referralSource,
                attendedPreschool:v.attendedPreschool==='true',allergies:v.allergies,emergencyContactName:v.emergencyContactName,emergencyContactPhone:v.emergencyContactPhone,
                feePayerFirstName:v.feePayerFirstName,feePayerLastName:v.feePayerLastName,feePayerEmail:v.feePayerEmail,feePayerPhone:v.feePayerPhone,feePayerTermsAccepted:true
              })});
              const uploadedDocuments=[];
              for(const input of documentInputs){const file=input.files[0];if(!file)continue;const mimeType=file.type==='image/png'?'image/png':file.type==='image/jpeg'||file.type==='image/jpg'?'image/jpeg':'application/pdf';const uploaded=await MobsieApi.mutate(`/api/applications/${encodeURIComponent(application.id)}/documents`,{method:'POST',headers:authHeaders,body:JSON.stringify({kind:input.dataset.applicationDocument,originalName:file.name,mimeType,fileData:await readApplicationFile(file)})});uploadedDocuments.push({id:uploaded.data.id,kind:input.dataset.applicationDocument,originalName:file.name,mimeType,reviewStatus:'PENDING'});}
              await MobsieApi.mutate(`/api/applications/${encodeURIComponent(application.id)}/status`,{method:'PUT',body:JSON.stringify({status:'PENDING_REVIEW',consents:{informationAccurate:true,privacyAccepted:true,termsAccepted:true,enrolmentTermsAccepted:true,photoConsent:v.photoConsent==='true'}})});
              const reference=preferences.data.reference||application.reference;
              DB.applications.unshift({id:reference,databaseId:application.id,child:v.childName,parent:v.parentName,email:v.parentEmail,phone:v.parentPhone,school:s.name,schoolId:s.id,
                branch:branch.name,schoolGrade:branch.schoolGrade||schoolGradeOf(branch.name),grade:stageLabel(v.currentGrade),status:'Pending Review',date:new Date().toLocaleDateString('en-ZA'),
                documents:uploadedDocuments,docs:uploadedDocuments.length,preferences:{branchId:v.branchId,branchName:branch.name,reason:v.reason,schoolType:v.schoolType,schoolStage:v.schoolStage,
                  preferredStartDate:v.preferredStartDate,enrollmentType:v.enrollmentType,aftercareRequested:v.aftercareRequested==='true',
                  aftercareOption:v.aftercareRequested==='true'?v.aftercareOption:'',transportRequested:v.transportRequested==='true',transportRoute:v.transportRequested==='true'?v.transportRoute:'',
                  previousSchool:v.attendedPreschool==='true'?v.previousSchool:'',previousSchoolPhone:v.attendedPreschool==='true'?v.previousSchoolPhone:'',referralSource:v.referralSource,attendedPreschool:v.attendedPreschool==='true',allergies:v.allergies,
                  emergencyContactName:v.emergencyContactName,emergencyContactPhone:v.emergencyContactPhone,feePayerFirstName:v.feePayerFirstName,
                  feePayerLastName:v.feePayerLastName,feePayerEmail:v.feePayerEmail,feePayerPhone:v.feePayerPhone,feePayerTermsAccepted:true}});
              DB.appCounts[0]++;DB.counters.pendingReview++;aState.tab='All';DB.log('Captured application',v.childName+' — '+branch.name,'ok');
              close();UI.toast('Complete application and documents saved to Neon');App.refresh();
            }catch(error){
              button.disabled=false;button.textContent='Create Application';
              if(!error.fieldErrors||!revealApplicationErrors(error.fieldErrors,error.message||'Please correct the highlighted fields.')){
                UI.toast(error.message||'Could not create the application','alert');
              }
            }
          });
        }
      }));
      if(window.MobsieOpenNewApplication&&na){
        window.MobsieOpenNewApplication=false;
        na.click();
      }
    }
  };

  /* ---------- Deregistrations ---------- */
  function renderDeregistrations(){
    const rows=App.scoped(DB.deregistrations||[]);
    const scheduled=rows.filter(item=>String(item.status).toLowerCase()==='scheduled').length;
    const completed=rows.filter(item=>['completed','processed'].includes(String(item.status).toLowerCase())).length;
    const tbl=UI.table({
      pageSize:10,rows,
      onRow:openDeregistrationRecord,
      columns:[
        {key:'learner',label:'Learner',render:r=>UI.personCell(r.learner,r.branch)},
        {key:'parent',label:'Parent / guardian',render:r=>`<div>${esc(r.parent)}</div><div class="cell-sub">${esc(r.email||'')}</div>`},
        {key:'lastDay',label:'Last attendance',render:r=>esc(r.lastDay||'—')},
        {key:'removalDate',label:'Removal date',render:r=>esc(r.removalDate||'—')},
        {key:'reason',label:'Reason'},
        {key:'status',label:'Status',render:r=>UI.status(r.status)},
        {label:'',sortable:false,render:()=>`<button class="icon-btn">${MCIcon('chevRight')}</button>`},
      ],
    });
    return `
      ${UI.pageHead('Deregistrations','Learner deregistration requests and scheduled removals across all campuses.')}
      <div class="grid cards-3" style="margin-bottom:20px">
        ${UI.statCard({icon:'applications',tint:'t-orange',label:'Total Requests',value:F(rows.length),deltaHtml:`<span class="delta flat">live records</span>`})}
        ${UI.statCard({icon:'clock',tint:'t-amber',label:'Scheduled',value:F(scheduled),deltaHtml:`<span class="delta flat">awaiting removal</span>`})}
        ${UI.statCard({icon:'check',tint:'t-green',label:'Completed',value:F(completed),deltaHtml:`<span class="delta flat">processed records</span>`})}
      </div>
      <div class="card"><div class="card-head"><div><h3>All deregistrations</h3><div class="sub">Data is synced directly from parent and dashboard requests.</div></div></div>
        <div class="card-body" style="padding:0;padding-top:8px">${tbl}</div></div>`;
  }
  Pages.deregistrations={render:renderDeregistrations,mount(){}};

  /* ---------- Interviews ---------- */
  function renderInterviews(){
    const rows=App.scoped(DB.interviews);
    const today=rows.slice(0,3);
    const tbl=UI.table({
      pageSize:8, rows,
      onRow:iv=>UI.drawer({
        title:'Interview '+iv.id,
        body:`
          <div style="display:flex;align-items:center;gap:14px;margin-bottom:18px">${UI.avatar(iv.child,'xl')}
          <div><div style="font-size:17px;font-weight:800;color:var(--ink-900)">${esc(iv.child)}</div>
          <div class="muted small">${esc(iv.grade)} · ${esc(iv.school)}</div></div>
          <span style="margin-left:auto">${UI.status(iv.status)}</span></div>
          ${UI.dl([['Parent',esc(iv.parent)],['Date',esc(iv.date)],['Time',iv.time],['Mode',esc(iv.mode)],['Interviewer',esc(iv.interviewer)],['Branch',esc(iv.branch)]])}`,
        foot:`<button class="btn btn-green" id="ivDone">${MCIcon('check')} Mark Completed</button>`,
        mount(root,close){
          root.querySelector('#ivDone').addEventListener('click',()=>{
            iv.status='Completed';
            DB.log('Completed interview',iv.id+' — '+iv.child,'ok');
            close();UI.toast('Interview marked completed');App.refresh();
          });
        }
      }),
      columns:[
        {key:'id',label:'ID'},
        {key:'child',label:'Child',render:r=>UI.personCell(r.child,r.grade)},
        {key:'school',label:'School',render:r=>`<div>${esc(r.school)}</div><div class="cell-sub">${esc(r.branch)}</div>`},
        {key:'date',label:'Date',render:r=>`<div class="cell-main">${r.date}</div><div class="cell-sub">${r.time}</div>`},
        {key:'mode',label:'Mode',render:r=>UI.status(r.mode)},
        {key:'interviewer',label:'Interviewer',render:r=>UI.personCell(r.interviewer)},
        {key:'status',label:'Status',render:r=>UI.status(r.status)},
      ],
    });
    return `
      ${UI.pageHead('Interviews','Admission interview records across all schools and branches.')}
      <div class="grid cards-3" style="margin-bottom:20px">${today.map(iv=>`
        <div class="card" style="padding:16px 18px">
          <div style="display:flex;align-items:center;gap:12px">${UI.avatar(iv.child,'lg')}
            <div style="min-width:0"><div style="font-weight:700;color:var(--ink-900)">${esc(iv.child)}</div>
            <div class="small muted">${esc(iv.school)}</div></div>
            <span style="margin-left:auto">${UI.badge(iv.mode,iv.mode==='Virtual'?'purple':'blue')}</span></div>
          <div class="divider" style="margin:12px 0"></div>
          <div style="display:flex;align-items:center;gap:14px" class="small">
            <span style="display:inline-flex;align-items:center;gap:6px;color:var(--ink-600);font-weight:600">${MCIcon('calendar')} ${iv.date}</span>
            <span style="display:inline-flex;align-items:center;gap:6px;color:var(--ink-600);font-weight:600">${MCIcon('clock')} ${iv.time}</span>
            <button class="btn btn-soft btn-sm" style="margin-left:auto">Join</button>
          </div>
        </div>`).join('')}</div>
      <div class="card"><div class="card-head"><div><h3>All interviews</h3></div></div>
        <div class="card-body" style="padding:0;padding-top:8px">${tbl}</div></div>`;
  }
  Pages.interviews={
    render:renderInterviews,
    mount(){}
  };

  /* ---------- Waiting List ---------- */
  function renderWaiting(){
    const rows=App.scoped(DB.waitingList);
    const stats=DB.waitingListStats||{placedThisMonth:0,averageWaitWeeks:0};
    const tbl=UI.table({
      pageSize:10, rows,
      columns:[
        {key:'position',label:'#',num:true,render:r=>`<b style="font-variant-numeric:tabular-nums">${r.position}</b>`},
        {key:'child',label:'Child',render:r=>UI.personCell(r.child,r.grade)},
        {key:'parent',label:'Parent'},
        {key:'school',label:'School',render:r=>`<div>${esc(r.school)}</div><div class="cell-sub">${esc(r.branch)}</div>`},
        {key:'waitlistedAt',label:'On list since',render:r=>r.waitlistedAt?new Date(r.waitlistedAt).toLocaleDateString('en-ZA',{day:'numeric',month:'short',year:'numeric'}):'—'},
        {key:'priority',label:'Priority',render:r=>UI.status(r.priority)},
        {label:'',sortable:false,render:r=>`<button class="btn btn-soft btn-sm" data-offer="${r.id}">Offer place</button>`},
      ],
    });
    return `
      ${UI.pageHead('Waiting List','Families queued for a place from submitted applications.')}
      <div class="grid cards-4" style="margin-bottom:20px">
        ${UI.statCard({icon:'waiting',tint:'t-amber',label:'On Waiting List',value:F(DB.waitingList.length),deltaHtml:`<span class="delta flat">live applications</span>`})}
        ${UI.statCard({icon:'parents',tint:'t-purple',label:'Sibling Priority',value:F(DB.waitingList.filter(w=>w.priority==='Sibling').length),deltaHtml:`<span class="delta flat">of the list</span>`})}
        ${UI.statCard({icon:'check',tint:'t-green',label:'Placed This Month',value:F(stats.placedThisMonth),deltaHtml:`<span class="delta flat">approved applicants</span>`})}
        ${UI.statCard({icon:'clock',tint:'t-blue',label:'Avg Wait Time',value:`${DB.safeNumber(stats.averageWaitWeeks).toFixed(1)} wks`,deltaHtml:`<span class="delta flat">current list</span>`})}
      </div>
      <div class="card"><div class="card-head"><div><h3>Current waiting list</h3><div class="sub">Ordered by position — offers release automatically when a seat opens</div></div></div>
        <div class="card-body" style="padding:0;padding-top:8px">${tbl}</div></div>`;
  }
  Pages['waiting-list']={
    render:renderWaiting,
    mount(root){
      root.addEventListener('click',async e=>{
        const b=e.target.closest('[data-offer]');
        if(b){
          const w=DB.waitingList.find(x=>x.id===b.dataset.offer);
          if(!w)return;
          b.disabled=true;
          try{
            await MobsieApi.mutate('/api/applications/'+encodeURIComponent(w.applicationId)+'/status',{method:'PUT',body:JSON.stringify({status:'APPROVED'})});
            await MobsieApi.load();
            DB.log('Offered place',w.child+' — '+w.school,'ok');
            UI.toast('Place offered and applicant approved');
            App.refresh();
          }catch(error){b.disabled=false;UI.toast(error.message||'Could not offer the place','alert');}
        }
      });
    }
  };
})();
