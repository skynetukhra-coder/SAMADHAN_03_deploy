import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Link } from 'react-router-dom';
import Header from './components/Header';
import Footer from './components/Footer';
import Welcome from './pages/Welcome';
import Login from './pages/Login';
import Register from './pages/Register';
import Feedback from './pages/Feedback';
import BoDashboard from './pages/BoDashboard';
import AaoDashboard from './pages/AaoDashboard';
import UserDashboard from './pages/UserDashboard';
import AdminDashboard from './pages/AdminDashboard';
import { getRoleFromDesignation, getStoredToken, getStoredUser } from './utils/auth';

function ProtectedRoute({ allowedRoles, children }) {
  const token = getStoredToken();
  const user = getStoredUser();

  if (!token || !user) {
    return <Navigate to="/login" replace />;
  }

  const role = getRoleFromDesignation(user.designation);
  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

function NotFound() {
  return (
    <div className="flex-grow flex flex-col items-center justify-center py-16 px-4 text-center">
      <div className="bg-white rounded-2xl shadow-xl border border-gray-200 p-10 max-w-md w-full glass-card">
        <p className="text-5xl font-extrabold text-govBlue font-mono mb-3">404</p>
        <h2 className="text-2xl font-extrabold text-govBlue font-serif mb-2">Page Not Found</h2>
        <p className="text-gray-600 text-sm font-semibold mb-6">
          The page you requested does not exist on the SAMADHAN portal.
        </p>
        <Link
          to="/"
          className="inline-block bg-govBlue hover:bg-govBlue-dark text-white font-bold py-3 px-6 rounded-lg text-xs uppercase tracking-wider shadow transition duration-200"
        >
          Back to Home
        </Link>
      </div>
    </div>
  );
}

function App() {
  return (
    <Router>
      <div className="min-h-screen flex flex-col relative bg-transparent">
        <div className="watermark-bg" />
        <Header />

        <main className="flex-1 flex flex-col w-full">
          <Routes>
            <Route path="/" element={<Welcome />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/feedback" element={<Feedback />} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute allowedRoles={['BO', 'ADMIN']}>
                  <BoDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/bo_dashboard"
              element={
                <ProtectedRoute allowedRoles={['BO', 'ADMIN']}>
                  <BoDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/aao_dashboard"
              element={
                <ProtectedRoute allowedRoles={['AAO', 'ADMIN']}>
                  <AaoDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/user_dashboard"
              element={
                <ProtectedRoute allowedRoles={['USER', 'ADMIN']}>
                  <UserDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin_dashboard"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <AdminDashboard />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </main>

        <Footer />
      </div>
    </Router>
  );
}

export default App;
