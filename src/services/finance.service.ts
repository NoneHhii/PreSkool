import api from './api';

export interface TuitionConfigData {
  academicYear: string;
  semester: number;
  pricePerCredit: number;
  majorId?: string;
  cohort?: string;
}

export interface GenerateInvoiceData {
  studentId: string;
  academicYear: string;
  semester: number;
  dueDate: string;
  extraFees?: { name: string; amount: number }[];
}

export interface GenerateInvoicesBatchData {
  academicYear: string;
  semester: number;
  dueDate: string;
  cohort?: string;
  majorId?: string;
  extraFees?: { name: string; amount: number }[];
}

export interface PaymentData {
  invoiceId: string;
  amount: number;
  paymentMethod: 'BANK_TRANSFER' | 'MOMO' | 'VNPAY' | 'CASH';
  transactionRef?: string;
}

export const financeService = {
  getConfigs: (params?: {
    academicYear?: string;
    semester?: number;
    cohort?: string;
    majorId?: string;
  }) => {
    return api.get('/v1/finance/configs', { params });
  },

  createConfig: (data: TuitionConfigData) => {
    return api.post('/v1/finance/configs', data);
  },

  updateConfig: (id: string, data: Partial<TuitionConfigData>) => {
    return api.put(`/v1/finance/configs/${id}`, data);
  },

  deleteConfig: (id: string) => {
    return api.delete(`/v1/finance/configs/${id}`);
  },

  getInvoices: (params?: {
    studentId?: string;
    academicYear?: string;
    semester?: number;
    status?: string;
    cohort?: string;
    majorId?: string;
  }) => {
    return api.get('/v1/finance/invoices', { params });
  },

  generateInvoice: (data: GenerateInvoiceData) => {
    return api.post('/v1/finance/invoices/generate', data);
  },

  generateInvoicesBatch: (data: GenerateInvoicesBatchData) => {
    return api.post('/v1/finance/invoices/generate-batch', data);
  },

  processPayment: (data: PaymentData) => {
    return api.post('/v1/finance/payments', data);
  },
};
