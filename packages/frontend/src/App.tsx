import { Routes, Route, Navigate } from 'react-router-dom';
import Landing from './pages/Landing';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import RecordDetail from './pages/RecordDetail';
import UploadRecord from './pages/UploadRecord';
import FamilyGroup from './pages/FamilyGroup';
import MemberDashboard from './pages/MemberDashboard';
import DietAdvisor from './pages/DietAdvisor';
import Emergency from './pages/Emergency';
import Reports from './pages/Reports';
import Appointments from './pages/Appointments';
import Profile from './pages/Profile';
import About from './pages/About';
import ProtectedRoute from './components/ProtectedRoute';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard"    element={<Dashboard />} />
        <Route path="/reports"      element={<Reports />} />
        <Route path="/profile"      element={<Profile />} />
        <Route path="/about"        element={<About />} />
        <Route path="/appointments" element={<Appointments />} />
        <Route path="/records/:id"  element={<RecordDetail />} />
        <Route path="/upload"       element={<UploadRecord />} />
        <Route path="/family"       element={<FamilyGroup />} />
        <Route path="/family/:grantId" element={<MemberDashboard />} />
        <Route path="/emergency"    element={<Emergency />} />
        <Route path="/diet"         element={<DietAdvisor />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
