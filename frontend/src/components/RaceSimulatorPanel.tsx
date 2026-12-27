import { Activity, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useTrainStore } from '../store/useTrainStore';
import type { SimulateRaceResponse } from '../types/train';

export function RaceSimulatorPanel() {
  const user = useTrainStore((s) => s.user);
  const selectedTrain = useTrainStore((s) => s.selectedTrain);
  const activeCoachCode = useTrainStore((s) => s.activeCoachCode);
  const journeyDate = useTrainStore((s) => s.journeyDate);
  const fromStop = useTrainStore((s) => s.fromStop);
  const toStop = useTrainStore((s) => s.toStop);
  const coachLayout = useTrainStore((s) => s.coachLayout);
  const setAuthModalOpen = useTrainStore((s) => s.setAuthModalOpen);
  const refreshCoachLayout = useTrainStore((s) => s.refreshCoachLayout);
  const refreshTrainDetail = useTrainStore((s) => s.refreshTrainDetail);
  const fetchMyBookings = useTrainStore((s) => s.fetchMyBookings);
  const setToast = useTrainStore((s) => s.setToast);

  const [targetSeat, setTargetSeat] = useState<number>(1);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<SimulateRaceResponse | null>(null);

  useEffect(() => {
    const firstAvail = coachLayout?.seats.find((s) => s.status === 'AVAILABLE');
    if (firstAvail) {
      setTargetSeat(firstAvail.seat_number);
    }
  }, [coachLayout?.coach_code, coachLayout?.seats]);

  const handleSimulate = async () => {
    if (!selectedTrain || !activeCoachCode) return;
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    setRunning(true);
    setResult(null);
    try {
      const res = await api.simulateRace({
        train_number: selectedTrain.train_number,
        journey_date: journeyDate,
        coach_code: activeCoachCode,
        seat_number: targetSeat,
        from_stop_order: fromStop,
        to_stop_order: toStop,
        concurrency: 20,
      });
      setResult(res);
      await Promise.all([refreshCoachLayout(), refreshTrainDetail(), fetchMyBookings()]);
    } catch (err) {
      setToast({
        type: 'error',
        message: err instanceof Error ? err.message : 'Simulation failed',
      });
    } finally {
      setRunning(false);
    }
  };

  const availableSeats = coachLayout?.seats.filter((s) => s.status === 'AVAILABLE') ?? [];

  return (
    <section
      aria-label="20-request concurrency race simulator"
      className="rounded-lg border border-[#E2DDD3] bg-white p-4"
    >
      <div className="flex items-center justify-between border-b border-[#E2DDD3] pb-2">
        <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#57534E]">
          <Activity className="h-3.5 w-3.5 text-[#1E3A5F]" strokeWidth={1.5} />
          Race Condition Simulator
        </h2>
        <span className="tabular-mono text-[11px] font-semibold text-[#57534E]">20 Threads</span>
      </div>

      <p className="mt-2.5 text-xs leading-relaxed text-[#57534E]">
        Fires 20 synchronized threads at the booking transaction for one seat to verify row-level
        ACID locking (<span className="tabular-mono">1</span> confirmed,{' '}
        <span className="tabular-mono">19</span> rejected <span className="tabular-mono">409</span>).
      </p>

      <div className="mt-3 flex items-end gap-2">
        <div className="flex-1">
          <label htmlFor="race-seat-select" className="mb-1 block text-xs font-semibold text-[#18181B]">
            Target Seat
          </label>
          <select
            id="race-seat-select"
            value={targetSeat}
            onChange={(e) => setTargetSeat(Number(e.target.value))}
            className="tabular-mono w-full rounded-md border border-[#E2DDD3] bg-[#F7F5F0] px-2.5 py-1.5 text-xs font-semibold text-[#18181B] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
          >
            {availableSeats.length > 0 ? (
              availableSeats.map((s) => (
                <option key={s.seat_number} value={s.seat_number}>
                  Seat {s.seat_number} ({s.berth_type} · Bay {s.bay})
                </option>
              ))
            ) : (
              <option value={targetSeat}>Seat {targetSeat} (Booked / Held)</option>
            )}
          </select>
        </div>

        <button
          type="button"
          disabled={running || !coachLayout}
          onClick={() => void handleSimulate()}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#1E3A5F] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#162C49] disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" strokeWidth={1.5} />
          {running ? 'Running...' : 'Simulate 20 Requests'}
        </button>
      </div>

      {result && (
        <div className="mt-3 space-y-2 rounded-md border border-[#E2DDD3] bg-[#F7F5F0] p-3">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded border border-[#A7F3D0] bg-[#ECFDF5] p-2">
              <div className="tabular-mono text-base font-bold text-[#065F46]">
                {result.confirmed}
              </div>
              <div className="text-[10px] font-semibold text-[#065F46]">Confirmed</div>
            </div>
            <div className="rounded border border-[#B91C1C]/30 bg-[#FEF2F2] p-2">
              <div className="tabular-mono text-base font-bold text-[#B91C1C]">
                {result.conflicts_409}
              </div>
              <div className="text-[10px] font-semibold text-[#B91C1C]">409 Conflict</div>
            </div>
            <div className="rounded border border-[#E2DDD3] bg-white p-2">
              <div className="tabular-mono text-base font-bold text-[#18181B]">
                {result.elapsed_ms}ms
              </div>
              <div className="text-[10px] font-semibold text-[#57534E]">Elapsed</div>
            </div>
          </div>
          {result.winning_pnr && (
            <p className="tabular-mono text-center text-[11px] font-semibold text-[#1E3A5F]">
              Winning PNR: {result.winning_pnr} (Seat {result.seat_number})
            </p>
          )}
        </div>
      )}
    </section>
  );
}
