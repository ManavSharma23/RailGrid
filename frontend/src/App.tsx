import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useEffect } from 'react';
import { AuthModal } from './components/AuthModal';
import { BookingSidebar } from './components/BookingSidebar';
import { Coach2DMap } from './components/Coach2DMap';
import { MyBookingsDrawer } from './components/MyBookingsDrawer';
import { Navbar } from './components/Navbar';
import { RaceSimulatorPanel } from './components/RaceSimulatorPanel';
import { RakeStrip } from './components/RakeStrip';
import { SeatInspectorCard } from './components/SeatInspectorCard';
import { SeatLookupModal } from './components/SeatLookupModal';
import { SmartFilterPanel } from './components/SmartFilterPanel';
import { TrainSearchBar } from './components/TrainSearchBar';
import { useTrainStore } from './store/useTrainStore';

export function App() {
  const hydrateAuth = useTrainStore((s) => s.hydrateAuth);
  const selectTrain = useTrainStore((s) => s.selectTrain);
  const toast = useTrainStore((s) => s.toast);
  const setToast = useTrainStore((s) => s.setToast);

  useEffect(() => {
    void (async () => {
      await hydrateAuth();
      await selectTrain('12952');
    })();
  }, [hydrateAuth, selectTrain]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(id);
  }, [toast, setToast]);

  return (
    <div className="min-h-screen bg-[#F7F5F0] text-[#18181B]">
      <Navbar />

      <main className="mx-auto max-w-[1440px] space-y-4 px-4 py-4 sm:px-6">
        <TrainSearchBar />
        <RakeStrip />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <Coach2DMap />
          </div>

          <aside aria-label="Inspector, recommender, checkout and simulator" className="space-y-4 lg:col-span-4">
            <SeatInspectorCard />
            <BookingSidebar />
            <SmartFilterPanel />
            <RaceSimulatorPanel />
          </aside>
        </div>
      </main>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-4 right-4 z-50 flex max-w-sm items-center gap-2 rounded-md border px-3.5 py-2.5 text-xs font-semibold shadow-sm ${
            toast.type === 'error'
              ? 'border-[#B91C1C]/40 bg-[#FEF2F2] text-[#B91C1C]'
              : toast.type === 'success'
                ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
                : 'border-[#E2DDD3] bg-white text-[#18181B]'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
          ) : toast.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.5} />
          ) : (
            <Info className="h-4 w-4 shrink-0 text-[#1E3A5F]" strokeWidth={1.5} />
          )}
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="rounded p-0.5 hover:bg-black/5"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      )}

      <AuthModal />
      <MyBookingsDrawer />
      <SeatLookupModal />
    </div>
  );
}

export default App;
