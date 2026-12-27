import { Luggage, TrainFront, Utensils, Zap } from 'lucide-react';
import { useTrainStore } from '../store/useTrainStore';

function UtilityIcon({ type }: { type: string }) {
  if (type === 'LOCO') return <TrainFront className="h-3.5 w-3.5 text-[#57534E]" strokeWidth={1.5} />;
  if (type === 'EOG') return <Zap className="h-3.5 w-3.5 text-[#57534E]" strokeWidth={1.5} />;
  if (type === 'PC') return <Utensils className="h-3.5 w-3.5 text-[#57534E]" strokeWidth={1.5} />;
  return <Luggage className="h-3.5 w-3.5 text-[#57534E]" strokeWidth={1.5} />;
}

export function RakeStrip() {
  const selectedTrain = useTrainStore((s) => s.selectedTrain);
  const activeCoachCode = useTrainStore((s) => s.activeCoachCode);
  const selectCoach = useTrainStore((s) => s.selectCoach);

  if (!selectedTrain) return null;

  return (
    <section
      aria-label="Train coach rake composition"
      className="rounded-lg border border-[#E2DDD3] bg-white px-4 py-3"
    >
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#57534E]">
            Rake Composition
          </h2>
          <span className="tabular-mono text-xs font-semibold text-[#18181B]">
            {selectedTrain.coaches.length} Cars
          </span>
        </div>
        <span className="text-[11px] text-[#57534E]">
          Select a bookable coach to inspect its 2D blueprint
        </span>
      </div>

      <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
        {selectedTrain.coaches.map((coach) => {
          if (!coach.is_bookable) {
            return (
              <div
                key={coach.coach_code}
                title={`${coach.coach_code} (${coach.coach_type}) — Non-bookable utility car`}
                className="utility-car-pattern flex min-w-[68px] shrink-0 flex-col items-center justify-center rounded border border-[#E2DDD3] px-2.5 py-2 text-[#57534E]"
              >
                <UtilityIcon type={coach.coach_type} />
                <span className="tabular-mono mt-1 text-[11px] font-bold">{coach.coach_code}</span>
                <span className="text-[10px]">{coach.coach_type}</span>
              </div>
            );
          }

          const isActive = activeCoachCode === coach.coach_code;
          const avail = coach.available_seats ?? coach.total_seats;
          const isFull = avail === 0;

          return (
            <button
              key={coach.coach_code}
              type="button"
              onClick={() => void selectCoach(coach.coach_code)}
              aria-pressed={isActive}
              className={`flex min-w-[84px] shrink-0 flex-col items-start justify-between rounded border px-3 py-2 text-left transition-colors ${
                isActive
                  ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white'
                  : 'border-[#E2DDD3] bg-[#F7F5F0] text-[#18181B] hover:border-[#1E3A5F]/50 hover:bg-white'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-1">
                <span className="tabular-mono text-xs font-bold">{coach.coach_code}</span>
                <span
                  className={`tabular-mono rounded px-1 py-0.5 text-[10px] font-semibold ${
                    isActive
                      ? 'bg-white/15 text-white'
                      : 'border border-[#E2DDD3] bg-white text-[#57534E]'
                  }`}
                >
                  {coach.display_badge ?? coach.coach_type}
                </span>
              </div>
              <div className="mt-1.5 flex items-baseline gap-1">
                <span
                  className={`tabular-mono text-xs font-bold ${
                    isActive
                      ? 'text-white'
                      : isFull
                        ? 'text-[#B91C1C]'
                        : 'text-[#065F46]'
                  }`}
                >
                  {avail}/{coach.total_seats}
                </span>
                <span className={`text-[10px] ${isActive ? 'text-white/80' : 'text-[#57534E]'}`}>
                  free
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
