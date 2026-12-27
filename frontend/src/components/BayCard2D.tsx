import { AppWindow, PlugZap, ShieldAlert } from 'lucide-react';
import type { SeatItem, TierFilter } from '../types/train';

interface BayCard2DProps {
  bayNumber: number;
  coachType: string;
  seats: SeatItem[];
  tierFilter: TierFilter;
  recommendedSeats: number[];
  inspectedSeatNumber: number | null;
  onHoverSeat: (seat: SeatItem | null) => void;
  onClickSeat: (seat: SeatItem) => void;
}

function SeatTile({
  seat,
  tierFilter,
  isRecommended,
  isInspected,
  onHoverSeat,
  onClickSeat,
}: {
  seat: SeatItem;
  tierFilter: TierFilter;
  isRecommended: boolean;
  isInspected: boolean;
  onHoverSeat: (seat: SeatItem | null) => void;
  onClickSeat: (seat: SeatItem) => void;
}) {
  const matchesTier =
    tierFilter === 'ALL' ||
    (tierFilter === 'SIDE'
      ? seat.side === 'SIDE'
      : seat.side === 'MAIN' && seat.tier === tierFilter);
  const isDimmed = !matchesTier;

  let colorClasses =
    'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46] hover:border-[#065F46]/60';
  if (seat.status === 'SELECTED') {
    colorClasses = 'border-[#1E3A5F] bg-[#1E3A5F] text-white';
  } else if (seat.status === 'HELD') {
    colorClasses = 'border-[#FCD34D] bg-[#FFFBEB] text-[#92400E]';
  } else if (seat.status === 'BOOKED') {
    colorClasses = 'border-[#D6D3D1] bg-[#E7E5E4] text-[#78716C]';
  }

  const ringClasses = isRecommended
    ? 'ring-2 ring-[#1E3A5F] ring-offset-1 ring-offset-white'
    : isInspected
      ? 'ring-1 ring-[#18181B]'
      : '';

  return (
    <button
      type="button"
      onMouseEnter={() => onHoverSeat(seat)}
      onMouseLeave={() => onHoverSeat(null)}
      onFocus={() => onHoverSeat(seat)}
      onClick={() => onClickSeat(seat)}
      aria-label={`Seat ${seat.seat_number}, ${seat.berth_type}, Bay ${seat.bay}, ${seat.status}`}
      className={`group relative flex h-11 w-full flex-col items-center justify-center rounded border px-1.5 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A5F] ${colorClasses} ${ringClasses} ${
        isDimmed ? 'pointer-events-none opacity-25' : 'opacity-100'
      }`}
    >
      <div className="flex w-full items-center justify-between text-[10px] leading-none">
        <span className="tabular-mono font-bold">{seat.seat_number}</span>
        <span className="font-semibold opacity-85">{seat.berth_type}</span>
      </div>
      <div className="mt-1 flex w-full items-center justify-between text-[9px] leading-none opacity-75">
        <span>{seat.side === 'SIDE' ? 'SIDE' : ''}</span>
        <span className="inline-flex items-center gap-1">
          {seat.is_window && (
            <AppWindow className="h-2.5 w-2.5" strokeWidth={1.5} aria-hidden="true" />
          )}
          {seat.has_socket && (
            <PlugZap className="h-2.5 w-2.5" strokeWidth={1.5} aria-hidden="true" />
          )}
        </span>
      </div>
    </button>
  );
}

export function BayCard2D({
  bayNumber,
  coachType,
  seats,
  tierFilter,
  recommendedSeats,
  inspectedSeatNumber,
  onHoverSeat,
  onClickSeat,
}: BayCard2DProps) {
  const recommendedSet = new Set(recommendedSeats);
  const hasWashroom = seats.some((s) => s.near_washroom);
  const hasEmergencyWindow = seats.some((s) => s.is_emergency_window);

  const renderTile = (seat: SeatItem) => (
    <SeatTile
      key={seat.seat_number}
      seat={seat}
      tierFilter={tierFilter}
      isRecommended={recommendedSet.has(seat.seat_number)}
      isInspected={inspectedSeatNumber === seat.seat_number}
      onHoverSeat={onHoverSeat}
      onClickSeat={onClickSeat}
    />
  );

  // Chair Car (CC): 3+2 horizontal row
  if (coachType === 'CC') {
    const mainSeats = seats.filter((s) => s.side === 'MAIN');
    const sideSeats = seats.filter((s) => s.side === 'SIDE');
    return (
      <div className="flex items-center gap-2 rounded border border-[#E2DDD3] bg-white px-2.5 py-2">
        <span className="tabular-mono w-10 shrink-0 text-[10px] font-bold text-[#57534E]">
          R{bayNumber}
        </span>
        <div className="grid flex-1 grid-cols-3 gap-1.5">{mainSeats.map(renderTile)}</div>
        <div className="flex h-11 w-7 shrink-0 items-center justify-center rounded bg-[#EFECE6] text-[9px] font-semibold uppercase tracking-wider text-[#57534E]">
          Aisle
        </div>
        <div className="grid w-32 shrink-0 grid-cols-2 gap-1.5">
          {sideSeats.length > 0 ? sideSeats.map(renderTile) : <div className="col-span-2" />}
        </div>
      </div>
    );
  }

  // First AC (1A): Lockable Coupe / Cabin
  if (coachType === '1A') {
    const compartmentName = bayNumber === 1 ? 'Coupe A' : `Cabin ${String.fromCharCode(64 + bayNumber)}`;
    return (
      <div className="rounded-md border border-[#E2DDD3] bg-white p-3">
        <div className="mb-2 flex items-center justify-between border-b border-[#E2DDD3] pb-1.5">
          <span className="tabular-mono text-xs font-bold text-[#18181B]">{compartmentName}</span>
          <div className="flex items-center gap-1.5">
            {hasEmergencyWindow && (
              <span className="inline-flex items-center gap-1 rounded border border-[#B91C1C]/30 bg-[#FEF2F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#B91C1C]">
                <ShieldAlert className="h-3 w-3" strokeWidth={1.5} />
                Exit Window
              </span>
            )}
            <span className="rounded border border-[#E2DDD3] bg-[#F7F5F0] px-1.5 py-0.5 text-[10px] font-semibold text-[#57534E]">
              Lockable Door
            </span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">{seats.map(renderTile)}</div>
      </div>
    );
  }

  // 3A / SL / 2A: Facing Main Columns + Central Aisle + Side Berths
  const mainSeats = seats.filter((s) => s.side === 'MAIN');
  const sideSeats = seats.filter((s) => s.side === 'SIDE');
  const isHalfMain = mainSeats.length <= 2;
  const half = isHalfMain ? mainSeats.length : Math.ceil(mainSeats.length / 2);
  const leftStack = mainSeats.slice(0, half);
  const rightStack = mainSeats.slice(half);

  return (
    <div className="rounded-md border border-[#E2DDD3] bg-white p-3">
      <div className="mb-2 flex items-center justify-between border-b border-[#E2DDD3] pb-1.5">
        <div className="flex items-center gap-2">
          <span className="tabular-mono text-xs font-bold text-[#18181B]">Bay {bayNumber}</span>
          {hasWashroom && (
            <span className="rounded border border-[#FCD34D] bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-semibold text-[#92400E]">
              Door / Washroom End
            </span>
          )}
        </div>
        {hasEmergencyWindow && (
          <span className="inline-flex items-center gap-1 rounded border border-[#B91C1C]/30 bg-[#FEF2F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#B91C1C]">
            <ShieldAlert className="h-3 w-3" strokeWidth={1.5} />
            Emergency Window
          </span>
        )}
      </div>

      {/* Main Compartment (facing stacks or single vertical column on 2A half-bay) | Aisle | Side Berths */}
      <div className="grid grid-cols-12 items-stretch gap-2">
        <div className="col-span-7 grid grid-cols-2 gap-2 border-l-2 border-[#1E3A5F]/35 pl-2">
          <div className="space-y-1.5">{leftStack.map(renderTile)}</div>
          {rightStack.length > 0 && <div className="space-y-1.5">{rightStack.map(renderTile)}</div>}
        </div>

        <div className="col-span-2 flex items-center justify-center rounded bg-[#EFECE6] px-1">
          <span className="-rotate-90 whitespace-nowrap text-[10px] font-bold uppercase tracking-widest text-[#57534E]">
            Aisle
          </span>
        </div>

        <div className="col-span-3 flex flex-col justify-center space-y-1.5 border-r-2 border-[#1E3A5F]/35 pr-2">
          {sideSeats.map(renderTile)}
        </div>
      </div>
    </div>
  );
}
