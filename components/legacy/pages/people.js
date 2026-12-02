import { stageLabel } from '../stage-label';

/* Mobsie Connect — People: Learners, Parents, Teachers */
window.Pages=window.Pages||{};
(function(){
  const esc=UI.esc, F=DB.fmtN, R=DB.fmtR;
  const schoolGradeOf=branchName=>{const value=String(branchName||'').trim();return !value||value==='—'?'—':/soshanguve/i.test(value)?'Grade A':'Grade B';};
  const learnerState={socialConsent:'all'};

  /* ---------- Learners ---------- */
  async function openLearner(l){
    const profile=l.onboardingProfile||{};
    const normal=value=>String(value||'').trim().toLowerCase();
    const linkedApplication=(DB.applications||[]).find(application=>
      (l.applicationId&&[
        application.dbId,
        application.databaseId,
        application.applicationId,
        application.id
      ].some(value=>normal(value)===normal(l.applicationId)))||
      (normal(application.child)===normal(l.name)&&normal(application.parent)===normal(l.parent))
    );
    if(window.MobsieOpenApplicationDetails&&(l.applicationId||linkedApplication)){
      const application=linkedApplication||{
        dbId:l.applicationId,
        applicationId:l.applicationId,
        id:l.applicationId,
        child:l.name,
        parent:l.parent,
        email:profile.parentEmail||'',
        phone:profile.parentPhone||'',
        school:l.school,
        branch:l.branch,
        grade:l.grade,
        status:l.status,
        date:profile.submittedAt||profile.createdAt||''
      };
      await window.MobsieOpenApplicationDetails(application,null,{
        title:'Learner Profile',
        learner:l,
        onEdit:()=>editLearner(l),
        onDeregister:()=>deregisterLearner(l)
      });
      return;
    }
    UI.drawer({
      title:'Learner Profile',
      body:`<div class="learner-profile">
        <div class="learner-profile__hero">${UI.avatar(l.name,'xl')}
          <div class="learner-profile__identity"><h3>${esc(l.name)}</h3><p>${esc(stageLabel(l.grade))} ${esc(stageLabel(l.cls))} · ${esc(l.branch||l.school)}</p></div>
          <span class="learner-profile__status">${UI.status(l.status)}</span></div>
        <div class="learner-profile__stats">
          <div class="mini-stat"><span class="ms-ic t-green">${MCIcon('attendance')}</span><div><div class="ms-val">${l.attendance}%</div><div class="ms-lbl">Attendance</div></div></div>
          <div class="mini-stat"><span class="ms-ic t-purple">${MCIcon('school')}</span><div><div class="ms-val">${esc(stageLabel(l.grade))}</div><div class="ms-lbl">Stage / grade</div></div></div>
          <div class="mini-stat"><span class="ms-ic ${l.fees==='Paid'?'t-green':'t-red'}">${MCIcon('payments')}</span><div><div class="ms-val">${l.fees}</div><div class="ms-lbl">Fees status</div></div></div>
        </div>
        <section class="learner-profile__section"><h4>School placement</h4>${UI.dl([['Age',l.age+' years'],['Parent / guardian',esc(l.parent)],['School',esc(l.school)],['Campus',esc(l.branch)],['School grade',esc(l.schoolGrade||schoolGradeOf(l.branch))],['Class',esc(stageLabel(l.grade))+' '+esc(stageLabel(l.cls))],['Social media consent',l.photoConsent===false?'No consent':l.photoConsent===true?'Consent granted':'Not recorded']])}</section>
        ${Object.keys(profile).length?`<section class="learner-profile__section"><h4>Onboarding information</h4>${UI.dl([
          ['Date of birth',esc(l.dateOfBirth||'—')],['Gender',esc(profile.childGender||'—')],['Guardian email',esc(profile.parentEmail||'—')],['Guardian phone',esc(profile.parentPhone||'—')],
          ['Relationship',esc(profile.relationship||'—')],['Preferred start',esc(profile.preferredStartDate||'—')],['Enrollment',esc(String(profile.enrollmentType||'—').replace('_',' '))],
          ['Aftercare',profile.aftercareRequested?'Requested':'No'],['Disability disclosed',profile.childHasDisability?'Yes':'No'],['Disability details',esc(profile.disabilityDetails||'—')],
          ['Allergies / medical',esc(profile.allergies||'None disclosed')],['Emergency contact',esc(`${profile.emergencyContactName||'—'} · ${profile.emergencyContactPhone||'—'}`)]
        ])}</section>`:''}
      </div>`,
      foot:`<button class="btn btn-ghost" data-edit>${MCIcon('edit')} Edit</button>
            <button class="btn btn-ghost" data-deregister>${MCIcon('applications')} Deregister</button>
            <button class="btn btn-primary" data-go="reports">${MCIcon('reports')} View Full Report</button>`,
      mount(root,close){
        root.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>{close();App.go(b.dataset.go);}));
        root.querySelector('[data-edit]').addEventListener('click',()=>{close();editLearner(l);});
        root.querySelector('[data-deregister]').addEventListener('click',()=>{close();deregisterLearner(l);});
      }
    });
  }

  function editLearner(l){
    UI.modal({title:'Edit Learner',body:`<div class="people-edit-form">
        <p class="people-edit-form__intro">Keep the learner's school placement and guardian details current.</p>
        <div class="people-edit-form__section">
          <div class="people-edit-form__section-title">Learner profile</div>
          <div class="people-edit-form__grid">
            <div class="field people-edit-form__wide"><label>Child's full name</label><input class="people-edit-control" data-f="name" autocomplete="name" value="${esc(l.name)}"></div>
            <div class="field"><label>Campus</label><select class="people-edit-control" data-f="branch">${DB.liveBranches().map(b=>`<option ${b.name===l.branch?'selected':''}>${esc(b.name)}</option>`).join('')}</select></div>
            <div class="field"><label>Stage / class</label><input class="people-edit-control" data-f="grade" value="${esc(stageLabel(l.grade))}"></div>
            <div class="field"><label>Class section</label><input class="people-edit-control" data-f="cls" value="${esc(stageLabel(l.cls||'A'))}"></div>
            <div class="field"><label>Parent / guardian</label><input class="people-edit-control" data-f="parent" autocomplete="name" value="${esc(l.parent)}"></div>
          </div>
        </div>
      </div>`,
      foot:`<div class="people-edit-actions"><button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-primary" data-s>Save Changes</button></div>`,mount(r,close){
        r.querySelector('[data-x]').addEventListener('click',close);
        r.querySelector('[data-s]').addEventListener('click',async()=>{
          const v=UI.formVals(r),branch=DB.branches.find(b=>b.name===v.branch);
          if(!v.name||!branch?.id||!v.grade||!v.parent){UI.toast('Complete the learner details','alert');return;}
          try{await MobsieApi.mutate('/api/students',{method:'PUT',body:JSON.stringify({id:l.id,branchId:branch.id,name:v.name,grade:v.grade,className:v.cls||'A',parentName:v.parent,attendanceRate:Number(l.attendance)||0,enrollmentStatus:'ENROLLED'})});
            Object.assign(l,{name:v.name,branch:v.branch,schoolGrade:schoolGradeOf(v.branch),grade:v.grade,cls:v.cls||'A',parent:v.parent});DB.recount();DB.save();close();UI.toast('Learner changes saved to Neon.');App.refresh();
          }catch(error){UI.toast(error.message||'Could not update learner','alert');}
        });
      }});
  }
  function deregisterLearner(l){
    UI.modal({title:'Deregister '+esc(l.name),body:`<div class="form-grid">
      <div class="field"><label>Last day of attendance</label><input type="date" data-f="lastDayOfAttendance" required></div>
      <div class="field"><label>Reason</label><select data-f="reason"><option value="MOVING_SCHOOLS">Moving schools</option><option value="RELOCATING">Relocating</option><option value="FINANCIAL_REASONS">Financial reasons</option><option value="PERSONAL_REASONS">Personal reasons</option><option value="OTHER">Other</option></select></div>
      <div class="field full"><label>Comments (optional)</label><textarea data-f="comments" maxlength="1000"></textarea></div>
    </div>`,foot:`<button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-danger" data-s>Confirm Deregistration</button>`,mount(root,close){
      root.querySelector('[data-x]').addEventListener('click',close);
      root.querySelector('[data-s]').addEventListener('click',async()=>{const button=root.querySelector('[data-s]'),values=UI.formVals(root);if(!values.lastDayOfAttendance){UI.toast('Choose the learner\'s last day of attendance.','alert');return;}button.disabled=true;try{await MobsieApi.mutate('/api/deregistrations',{method:'POST',body:JSON.stringify({applicationId:l.applicationId||undefined,studentId:l.id,lastDayOfAttendance:values.lastDayOfAttendance,reason:values.reason,comments:values.comments||''})});close();await MobsieApi.load();UI.toast('Deregistration request scheduled.');App.refresh();}catch(error){button.disabled=false;UI.toast(error.message||'Could not deregister learner','alert');}});
    }});
  }

  Pages.learners={
    render(){
      const scopedRows=App.scoped(DB.learners);
      const rows=scopedRows.filter(row=>learnerState.socialConsent==='all'||(learnerState.socialConsent==='no'&&row.photoConsent===false)||(learnerState.socialConsent==='yes'&&row.photoConsent===true)||(learnerState.socialConsent==='unknown'&&row.photoConsent===null));
      const stats=DB.learnerStats||{totalLearners:rows.length,activeLearners:rows.filter(l=>['Enrolled','Active'].includes(l.status)).length,addedThisMonth:0,activePercentage:0};
      const attendance=DB.attendanceStats?.overall||{entries:0,present:0,percentage:0};
      const parentNames=new Set(rows.map(learner=>String(learner.parent||'').trim().toLowerCase()).filter(Boolean));
      const linkedInvoices=(DB.invoices||[]).filter(invoice=>parentNames.has(String(invoice.parent||'').trim().toLowerCase()));
      const paidInvoices=linkedInvoices.filter(invoice=>String(invoice.status).toLowerCase()==='paid');
      const feeRate=linkedInvoices.length?Math.round(100*paidInvoices.length/linkedInvoices.length):null;
      const feeStatus=(learner)=>{
        const invoices=(DB.invoices||[]).filter(invoice=>String(invoice.parent||'').trim().toLowerCase()===String(learner.parent||'').trim().toLowerCase());
        if(!invoices.length)return 'Not available';
        if(invoices.some(invoice=>String(invoice.status).toLowerCase()==='overdue'))return 'Overdue';
        if(invoices.some(invoice=>String(invoice.status).toLowerCase()==='due'))return 'Due';
        return 'Paid';
      };
      const tbl=UI.table({
        pageSize:10, rows, onRow:openLearner,
        columns:[
          {key:'name',label:'Learner',render:r=>UI.personCell(r.name,r.age+' yrs')},
          {key:'branch',label:'Campus'},
          {key:'schoolGrade',label:'School grade',render:r=>UI.badge(r.schoolGrade||schoolGradeOf(r.branch),(r.schoolGrade||schoolGradeOf(r.branch))==='Grade A'?'purple':'ink')},
          {key:'grade',label:'Class',render:r=>`${esc(stageLabel(r.grade))} ${esc(stageLabel(r.cls))}`},
          {key:'parent',label:'Parent'},
          {key:'photoConsent',label:'Social media',render:r=>r.photoConsent===false?UI.badge('No consent','red'):r.photoConsent===true?UI.badge('Consent granted','green'):UI.badge('Not recorded','ink')},
          {key:'attendance',label:'Attendance',render:r=>`<div style="display:flex;align-items:center;gap:10px;min-width:120px"><span class="meter"><i style="width:${r.attendance}%"></i></span><b style="font-variant-numeric:tabular-nums">${r.attendance}%</b></div>`},
          {key:'fees',label:'Fees',render:r=>{const status=feeStatus(r);return status==='Not available'?UI.badge(status,'ink'):UI.status(status);}},
          {key:'status',label:'Status',render:r=>UI.status(r.status)},
        ],
      });
      Pages.learners._tid=UI.lastTableId();
      return `
        ${UI.pageHead('Learners','Every enrolled child across your campuses — profiles, attendance and fees at a glance.',
          `<button class="btn btn-ghost" id="lImport">${MCIcon('upload')} Bulk Import</button>`)}
        <div class="grid cards-4" style="margin-bottom:20px">
          ${UI.statCard({icon:'learners',tint:'t-purple',label:'Total Learners',value:F(Number(stats.totalLearners||0)),deltaHtml:`<span class="delta flat">${F(Number(stats.addedThisMonth||0))} added this month</span>`})}
          ${UI.statCard({icon:'check',tint:'t-green',label:'Enrolled & Active',value:DB.safeNumber(stats.activePercentage).toFixed(1).replace('.0','')+'%',deltaHtml:`<span class="delta flat">${F(stats.activeLearners)} active learners</span>`})}
          ${UI.statCard({icon:'attendance',tint:'t-orange',label:'Avg Attendance',value:attendance.entries?DB.safeNumber(attendance.percentage).toFixed(1).replace('.0','')+'%':'—',deltaHtml:`<span class="delta flat">${attendance.entries?F(attendance.entries)+' entries this month':'no attendance captured'}</span>`})}
          ${UI.statCard({icon:'payments',tint:'t-blue',label:'Fees Collected',value:feeRate===null?'—':feeRate+'%',deltaHtml:`<span class="delta flat">${linkedInvoices.length?F(paidInvoices.length)+' of '+F(linkedInvoices.length)+' invoices paid':'no linked invoices'}</span>`})}
        </div>
        <div class="card">
          <div class="card-head"><div><h3>Learner directory</h3><div class="sub">Click a learner to open their full profile</div></div>
            <span class="spacer"></span>
            <div class="toolbar" style="margin:0;display:flex;gap:10px;flex-wrap:wrap"><div class="input-wrap" style="min-width:220px">${MCIcon('search')}<input id="lQ" placeholder="Search learners…"></div>
              <select class="modern-filter-select" id="learnerSocialConsent" aria-label="Filter learners by social media consent"><option value="all" ${learnerState.socialConsent==='all'?'selected':''}>All social media consent</option><option value="no" ${learnerState.socialConsent==='no'?'selected':''}>No social media consent</option><option value="yes" ${learnerState.socialConsent==='yes'?'selected':''}>Consent granted</option><option value="unknown" ${learnerState.socialConsent==='unknown'?'selected':''}>Not recorded</option></select>
              <button class="btn btn-ghost btn-sm" id="exportLearnerConsent">${MCIcon('download')} Export current list</button>
            </div></div>
          <div class="card-body" style="padding:0;padding-top:8px">${tbl}</div>
        </div>`;
    },
    mount(root){
      root.querySelector('#lQ').addEventListener('input',e=>UI.tableFilter(Pages.learners._tid,e.target.value));
      root.querySelector('#learnerSocialConsent')?.addEventListener('change',event=>{learnerState.socialConsent=event.target.value;App.refresh();});
      root.querySelector('#exportLearnerConsent')?.addEventListener('click',()=>{
        const rows=App.scoped(DB.learners||[]).filter(row=>learnerState.socialConsent==='all'||(learnerState.socialConsent==='no'&&row.photoConsent===false)||(learnerState.socialConsent==='yes'&&row.photoConsent===true)||(learnerState.socialConsent==='unknown'&&row.photoConsent===null));
        UI.downloadCSV('mobsie-social-media-consent-learners.csv',['Child','Parent / guardian','Campus','Class','Social media consent'],rows.map(row=>[row.name,row.parent,row.branch,stageLabel(`${row.grade} ${row.cls}`),row.photoConsent===false?'No consent':row.photoConsent===true?'Consent granted':'Not recorded']));
      });
      root.querySelector('#lImport').addEventListener('click',()=>{
        UI.downloadCSV('mobsie-learner-import-template.csv',
          ['Child name','Age','Campus','School grade','Class','Parent / guardian','Parent email','Parent phone'],
          []);
        UI.toast('Learner import template downloaded');
      });
      root.querySelector('#lEnrol')?.addEventListener('click',()=>{
        window.MobsieOpenNewApplication=true;
        App.go('applications');
      });
      /* The legacy direct-enrolment form is intentionally disabled. New
         learners must use the canonical Applications onboarding workflow so
         every guardian, learner, preference, fee and document field stays in
         sync with New Application. */
      if(false)UI.modal({
        title:'Enrol Learner',
        body:`<div class="people-edit-form learner-enrol-form">
          <p class="people-edit-form__intro">Add a learner using the same complete information collected during mobile onboarding.</p>
          <div class="people-edit-form__section"><div class="people-edit-form__section-title">Learner details</div>
          <div class="form-row"><div class="field"><label>Child's full name</label><input data-f="name" placeholder="Full name"></div><div class="field"><label>Date of birth</label><input type="date" data-f="dateOfBirth"></div></div>
          <div class="form-row"><div class="field"><label>Gender</label><select data-f="childGender"><option value="BOY">Boy</option><option value="GIRL">Girl</option><option value="OTHER">Other</option></select></div><div class="field"><label>Disability to disclose?</label><select data-f="childHasDisability"><option value="false">No</option><option value="true">Yes</option></select></div></div>
          <div class="field"><label>Disability details</label><textarea data-f="disabilityDetails" placeholder="Optional details and support requirements"></textarea></div></div>
          <div class="people-edit-form__section"><div class="people-edit-form__section-title">School placement</div>
          <div class="form-row"><div class="field"><label>Campus</label><select data-f="branch">${DB.liveBranches().map(b=>`<option value="${esc(b.name)}">${esc(b.name)} — ${esc(b.schoolGrade||schoolGradeOf(b.name))}</option>`).join('')}</select></div><div class="field"><label>Stage / grade</label><select data-f="grade">${DB.GRADES.map(g=>`<option>${g}</option>`).join('')}</select></div></div>
          <div class="form-row"><div class="field"><label>Class</label><input data-f="className" value="A"></div><div class="field"><label>Preferred start date</label><input type="date" data-f="preferredStartDate"></div></div>
          <div class="form-row"><div class="field"><label>Enrollment</label><select data-f="enrollmentType"><option value="FULL_TIME">Full time</option><option value="PART_TIME">Part time</option></select></div><div class="field"><label>Aftercare</label><select data-f="aftercareRequested"><option value="false">Not requested</option><option value="true">Requested</option></select></div></div>
          <div class="form-row"><div class="field"><label>Previous school</label><input data-f="previousSchool"></div><div class="field"><label>Previous school phone</label><input type="tel" data-f="previousSchoolPhone"></div></div>
          <div class="form-row"><div class="field"><label>Attended preschool?</label><select data-f="attendedPreschool"><option value="true">Yes</option><option value="false">No</option></select></div><div class="field"><label>How did they hear about us?</label><select data-f="referralSource"><option value="SOCIAL_MEDIA">Social media</option><option value="WORD_OF_MOUTH">Word of mouth</option><option value="RADIO">Radio</option><option value="OTHER">Other</option></select></div></div>
          <div class="field"><label>Allergies / medical notes</label><textarea data-f="allergies" placeholder="Enter allergies or leave blank"></textarea></div></div>
          <div class="people-edit-form__section"><div class="people-edit-form__section-title">Parent / guardian</div>
          <div class="form-row"><div class="field"><label>Full name</label><input data-f="parentName"></div><div class="field"><label>Relationship</label><select data-f="relationship"><option>Mother</option><option>Father</option><option>Guardian</option><option>Other</option></select></div></div>
          <div class="form-row"><div class="field"><label>Email</label><input type="email" data-f="parentEmail"></div><div class="field"><label>Mobile number</label><input type="tel" data-f="parentPhone"></div></div></div>
          <div class="people-edit-form__section"><div class="people-edit-form__section-title">Emergency contact and fee payer</div>
          <div class="form-row"><div class="field"><label>Emergency contact</label><input data-f="emergencyContactName"></div><div class="field"><label>Emergency phone</label><input type="tel" data-f="emergencyContactPhone"></div></div>
          <div class="form-row"><div class="field"><label>Fee payer first name</label><input data-f="feePayerFirstName"></div><div class="field"><label>Fee payer last name</label><input data-f="feePayerLastName"></div></div>
          <div class="form-row"><div class="field"><label>Fee payer email address</label><input type="email" data-f="feePayerEmail"></div><div class="field"><label>Fee payer mobile number</label><input type="tel" data-f="feePayerPhone"></div></div></div>
        </div>`,
        foot:`<div class="people-edit-actions"><button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-primary" data-s>Enrol Learner</button></div>`,
        mount(r,close){
          r.querySelector('[data-x]').addEventListener('click',close);
          r.querySelector('[data-s]').addEventListener('click',async()=>{
            const v=UI.formVals(r);
            if(!v.name||!v.dateOfBirth||!v.parentName||!v.parentEmail||!v.parentPhone||!v.preferredStartDate||!v.emergencyContactName||!v.emergencyContactPhone||!v.feePayerFirstName||!v.feePayerLastName||!v.feePayerEmail||!v.feePayerPhone){UI.toast('Complete all required learner and guardian fields','alert');return;}
            const branch=DB.branches.find(x=>x.name===v.branch);
            if(!branch?.id){UI.toast('Select a valid campus first','alert');return;}
            const age=Math.max(0,Math.floor((Date.now()-new Date(v.dateOfBirth).getTime())/31557600000));
            const button=r.querySelector('[data-s]'); button.disabled=true;
            button.textContent='Enrolling…';
            try{
              const created=await MobsieApi.mutate('/api/students',{method:'POST',body:JSON.stringify({
                branchId:branch.id,name:v.name,dateOfBirth:v.dateOfBirth,grade:v.grade,
                className:v.className||'A',parentName:v.parentName,attendanceRate:0,enrollmentStatus:'ENROLLED',
                onboardingProfile:{childGender:v.childGender,childHasDisability:v.childHasDisability==='true',disabilityDetails:v.disabilityDetails,
                  parentEmail:v.parentEmail,parentPhone:v.parentPhone,relationship:v.relationship,preferredStartDate:v.preferredStartDate,
                  enrollmentType:v.enrollmentType,aftercareRequested:v.aftercareRequested==='true',previousSchool:v.previousSchool,
                  previousSchoolPhone:v.previousSchoolPhone,referralSource:v.referralSource,attendedPreschool:v.attendedPreschool==='true',
                  allergies:v.allergies,emergencyContactName:v.emergencyContactName,emergencyContactPhone:v.emergencyContactPhone,
                  feePayerFirstName:v.feePayerFirstName,feePayerLastName:v.feePayerLastName,feePayerEmail:v.feePayerEmail,feePayerPhone:v.feePayerPhone}
              })});
              const learner=created.data?.[0];
              DB.learners.unshift({id:learner?.id||'l-'+Date.now(),name:v.name,school:DB.SCHOOL_NAME,schoolId:'sch-1',
                branch:v.branch,schoolGrade:schoolGradeOf(v.branch),grade:v.grade,cls:v.className||'A',parent:v.parentName,dateOfBirth:v.dateOfBirth,age,attendance:0,fees:'Not available',status:'Enrolled',onboardingProfile:learner?.onboardingProfile||{}});
              branch.students=(branch.students||0)+1;
              DB.recount(); DB.save();
              DB.log('Enrolled learner',v.name+' — '+v.branch,'ok');
              close();UI.toast(v.name+' enrolled at '+v.branch+' 🎉');App.refresh();
            }catch(error){
              button.disabled=false; button.textContent='Enrol Learner';
              UI.toast(error.message||'Could not enrol learner','alert');
            }
          });
        }
      });
    }
  };

  /* ---------- Parents ---------- */
  async function openParent(p){
    let detail;
    try{
      const response=await window.MobsieApi.request(`/api/parents/${encodeURIComponent(p.id)}`);
      detail=response.data;
    }catch(error){
      UI.toast(error.message||'Could not load the parent profile','alert');
      return;
    }
    const profile=detail.parent||p;
    const kids=Array.isArray(detail.children)?detail.children:[];
    const applications=Array.isArray(detail.applications)?detail.applications:[];
    const payments=Array.isArray(detail.payments)?detail.payments:[];
    const orders=Array.isArray(detail.orders)?detail.orders:[];
    const invoices=Array.isArray(detail.invoices)?detail.invoices:[];
    const completedPayments=payments.filter(payment=>String(payment.status).toUpperCase()==='COMPLETE');
    const paidOrders=orders.filter(order=>String(order.paymentStatus).toUpperCase()==='COMPLETE');
    const paidInvoices=invoices.filter(invoice=>String(invoice.status).toUpperCase()==='PAID');
    const totalPaid=completedPayments.reduce((sum,payment)=>sum+Number(payment.amountCents||0),0)+paidOrders.reduce((sum,order)=>sum+Number(order.totalCents||0),0)+paidInvoices.reduce((sum,invoice)=>sum+Number(invoice.amountCents||0),0);
    const outstanding=invoices.filter(invoice=>String(invoice.status).toUpperCase()==='DUE').reduce((sum,invoice)=>sum+Number(invoice.amountCents||0),0);
    const money=cents=>R(Number(cents||0)/100);
    const date=value=>value?new Date(value).toLocaleString('en-ZA'):'—';
    const label=value=>String(value||'').toLowerCase().split('_').map(part=>part.charAt(0).toUpperCase()+part.slice(1)).join(' ');
    const transactionRows=[
      ...payments.map(payment=>({
        type:'Application payment',description:payment.description||`Application fee${payment.childName?` — ${payment.childName}`:''}`,
        reference:payment.reference||payment.merchantPaymentId,amountCents:payment.amountCents,status:payment.status,
        method:payment.method||'PayFast',at:payment.paidAt||payment.createdAt,
      })),
      ...orders.map(order=>({
        type:String(order.paymentStatus).toUpperCase()==='COMPLETE'?'Shop payment':'Shop order',description:(order.items||[]).map(item=>`${item.quantity} × ${item.name}`).join(', ')||'Shop order',
        reference:order.reference,amountCents:order.totalCents,status:order.paymentStatus||order.status,
        method:order.paymentMethod||(order.paymentStatus?'PayFast':'Not paid'),at:order.paidAt||order.createdAt,
      })),
      ...paidInvoices.map(invoice=>({
        type:'Invoice payment',description:invoice.description,
        reference:invoice.invoiceNumber,amountCents:invoice.amountCents,status:invoice.status,
        method:'Invoice payment',at:invoice.paidAt||invoice.createdAt,
      })),
    ].sort((a,b)=>new Date(b.at||0)-new Date(a.at||0));
    UI.drawer({
      title:'Parent Profile',
      body:`
        <div style="display:flex;align-items:center;gap:14px;margin-bottom:18px">${UI.avatar(profile.name,'xl')}
          <div><div style="font-size:17px;font-weight:800;color:var(--ink-900)">${esc(profile.name)}</div>
          <div class="muted small">${esc(profile.branchName||p.branch||'Not assigned')}</div></div>
          <span style="margin-left:auto">${UI.status(profile.isActive===false?'Inactive':'Active')}</span></div>
        ${UI.dl([['Email',esc(profile.email||p.email)],['Phone',esc(profile.phone||p.phone)],['Campus',esc(profile.branchName||p.branch||'Not assigned')],
          ['Children',String(kids.length)],['Applications',String(applications.length)],['Joined',date(profile.createdAt)],['Last app login',date(profile.lastLoginAt)]])}
        <div class="divider"></div>
        <h4 style="margin-bottom:10px">Children${kids.length?` (${kids.length} on record)`:''}</h4>
        ${kids.length?`<div class="feed">${kids.map(k=>`
          <div class="feed-item">${UI.avatar(k.name)}<div class="f-txt"><div class="f-main"><b>${esc(k.name)}</b></div>
          <div class="f-sub">${esc(stageLabel(k.grade))}${k.className?` · Class ${esc(stageLabel(k.className))}`:''} · ${esc(k.branchName||'Not assigned')} · ${esc(label(k.enrollmentStatus))}</div></div></div>`).join('')}</div>`
        :`<p class="small muted">Linked child records appear here.</p>`}
        <div class="divider"></div>
        <h4 style="margin-bottom:10px">Applications${applications.length?` (${applications.length})`:''}</h4>
        ${applications.length?`<div class="feed">${applications.map(application=>`
          <div class="feed-item"><div class="f-txt"><div class="f-main"><b>${esc(application.reference)}</b> · ${esc(application.childName)}</div>
          <div class="f-sub">${esc(label(application.applicationType))} · ${esc(label(application.status))} · ${esc(application.branchName||'Not assigned')} · ${date(application.submittedAt||application.createdAt)}</div></div></div>`).join('')}</div>`
        :`<p class="small muted">No applications are linked to this parent.</p>`}
        <div class="divider"></div>
        <h4 style="margin-bottom:10px">Financial summary</h4>
        ${UI.dl([['Total recorded payments',`<b style="color:var(--green-600)">${money(totalPaid)}</b>`],
          ['Outstanding invoices',outstanding?`<b style="color:var(--red-600)">${money(outstanding)}</b>`:'<b style="color:var(--green-600)">R0.00</b>'],
          ['Shop orders',String(orders.length)],['Invoices',String(invoices.length)]])}
        <div class="divider"></div>
        <h4 style="margin-bottom:10px">Payments and purchases${transactionRows.length?` (${transactionRows.length})`:''}</h4>
        ${transactionRows.length?`<div class="feed">${transactionRows.map(transaction=>`
          <div class="feed-item"><div class="f-txt"><div class="f-main"><b>${esc(transaction.type)}</b> · ${money(transaction.amountCents)}</div>
          <div class="f-sub">${esc(transaction.description)}<br>${esc(transaction.reference||'No reference')} · ${esc(label(transaction.method))} · ${esc(label(transaction.status))} · ${date(transaction.at)}</div></div></div>`).join('')}</div>`
        :`<p class="small muted">No payment or purchase records are linked to this parent yet.</p>`}
        <div class="divider"></div>
        <h4 style="margin-bottom:10px">Invoices${invoices.length?` (${invoices.length})`:''}</h4>
        ${invoices.length?`<div class="feed">${invoices.map(invoice=>`
          <div class="feed-item"><div class="f-txt"><div class="f-main"><b>${esc(invoice.invoiceNumber)}</b> · ${money(invoice.amountCents)}</div>
          <div class="f-sub">${esc(invoice.description)} · Due ${esc(invoice.dueOn||'—')} · ${esc(label(invoice.status))}</div></div></div>`).join('')}</div>`
        :`<p class="small muted">No invoices are linked to this parent.</p>`}`,
      foot:`<button class="btn btn-ghost" data-edit>${MCIcon('edit')} Edit</button>
            <button class="btn btn-ghost" data-delete>${MCIcon('delete')} Delete</button>
            <button class="btn btn-primary" data-go="messages">${MCIcon('messages')} Send Message</button>`,
      mount(root,close){
        root.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>{close();App.go(b.dataset.go);}));
        root.querySelector('[data-edit]').addEventListener('click',()=>{close();editParent(p);});
        root.querySelector('[data-delete]').addEventListener('click',()=>{close();deleteParent(p);});
      }
    });
  }
  function editParent(p){
    UI.modal({title:'Edit Parent',body:`<div class="people-edit-form">
        <p class="people-edit-form__intro">Update parent contact details and the campus linked to this family.</p>
        <div class="people-edit-form__section">
          <div class="people-edit-form__section-title">Parent profile</div>
          <div class="people-edit-form__grid">
            <div class="field people-edit-form__wide"><label>Full name</label><input class="people-edit-control" data-f="name" autocomplete="name" value="${esc(p.name)}"></div>
            <div class="field"><label>Email address</label><input class="people-edit-control" type="email" data-f="email" autocomplete="email" value="${esc(p.email)}"></div>
            <div class="field"><label>Phone number</label><input class="people-edit-control" type="tel" data-f="phone" autocomplete="tel" value="${esc(p.phone)}"></div>
            <div class="field people-edit-form__wide"><label>Campus</label><select class="people-edit-control" data-f="branchId">${DB.liveBranches().map(b=>`<option value="${esc(b.id)}" ${String(b.id)===String(p.branchId||DB.liveBranches().find(item=>item.name===p.branch)?.id||'')?'selected':''}>${esc(b.name)}</option>`).join('')}</select></div>
          </div>
        </div>
      </div>`,foot:`<div class="people-edit-actions"><button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-primary" data-s>Save Changes</button></div>`,mount(r,close){r.querySelector('[data-x]').addEventListener('click',close);r.querySelector('[data-s]').addEventListener('click',async()=>{const v=UI.formVals(r);if(!v.name||!v.email||!v.phone||!v.branchId){UI.toast('Complete all parent details','alert');return;}const button=r.querySelector('[data-s]');button.disabled=true;try{await window.MobsieApi.mutate(`/api/parents/${encodeURIComponent(p.id)}`,{method:'PUT',body:JSON.stringify({name:v.name,email:v.email,phone:v.phone,branchId:v.branchId})});close();await window.MobsieApi.load();UI.toast('Parent changes saved to Neon.');App.refresh();}catch(error){button.disabled=false;UI.toast(error.message||'Could not update parent','alert');}});}});
  }
  function deleteParent(p,sourceButton){
    UI.modal({
      title:'Remove parent and children permanently',
      body:`<div class="people-edit-form">
        <p class="people-edit-form__intro"><b>${esc(p.name)}</b> (${esc(p.email)}) will immediately lose access to the mobile app.</p>
        <div class="people-edit-form__section">
          <div class="people-edit-form__section-title">This cannot be undone</div>
          <p class="muted">This permanently deletes the parent login, ${F(p.children)} enrolled child record${Number(p.children)===1?'':'s'}, ${F(p.applications)} application${Number(p.applications)===1?'':'s'}, uploaded application documents, payments, messages, feedback, forms, notifications and other parent-linked mobile records.</p>
        </div>
      </div>`,
      foot:`<button type="button" class="btn btn-ghost" data-x>Cancel</button><button type="button" class="btn btn-danger" data-s>${MCIcon('delete')} Delete permanently</button>`,
      mount(r,close){
        const remove=r.querySelector('[data-s]');
        r.querySelector('[data-x]').addEventListener('click',close);
        remove.addEventListener('click',async()=>{
          remove.disabled=true;remove.textContent='Deleting…';
          if(sourceButton)sourceButton.disabled=true;
          try{
            const response=await window.MobsieApi.mutate(`/api/parents/${encodeURIComponent(p.id)}`,{method:'DELETE'});
            // Remove the confirmed record immediately. The API transaction is
            // authoritative; the following refresh only reconciles the rest of
            // the dashboard with Neon.
            DB.parents=DB.parents.filter(parent=>String(parent.id)!==String(p.id));
            DB.learners=DB.learners.filter(learner=>String(learner.parentAccountId||'')!==String(p.id));
            close();App.refresh();
            await window.MobsieApi.load();
            const result=response.data?.[0]||{};
            UI.toast(`${p.name} and ${F(result.children||0)} child record${Number(result.children)===1?'':'s'} were deleted from the database.`);App.refresh();
          }catch(error){
            remove.disabled=false;remove.innerHTML=`${MCIcon('delete')} Delete parent and children`;
            if(sourceButton)sourceButton.disabled=false;
            UI.toast(error.message||'Could not delete parent','alert');
          }
        });
      }
    });
  }

  Pages.parents={
    render(){
      const rows=App.scoped(DB.parents);
      const owing=rows.filter(p=>p.balance>0);
      const stats=DB.parentStats||{};
      const totalParents=rows.length;
      const newThisMonth=DB.safeNumber(stats.newThisMonth);
      const adoption=DB.safeNumber(stats.appAdoptionPercent);
      const arrears=stats.accountsInArrears==null?owing.length:DB.safeNumber(stats.accountsInArrears);
      const ratingCount=DB.safeNumber(stats.ratingCount);
      const rating=stats.averageRating==null?'—':DB.safeNumber(stats.averageRating).toFixed(1)+'/5';
      const tbl=UI.table({
        pageSize:10, rows, onRow:openParent,
        columns:[
          {key:'name',label:'Parent',render:r=>UI.personCell(r.name,r.email)},
          {key:'branch',label:'Campus'},
          {key:'children',label:'Children',num:true},
          {key:'applications',label:'Applications',num:true},
          {key:'phone',label:'Phone'},
          {key:'lastLogin',label:'Last app login'},
          {key:'status',label:'Status',render:r=>UI.status(r.status)},
          {label:'Actions',sortable:false,render:r=>`<button type="button" class="btn btn-danger btn-sm" data-remove-parent-id="${esc(r.id)}" aria-label="Remove ${esc(r.name)}">${MCIcon('delete')} Remove</button>`},
        ],
      });
      Pages.parents._tid=UI.lastTableId();
      return `
        ${UI.pageHead('Mobile App Parents','Every parent account registered in the Mobsie Connect app, including incomplete and inactive accounts.',
          `<button class="btn btn-ghost" id="pEmailAll">${MCIcon('campaigns')} Email All</button>`)}
        <div class="grid cards-4" style="margin-bottom:20px">
          ${UI.statCard({icon:'parents',tint:'t-blue',label:'Total Parents',value:F(totalParents),deltaHtml:`<span class="delta flat">${F(newThisMonth)} joined this month</span>`})}
          ${UI.statCard({icon:'push',tint:'t-purple',label:'App Adoption',value:adoption+'%',deltaHtml:`<span class="delta flat">parents with a registered device</span>`})}
          ${UI.statCard({icon:'alert',tint:'t-red',label:'Accounts in Arrears',value:F(arrears),deltaHtml:`<span class="delta flat">${arrears?'requires attention':'no arrears data recorded'}</span>`})}
          ${UI.statCard({icon:'heart',tint:'t-green',label:'Satisfaction (CSAT)',value:rating,deltaHtml:`<span class="delta flat">from ${F(ratingCount)} rating${ratingCount===1?'':'s'}</span>`})}
        </div>
        <div class="card">
          <div class="card-head"><div><h3>Mobile app user directory</h3><div class="sub">Open a parent to view or permanently remove their account and linked children</div></div><span class="spacer"></span>
            <div class="toolbar" style="margin:0"><div class="input-wrap" style="min-width:220px">${MCIcon('search')}<input id="pQ" placeholder="Search parents…"></div></div></div>
          <div class="card-body" style="padding:0;padding-top:8px">${tbl}</div>
        </div>`;
    },
    mount(root){
      // Delegate from the page root so the action continues working after
      // searching, sorting or pagination replaces the table rows.
      root.addEventListener('click',event=>{
        const button=event.target.closest('[data-remove-parent-id]');
        if(!button||!root.contains(button))return;
        event.preventDefault();event.stopPropagation();
        const parent=DB.parents.find(item=>String(item.id)===String(button.dataset.removeParentId));
        if(!parent){UI.toast('This parent record is no longer available. Refreshing the list.','alert');window.MobsieApi.load().then(()=>App.refresh());return;}
        deleteParent(parent,button);
      });
      root.querySelector('#pQ').addEventListener('input',e=>UI.tableFilter(Pages.parents._tid,e.target.value));
      root.querySelector('#pEmailAll').addEventListener('click',()=>UI.modal({
        title:'Email Parents',
        body:`<p class="small muted" style="margin-bottom:16px">Send one private email to every active parent. Recipient addresses are hidden from one another.</p>
          <div class="field"><label>Audience</label><select data-f="branchId"><option value="">All active parents</option>${DB.liveBranches().map(b=>`<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('')}</select></div>
          <div class="field"><label>Subject</label><input type="text" data-f="subject" maxlength="180" placeholder="Email subject"></div>
          <div class="field"><label>Message</label><textarea data-f="body" rows="12" maxlength="50000" placeholder="Write your message to parents"></textarea><div class="password-help"><span>Up to 50,000 characters</span><span data-email-count>0 / 50,000</span></div></div>`,
        foot:`<button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-primary" data-s>${MCIcon('campaigns')} Send Email</button>`,
        mount(r,close){
            const emailBody=r.querySelector('[data-f="body"]'),emailCount=r.querySelector('[data-email-count]');
            emailBody.addEventListener('input',()=>{emailCount.textContent=`${emailBody.value.length.toLocaleString()} / 50,000`;});
            r.querySelector('[data-x]').addEventListener('click',close);
          r.querySelector('[data-s]').addEventListener('click',async()=>{
            const v=UI.formVals(r);if(!v.subject||!v.body){UI.toast('Add a subject and message','alert');return;}
            const button=r.querySelector('[data-s]');button.disabled=true;button.textContent='Sending…';
            try{
              const response=await MobsieApi.mutate('/api/parents/email-all',{method:'POST',body:JSON.stringify({subject:v.subject,body:v.body,branchId:v.branchId||null})});
              close();UI.toast(`Email sent to ${response.data.sent} parent${response.data.sent===1?'':'s'}.`);
            }catch(error){button.disabled=false;button.textContent='Send Email';UI.toast(error.message||'Could not send the parent email','alert');}
          });
        }
      }));
    }
  };

  /* ---------- Teachers ---------- */
  function teacherAvatar(t,size=46){
    return t.imageUrl
      ? `<img src="${esc(t.imageUrl)}" alt="${esc(t.name)}" style="width:${size}px;height:${size}px;border-radius:50%;object-fit:cover;border:2px solid var(--card);box-shadow:0 0 0 1px var(--line)">`
      : UI.avatar(t.name,size>50?'xl':'md');
  }
  const teacherDocumentLabels={ID_COPY:'ID copy',CV:'Curriculum vitae (CV)',QUALIFICATION:'Qualification certificate',POLICE_CLEARANCE:'Police clearance',CONTRACT:'Employment contract',OTHER:'Other supporting document'};
  const teacherValue=value=>esc(value||'');
  function teacherDetailsFields(t={}){return `
    <div class="people-edit-form__section"><div class="people-edit-form__section-title">Personal and employment details</div><div class="people-edit-form__grid">
      <div class="field"><label>ID / passport number</label><input class="people-edit-control" type="text" data-f="idNumber" maxlength="30" placeholder="Enter ID or passport number" value="${teacherValue(t.idNumber)}"></div><div class="field"><label>Date of birth</label><input class="people-edit-control people-date-control" type="date" data-f="dateOfBirth" value="${teacherValue(t.dateOfBirth)}"></div>
      <div class="field people-edit-form__wide"><label>Residential address</label><textarea class="people-edit-control" data-f="residentialAddress" maxlength="500" placeholder="Enter the full residential address">${teacherValue(t.residentialAddress)}</textarea></div>
      <div class="field"><label>Emergency contact name</label><input class="people-edit-control" type="text" data-f="emergencyContactName" maxlength="120" placeholder="Full name" value="${teacherValue(t.emergencyContactName)}"></div><div class="field"><label>Emergency contact phone</label><input class="people-edit-control" type="tel" data-f="emergencyContactPhone" maxlength="24" placeholder="e.g. 082 123 4567" value="${teacherValue(t.emergencyContactPhone)}"></div>
      <div class="field"><label>Employment type</label><select class="people-edit-control" data-f="employmentType"><option value="">Select type</option>${[['PERMANENT','Permanent'],['CONTRACT','Contract'],['PART_TIME','Part time'],['RELIEF','Relief'],['INTERN','Intern']].map(([value,label])=>`<option value="${value}" ${t.employmentType===value?'selected':''}>${label}</option>`).join('')}</select></div><div class="field"><label>Employment start date</label><input class="people-edit-control people-date-control" type="date" data-f="employmentStartDate" value="${teacherValue(t.employmentStartDate)}"></div>
      <div class="field"><label>Professional registration number</label><input class="people-edit-control" type="text" data-f="professionalRegistrationNumber" maxlength="80" placeholder="Enter registration number" value="${teacherValue(t.professionalRegistrationNumber)}"></div><div class="field people-edit-form__wide"><label>Qualifications</label><textarea class="people-edit-control" data-f="qualifications" maxlength="2000" placeholder="Degrees, diplomas and teaching certificates">${teacherValue(t.qualifications)}</textarea></div>
      <div class="field people-edit-form__wide"><label>Internal notes</label><textarea class="people-edit-control" data-f="notes" maxlength="3000" placeholder="Add private administrative notes">${teacherValue(t.notes)}</textarea></div>
    </div></div>`;}
  function teacherDocumentFields(t={}){const existing=new Map((t.documents||[]).map(document=>[document.kind,document]));return `<div class="people-edit-form__section teacher-documents"><div class="people-edit-form__section-title">Supporting documents</div><p class="people-edit-form__section-help">PDF, PNG, JPG or WebP. Maximum 8 MB per file. Selecting a file replaces the existing document in that category.</p><div class="people-edit-form__grid">${Object.entries(teacherDocumentLabels).map(([kind,label])=>{const document=existing.get(kind);return `<div class="field teacher-document-field"><label>${label}</label><label class="teacher-document-picker"><span class="teacher-document-picker__icon">${MCIcon('upload')}</span><span class="teacher-document-picker__copy"><strong>${document?'Replace document':'Choose a file'}</strong><small data-teacher-document-name>${document?esc(document.originalName):'PDF or image, up to 8 MB'}</small></span><input type="file" data-teacher-document="${kind}" accept="application/pdf,image/png,image/jpeg,image/webp"></label><div class="teacher-document-status ${document?'is-uploaded':''}">${document?`${MCIcon('check')} Document uploaded`:'No document uploaded'}</div></div>`;}).join('')}</div></div>`;}
  async function fileData(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});}
  async function uploadTeacherDocuments(teacher,root){for(const input of root.querySelectorAll('[data-teacher-document]')){const file=input.files?.[0];if(!file)continue;if(file.size>8*1024*1024)throw new Error(`${teacherDocumentLabels[input.dataset.teacherDocument]} must be 8 MB or smaller.`);const response=await MobsieApi.mutate(`/api/team/${encodeURIComponent(teacher.id)}/documents`,{method:'POST',body:JSON.stringify({kind:input.dataset.teacherDocument,originalName:file.name,mimeType:file.type,fileData:await fileData(file)})});teacher.documents=(teacher.documents||[]).filter(document=>document.kind!==response.data.kind);teacher.documents.push(response.data);}}
  function openTeacher(t){
    UI.drawer({
      title:'Teacher Profile',
      body:`
        <div style="display:flex;align-items:center;gap:14px;margin-bottom:18px">${teacherAvatar(t,64)}
          <div><div style="font-size:17px;font-weight:800;color:var(--ink-900)">${esc(t.name)}</div>
          <div class="muted small">${esc((t.classNames||[t.cls]).map(stageLabel).join(' · '))} · ${esc(t.school)}</div></div>
          <span style="margin-left:auto">${UI.status(t.status)}</span></div>
        <div class="grid cards-3" style="gap:10px;margin-bottom:18px">
          <div class="mini-stat"><span class="ms-ic t-purple">${MCIcon('learners')}</span><div><div class="ms-val">${t.students}</div><div class="ms-lbl">Learners</div></div></div>
          <div class="mini-stat"><span class="ms-ic t-amber">${MCIcon('star')}</span><div><div class="ms-val">${t.rating}</div><div class="ms-lbl">Parent rating</div></div></div>
          <div class="mini-stat"><span class="ms-ic t-blue">${MCIcon('briefcase')}</span><div><div class="ms-val">${t.years} yrs</div><div class="ms-lbl">Experience</div></div></div>
        </div>
        ${UI.dl([['Email',esc(t.email)],['Phone',esc(t.phone)],['School',esc(t.school)],['Branch',esc(t.branch)],['Classes',esc((t.classNames||[t.cls]).map(stageLabel).join(', '))],['ID / passport',esc(t.idNumber||'Not captured')],['Date of birth',esc(t.dateOfBirth||'Not captured')],['Address',esc(t.residentialAddress||'Not captured')],['Emergency contact',esc([t.emergencyContactName,t.emergencyContactPhone].filter(Boolean).join(' · ')||'Not captured')],['Employment type',esc(String(t.employmentType||'Not captured').replaceAll('_',' ').toLowerCase())],['Employment start',esc(t.employmentStartDate||'Not captured')],['Registration number',esc(t.professionalRegistrationNumber||'Not captured')],['Qualifications',esc(t.qualifications||'Not captured')],['Notes',esc(t.notes||'None')]])}
        <div class="divider"></div>
        <h4 style="margin-bottom:10px">Supporting documents</h4>
        <div class="feed">${(t.documents||[]).length?(t.documents||[]).map(document=>`<div class="feed-item"><span class="f-ic t-blue">${MCIcon('documents')}</span><div class="f-txt"><div class="f-main">${esc(teacherDocumentLabels[document.kind]||document.kind)}</div><div class="f-sub">${esc(document.originalName)}</div></div><a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="/api/team/${encodeURIComponent(t.id)}/documents/${encodeURIComponent(document.id)}">View</a><a class="btn btn-ghost btn-sm" href="/api/team/${encodeURIComponent(t.id)}/documents/${encodeURIComponent(document.id)}?disposition=attachment">Download</a><button class="btn btn-ghost btn-sm" data-remove-document="${esc(document.id)}">Remove</button></div>`).join(''):'<div class="muted small">No supporting documents uploaded.</div>'}</div>`,
      foot:`<button class="btn btn-ghost" data-edit>${MCIcon('edit')} Edit</button>
            <button class="btn btn-ghost" data-delete>${MCIcon('delete')} Delete</button>
            <button class="btn btn-primary" data-go="attendance">${MCIcon('external')} Open Classroom</button>`,
      mount(root,close){
        root.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>{close();App.go(b.dataset.go);}));
        root.querySelector('[data-edit]').addEventListener('click',()=>{close();editTeacher(t);});
        root.querySelector('[data-delete]').addEventListener('click',()=>{close();deleteTeacher(t);});
        root.querySelectorAll('[data-remove-document]').forEach(button=>button.addEventListener('click',async()=>{if(!confirm('Remove this teacher document?'))return;try{await MobsieApi.mutate(`/api/team/${encodeURIComponent(t.id)}/documents/${encodeURIComponent(button.dataset.removeDocument)}`,{method:'DELETE'});t.documents=(t.documents||[]).filter(document=>document.id!==button.dataset.removeDocument);close();UI.toast('Teacher document removed.');openTeacher(t);}catch(error){UI.toast(error.message||'Could not remove the document','alert');}}));
      }
    });
  }
  function editTeacher(t){
    UI.modal({title:'Edit Teacher',body:`<div class="people-edit-form">
        <p class="people-edit-form__intro">Manage the staff member's placement, contact information and experience.</p>
        <div class="people-edit-form__section">
          <div class="people-edit-form__section-title">Teacher profile</div>
          <div class="people-edit-form__grid">
            <div class="field people-edit-form__wide"><label>Full name</label><input class="people-edit-control" data-f="name" autocomplete="name" value="${esc(t.name)}"></div>
            <div class="field"><label>Campus</label><select class="people-edit-control" data-f="branch">${DB.liveBranches().map(b=>`<option ${b.name===t.branch?'selected':''}>${esc(b.name)}</option>`).join('')}</select></div>
            <div class="field"><label>Primary class</label><select class="people-edit-control" data-f="grade">${DB.GRADES.map(g=>`<option ${String(g)===stageLabel((t.classNames||[])[0]||t.grade||t.cls)?'selected':''}>${esc(g)}</option>`).join('')}</select></div>
            <div class="field"><label>Second class (optional)</label><select class="people-edit-control" data-f="secondaryClass"><option value="">No second class</option>${DB.GRADES.map(g=>`<option ${String(g)===stageLabel((t.classNames||[])[1])?'selected':''}>${esc(g)}</option>`).join('')}</select></div>
            <div class="field"><label>Email address</label><input class="people-edit-control" type="email" data-f="email" autocomplete="email" value="${esc(t.email)}"></div>
            <div class="field"><label>Phone number</label><input class="people-edit-control" type="tel" data-f="phone" autocomplete="tel" value="${esc(t.phone||'')}"></div>
            <div class="field people-edit-form__wide"><label>Experience</label><div class="people-edit-form__suffix"><input class="people-edit-control" type="number" min="0" max="80" data-f="years" value="${esc(t.years||0)}"><span>years</span></div></div>
          </div>
        </div>
        ${teacherDetailsFields(t)}${teacherDocumentFields(t)}
      </div>`,foot:`<div class="people-edit-actions"><button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-primary" data-s>Save Changes</button></div>`,mount(r,close){r.querySelectorAll('[data-teacher-document]').forEach(input=>input.addEventListener('change',()=>{const name=input.closest('.teacher-document-picker')?.querySelector('[data-teacher-document-name]');if(name)name.textContent=input.files?.[0]?.name||'PDF or image, up to 8 MB';input.closest('.teacher-document-picker')?.classList.toggle('has-file',Boolean(input.files?.[0]));}));r.querySelector('[data-x]').addEventListener('click',close);r.querySelector('[data-s]').addEventListener('click',async()=>{const button=r.querySelector('[data-s]'),v=UI.formVals(r),branch=DB.branches.find(b=>b.name===v.branch),classNames=[v.grade,v.secondaryClass].filter((value,index,array)=>value&&array.indexOf(value)===index);if(!v.name||!branch?.id||!v.email){UI.toast('Complete the teacher details','alert');return;}button.disabled=true;button.textContent='Saving…';try{const payload={name:v.name,branchId:branch.id,title:v.grade,classNames,yearsExperience:Number(v.years)||0,contactEmail:v.email,contactPhone:v.phone||'',idNumber:v.idNumber||'',dateOfBirth:v.dateOfBirth||'',residentialAddress:v.residentialAddress||'',emergencyContactName:v.emergencyContactName||'',emergencyContactPhone:v.emergencyContactPhone||'',employmentType:v.employmentType||'',employmentStartDate:v.employmentStartDate||'',qualifications:v.qualifications||'',professionalRegistrationNumber:v.professionalRegistrationNumber||'',notes:v.notes||''};const response=await MobsieApi.mutate('/api/team/'+encodeURIComponent(t.id),{method:'PUT',body:JSON.stringify(payload)});const saved=response.data;Object.assign(t,{...payload,name:saved.name,branch:v.branch,grade:saved.title,cls:saved.title,classNames:saved.classNames||classNames,email:saved.contactEmail||v.email,phone:saved.contactPhone||v.phone,years:saved.yearsExperience});await uploadTeacherDocuments(t,r);DB.recount();DB.save();close();UI.toast('Teacher details and documents saved.');App.refresh();}catch(error){button.disabled=false;button.textContent='Save Changes';UI.toast(error.message||'Could not update teacher','alert');}});}});
  }
  async function deleteTeacher(t){if(!confirm(`Delete ${t.name}?`))return;try{await MobsieApi.mutate('/api/team/'+encodeURIComponent(t.id),{method:'DELETE'});DB.teachers=DB.teachers.filter(item=>item.id!==t.id);const branch=DB.branches.find(item=>item.name===t.branch);if(branch)branch.teachers=Math.max(0,(branch.teachers||1)-1);DB.recount();DB.save();UI.toast('Teacher deleted.');App.refresh();}catch(error){UI.toast(error.message||'Could not delete teacher','alert');}}

  Pages.teachers={
    render(){
      const rows=App.scoped(DB.teachers);
      const stats=DB.teamStats||{};
      const totalStaff=stats.totalStaff==null?rows.length:DB.safeNumber(stats.totalStaff);
      const newThisMonth=DB.safeNumber(stats.newThisMonth);
      const learnersPerStaff=DB.safeNumber(stats.learnersPerStaff);
      const averageExperience=DB.safeNumber(stats.averageExperienceYears);
      const attendanceEntries=DB.safeNumber(stats.attendanceEntriesThisMonth);
      const tbl=UI.table({
        pageSize:10, rows, onRow:openTeacher,
        columns:[
          {key:'name',label:'Teacher',render:r=>`<div class="person-cell">${teacherAvatar(r,38)}<div class="pc-txt"><div class="cell-main">${esc(r.name)}</div><div class="cell-sub">${esc(r.email)}</div></div></div>`},
          {key:'branch',label:'Campus'},
          {key:'cls',label:'Classes',render:r=>esc((r.classNames||[r.cls]).map(stageLabel).join(', '))},
          {key:'students',label:'Campus learners',num:true},
          {key:'years',label:'Experience',num:true,render:r=>r.years+' yrs'},
          {key:'rating',label:'Rating',render:r=>r.rating&&r.rating!=='—'?`<span style="display:inline-flex;align-items:center;gap:5px;font-weight:700;color:var(--ink-900)"><span style="color:var(--amber-500)">${MCIcon('star')}</span>${r.rating}</span>`:'—'},
          {key:'status',label:'Status',render:r=>UI.status(r.status)},
        ],
      });
      Pages.teachers._tid=UI.lastTableId();
      return `
        ${UI.pageHead('Teachers','Teaching staff across all campuses — classes, ratings and workload.',
          `<button class="btn btn-ghost" id="tExp">${MCIcon('download')} Export</button>
           <button class="btn btn-primary" id="tAdd">${MCIcon('plus')} Add Teacher</button>`)}
        <div class="grid cards-4" style="margin-bottom:20px">
          ${UI.statCard({icon:'teachers',tint:'t-teal',label:'Total Staff',value:F(totalStaff),deltaHtml:`<span class="delta flat">${F(newThisMonth)} joined this month</span>`})}
          ${UI.statCard({icon:'learners',tint:'t-purple',label:'Learners per Staff',value:learnersPerStaff.toFixed(1),deltaHtml:`<span class="delta flat">${F(Number(stats.activeLearners||0))} active learners</span>`})}
          ${UI.statCard({icon:'briefcase',tint:'t-amber',label:'Avg Experience',value:averageExperience.toFixed(1)+' yrs',deltaHtml:`<span class="delta flat">from staff records</span>`})}
          ${UI.statCard({icon:'attendance',tint:'t-green',label:'Attendance Entries',value:F(attendanceEntries),deltaHtml:`<span class="delta flat">captured this month</span>`})}
        </div>
        <div class="card">
          <div class="card-head"><div><h3>Teacher directory</h3></div><span class="spacer"></span>
            <div class="toolbar" style="margin:0"><div class="input-wrap" style="min-width:220px">${MCIcon('search')}<input id="tQ" placeholder="Search teachers…"></div></div></div>
          <div class="card-body" style="padding:0;padding-top:8px">${tbl}</div>
        </div>`;
    },
    mount(root){
      root.querySelector('#tQ').addEventListener('input',e=>UI.tableFilter(Pages.teachers._tid,e.target.value));
      root.querySelector('#tExp').addEventListener('click',()=>UI.downloadCSV('mobsie-teachers.csv',
        ['Teacher','Email','Campus','Class','Learners','Experience (yrs)','Rating','Status'],
        DB.teachers.map(t=>[t.name,t.email,t.branch,(t.classNames||[t.cls]).map(stageLabel).join(', '),t.students,t.years,t.rating,t.status])));
      root.querySelector('#tAdd').addEventListener('click',()=>UI.modal({
        title:'Add Teacher',
        body:`<div class="field"><label>Full name</label><input type="text" data-f="name" placeholder="Full name"></div>
          <div class="form-row">
            <div class="field"><label>Campus</label><select data-f="branch">${DB.liveBranches().map(b=>`<option>${esc(b.name)}</option>`).join('')}</select></div>
            <div class="field"><label>Primary class</label><select data-f="grade">${DB.GRADES.map(g=>`<option>${g}</option>`).join('')}</select></div>
          </div>
          <div class="field"><label>Second class (optional)</label><select data-f="secondaryClass"><option value="">No second class</option>${DB.GRADES.map(g=>`<option>${g}</option>`).join('')}</select></div>
          <div class="field"><label>Email</label><input type="email" data-f="email" placeholder="name@mobsie.co.za"></div>
          <div class="form-row">
            <div class="field"><label>Phone</label><input type="tel" data-f="phone" placeholder="082 555 0182"></div>
            <div class="field"><label>Experience (years)</label><input type="number" data-f="years" value="0" min="0" max="80"></div>
          </div>
          <div class="field"><label>Profile image</label>
            <label class="file-picker">${MCIcon('upload')}<strong>Choose a profile photo</strong><span data-file-name>PNG or JPG, up to 5 MB</span>
              <input type="file" data-f="image" accept="image/png,image/jpeg">
            </label>
          </div>${teacherDetailsFields()}${teacherDocumentFields()}`,
        foot:`<button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-primary" data-s>Add & Invite</button>`,
        mount(r,close){
          const imageInput=r.querySelector('[data-f="image"]');
          imageInput.addEventListener('change',()=>{
            const file=imageInput.files[0];
            r.querySelector('[data-file-name]').textContent=file?file.name:'PNG or JPG, up to 5 MB';
          });
          r.querySelector('[data-x]').addEventListener('click',close);
          r.querySelector('[data-s]').addEventListener('click',async()=>{
            const v=UI.formVals(r);
            const file=imageInput.files[0];
            if(!v.name||!v.email||!file){UI.toast('Name, email and profile image are required','alert');return;}
            if(file.size>5*1024*1024){UI.toast('Profile image must be smaller than 5 MB','alert');return;}
            const branch=DB.branches.find(x=>x.name===v.branch);
            if(!branch){UI.toast('Select a valid campus','alert');return;}
            try{
              const imageData=await fileData(file);
              const classNames=[v.grade,v.secondaryClass].filter((value,index,array)=>value&&array.indexOf(value)===index);
              const created=await MobsieApi.mutate('/api/team',{method:'POST',body:JSON.stringify({
                branchId:branch.id,name:v.name,title:v.grade,classNames,yearsExperience:+v.years||0,isPrincipal:false,
                contactEmail:v.email,contactPhone:v.phone||'',idNumber:v.idNumber||'',dateOfBirth:v.dateOfBirth||'',
                residentialAddress:v.residentialAddress||'',emergencyContactName:v.emergencyContactName||'',emergencyContactPhone:v.emergencyContactPhone||'',
                employmentType:v.employmentType||'',employmentStartDate:v.employmentStartDate||'',qualifications:v.qualifications||'',
                professionalRegistrationNumber:v.professionalRegistrationNumber||'',notes:v.notes||'',imageData
              })});
              const member=created.data[0];
              const teacher={id:member.id,name:v.name,email:v.email,phone:v.phone||'',
              school:DB.SCHOOL_NAME,schoolId:'sch-1',branch:v.branch,grade:v.grade,cls:v.grade+' A',
              classNames:member.classNames||classNames,students:0,years:+v.years||0,rating:'—',status:'Active',imageUrl:member.imageUrl,
              idNumber:v.idNumber||'',dateOfBirth:v.dateOfBirth||'',residentialAddress:v.residentialAddress||'',emergencyContactName:v.emergencyContactName||'',emergencyContactPhone:v.emergencyContactPhone||'',employmentType:v.employmentType||'',employmentStartDate:v.employmentStartDate||'',qualifications:v.qualifications||'',professionalRegistrationNumber:v.professionalRegistrationNumber||'',notes:v.notes||'',documents:[]};
              await uploadTeacherDocuments(teacher,r);DB.teachers.unshift(teacher);
            const b=DB.branches.find(x=>x.name===v.branch); if(b) b.teachers++;
            DB.log('Added teacher',v.name+' — '+v.branch,'ok');
              DB.recount(); DB.save();
              close();UI.toast(v.name+' saved with Cloudinary image');App.refresh();
            }catch(error){UI.toast(error.message,'alert');}
          });
        }
      }));
    }
  };
})();
