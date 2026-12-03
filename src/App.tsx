import React, { useEffect } from 'react';
import './App.css';
import { ThemeProvider } from './contexts/ThemeContext';
import { AcademicTermProvider } from './contexts/AcademicTermContext';
import LoginPage from './page/auth/login.tsx';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Dashboard from './page/dashboard/Dashboard.tsx';
import Profile from './page/profile/Profile.tsx';
import { connectSocket, disconnectSocket, updateSocketAuthToken } from './services/socket';
import { clearAppStorage } from './services/api';

// Helper to verify user authentication status safely
const isAuthenticated = (): boolean => {
  try {
    const token = localStorage.getItem('token');
    const user = localStorage.getItem('user');
    return Boolean(token && user && JSON.parse(user));
  } catch {
    return false;
  }
};

// Route Guard for protected pages (Dashboard, Profile)
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  if (!isAuthenticated()) {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};

// Route Guard for public-only pages (Login)
const PublicRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  if (isAuthenticated()) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
};

function App() {
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token) {
      connectSocket(token);
    }

    const handleStorageSync = (e: StorageEvent) => {
      if (e.key !== 'token' && e.key !== 'accessToken' && e.key !== 'user') return;

      if (e.newValue === null) {
        disconnectSocket();
        clearAppStorage();
        if (window.location.pathname !== '/') {
          window.location.replace('/');
        }
        return;
      }

      if (e.newValue !== e.oldValue) {
        // Token refresh nền ở tab khác: chỉ cập nhật socket, không reload tab này.
        if ((e.key === 'token' || e.key === 'accessToken') && e.newValue) {
          updateSocketAuthToken(e.newValue);
          return;
        }
        if (e.key === 'user') {
          try {
            const oldUser = e.oldValue ? JSON.parse(e.oldValue) : null;
            const newUser = JSON.parse(e.newValue);
            if (oldUser?.id && newUser?.id && oldUser.id === newUser.id && oldUser.role === newUser.role) {
              return;
            }
          } catch {
            // proceed to reload
          }
        }
        disconnectSocket();
        window.location.reload();
      }
    };

    window.addEventListener('storage', handleStorageSync);
    return () => {
      window.removeEventListener('storage', handleStorageSync);
    };
  }, []);

  return (
    <ThemeProvider>
      <AcademicTermProvider>
        <BrowserRouter>
          <Routes>
            <Route
              path="/"
              element={
                <PublicRoute>
                  <LoginPage />
                </PublicRoute>
              }
            />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <Profile />
                </ProtectedRoute>
              }
            />
            {/* Catch-all redirect */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AcademicTermProvider>
    </ThemeProvider>
  );
}

export default App;
