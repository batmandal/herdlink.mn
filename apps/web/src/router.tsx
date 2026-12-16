import { lazy } from 'react';
import { createRootRoute, createRoute, createRouter, Outlet, redirect } from '@tanstack/react-router';
import { ApiError, meQuery, queryClient } from './api';
import { Shell } from './components/Shell';
import { Login, Register } from './pages/Auth';
import { Home } from './pages/Home';

// less-used pages load on demand
const Animals = lazy(() => import('./pages/Animals'));
const Water = lazy(() => import('./pages/Water'));
const Settings = lazy(() => import('./pages/Settings'));

const root = createRootRoute({ component: Outlet });

const guestOnly = async () => {
  const me = await queryClient.fetchQuery(meQuery).catch(() => null);
  if (me) throw redirect({ to: '/' });
};
const login = createRoute({ getParentRoute: () => root, path: '/login', component: Login, beforeLoad: guestOnly });
const register = createRoute({ getParentRoute: () => root, path: '/register', component: Register, beforeLoad: guestOnly });

const app = createRoute({
  getParentRoute: () => root, id: 'app', component: Shell,
  beforeLoad: async () => {
    try { await queryClient.ensureQueryData(meQuery); }
    catch (e) { if (e instanceof ApiError && e.status === 401) throw redirect({ to: '/login' }); throw e; }
  },
});
const home = createRoute({ getParentRoute: () => app, path: '/', component: Home });
const animals = createRoute({ getParentRoute: () => app, path: '/animals', component: Animals });
const water = createRoute({ getParentRoute: () => app, path: '/water', component: Water });
const settings = createRoute({ getParentRoute: () => app, path: '/settings', component: Settings });

export const router = createRouter({
  routeTree: root.addChildren([login, register, app.addChildren([home, animals, water, settings])]),
  defaultPreload: 'intent',
});
declare module '@tanstack/react-router' { interface Register { router: typeof router } }
