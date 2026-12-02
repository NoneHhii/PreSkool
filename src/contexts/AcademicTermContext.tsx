import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { academicService } from '../services/academic.service';

export interface AcademicTermItem {
  id: string;
  code?: string;
  academicYear: string;
  semester: number;
  name: string;
  startDate?: string;
  endDate?: string;
  phase?: string;
  isCurrent?: boolean;
}

interface AcademicTermContextType {
  terms: AcademicTermItem[];
  activeTerm: AcademicTermItem | null;
  selectedAcademicYear: string;
  selectedSemester: number;
  setSelectedTerm: (academicYear: string, semester: number) => void;
  refreshTerms: () => Promise<void>;
}

const DEFAULT_YEAR = '2026-2027';
const DEFAULT_SEMESTER = 1;

const AcademicTermContext = createContext<AcademicTermContextType>({
  terms: [],
  activeTerm: null,
  selectedAcademicYear: DEFAULT_YEAR,
  selectedSemester: DEFAULT_SEMESTER,
  setSelectedTerm: () => {},
  refreshTerms: async () => {},
});

const STORAGE_KEY = 'preskool_active_term';

export const AcademicTermProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [terms, setTerms] = useState<AcademicTermItem[]>([]);
  const [selectedAcademicYear, setSelectedAcademicYear] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.academicYear) return String(parsed.academicYear);
      }
    } catch {
      // ignore
    }
    return DEFAULT_YEAR;
  });
  const [selectedSemester, setSelectedSemester] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.semester) return Number(parsed.semester);
      }
    } catch {
      // ignore
    }
    return DEFAULT_SEMESTER;
  });

  const refreshTerms = useCallback(async () => {
    const token = localStorage.getItem('token');
    if (!token) return;
    try {
      const res = await academicService.getTerms().catch(() => null);
      const raw = res?.data;
      const list: AcademicTermItem[] = Array.isArray(raw) ? raw : [];
      if (list.length > 0) {
        setTerms(list);
        const current = list.find((t) => t.isCurrent) || list[0];
        const saved = localStorage.getItem(STORAGE_KEY);
        if (!saved && current) {
          setSelectedAcademicYear(current.academicYear);
          setSelectedSemester(Number(current.semester || 1));
        }
      }
    } catch {
      // keep defaults
    }
  }, []);

  useEffect(() => {
    void refreshTerms();
    const handleAuthRefresh = () => {
      void refreshTerms();
    };
    window.addEventListener('preskool:user-updated', handleAuthRefresh);
    return () => window.removeEventListener('preskool:user-updated', handleAuthRefresh);
  }, [refreshTerms]);

  const setSelectedTerm = useCallback((academicYear: string, semester: number) => {
    setSelectedAcademicYear(academicYear);
    setSelectedSemester(Number(semester || 1));
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ academicYear, semester: Number(semester || 1) })
      );
    } catch {
      // ignore
    }
  }, []);

  const activeTerm =
    terms.find(
      (t) => t.academicYear === selectedAcademicYear && Number(t.semester) === selectedSemester
    ) ||
    terms.find((t) => t.isCurrent) ||
    null;

  return (
    <AcademicTermContext.Provider
      value={{
        terms,
        activeTerm,
        selectedAcademicYear,
        selectedSemester,
        setSelectedTerm,
        refreshTerms,
      }}
    >
      {children}
    </AcademicTermContext.Provider>
  );
};

export const useAcademicTerm = () => useContext(AcademicTermContext);
