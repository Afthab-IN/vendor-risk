import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import { useStore } from './state/store';

const FrontPage = lazy(() => import('./views/FrontPage'));
const Register = lazy(() => import('./views/Register'));
const VendorPage = lazy(() => import('./views/VendorPage'));
const NewVendor = lazy(() => import('./views/NewVendor'));
const Baas = lazy(() => import('./views/Baas'));
const Calendar = lazy(() => import('./views/Calendar'));
const DataFlow = lazy(() => import('./views/DataFlow'));
const Board = lazy(() => import('./views/Board'));
const NotFound = lazy(() => import('./views/NotFound'));

function Loading() {
  return (
    <div className="loading" role="status" aria-live="polite">
      <span className="loading-rule" aria-hidden="true" />
      Setting the register
    </div>
  );
}

export function App() {
  const store = useStore();
  return (
    <Shell>
      {store.status === 'loading' ? (
        <Loading />
      ) : store.status === 'error' ? (
        <div className="notice notice-error" role="alert">
          <h1>The demo could not start</h1>
          <p>{store.error}</p>
        </div>
      ) : (
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<FrontPage />} />
            <Route path="/vendors" element={<Register />} />
            <Route path="/vendors/new" element={<NewVendor />} />
            <Route path="/vendors/:id" element={<VendorPage />} />
            <Route path="/baa" element={<Baas />} />
            <Route path="/calendar" element={<Calendar />} />
            <Route path="/data-flow" element={<DataFlow />} />
            <Route path="/board" element={<Board />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      )}
    </Shell>
  );
}
