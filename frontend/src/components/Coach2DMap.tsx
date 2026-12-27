import { DoorOpen, Layers } from 'lucide-react';
import { useTrainStore } from '../store/useTrainStore';
import type { SeatItem, TierFilter } from '../types/train';
import { BayCard2D } from './BayCard2D';

const TIER_FILTERS: { id: TierFilter; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'LOWER', label: 'Lower' },
  { id: 'MIDDLE', label: 'Middle' },
  { id: 'UPPER', label: 'Upper' },
  { id: 'SIDE', label: 'Side' },
];

function getTierCount(seats: SeatItem[], tier: TierFilter): number {
  if (tier === 'ALL') return seats.length;
  if (tier === 'SIDE') return seats.filter((s) => s.side === 'SIDE').length;
  return seats.filter((s) => s.side === 'MAIN' && s.tier === tier).length;
}

export function Coach2DMap() {
  const coachLayout = useTrainStore((s) => s.coachLayout);
  const isLoading = useTrainStore((s) => s.isLoadingLayout);
  const tierFilter = useTrainStore((s) => s.tierFilter);
  const setTierFilter = useTrainStore((s) => s.setTierFilter);
  const recommendedSeats = useTrainStore((s) => s.recommendedSeats);
  const inspectedSeat = useTrainStore((s) => s.inspectedSeat);
  const setHoveredSeat = useTrainStore((s) => s.setHoveredSeat);
  const toggleSeatSelection = useTrainStore((s) => s.toggleSeatSelection);

  if (!coachLayout) {
    return (
      <div className="flex min-h-[420px] items-center justify-center rounded-lg border border-[#E2DDD3] bg-white p-8 text-sm text-[#57534E]">
        {isLoading ? 'Loading 2D coach blueprint...' : 'Select a train and coach to view its layout.'}
      </div>
    );
  }

  const seatsByBay = new Map<number, SeatItem[]>();
  for (const seat of coachLayout.seats) {
    const group = seatsByBay.get(seat.bay) ?? [];
    group.push(seat);
    seatsByBay.set(seat.bay, group);
  }
  const bays = Array.from(seatsByBay.entries()).sort((a, b) => a[0] - b[0]);

  const showTierFilters = coachLayout.coach_type !== 'CC';
  const visibleTierFilters = TIER_FILTERS.map((tf) => ({
    ...tf,
    count: getTierCount(coachLayout.seats, tf.id),
  })).filter((tf) => tf.id === 'ALL' || tf.count > 0);

  return (
    <section
      aria-label="Interactive 2D coach blueprint"
      className="rounded-lg border border-[#E2DDD3] bg-white p-4"
    >
      {/* Coach Header & Tier Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DDD3] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-[#18181B]">
              Coach <span className="tabular-mono text-[#1E3A5F]">{coachLayout.coach_code}</span>
            </h2>
            <span className="tabular-mono rounded border border-[#E2DDD3] bg-[#F7F5F0] px-2 py-0.5 text-xs font-semibold text-[#18181B]">
              {coachLayout.display_badge ?? coachLayout.coach_type}
            </span>
            <span className="tabular-mono text-xs text-[#57534E]">
              {coachLayout.available_count}/{coachLayout.total_seats} available
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[#57534E]">
            Click any available berth to acquire a 5-minute lock.
          </p>
        </div>

        {showTierFilters && (
          <div
            role="group"
            aria-label="Filter berths by tier"
            className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#E2DDD3] bg-[#F7F5F0] p-1"
          >
            <Layers className="ml-1.5 mr-0.5 h-3.5 w-3.5 text-[#57534E]" strokeWidth={1.5} />
            {visibleTierFilters.map((tf) => {
              const active = tierFilter === tf.id;
              return (
                <button
                  key={tf.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTierFilter(tf.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#1E3A5F] text-white'
                      : 'text-[#57534E] hover:bg-white hover:text-[#18181B]'
                  }`}
                >
                  <span>{tf.label}</span>
                  <span
                    className={`tabular-mono text-[11px] font-medium ${
                      active ? 'text-white/75' : 'text-[#78716C]'
                    }`}
                  >
                    {tf.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="my-3 flex flex-wrap items-center gap-4 text-[11px] font-medium text-[#57534E]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded border border-[#A7F3D0] bg-[#ECFDF5]" />
          Available ({coachLayout.available_count})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded border border-[#1E3A5F] bg-[#1E3A5F]" />
          Your Hold ({coachLayout.selected_count})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded border border-[#FCD34D] bg-[#FFFBEB]" />
          Held ({coachLayout.held_count})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded border border-[#D6D3D1] bg-[#E7E5E4]" />
          Booked ({coachLayout.booked_count})
        </span>
        {recommendedSeats.length > 0 && (
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E3A5F]">
            <span className="h-3 w-3 rounded border-2 border-[#1E3A5F] bg-white" />
            Recommended ({recommendedSeats.length})
          </span>
        )}
      </div>

      {/* Coach Shell */}
      <div className="rounded-lg border border-[#E2DDD3] bg-[#F7F5F0] p-3">
        {/* Fore Vestibule / Washroom Zone */}
        <div className="mb-3 flex items-center justify-between rounded border border-dashed border-[#E2DDD3] bg-[#EFECE6] px-3 py-1.5 text-[11px] font-semibold text-[#57534E]">
          <span className="inline-flex items-center gap-1.5">
            <DoorOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
            Entry Vestibule &amp; Washrooms (Fore)
          </span>
          <span className="tabular-mono">Window Edge | Aisle | Side</span>
        </div>

        {/* Bays Grid */}
        <div
          className={
            coachLayout.coach_type === 'CC'
              ? 'space-y-2'
              : 'grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3'
          }
        >
          {bays.map(([bayNum, baySeats]) => (
            <BayCard2D
              key={bayNum}
              bayNumber={bayNum}
              coachType={coachLayout.coach_type}
              seats={baySeats}
              tierFilter={tierFilter}
              recommendedSeats={recommendedSeats}
              inspectedSeatNumber={inspectedSeat?.seat_number ?? null}
              onHoverSeat={setHoveredSeat}
              onClickSeat={(seat) => void toggleSeatSelection(seat)}
            />
          ))}
        </div>

        {/* Aft Vestibule / Washroom Zone */}
        <div className="mt-3 flex items-center justify-between rounded border border-dashed border-[#E2DDD3] bg-[#EFECE6] px-3 py-1.5 text-[11px] font-semibold text-[#57534E]">
          <span className="inline-flex items-center gap-1.5">
            <DoorOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
            Exit Vestibule &amp; Washrooms (Aft)
          </span>
          <span className="tabular-mono">{coachLayout.total_bays} Bays / Rows</span>
        </div>
      </div>
    </section>
  );
}
