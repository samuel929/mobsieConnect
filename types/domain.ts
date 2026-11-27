export type Role = "PRINCIPAL" | "TEACHER";

export type SessionUser = {
  id: string;
  tenantId: string;
  branchId: string | null;
  email: string;
  name: string;
  role: Role;
};

export type ApiSuccess<T> = {
  ok: true;
  data: T;
  meta?: {
    nextCursor?: string | null;
    total?: number;
    page?: number;
    pageSize?: number;
    totalPages?: number;
    integration?: Record<string, unknown>;
  };
};

export type ApiFailure = {
  ok: false;
  error: {
    code: string;
    message: string;
    fieldErrors?: Record<string, string[]>;
    requestId?: string;
  };
};

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export type Branch = {
  id: string;
  name: string;
  schoolGrade: "Grade A" | "Grade B";
  slug: string;
  city: string;
  region: string;
  address: string;
  phone: string;
  email: string;
  imageUrl: string | null;
  principalName: string | null;
  principalPhone: string | null;
  learnerCount: number;
  teacherCount: number;
  attendanceRate: number;
  status: "ACTIVE" | "COMING_SOON" | "INACTIVE";
  createdAt: string;
};

export type TeamMember = {
  id: string;
  branchId: string;
  branchName: string;
  name: string;
  title: string;
  classNames?: string[];
  bio: string | null;
  yearsExperience: number;
  imageUrl: string;
  isPrincipal: boolean;
  contactEmail: string | null;
  contactPhone: string | null;
  idNumber?: string | null;
  dateOfBirth?: string | null;
  residentialAddress?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  employmentType?: string | null;
  employmentStartDate?: string | null;
  qualifications?: string | null;
  professionalRegistrationNumber?: string | null;
  notes?: string | null;
  documents?: Array<{
    id: string;
    kind: string;
    originalName: string;
    mimeType: string;
    bytes: number;
    uploadedAt: string;
  }>;
  createdAt: string;
};
