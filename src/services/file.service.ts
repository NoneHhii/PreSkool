import api from './api';

export interface UploadedFileResponse {
  id: string;
  url: string;
  originalName: string;
  sizeBytes: number;
  mimeType: string;
}

export type UploadFileScope =
  | 'GENERAL'
  | 'LMS_MATERIAL'
  | 'ASSIGNMENT'
  | 'REQUEST_RESULT'
  | 'TEAMS_FILE'
  | 'PAYMENT_PROOF';

export const fileService = {
  uploadFile: async (file: File, scope: UploadFileScope = 'GENERAL') => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('scope', scope);
    const response = await api.post<{ message?: string; data: UploadedFileResponse }>(
      '/v1/files/upload',
      formData,
      {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      }
    );
    return response.data;
  },
};

export default fileService;
