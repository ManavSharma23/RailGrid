import { Check, Sparkles, Users } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { useTrainStore } from '../store/useTrainStore';

function getRankBadge(rank: number): { label: string; classes: string } {
  if (rank === 1) {
    return {
      label: 'Best match',
      classes: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]',
    };
  }
  if (rank === 2) {
    return {
      label: 'Strong match',
      classes: 'border-[#E2DDD3] bg-[#F7F5F0] text-[#1E3A5F]',
    };
  }
  return {
    label: 'Alternative',
    classes: 'border-[#E2DDD3] bg-[#F7F5F0] text-[#57534E]',
  };
}

export function SmartFilterPanel() {
  const coachLayout = useTrainStore((s) => s.coachLayout);
  const recommendations = useTrainStore((s) => s.recommendations);
  const recommendedSeats = useTrainStore((s) => s.recommendedSeats);
  const isRecommending = useTrainStore((s) => s.isRecommending);
  const runRecommender = useTrainStore((s) => s.runRecommender);
  const setRecommendedSeats = useTrainStore((s) => s.setRecommendedSeats);
  const holdCluster = useTrainStore((s) => s.holdCluster);

  const [passengerInput, setPassengerInput] = useState('4');
  const [seniorInput, setSeniorInput] = useState('2');
  const [preferSameBay, setPreferSameBay] = useState(true);
  const [awayFromWashroom, setAwayFromWashroom] = useState(true);
  const [preferSideBerths, setPreferSideBerths] = useState(false);

  const isChairCar = coachLayout?.coach_type === 'CC';
  const unitLabel = isChairCar ? 'Row' : 'Bay';

  const getClampedCounts = () => {
    const parsedPassengers = Number.parseInt(passengerInput, 10);
    const pax = Number.isNaN(parsedPassengers)
      ? 1
      : Math.max(1, Math.min(6, parsedPassengers));
    const parsedSeniors = Number.parseInt(seniorInput, 10);
    const seniors = Number.isNaN(parsedSeniors)
      ? 0
      : Math.max(0, Math.min(pax, parsedSeniors));
    return { pax, seniors };
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const { pax, seniors } = getClampedCounts();
    setPassengerInput(String(pax));
    setSeniorInput(String(seniors));
    void runRecommender({
      passenger_count: pax,
      senior_count: isChairCar ? 0 : seniors,
      prefer_same_bay: preferSameBay,
      away_from_washroom: awayFromWashroom,
      prefer_side_berths: isChairCar ? false : preferSideBerths,
    });
  };

  return (
    <section
      aria-label="Smart group seat recommender"
      className="rounded-lg border border-[#E2DDD3] bg-white p-4"
    >
      <div className="flex items-center justify-between border-b border-[#E2DDD3] pb-2">
        <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#57534E]">
          <Users className="h-3.5 w-3.5 text-[#1E3A5F]" strokeWidth={1.5} />
          Smart Group Recommender
        </h2>
        {coachLayout && (
          <span className="tabular-mono text-[11px] font-semibold text-[#1E3A5F]">
            Coach {coachLayout.coach_code}
          </span>
        )}
      </div>

      <form onSubmit={handleSubmit} className="mt-3 space-y-3">
        <div className={isChairCar ? 'grid grid-cols-1 gap-2.5' : 'grid grid-cols-2 gap-2.5'}>
          <div>
            <label htmlFor="rec-passengers" className="mb-1 block text-xs font-semibold text-[#18181B]">
              Passengers (1–6)
            </label>
            <input
              id="rec-passengers"
              type="text"
              inputMode="numeric"
              value={passengerInput}
              onChange={(e) => {
                const digitsOnly = e.target.value.replace(/\D/g, '').slice(-1);
                if (!digitsOnly) {
                  setPassengerInput('');
                  return;
                }
                const bounded = Math.max(1, Math.min(6, Number(digitsOnly)));
                setPassengerInput(String(bounded));
                const parsedSen = Number.parseInt(seniorInput, 10);
                if (!Number.isNaN(parsedSen) && parsedSen > bounded) {
                  setSeniorInput(String(bounded));
                }
              }}
              onBlur={() => {
                const { pax, seniors } = getClampedCounts();
                setPassengerInput(String(pax));
                setSeniorInput(String(seniors));
              }}
              className="tabular-mono w-full rounded-md border border-[#E2DDD3] bg-[#F7F5F0] px-2.5 py-1.5 text-xs font-semibold focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
            />
          </div>

          {!isChairCar && (
            <div>
              <label htmlFor="rec-seniors" className="mb-1 block text-xs font-semibold text-[#18181B]">
                Seniors (Lower Berth)
              </label>
              <input
                id="rec-seniors"
                type="text"
                inputMode="numeric"
                value={seniorInput}
                onChange={(e) => {
                  const digitsOnly = e.target.value.replace(/\D/g, '').slice(-1);
                  if (!digitsOnly) {
                    setSeniorInput('');
                    return;
                  }
                  const pax = getClampedCounts().pax;
                  const bounded = Math.max(0, Math.min(pax, Number(digitsOnly)));
                  setSeniorInput(String(bounded));
                }}
                onBlur={() => {
                  const { seniors } = getClampedCounts();
                  setSeniorInput(String(seniors));
                }}
                className="tabular-mono w-full rounded-md border border-[#E2DDD3] bg-[#F7F5F0] px-2.5 py-1.5 text-xs font-semibold focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
              />
            </div>
          )}
        </div>

        <div className="space-y-1.5 text-xs text-[#18181B]">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={preferSameBay}
              onChange={(e) => setPreferSameBay(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[#E2DDD3] accent-[#1E3A5F]"
            />
            {isChairCar ? 'Keep group in the same row' : 'Keep group in the same bay'}
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={awayFromWashroom}
              onChange={(e) => setAwayFromWashroom(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[#E2DDD3] accent-[#1E3A5F]"
            />
            {isChairCar ? 'Avoid doorway / washroom rows' : 'Avoid washroom / door bays'}
          </label>
          {!isChairCar && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={preferSideBerths}
                onChange={(e) => setPreferSideBerths(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-[#E2DDD3] accent-[#1E3A5F]"
              />
              Prefer Side Lower / Side Upper berths
            </label>
          )}
        </div>

        <button
          type="submit"
          disabled={isRecommending || !coachLayout}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-[#1E3A5F] bg-[#F7F5F0] px-3 py-2 text-xs font-semibold text-[#1E3A5F] transition-colors hover:bg-[#1E3A5F] hover:text-white disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
          {isRecommending ? 'Scoring Layout...' : 'Find Best Seat Cluster'}
        </button>
      </form>

      {recommendations.length > 0 && (
        <div className="mt-3 space-y-2 border-t border-[#E2DDD3] pt-3">
          {recommendations.map((cluster) => {
            const isHighlighted =
              recommendedSeats.join(',') === cluster.seat_numbers.join(',');
            const badge = getRankBadge(cluster.rank);
            return (
              <div
                key={cluster.rank}
                onClick={() => setRecommendedSeats(cluster.seat_numbers)}
                className={`cursor-pointer rounded-md border p-2.5 transition-colors ${
                  isHighlighted
                    ? 'border-[#1E3A5F] bg-[#F7F5F0]'
                    : 'border-[#E2DDD3] bg-white hover:border-[#1E3A5F]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="tabular-mono text-xs font-bold text-[#18181B]">
                    Option #{cluster.rank} · {unitLabel} {cluster.bays.join(' & ')}
                  </span>
                  <span
                    className={`rounded border px-2 py-0.5 text-[10px] font-bold ${badge.classes}`}
                  >
                    {badge.label}
                  </span>
                </div>

                <div className="mt-1.5 flex flex-wrap gap-1">
                  {cluster.berth_summary.map((label) => (
                    <span
                      key={label}
                      className="tabular-mono rounded border border-[#E2DDD3] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#18181B]"
                    >
                      {label}
                    </span>
                  ))}
                </div>

                <ul className="mt-1.5 space-y-0.5 text-[11px] text-[#57534E]">
                  {cluster.reasons.map((r) => (
                    <li key={r} className="flex items-center gap-1">
                      <Check className="h-3 w-3 shrink-0 text-[#065F46]" strokeWidth={1.5} />
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void holdCluster(cluster.seat_numbers);
                  }}
                  className="mt-2 w-full rounded bg-[#1E3A5F] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#162C49]"
                >
                  Hold These {cluster.seat_numbers.length} Seats
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
