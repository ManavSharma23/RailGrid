import { AlertTriangle, Compass, Info, PlugZap, ShieldAlert } from 'lucide-react';
import { useTrainStore } from '../store/useTrainStore';
import type { OccupiedSegment, SeatItem, TrainStop } from '../types/train';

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

type LegState = 'AVAILABLE' | 'HELD' | 'BOOKED';

function getLegState(
  segments: OccupiedSegment[],
  legFrom: number,
  legTo: number,
): LegState {
  let state: LegState = 'AVAILABLE';
  for (const seg of segments) {
    if (seg.from_seq < legTo && seg.to_seq > legFrom) {
      if (seg.kind === 'BOOKED') return 'BOOKED';
      state = 'HELD';
    }
  }
  return state;
}

function buildTimelineSummary(
  activeSeat: SeatItem,
  stops: TrainStop[],
  fromStop: number,
  toStop: number,
): string {
  const segments = activeSeat.occupied_segments ?? [];
  const totalLegs = Math.max(1, stops.length - 1);
  if (segments.length === 0) {
    return `Free across all ${totalLegs} legs`;
  }

  const fromStation = stops.find((s) => s.stop_order === fromStop);
  const toStation = stops.find((s) => s.stop_order === toStop);
  const selectedLabel =
    fromStation && toStation
      ? `${fromStation.station_code} → ${toStation.station_code}`
      : 'selected leg';

  const bookedParts = segments
    .filter((s) => s.kind === 'BOOKED')
    .map((s) => `${s.from_code} → ${s.to_code}`);
  const heldParts = segments
    .filter((s) => s.kind !== 'BOOKED')
    .map((s) => `${s.from_code} → ${s.to_code}`);

  const occupiedSummary = [
    bookedParts.length > 0 ? `Booked: ${bookedParts.join(', ')}` : null,
    heldParts.length > 0 ? `Held: ${heldParts.join(', ')}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const statusPart =
    activeSeat.status === 'AVAILABLE'
      ? `Free for your leg (${selectedLabel})`
      : activeSeat.status === 'SELECTED'
        ? `Held by you (${selectedLabel})`
        : `Unavailable for ${selectedLabel}`;

  return `${occupiedSummary} · ${statusPart}`;
}

export function SeatInspectorCard() {
  const hoveredSeat = useTrainStore((s) => s.hoveredSeat);
  const inspectedSeat = useTrainStore((s) => s.inspectedSeat);
  const selectedTrain = useTrainStore((s) => s.selectedTrain);
  const fromStop = useTrainStore((s) => s.fromStop);
  const toStop = useTrainStore((s) => s.toStop);

  const activeSeat = hoveredSeat ?? inspectedSeat;
  const stops = selectedTrain?.stops ?? [];
  const legs = stops.slice(0, -1).map((stop, idx) => ({
    from: stop,
    to: stops[idx + 1],
  }));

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
          availability, daytime folding rules, and route segment timeline.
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

          {/* Compact Route Segment Availability Timeline */}
          {legs.length > 0 && (
            <div
              aria-label="Route segment availability timeline"
              className="border-t border-[#E2DDD3] pt-2.5"
            >
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#57534E]">
                  Route Segment Availability
                </span>
                <div className="flex items-center gap-2 text-[9px] text-[#57534E]">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-sm border border-[#065F46]/40 bg-[#A7F3D0]" />
                    Free
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-sm border border-[#78716C]/60 bg-[#D6D3D1]" />
                    Booked
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-sm border border-[#B45309]/40 bg-[#FCD34D]" />
                    Hold
                  </span>
                </div>
              </div>

              <div className="rounded-md border border-[#E2DDD3] bg-[#F7F5F0] p-2">
                {/* Horizontal Leg Bars */}
                <div
                  className="grid gap-1"
                  style={{ gridTemplateColumns: `repeat(${legs.length}, minmax(0, 1fr))` }}
                >
                  {legs.map(({ from, to }) => {
                    const state = getLegState(
                      activeSeat.occupied_segments ?? [],
                      from.stop_order,
                      to.stop_order,
                    );
                    const inSelectedLeg =
                      from.stop_order >= fromStop && to.stop_order <= toStop;

                    let barClass = 'border-[#065F46]/40 bg-[#A7F3D0]';
                    if (state === 'BOOKED') barClass = 'border-[#78716C] bg-[#D6D3D1]';
                    else if (state === 'HELD') barClass = 'border-[#B45309]/50 bg-[#FCD34D]';

                    return (
                      <div key={`${from.stop_order}-${to.stop_order}`} className="flex flex-col">
                        <div
                          title={`${from.station_code} → ${to.station_code}: ${state}`}
                          className={`h-2.5 w-full rounded-sm border ${barClass}`}
                        />
                        <div
                          className={`mt-1 h-[2px] w-full rounded-full ${
                            inSelectedLeg ? 'bg-[#1E3A5F]' : 'bg-transparent'
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Station Code Ticks */}
                <div className="mt-1 flex items-center justify-between gap-1">
                  {stops.map((stop) => {
                    const isSelectedBoundary =
                      stop.stop_order === fromStop || stop.stop_order === toStop;
                    return (
                      <span
                        key={stop.stop_order}
                        className={`tabular-mono text-[9px] leading-none ${
                          isSelectedBoundary
                            ? 'font-bold text-[#1E3A5F]'
                            : 'font-medium text-[#78716C]'
                        }`}
                      >
                        {stop.station_code}
                      </span>
                    );
                  })}
                </div>

                <p className="tabular-mono mt-1.5 truncate text-[10px] font-medium text-[#18181B]">
                  {buildTimelineSummary(activeSeat, stops, fromStop, toStop)}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
