import { AlertTriangle, Compass, PlugZap, Search, X } from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { useTrainStore } from '../store/useTrainStore';
import type { SeatTemplate } from '../types/train';

const COACH_CLASSES = [
  { code: '3A', label: '3A / 3E / SL (72 Berths)' },
  { code: '2A', label: '2A (46 Berths)' },
  { code: '1A', label: '1A First AC (18 Berths)' },
  { code: 'CC', label: 'CC Chair Car (78 Seats)' },
];

export function SeatLookupModal() {
  const isOpen = useTrainStore((s) => s.isSeatLookupOpen);
  const setOpen = useTrainStore((s) => s.setSeatLookupOpen);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const [coachType, setCoachType] = useState('3A');
  const [seatNumber, setSeatNumber] = useState('47');
  const [result, setResult] = useState<SeatTemplate | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (isOpen && !dlg.open) {
      dlg.showModal();
      void runLookup('3A', 47);
    } else if (!isOpen && dlg.open) {
      dlg.close();
    }
  }, [isOpen]);

  const runLookup = async (ctype: string, num: number) => {
    setError(null);
    try {
      const data = await api.lookupSeat(ctype, num);
      setResult(data);
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : 'Invalid seat number');
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const num = Number.parseInt(seatNumber, 10);
    if (Number.isNaN(num) || num < 1) {
      setError('Enter a valid positive seat number');
      return;
    }
    void runLookup(coachType, num);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="seat-lookup-title"
      onCancel={(e) => {
        e.preventDefault();
        setOpen(false);
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) setOpen(false);
      }}
      className="m-auto w-full max-w-md rounded-lg border border-[#E2DDD3] bg-white p-0 text-[#18181B]"
    >
      <div className="flex items-center justify-between border-b border-[#E2DDD3] bg-[#F7F5F0] px-5 py-3.5">
        <div>
          <h1 id="seat-lookup-title" className="text-base font-bold text-[#18181B]">
            Quick Real-Seat Lookup
          </h1>
          <p className="text-xs text-[#57534E]">
            Check any ticket&apos;s berth type, bay number, and daytime rule.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close seat lookup"
          className="rounded p-1 text-[#57534E] hover:bg-[#E2DDD3]/60 hover:text-[#18181B]"
        >
          <X className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </div>

      <div className="space-y-4 p-5">
        <form onSubmit={handleSubmit} className="grid grid-cols-12 gap-2.5">
          <div className="col-span-7">
            <label htmlFor="lookup-class" className="mb-1 block text-xs font-semibold">
              Coach Class
            </label>
            <select
              id="lookup-class"
              value={coachType}
              onChange={(e) => setCoachType(e.target.value)}
              className="w-full rounded-md border border-[#E2DDD3] bg-white px-2.5 py-2 text-xs font-medium focus:border-[#1E3A5F] focus:outline-none"
            >
              {COACH_CLASSES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="col-span-3">
            <label htmlFor="lookup-seat" className="mb-1 block text-xs font-semibold">
              Seat #
            </label>
            <input
              id="lookup-seat"
              type="number"
              min={1}
              max={78}
              value={seatNumber}
              onChange={(e) => setSeatNumber(e.target.value)}
              className="tabular-mono w-full rounded-md border border-[#E2DDD3] bg-white px-2.5 py-2 text-xs font-semibold focus:border-[#1E3A5F] focus:outline-none"
            />
          </div>
          <div className="col-span-2 flex items-end">
            <button
              type="submit"
              aria-label="Look up seat"
              className="flex h-[34px] w-full items-center justify-center rounded-md bg-[#1E3A5F] text-white hover:bg-[#162C49]"
            >
              <Search className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        </form>

        {error && (
          <div className="rounded border border-[#B91C1C]/30 bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#B91C1C]">
            {error}
          </div>
        )}

        {result && (
          <div className="space-y-3 rounded-md border border-[#E2DDD3] bg-[#F7F5F0] p-4">
            <div className="flex items-center justify-between">
              <div>
                <span className="tabular-mono text-lg font-bold text-[#1E3A5F]">
                  Seat {result.seat_number}
                </span>
                <span className="ml-2 rounded border border-[#E2DDD3] bg-white px-2 py-0.5 text-xs font-semibold text-[#18181B]">
                  {coachType === 'CC' ? `${result.berth_type} · Chair Car` : `${result.berth_type} · ${result.tier}`}
                </span>
              </div>
              <span className="tabular-mono text-xs font-semibold text-[#57534E]">
                {coachType === 'CC' ? `Row ${result.bay}` : `Bay ${result.bay}`} ({result.side})
              </span>
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              <span className="inline-flex items-center gap-1 rounded border border-[#E2DDD3] bg-white px-2 py-1 text-[#18181B]">
                <Compass className="h-3.5 w-3.5 text-[#1E3A5F]" strokeWidth={1.5} />
                {result.is_window ? 'Window Position' : 'Inner Position'}
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-[#E2DDD3] bg-white px-2 py-1 text-[#18181B]">
                <PlugZap className="h-3.5 w-3.5 text-[#1E3A5F]" strokeWidth={1.5} />
                {result.has_socket ? 'Charging Socket' : 'No Direct Socket'}
              </span>
              {result.near_washroom && (
                <span className="inline-flex items-center gap-1 rounded border border-[#FCD34D] bg-[#FFFBEB] px-2 py-1 font-medium text-[#92400E]">
                  <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Near Washroom / Door
                </span>
              )}
            </div>

            <p className="border-t border-[#E2DDD3] pt-2.5 text-xs leading-relaxed text-[#57534E]">
              {result.daytime_note}
            </p>
          </div>
        )}
      </div>
    </dialog>
  );
}
