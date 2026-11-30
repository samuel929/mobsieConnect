(function () {
  async function request(path, options = {}) {
    const response = await fetch(path, {
      credentials: 'include',
      // Dashboard data must always represent Neon, especially for timetables
      // which are also consumed by the Expo parent app.
      cache: options.cache || 'no-store',
      ...options,
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.ok) {
      const error = new Error(body.error?.message || `Request failed (${response.status})`);
      error.code = body.error?.code || '';
      error.fieldErrors = body.error?.fieldErrors || null;
      error.requestId = body.error?.requestId || response.headers.get('X-Request-Id') || '';
      throw error;
    }
    return body;
  }

  const statusLabel = (value) =>
    String(value || '')
      .toLowerCase()
      .split('_')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');

  const stageLabel = (value) => {
    const normalized = String(value || '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!normalized) return '';
    const stage = normalized.match(/^stage\s*(\d+)(?:\s+stage\s*\1)?$/i);
    if (stage) return `Stage ${stage[1]}`;
    if (/^grade\s*r(?:\s+grade\s*r)?$/i.test(normalized)) return 'Grade R';
    return normalized.charAt(0).toUpperCase() + normalized.slice(1).toLowerCase();
  };

  const schoolGradeForBranch = (branchName) => {
    const value = String(branchName || '').trim();
    if (!value || value === '—') return '—';
    return /soshanguve/i.test(value) ? 'Grade A' : 'Grade B';
  };

  const PERSISTED_MODELS = [
    'schools', 'branches', 'teachers', 'parents', 'learners', 'applications', 'appCounts',
    'waitingList', 'invoices', 'conversations', 'newsletters', 'pushLog',
    'albums', 'products', 'ordersList', 'documentsList', 'adminUsers', 'rolePerms',
    'auditLog', 'events', 'counters', 'customCal', 'homeworkList', 'docFolders', 'reportRuns',
  ];

  let saveTimer;
  let saveInFlight = Promise.resolve();
  function installRemotePersistence() {
    if (window.DB.__remotePersistenceInstalled) return;
    const localSave = window.DB.save.bind(window.DB);
    window.DB.save = function save() {
      localSave();
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        const state = Object.fromEntries(PERSISTED_MODELS.map((key) => [key, window.DB[key]]));
        saveInFlight = saveInFlight
          .catch(() => undefined)
          .then(() => request('/api/control-centre/state', {
            method: 'PUT',
            body: JSON.stringify({ state }),
          }))
          .catch((error) => window.UI?.toast(`Database sync failed: ${error.message}`, 'error'));
      }, 250);
    };
    window.DB.flush = () => saveInFlight;
    window.DB.__remotePersistenceInstalled = true;
  }

  async function load() {
    const session = window.MobsieSession;
    if (!session || !window.DB) return;
    const tenant = session.tenantId;
    const principal = session.role === 'PRINCIPAL';
    const stored = await request('/api/control-centre/state').catch(() => null);

    const calls = [
      request(`/api/branches?tenantId=${encodeURIComponent(tenant)}&limit=100`),
      request('/api/students?limit=100'),
      request(`/api/academics?year=${new Date().getFullYear()}&limit=200`),
      request('/api/events?from=2020-01-01T00:00:00.000Z&to=2035-01-01T00:00:00.000Z&limit=250'),
      request('/api/daily-activities'),
      request('/api/roles'),
    ];
    if (principal) {
      calls.push(
        request('/api/parents?limit=500'),
        request(`/api/team?tenantId=${encodeURIComponent(tenant)}&limit=100&includePrivate=1`),
        request('/api/applications?limit=100'),
        request('/api/deregistrations?limit=500'),
        request('/api/shop/products?limit=100'),
        request('/api/shop/orders?limit=100'),
        request('/api/mobile-admin/feedback?limit=500'),
        request('/api/parents/stats'),
        request('/api/team/stats'),
        request('/api/students/stats'),
        request('/api/attendance/stats'),
        request('/api/reports/stats'),
        request('/api/users'),
        request('/api/documents?limit=500'),
        request('/api/newsletters'),
        request('/api/payments?limit=1000'),
        request('/api/invoices'),
        request('/api/dashboard-notifications'),
        request('/api/mobile-admin/messages?limit=500'),
        request(`/api/statements?period=${new Date().toISOString().slice(0,7)}`),
        request(`/api/applications/stats?period=${new Date().toISOString().slice(0,7)}`),
        request(`/api/shop/stats?period=${new Date().toISOString().slice(0,7)}`),
        request('/api/mobile-admin/push'),
      );
    }
    const results = await Promise.allSettled(calls);
    window.DB.apiHealth={
      checkedAt:new Date().toISOString(),
      successful:results.filter(result=>result.status==='fulfilled').length,
      total:results.length,
      core:results.slice(0,6).every(result=>result.status==='fulfilled'),
      attendance:results[16]?.status==='fulfilled',
      payments:results[21]?.status==='fulfilled',
      events:results[3]?.status==='fulfilled',
    };
    const successful = results.map((result) => (result.status === 'fulfilled' ? result.value.data : null));
    let [branches, students, academics, events, dailyActivities, roleData, parents, team, applications, deregistrations, products, orders, feedback, parentStats, teamStats, learnerStats, attendanceStats, reportStats, users, documents, newsletters, payments, invoices, dashboardNotifications, dashboardMessages,statements,applicationStats,shopStats,pushHistory] = successful;
    if (!principal) {
      const scopedResults=await Promise.allSettled([
        request('/api/parents?limit=500'),
        request('/api/mobile-admin/messages?limit=500'),
      ]);
      parents=scopedResults[0].status==='fulfilled'?scopedResults[0].value.data:null;
      dashboardMessages=scopedResults[1].status==='fulfilled'?scopedResults[1].value.data:null;
    }

    if (Array.isArray(branches)) {
      window.DB.branches = branches.map((branch) => ({
        id: branch.id,
        schoolId: 'sch-1',
        school: window.DB.SCHOOL_NAME,
        name: branch.name,
        city: branch.city,
        region: branch.region,
        principal: branch.principalName || 'To be appointed',
        principalEmail: branch.principalEmail || '',
        principalPhone: branch.principalPhone || '',
        students: branch.learnerCount || 0,
        teachers: branch.teacherCount || 0,
        applications: branch.applicationCount || 0,
        phone: branch.phone || '',
        email: branch.email || '',
        address: branch.address || '',
        imageUrl: branch.imageUrl,
        schoolGrade: branch.schoolGrade || schoolGradeForBranch(branch.name),
        status: branch.status === 'COMING_SOON' ? 'Coming Soon' : statusLabel(branch.status),
        createdAt: branch.createdAt || '',
        since: new Date(branch.createdAt).getFullYear().toString(),
      }));
    }
    if (Array.isArray(students)) {
      window.DB.learners = students.map((student) => ({
        id: student.id,
        applicationId: student.applicationId || '',
        branchId: student.branchId || '',
        name: student.name,
        school: window.DB.SCHOOL_NAME,
        schoolId: 'sch-1',
        branch: student.branchName,
        schoolGrade: schoolGradeForBranch(student.branchName),
        grade: stageLabel(student.grade),
        cls: stageLabel(student.className),
        parent: student.parentName,
        dateOfBirth:student.dateOfBirth,
        age:student.dateOfBirth?Math.max(0,Math.floor((Date.now()-new Date(student.dateOfBirth).getTime())/31557600000)):'',
        onboardingProfile:student.onboardingProfile||{},
        photoConsent: typeof student.photoConsent === 'boolean' ? student.photoConsent : null,
        attendance: student.attendanceRate,
        fees: '—',
        status: statusLabel(student.enrollmentStatus),
        createdAt: student.createdAt || '',
      }));
    }
    if (Array.isArray(parents)) {
      window.DB.parents = parents.map((parent) => ({
        id: parent.id,
        name: parent.name,
        email: parent.email,
        phone: parent.phone || '',
        school: window.DB.SCHOOL_NAME,
        schoolId: 'sch-1',
        branch: parent.branchName || 'Not assigned',
        branchId: parent.branchId || '',
        classNames: Array.isArray(parent.classNames) ? parent.classNames.map(stageLabel) : [],
        children: Number(parent.children || 0),
        applications: Number(parent.applications || 0),
        balance: 0,
        status: parent.isActive === false ? 'Inactive' : 'Active',
        lastLogin: parent.lastLoginAt ? new Date(parent.lastLoginAt).toLocaleString('en-ZA') : 'Never',
        joined: parent.createdAt ? new Date(parent.createdAt).toLocaleDateString('en-ZA', { month: 'short', year: 'numeric' }) : '',
      }));
    }
    if (parentStats) {
      window.DB.parentStats = parentStats;
      window.DB.totals.parents = Number(parentStats.totalParents || 0);
    }
    if (academics) window.DB.academicRecords = academics;
    if (Array.isArray(team)) {
      window.DB.teachers = team.map((member) => ({
        id: member.id,
        name: member.name,
        email: member.contactEmail || '',
        phone: member.contactPhone || '',
        school: window.DB.SCHOOL_NAME,
        schoolId: 'sch-1',
        branch: member.branchName,
        grade: member.title,
        cls: member.title,
        classNames: Array.isArray(member.classNames)&&member.classNames.length?member.classNames:[member.title],
        students: Number(member.studentCount || 0),
        years: member.yearsExperience,
        rating: '—',
        status: 'Active',
        imageUrl: member.imageUrl,
        createdAt: member.createdAt,
        idNumber:member.idNumber||'',dateOfBirth:member.dateOfBirth||'',residentialAddress:member.residentialAddress||'',
        emergencyContactName:member.emergencyContactName||'',emergencyContactPhone:member.emergencyContactPhone||'',
        employmentType:member.employmentType||'',employmentStartDate:member.employmentStartDate||'',
        qualifications:member.qualifications||'',professionalRegistrationNumber:member.professionalRegistrationNumber||'',
        notes:member.notes||'',documents:Array.isArray(member.documents)?member.documents:[],
      }));
    }
    if (teamStats) {
      window.DB.teamStats = teamStats;
      window.DB.totals.teachers = Number(teamStats.totalStaff || 0);
    }
    if (learnerStats) {
      window.DB.learnerStats=learnerStats;
      window.DB.totals.students=Number(learnerStats.totalLearners||0);
    }
    if (attendanceStats) {
      window.DB.attendanceStats=attendanceStats;
      const branchAttendance=Array.isArray(attendanceStats.branches)?attendanceStats.branches:[];
      const attendanceByBranch=new Map(branchAttendance.map(row=>[String(row?.id||''),Number(row?.percentage)]));
      const currentBranches=Array.isArray(window.DB.branches)?window.DB.branches:[];
      currentBranches.forEach(branch=>{
        const percentage=attendanceByBranch.get(String(branch.id));
        branch.attendance=Number.isFinite(percentage)?Math.max(0,Math.min(100,percentage)):0;
      });
    }
    if (reportStats) window.DB.reportStats=reportStats;
    if (users) {
      window.DB.adminUsers=users.map((account)=>({
        id:account.id,name:account.name,email:account.email,
        role:account.dashboardRoleName||(account.role==='PRINCIPAL'?'Principal':'Teacher'),roleValue:account.role,
        dashboardRoleId:account.dashboardRoleId||'',roleColor:account.dashboardRoleColor||'',
        branchId:account.branchId||'',teamMemberId:account.teamMemberId||'',className:stageLabel(account.className),classNames:(account.classNames||[account.className]).filter(Boolean).map(stageLabel),
        scope:[account.branchName,...(account.classNames||[account.className]).filter(Boolean).map(stageLabel)].filter(Boolean).join(' · ')||'Entire school group',
        last:account.lastLoginAt?new Date(account.lastLoginAt).toLocaleString('en-ZA'):'Never',
        status:account.isActive?'Active':'Suspended',
      }));
    }
    if (Array.isArray(documents)) {
      const formatBytes=(bytes)=>{
        const size=Number(bytes||0);
        return size>=1024*1024?`${(size/1024/1024).toFixed(1)} MB`:`${Math.max(1,Math.round(size/1024))} KB`;
      };
      window.DB.documentsList=documents.map((document)=>({
        id:document.id,name:document.name,folder:document.folder,size:formatBytes(document.bytes),
        bytes:Number(document.bytes||0),mimeType:document.mimeType,by:document.ownerName,
        date:new Date(document.createdAt).toLocaleDateString('en-ZA'),shared:document.sharedWith,
        url:document.fileUrl,publicId:document.publicId,branchId:document.branchId||'',branchName:document.branchName||'',
      }));
    }
    if (Array.isArray(newsletters)) {
      window.DB.newsletters=newsletters.map((newsletter)=>({
        id:newsletter.id,title:newsletter.title,subject:newsletter.title,body:newsletter.body||'',message:newsletter.body||'',
        audience:newsletter.audience||'All campuses',sent:newsletter.publishedAt?new Date(newsletter.publishedAt).toLocaleString('en-ZA'):'',
        publishedAt:newsletter.publishedAt,recipients:0,openRate:0,status:String(newsletter.status||'SENT').toLowerCase()==='draft'?'Draft':'Sent',content:newsletter.content||{},
      }));
    }
    if (principal || Array.isArray(dashboardMessages)) {
      if (principal) {
      // Payments are authoritative financial records. Never retain seed data or
      // browser-created rows when the live endpoint is empty or unavailable.
      window.DB.payments=(Array.isArray(payments)?payments:[]).map((payment)=>({
        id:payment.payFastPaymentId||payment.merchantPaymentId,
        merchantPaymentId:payment.merchantPaymentId,
        payFastPaymentId:payment.payFastPaymentId||'',
        parent:payment.payerName||'Parent',
        payerEmail:payment.payerEmail||'',
        child:payment.childName||'',
        description:payment.description||'Payment',
        paymentType:payment.paymentType||'',
        school:window.DB.SCHOOL_NAME,
        schoolId:'sch-1',
        branch:payment.branchName||'Not assigned',
        branchId:payment.branchId||'',
        amount:Number(payment.grossCents||0)/100,
        fee:Number(payment.feeCents||0)/100,
        net:Number(payment.netCents||0)/100,
        method:payment.method||'PayFast',
        methodCode:payment.methodCode||'',
        date:new Date(payment.paidAt||payment.createdAt).toLocaleString('en-ZA'),
        paidAt:payment.paidAt||'',
        createdAt:payment.createdAt||'',
        status:statusLabel(payment.status),
        ref:payment.applicationReference||'',
      }));
      window.DB.invoices=(Array.isArray(invoices)?invoices:[]).map((invoice)=>({
        dbId:invoice.id,id:invoice.invoiceNumber,parentAccountId:invoice.parentAccountId,
        parent:invoice.parentName,parentEmail:invoice.parentEmail||'',school:window.DB.SCHOOL_NAME,
        branch:invoice.branchName||'Not assigned',branchId:invoice.branchId||'',desc:invoice.description,
        amount:Number(invoice.amountCents||0)/100,issued:invoice.issuedOn,due:invoice.dueOn,
        status:statusLabel(invoice.status),paidAt:invoice.paidAt||'',createdAt:invoice.createdAt||'',
      }));
      window.DB.dashboardNotifications=Array.isArray(dashboardNotifications)?dashboardNotifications:[];
      window.DB.statements=statements&&Array.isArray(statements.rows)?statements:{period:new Date().toISOString().slice(0,7),rows:[]};
      window.DB.applicationStats=applicationStats&&applicationStats.totals?applicationStats:null;
      window.DB.shopStats=shopStats||null;
      }
      const conversationMap=new Map();
      (Array.isArray(dashboardMessages)?dashboardMessages:[]).forEach((message)=>{
        const id=message.parentAccountId;if(!id)return;
        const conversation=conversationMap.get(id)||{id,parentAccountId:id,who:message.parentName||message.parentEmail||'Parent',unread:0,msgs:[]};
        conversation.msgs.push(message);
        if(String(message.senderType).toUpperCase()==='PARENT'&&!message.readAt)conversation.unread+=1;
        conversationMap.set(id,conversation);
      });
      window.DB.conversations=Array.from(conversationMap.values());
    }
    if(roleData?.roles){
      const permissions=roleData.permissions||[];
      window.DB.rolePerms={perms:permissions,roles:roleData.roles.map(role=>({
        id:role.id,name:role.name,color:role.color,users:Number(role.users||0),isSystem:Boolean(role.isSystem),
        grants:permissions.map(permission=>(role.permissions||[]).includes(permission)?1:0),
      }))};
      window.DB.roleStats=roleData.stats||{grantedPermissions:0,changesThisMonth:0};
      window.DB.currentRole=roleData.currentRole;
      window.DB.currentPermissions=roleData.currentRole?.permissions||[];
    }
    if(principal){
      window.DB.pushLog=(pushHistory&&Array.isArray(pushHistory.rows)?pushHistory.rows:[]).map(notification=>({
        id:notification.id,title:notification.title,body:notification.body,message:notification.body,
        audience:notification.audience||'All campuses',
        time:new Date(notification.scheduledAt||notification.sentAt||notification.createdAt).toLocaleString('en-ZA'),
        delivered:Number(notification.delivered||0),opened:Number(notification.opened||0),failed:Number(notification.failed||0),
        status:statusLabel(notification.status),
      }));
      window.DB.pushStats=pushHistory.stats||{notifications:0,delivered:0,opened:0,scheduled:0};
    }
    if (Array.isArray(applications)) {
      window.DB.applications = applications.map((application) => ({
        // Keep the UUID for API mutations; the reference remains the display id.
        dbId: application.id,
        id: application.reference,
        child: application.childName,
        parent: application.parentName,
        email: application.parentEmail,
        phone: application.parentPhone,
        school: window.DB.SCHOOL_NAME,
        schoolId: 'sch-1',
        branch: application.branchName || application.preferences?.branchName || '—',
        preferences: application.preferences || null,
        schoolType: application.preferences?.schoolType || null,
        schoolGrade: schoolGradeForBranch(application.branchName || application.preferences?.branchName),
        applicationType: application.applicationType || 'NEW',
        registrationFeeWaived: Boolean(application.registrationFeeWaived),
        childHasDisability: Boolean(application.childHasDisability),
        disabilityDetails: application.disabilityDetails || '',
        grade: stageLabel(application.currentGrade),
        status: statusLabel(application.status),
        date: new Date(application.createdAt).toLocaleDateString('en-ZA'),
        createdAt: application.createdAt || '',
        submittedAt: application.submittedAt || '',
        approvedAt: application.approvedAt || '',
        docs: application.documentCount,
        consentSignedCount: Number(application.consentSignedCount || 0),
        consentFormsComplete: Number(application.consentSignedCount || 0) >= 5,
        lastConsentSignedAt: application.lastConsentSignedAt || '',
        photoConsent: typeof application.photoConsent === 'boolean' ? application.photoConsent : null,
      }));
      const waitlisted = applications
        .filter((application) => application.status === 'WAITLISTED')
        .map((application) => ({
          id: application.id,
          applicationId: application.id,
          reference: application.reference,
          child: application.childName,
          parent: application.parentName,
          school: window.DB.SCHOOL_NAME,
          schoolId: 'sch-1',
          branch: application.branchName || application.preferences?.branchName || 'Not assigned',
          branchId: application.branchId || application.preferences?.branchId || '',
          grade: stageLabel(application.currentGrade),
          waitlistedAt: application.waitlistedAt || application.submittedAt || application.createdAt,
          priority: application.waitingListPriority || 'Standard',
        }))
        .sort((left, right) => {
          const priority = Number(right.priority === 'Sibling') - Number(left.priority === 'Sibling');
          if (priority) return priority;
          return new Date(left.waitlistedAt).getTime() - new Date(right.waitlistedAt).getTime();
        })
        .map((item, index) => ({ ...item, position: index + 1 }));
      const now = new Date();
      const placedThisMonth = applications.filter((application) => {
        if (!application.approvedAt || !['APPROVED', 'ENROLLED'].includes(application.status)) return false;
        const approvedAt = new Date(application.approvedAt);
        return approvedAt.getFullYear() === now.getFullYear() && approvedAt.getMonth() === now.getMonth();
      }).length;
      const averageWaitDays = waitlisted.length
        ? waitlisted.reduce((total, item) => total + Math.max(0, (now.getTime() - new Date(item.waitlistedAt).getTime()) / 86400000), 0) / waitlisted.length
        : 0;
      window.DB.waitingList = waitlisted;
      window.DB.waitingListStats = {
        placedThisMonth,
        averageWaitWeeks: averageWaitDays / 7,
      };
      window.DB.counters.pendingReview = applications.filter((item) => item.status === 'PENDING_REVIEW').length;
      const applicationStatuses=['PENDING_REVIEW','DOCUMENTS_REQUIRED','INTERVIEW_SCHEDULED','APPROVED','REJECTED'];
      window.DB.appCounts=applicationStatuses.map(status=>applications.filter(item=>item.status===status).length);
    }
    if (Array.isArray(deregistrations)) {
      window.DB.deregistrations = deregistrations.map((item) => ({
        id: item.id,
        studentId: item.studentId,
        learner: item.studentName || 'Unknown learner',
        parent: item.parentName || 'Unknown parent',
        email: item.parentEmail || '',
        phone: item.parentPhone || '',
        school: window.DB.SCHOOL_NAME,
        schoolId: 'sch-1',
        branch: item.branchName || 'Not assigned',
        branchId: item.branchId || '',
        lastDay: item.lastDayOfAttendance || '',
        removalDate: item.removalScheduledFor || '',
        reason: statusLabel(item.reason),
        comments: item.comments || '',
        status: statusLabel(item.status),
        applicationId: item.applicationId || '',
        applicationReference: item.applicationReference || '',
        dateOfBirth: item.dateOfBirth || '',
        grade: stageLabel(item.grade || item.applicationGrade),
        className: stageLabel(item.className),
        enrollmentStatus: statusLabel(item.enrollmentStatus || (String(item.status).toUpperCase()==='COMPLETED'?'DEREGISTERED':'ENROLLED')),
        gender: statusLabel(item.gender || ''),
        applicationType: statusLabel(item.applicationType || ''),
        applicationSubmittedAt: item.applicationSubmittedAt || '',
        submittedAt: item.submittedAt || '',
      }));
    }
    if (Array.isArray(events)) {
      window.DB.apiEvents = events;
      window.DB.events = events.map((event) => {
        const date = new Date(event.startsAt);
        return {
          mo: date.toLocaleString('en', { month: 'short' }).toUpperCase(),
          dy: String(date.getDate()),
          name: event.title,
          sub: event.branchName || event.audience,
          time: event.allDay ? 'All day' : date.toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' }),
          tint: 't-orange',
          people: 0,
        };
      });
    }
    if (Array.isArray(dailyActivities)) window.DB.dailyActivities = dailyActivities;
    if (Array.isArray(products)) {
      const hues=['#F97316','#16A34A','#7C3AED','#2563EB','#0D9488','#DB2777'];
      window.DB.products=products.map((product,index)=>({
        id:product.id,name:product.name,cat:product.category,price:Number(product.price),
        stock:product.stock,sold:product.sold,
        status:product.status==='HIDDEN'?'Hidden':product.status==='OUT_OF_STOCK'?'Out of Stock':product.stock<20?'Low Stock':'Active',
        imageUrl:product.imageUrl,colors:product.colors||[],branchIds:product.branchIds||[],branchNames:product.branchNames||[],hue:hues[index%hues.length],
      }));
    }
    if (Array.isArray(orders)) {
      const labels={PROCESSING:'Processing',READY_FOR_COLLECTION:'Ready for Collection',COLLECTED:'Collected',CANCELLED:'Cancelled'};
      window.DB.ordersList=orders.map((order)=>({
        dbId:order.id,id:order.reference,parent:order.parentName,school:order.branchName||window.DB.SCHOOL_NAME,
        items:order.items,total:Number(order.total),date:new Date(order.createdAt).toLocaleDateString('en-ZA'),
        status:labels[order.status]||statusLabel(order.status),
      }));
    }
    if (Array.isArray(feedback)) {
      const feedbackStatus = { NEW: 'New', OPEN: 'New', READ: 'Read', RESOLVED: 'Responded' };
      window.DB.feedback = feedback.map((item) => ({
        id: item.id,
        who: item.parentName || 'Parent',
        school: item.branchName || window.DB.SCHOOL_NAME,
        topic: statusLabel(item.category || 'GENERAL'),
        text: item.message || '',
        rating: Number(item.rating || 0),
        status: feedbackStatus[item.status] || statusLabel(item.status || 'NEW'),
        reply: item.reply || '',
        repliedAt: item.repliedAt || '',
        repliedByName: item.repliedByName || 'Mobsie Kids',
        date: item.createdAt
          ? new Date(item.createdAt).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })
          : '',
      }));
    }
    // The normalized feeds seed a new tenant. Once dashboard state exists, its
    // modal edits are authoritative so a reload cannot undo a saved action.
    if (stored?.data?.state) {
      Object.entries(stored.data.state).forEach(([key, value]) => {
        if (PERSISTED_MODELS.includes(key) && !['branches','teachers','parents','learners','applications','waitingList','payments','invoices','products','ordersList','feedback','documentsList','newsletters','pushLog','rolePerms'].includes(key)) window.DB[key] = value;
      });
    }
    // Saved control-centre state may predate the Mobsie Connect rename.
    // Keep mutable school details while enforcing the current product name.
    if (Array.isArray(window.DB.schools)) {
      window.DB.schools.forEach((school) => {
        school.name = window.DB.SCHOOL_NAME;
        school.initials = 'MC';
      });
    }
    if (Array.isArray(window.DB.branches)) {
      window.DB.branches.forEach((branch) => { branch.school = window.DB.SCHOOL_NAME; });
    }
    window.DB.recount();
    installRemotePersistence();
    if (!stored?.data) window.DB.save();
  }

  async function mutate(path, options = {}) {
    return request(path, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    });
  }

  window.MobsieApi = { request, mutate, load, models: PERSISTED_MODELS };
})();
