import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Car, Moon, Sun, LogOut, LayoutDashboard, ShieldCheck } from 'lucide-react';
import { useLogoutMutation } from '../app/apiSlice.js';
import { loggedOut, selectIsStaff } from '../features/auth/authSlice.js';
import { api } from '../app/apiSlice.js';
import { useTheme } from '../utils/theme.js';

const linkCls = ({ isActive }) =>
  `rounded-lg px-3 py-1.5 text-sm font-semibold transition ${isActive ? 'bg-ink-900 text-white dark:bg-volt-400 dark:text-ink-900' : 'text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-ink-700'}`;

export default function Layout() {
  const user = useSelector((s) => s.auth.user);
  const staff = useSelector(selectIsStaff);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [logout] = useLogoutMutation();
  const [dark, toggle] = useTheme();

  const onLogout = async () => {
    await logout().catch(() => {});
    dispatch(loggedOut());
    dispatch(api.util.resetApiState());
    navigate('/login');
  };

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/85 backdrop-blur dark:border-ink-600 dark:bg-ink-900/85">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3">
          <Link to="/" className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-volt-400 text-ink-900"><Car className="h-5 w-5" /></span>
            FleetIQ
          </Link>
          <nav className="flex flex-1 flex-wrap items-center gap-1">
            <NavLink to="/" end className={linkCls}>Vehicles</NavLink>
            {user && <NavLink to="/my-bookings" className={linkCls}>My trips</NavLink>}
            {user && !staff && <NavLink to="/kyc" className={linkCls}>KYC</NavLink>}
            {staff && (
              <>
                <NavLink to="/ops" end className={linkCls}><span className="inline-flex items-center gap-1"><LayoutDashboard className="h-4 w-4" />Command center</span></NavLink>
                <NavLink to="/ops/bookings" className={linkCls}>Bookings</NavLink>
                {user?.role === 'admin' && <NavLink to="/ops/vehicles" className={linkCls}>Manage fleet</NavLink>}
                {user?.role === 'admin' && <NavLink to="/ops/branches" className={linkCls}>Branches</NavLink>}
                {user?.role === 'admin' && <NavLink to="/ops/users" className={linkCls}>Users</NavLink>}
                <NavLink to="/ops/kyc" className={linkCls}><span className="inline-flex items-center gap-1"><ShieldCheck className="h-4 w-4" />KYC queue</span></NavLink>
                <NavLink to="/ops/tools" className={linkCls}>Fleet tools</NavLink>
              </>
            )}
          </nav>
          <button className="btn-ghost !px-2.5" onClick={toggle} aria-label="Toggle theme">{dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}</button>
          {user ? (
            <div className="flex items-center gap-2">
              <div className="hidden text-right text-xs leading-tight sm:block">
                <div className="font-semibold">{user.name}</div>
                <div className="text-slate-500">{user.role}</div>
              </div>
              <button className="btn-ghost" onClick={onLogout}><LogOut className="h-4 w-4" /> Sign out</button>
            </div>
          ) : (
            <Link to="/login" className="btn-primary">Sign in</Link>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
