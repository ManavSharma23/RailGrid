import { ArrowRight, Ban, Calendar, Ticket, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTrainStore } from '../store/useTrainStore';

export function MyBookingsDrawer() {
  const isOpen = useTrainStore((s) => s.isBookingsDrawerOpen);
  const setOpen = useTrainStore((s) => s.setBookingsDrawerOpen);
  const myBookings = useTrainStore((s) => s.myBookings);
  const isLoading = useTrainStore((s) => s.isLoadingBookings);
  const cancelBooking = useTrainStore((s) => s.cancelBooking);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const [cancellingPnr, setCancellingPnr] = useState<string | null>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (isOpen && !dlg.open) {
      dlg.showModal();
    } else if (!isOpen && dlg.open) {
      dlg.close();
    }
  }, [isOpen]);

  const handleCancel = async (pnr: string) => {
    setCancellingPnr(pnr);
    try {
      await cancelBooking(pnr);
    } finally {
      setCancellingPnr(null);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="bookings-drawer-title"
      onCancel={(e) => {
        e.preventDefault();
        setOpen(false);
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) setOpen(false);
      }}
      className="ml-auto mr-0 my-0 h-full max-h-none w-full max-w-lg border-l border-[#E2DDD3] bg-[#F7F5F0] p-0 text-[#18181B]"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-[#E2DDD3] bg-white px-5 py-4">
          <div className="flex items-center gap-2">
            <Ticket className="h-4 w-4 text-[#1E3A5F]" strokeWidth={1.5} />
            <h1 id="bookings-drawer-title" className="text-base font-bold text-[#18181B]">
              My Bookings
            </h1>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close bookings drawer"
            className="rounded p-1 text-[#57534E] hover:bg-[#EFECE6] hover:text-[#18181B]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {isLoading ? (
            <p className="text-xs text-[#57534E]">Loading ticket ledger...</p>
          ) : myBookings.length === 0 ? (
            <div className="rounded-md border border-[#E2DDD3] bg-white p-6 text-center">
              <p className="text-sm font-semibold text-[#18181B]">No reservations yet</p>
              <p className="mt-1 text-xs text-[#57534E]">
                Select any available berth on the 2D blueprint to hold and confirm a PNR.
              </p>
            </div>
          ) : (
            myBookings.map((b) => {
              const isConfirmed = b.status === 'CONFIRMED';
              return (
                <article
                  key={b.pnr}
                  className="rounded-md border border-[#E2DDD3] bg-white p-4"
                >
                  <div className="flex items-start justify-between gap-2 border-b border-[#E2DDD3] pb-2.5">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="tabular-mono text-xs font-bold text-[#1E3A5F]">
                          PNR {b.pnr}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            isConfirmed
                              ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
                              : 'border-[#D6D3D1] bg-[#E7E5E4] text-[#78716C]'
                          }`}
                        >
                          {b.status}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-[#18181B]">
                        <span className="tabular-mono mr-1.5 text-[#1E3A5F]">
                          {b.train_number}
                        </span>
                        {b.train_name}
                      </p>
                    </div>

                    {isConfirmed && (
                      <button
                        type="button"
                        disabled={cancellingPnr === b.pnr}
                        onClick={() => handleCancel(b.pnr)}
                        className="inline-flex items-center gap-1 rounded border border-[#B91C1C]/30 bg-[#FEF2F2] px-2.5 py-1 text-xs font-semibold text-[#B91C1C] transition-colors hover:bg-[#FEE2E2] disabled:opacity-50"
                      >
                        <Ban className="h-3 w-3" strokeWidth={1.5} />
                        {cancellingPnr === b.pnr ? 'Cancelling...' : 'Cancel Ticket'}
                      </button>
                    )}
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534E]">
                    <span className="inline-flex items-center gap-1 font-medium text-[#18181B]">
                      <span className="tabular-mono">{b.from_station_code}</span>
                      <ArrowRight className="h-3 w-3 text-[#57534E]" strokeWidth={1.5} />
                      <span className="tabular-mono">{b.to_station_code}</span>
                    </span>
                    <span className="tabular-mono inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3" strokeWidth={1.5} />
                      {b.journey_date}
                    </span>
                  </div>

                  <div className="mt-2.5 space-y-1 rounded bg-[#F7F5F0] p-2.5">
                    {b.passengers.map((p) => (
                      <div
                        key={p.seat_number}
                        className="flex items-center justify-between text-xs"
                      >
                        <span className="font-medium text-[#18181B]">
                          {p.passenger_name}{' '}
                          <span className="text-[#57534E]">({p.passenger_age}y)</span>
                        </span>
                        <span className="tabular-mono font-semibold text-[#1E3A5F]">
                          {b.coach_code} / Seat {p.seat_number} ({p.berth_type})
                        </span>
                      </div>
                    ))}
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </dialog>
  );
}
