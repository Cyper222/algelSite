import { createRoot } from 'react-dom/client';
import { lazy, Suspense } from 'react';
import './assets/fonts.css';
import './styles/base.css';
import { startVisit } from './analytics/visit';
import { backendOrigin } from './analytics/endpoint';

const ownerView = location.pathname.replace(/\/$/, '') === import.meta.env.BASE_URL + 'admin';
if (ownerView && backendOrigin) {
  // The owner's first-party session belongs to the backend host.
  location.replace(backendOrigin + '/admin');
} else {
  const Page = ownerView ? lazy(() => import('./admin/AdminPanel')) : lazy(() => import('./App'));
  if (!ownerView) startVisit();
  createRoot(document.getElementById('root')!).render(<Suspense fallback={null}><Page/></Suspense>);
}
