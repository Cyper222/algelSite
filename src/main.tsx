import { createRoot } from 'react-dom/client';
import { lazy, Suspense } from 'react';
import './assets/fonts.css';
import './styles/base.css';
import { startVisit } from './analytics/visit';

const ownerView = /^\/admin\/?$/.test(location.pathname);
const Page = ownerView ? lazy(() => import('./admin/AdminPanel')) : lazy(() => import('./App'));
if (!ownerView) startVisit();
createRoot(document.getElementById('root')!).render(<Suspense fallback={null}><Page/></Suspense>);
