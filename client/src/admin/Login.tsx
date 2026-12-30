import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context';
import AuthPanel from '../components/AuthPanel';

export const homeFor = (role: string): string => (role === 'trainer' ? '/trainer' : role === 'client' ? '/cabinet' : '/admin/services');

export default function Login() {
  const { user } = useApp();
  const nav = useNavigate();
  useEffect(() => { if (user) nav(homeFor(user.role), { replace: true }); }, [user, nav]);
  return (<><h1 className="page-title">Вход</h1><AuthPanel /></>);
}
