import api from './api';

export interface ImportResponse {
  message: string;
  total: number;
  success: number;
  failed: number;
  successRows: any[];
  errors: any[];
}

export interface UserProfile {
  id: string;
  username: string;
  email: string;
  role: string;
  status: string;
  profile?: {
    fullName?: string;
    phone?: string;
    dateOfBirth?: string;
    gender?: string;
    address?: string;
    avatarUrl?: string;
  };
  student?: {
    id?: string;
    studentCode?: string;
    cohort?: string;
    status?: string;
    majorId?: string;
    major?: { id: string; code: string; name: string } | null;
    homeroomClassId?: string;
    homeroomClass?: {
      id: string;
      code: string;
      name: string;
      advisor?: {
        id?: string;
        teacherCode?: string;
        fullName?: string;
        email?: string;
        phone?: string;
      } | null;
    } | null;
    enrollmentDate?: string | null;
  } | null;
  teacher?: {
    id?: string;
    userId?: string;
    teacherCode?: string;
    specialization?: string;
    facultyId?: string;
    departmentId?: string;
    academicDegree?: 'BACHELOR' | 'MASTER' | 'PHD' | 'ASSOC_PROF' | 'PROFESSOR' | string;
    position?: 'LECTURER' | 'HEAD_OF_DEPARTMENT' | 'VICE_DEAN' | 'DEAN' | string;
    contractType?: 'FULL_TIME' | 'VISITING' | string;
    maxTeachingHours?: number;
    faculty?: { id: string; code: string; name: string };
    department?: { id: string; code: string; name: string } | string;
    qualifiedCourses?: Array<{
      id: string;
      teacherId: string;
      courseId: string;
      course: { id: string; code: string; name: string; credits: number };
    }>;
  } | null;
}

export interface ProfileResponse {
  message: string;
  data: UserProfile;
}

export interface UpdateProfileRequest {
  fullName?: string;
  phone?: string;
  dateOfBirth?: string;
  gender?: string;
  address?: string;
  avatarUrl?: string;
}

export interface ChangePasswordRequest {
  oldPassword?: string;
  newPassword?: string;
}

export interface BaseResponse {
  message: string;
}

export const userService = {
  importUsers: async (file: File): Promise<ImportResponse> => {
    const formData = new FormData();
    formData.append('file', file);

    const response = await api.post<ImportResponse>('/users/import', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });

    return response.data;
  },

  importStudents: async (file: File, enrollmentYear?: string): Promise<ImportResponse> => {
    const formData = new FormData();
    formData.append('file', file);
    if (enrollmentYear) {
      formData.append('enrollmentYear', enrollmentYear);
    }

    const response = await api.post<ImportResponse>('/users/import-students', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });

    return response.data;
  },

  importTeachers: async (file: File): Promise<ImportResponse> => {
    const formData = new FormData();
    formData.append('file', file);

    const response = await api.post<ImportResponse>('/users/import-teachers', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });

    return response.data;
  },

  downloadTeachersTemplate: async (): Promise<void> => {
    const response = await api.get('/users/import-teachers/template', {
      responseType: 'blob',
    });
    const blob = new Blob([response.data], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'import_teachers_template.xlsx';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },

  getMe: async (): Promise<ProfileResponse> => {
    const response = await api.get<ProfileResponse>('/users/me');
    return response.data;
  },

  updateProfile: async (data: UpdateProfileRequest): Promise<ProfileResponse> => {
    const response = await api.put<ProfileResponse>('/users/me', data);
    return response.data;
  },

  changePassword: async (data: ChangePasswordRequest): Promise<BaseResponse> => {
    const response = await api.put<BaseResponse>('/users/me/password', data);
    return response.data;
  },
};
