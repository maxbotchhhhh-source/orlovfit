import { Navigate, Route, Routes } from 'react-router-dom';
import { useApp } from './context';
import Layout from './components/Layout';
import Landing from './pages/Landing';
import Privacy from './pages/Privacy';
import Thanks from './pages/Thanks';
import AdminLayout from './admin/AdminLayout';
import Login from './admin/Login';
import Cabinet from './pages/Cabinet';
import Trainer from './pages/Trainer';
import Audit from './admin/Audit';
import CrudPage, { CONFIGS } from './admin/CrudPage';

export default function App() {
  const { ready, content } = useApp();
  return (
    <Routes>
      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<Navigate to="services" replace />} />
        <Route path="login" element={<Login />} />
        <Route path="audit" element={<Audit />} />
        {Object.entries(CONFIGS).map(([k, cfg]) => <Route key={k} path={k} element={<CrudPage cfg={cfg} />} />)}
      </Route>
      <Route element={ready && !content ? <p style={{ padding: 24 }}>Не удалось загрузить данные. Обновите страницу.</p> : <Layout />}>
        <Route index element={<Landing />} />
        <Route path="cabinet" element={<Cabinet />} />
        <Route path="trainer" element={<Trainer />} />
        <Route path="privacy" element={<Privacy />} />
        <Route path="thanks" element={<Thanks />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
