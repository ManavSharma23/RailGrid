import { CheckCircle2, Clock, Copy, Printer, TicketCheck, Trash2 } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useTrainStore } from '../store/useTrainStore';

function parseUtcDate(iso: string): number {
  const hasZone = /[Zz]|[+-]\d{2}:?\d{2}$/.test(iso);
  return Date.parse(hasZone ? iso : `${iso}Z`);
}

function formatCountdown(secondsLeft: number): string {
  const clamped = Math.max(0, secondsLeft);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function BookingSidebar() {
  const user = useTrainStore((s) => s.user);
  const selectedTrain = useTrainStore((s) => s.selectedTrain);
  const activeCoachCode = useTrainStore((s) => s.activeCoachCode);
  const journeyDate = useTrainStore((s) => s.journeyDate);
  const fromStop = useTrainStore((s) => s.fromStop);
  const toStop = useTrainStore((s) => s.toStop);
  const coachLayout = useTrainStore((s) => s.coachLayout);
  const selectedSeats = useTrainStore((s) => s.selectedSeats);
  const holdExpiresAt = useTrainStore((s) => s.holdExpiresAt);
  const lastReceipt = useTrainStore((s) => s.lastReceipt);
  const clearLastReceipt = useTrainStore((s) => s.clearLastReceipt);
  const confirmBooking = useTrainStore((s) => s.confirmBooking);
  const refreshCoachLayout = useTrainStore((s) => s.refreshCoachLayout);
  const refreshTrainDetail = useTrainStore((s) => s.refreshTrainDetail);

  const [passengers, setPassengers] = useState<
    Record<number, { name: string; age: string }>
  >({});
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);
  const [copiedPnr, setCopiedPnr] = useState(false);

  // Sync passenger input map when selectedSeats changes
  useEffect(() => {
    setPassengers((prev) => {
      const next: Record<number, { name: string; age: string }> = {};
      selectedSeats.forEach((seatNum, idx) => {
        next[seatNum] = prev[seatNum] ?? {
          name: idx === 0 && user ? user.full_name : '',
          age: idx === 0 ? '32' : '28',
        };
      });
      return next;
    });
  }, [selectedSeats, user]);

  // Live 1-second hold countdown timer
  useEffect(() => {
    if (!holdExpiresAt || selectedSeats.length === 0) {
      setSecondsLeft(0);
      return;
    }
    const update = () => {
      const diffSec = Math.floor((parseUtcDate(holdExpiresAt) - Date.now()) / 1000);
      setSecondsLeft(Math.max(0, diffSec));
      if (diffSec <= 0) {
        void refreshCoachLayout();
        void refreshTrainDetail();
      }
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [holdExpiresAt, selectedSeats.length, refreshCoachLayout, refreshTrainDetail]);

  const handleReleaseAll = async () => {
    if (!selectedTrain || !activeCoachCode || selectedSeats.length === 0) return;
    await api.releaseHolds({
      train_number: selectedTrain.train_number,
      journey_date: journeyDate,
      coach_code: activeCoachCode,
      seat_numbers: selectedSeats,
      from_stop_order: fromStop,
      to_stop_order: toStop,
    });
    await Promise.all([refreshCoachLayout(), refreshTrainDetail()]);
  };

  const handleConfirm = async (e: FormEvent) => {
    e.preventDefault();
    if (selectedSeats.length === 0) return;
    setSubmitting(true);
    try {
      const payload = selectedSeats.map((seatNum) => {
        const entry = passengers[seatNum] ?? { name: user?.full_name ?? 'Passenger', age: '30' };
        return {
          seat_number: seatNum,
          passenger_name: entry.name.trim() || user?.full_name || 'Passenger',
          passenger_age: Math.max(1, Math.min(120, Number.parseInt(entry.age, 10) || 30)),
        };
      });
      await confirmBooking(payload);
    } finally {
      setSubmitting(false);
    }
  };

  const seatMetaByNum = new Map(coachLayout?.seats.map((s) => [s.seat_number, s]) ?? []);

  return (
    <section
      aria-label="Booking summary and checkout"
      className="rounded-lg border border-[#E2DDD3] bg-white p-4"
    >
      <div className="flex items-center justify-between border-b border-[#E2DDD3] pb-2">
        <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#57534E]">
          <TicketCheck className="h-3.5 w-3.5 text-[#1E3A5F]" strokeWidth={1.5} />
          Booking Summary
        </h2>
        {selectedSeats.length > 0 && holdExpiresAt && (
          <span className="tabular-mono inline-flex items-center gap-1 rounded border border-[#FCD34D] bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-bold text-[#92400E]">
            <Clock className="h-3 w-3" strokeWidth={1.5} />
            {formatCountdown(secondsLeft)}
          </span>
        )}
      </div>

      {/* Confirmed Ticket Receipt */}
      {lastReceipt && selectedSeats.length === 0 && (
        <div className="mt-3 rounded-md border border-[#A7F3D0] bg-[#ECFDF5] p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#065F46]">
                <CheckCircle2 className="h-4 w-4" strokeWidth={1.5} />
                Reservation Confirmed
              </span>
              <p className="tabular-mono mt-1 text-sm font-bold text-[#18181B]">
                PNR: {lastReceipt.pnr}
              </p>
            </div>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(lastReceipt.pnr);
                  setCopiedPnr(true);
                  setTimeout(() => setCopiedPnr(false), 1500);
                }}
                aria-label="Copy PNR"
                className="rounded border border-[#A7F3D0] bg-white p-1.5 text-[#065F46] hover:bg-[#F7F5F0]"
              >
                <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                aria-label="Print ticket receipt"
                className="rounded border border-[#A7F3D0] bg-white p-1.5 text-[#065F46] hover:bg-[#F7F5F0]"
              >
                <Printer className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            </div>
          </div>
          {copiedPnr && (
            <p className="mt-1 text-[11px] font-semibold text-[#065F46]">PNR copied to clipboard</p>
          )}
          <div className="mt-2 space-y-1 border-t border-[#A7F3D0] pt-2 text-xs text-[#18181B]">
            <p className="font-semibold">
              <span className="tabular-mono mr-1">{lastReceipt.train_number}</span>
              {lastReceipt.train_name}
            </p>
            <p className="tabular-mono text-[11px] text-[#57534E]">
              {lastReceipt.from_station_code} → {lastReceipt.to_station_code} ·{' '}
              {lastReceipt.journey_date} · Coach {lastReceipt.coach_code}
            </p>
            {lastReceipt.passengers.map((p) => (
              <p key={p.seat_number} className="tabular-mono text-[11px]">
                Seat {p.seat_number} ({p.berth_type}) — {p.passenger_name} ({p.passenger_age}y)
              </p>
            ))}
          </div>
          <button
            type="button"
            onClick={clearLastReceipt}
            className="mt-2.5 text-[11px] font-semibold text-[#065F46] underline"
          >
            Dismiss receipt
          </button>
        </div>
      )}

      {selectedSeats.length === 0 ? (
        !lastReceipt && (
          <p className="mt-3 text-xs text-[#57534E]">
            No seats currently held. Click any green berth on the 2D blueprint (or apply a Smart
            Group recommendation) to lock seats for 5 minutes.
          </p>
        )
      ) : (
        <form onSubmit={handleConfirm} className="mt-3 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#18181B]">
              Holding {selectedSeats.length} seat(s) in{' '}
              <span className="tabular-mono text-[#1E3A5F]">{activeCoachCode}</span>
            </span>
            <button
              type="button"
              onClick={() => void handleReleaseAll()}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B91C1C] hover:underline"
            >
              <Trash2 className="h-3 w-3" strokeWidth={1.5} />
              Release all
            </button>
          </div>

          <div className="space-y-2">
            {selectedSeats.map((seatNum) => {
              const meta = seatMetaByNum.get(seatNum);
              const formRow = passengers[seatNum] ?? { name: '', age: '30' };
              return (
                <div
                  key={seatNum}
                  className="rounded border border-[#E2DDD3] bg-[#F7F5F0] p-2.5"
                >
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="tabular-mono font-bold text-[#1E3A5F]">
                      Seat {seatNum} ({meta?.berth_type ?? 'SEAT'})
                    </span>
                    <span className="tabular-mono text-[11px] text-[#57534E]">
                      Bay {meta?.bay ?? '-'}
                    </span>
                  </div>
                  <div className="grid grid-cols-12 gap-2">
                    <input
                      type="text"
                      required
                      minLength={2}
                      placeholder="Passenger name"
                      aria-label={`Passenger name for seat ${seatNum}`}
                      value={formRow.name}
                      onChange={(e) =>
                        setPassengers((prev) => ({
                          ...prev,
                          [seatNum]: { ...formRow, name: e.target.value },
                        }))
                      }
                      className="col-span-8 rounded border border-[#E2DDD3] bg-white px-2.5 py-1.5 text-xs text-[#18181B] focus:border-[#1E3A5F] focus:outline-none"
                    />
                    <input
                      type="number"
                      required
                      min={1}
                      max={120}
                      placeholder="Age"
                      aria-label={`Passenger age for seat ${seatNum}`}
                      value={formRow.age}
                      onChange={(e) =>
                        setPassengers((prev) => ({
                          ...prev,
                          [seatNum]: { ...formRow, age: e.target.value },
                        }))
                      }
                      className="tabular-mono col-span-4 rounded border border-[#E2DDD3] bg-white px-2 py-1.5 text-xs text-[#18181B] focus:border-[#1E3A5F] focus:outline-none"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-[#1E3A5F] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#162C49] disabled:opacity-60"
          >
            {submitting ? 'Confirming Transaction...' : 'Confirm Booking (Generate PNR)'}
          </button>
        </form>
      )}
    </section>
  );
}
