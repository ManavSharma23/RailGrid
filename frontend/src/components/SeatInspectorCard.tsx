import { AlertTriangle, Compass, Info, PlugZap, ShieldAlert } from 'lucide-react';
import { useTrainStore } from '../store/useTrainStore';

const BERTH_NAMES: Record<string, string> = {
  LB: 'Lower Berth',
  MB: 'Middle Berth',
  UB: 'Upper Berth',
  SL: 'Side Lower',
  SU: 'Side Upper',
  WS: 'Window Seat',
  MS: 'Middle Seat',
  AS: 'Aisle Seat',
};

export function SeatInspectorCard() {
  const hoveredSeat = useTrainStore((s) => s.hoveredSeat);
  const inspectedSeat = useTrainStore((s) => s.inspectedSeat);
  const activeSeat = hoveredSeat ?? inspectedSeat;

  return (
    <section
      aria-label="Seat metadata inspector"
      className="rounded-lg border border-[#E2DDD3] bg-white p-4"
    >
      <div className="flex items-center justify-between border-b border-[#E2DDD3] pb-2">
        <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#57534E]">
          <Info className="h-3.5 w-3.5 text-[#1E3A5F]" strokeWidth={1.5} />
          Seat Inspector
        </h2>
        {activeSeat && (
          <span className="tabular-mono text-xs font-bold text-[#1E3A5F]">
            Bay {activeSeat.bay} · {activeSeat.side}
          </span>
        )}
      </div>

      {!activeSeat ? (
        <p className="mt-3 text-xs text-[#57534E]">
          Hover or click any berth on the 2D coach map to inspect washroom proximity, socket
          availability, and daytime folding rules.
        </p>
      ) : (
        <div className="mt-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <div>
              <span className="tabular-mono text-lg font-bold text-[#18181B]">
                Seat {activeSeat.seat_number}
              </span>
              <span className="ml-2 text-xs font-semibold text-[#57534E]">
                {BERTH_NAMES[activeSeat.berth_type] ?? activeSeat.berth_type}
              </span>
            </div>
            <span className="tabular-mono rounded border border-[#E2DDD3] bg-[#F7F5F0] px-2 py-0.5 text-[11px] font-bold text-[#18181B]">
              {activeSeat.status}
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 rounded border border-[#E2DDD3] bg-[#F7F5F0] px-2 py-0.5 font-medium text-[#18181B]">
              <Compass className="h-3 w-3 text-[#1E3A5F]" strokeWidth={1.5} />
              {activeSeat.is_window ? 'Window' : 'Inner'}
            </span>
            <span className="inline-flex items-center gap-1 rounded border border-[#E2DDD3] bg-[#F7F5F0] px-2 py-0.5 font-medium text-[#18181B]">
              <PlugZap className="h-3 w-3 text-[#1E3A5F]" strokeWidth={1.5} />
              {activeSeat.has_socket ? 'Socket Available' : 'No Direct Socket'}
            </span>
            {activeSeat.near_washroom && (
              <span className="inline-flex items-center gap-1 rounded border border-[#FCD34D] bg-[#FFFBEB] px-2 py-0.5 font-semibold text-[#92400E]">
                <AlertTriangle className="h-3 w-3" strokeWidth={1.5} />
                Near Washroom
              </span>
            )}
            {activeSeat.is_emergency_window && (
              <span className="inline-flex items-center gap-1 rounded border border-[#B91C1C]/30 bg-[#FEF2F2] px-2 py-0.5 font-semibold text-[#B91C1C]">
                <ShieldAlert className="h-3 w-3" strokeWidth={1.5} />
                Emergency Window Bay
              </span>
            )}
          </div>

          <p className="text-xs leading-relaxed text-[#57534E]">{activeSeat.daytime_note}</p>
        </div>
      )}
    </section>
  );
}
