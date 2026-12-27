import { ArrowRight, Calendar, MapPin, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTrainStore } from '../store/useTrainStore';

const QUICK_TRAINS = [
  { number: '12952', label: '12952 Mumbai Rajdhani' },
  { number: '22436', label: '22436 Vande Bharat' },
  { number: '12627', label: '12627 Karnataka Exp' },
  { number: '12002', label: '12002 Shatabdi' },
];

function getMaxDateIso(): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + 120);
  const offset = dt.getTimezoneOffset();
  return new Date(dt.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

function getTodayIso(): string {
  const dt = new Date();
  const offset = dt.getTimezoneOffset();
  return new Date(dt.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

export function TrainSearchBar() {
  const searchResults = useTrainStore((s) => s.searchResults);
  const selectedTrain = useTrainStore((s) => s.selectedTrain);
  const journeyDate = useTrainStore((s) => s.journeyDate);
  const fromStop = useTrainStore((s) => s.fromStop);
  const toStop = useTrainStore((s) => s.toStop);
  const searchTrains = useTrainStore((s) => s.searchTrains);
  const selectTrain = useTrainStore((s) => s.selectTrain);
  const updateJourney = useTrainStore((s) => s.updateJourney);

  const [query, setQuery] = useState('12952');
  const [dropdownOpen, setDropdownOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      void searchTrains(query);
    }, 150);
    return () => clearTimeout(timer);
  }, [query, searchTrains]);

  useEffect(() => {
    if (selectedTrain) {
      setQuery(`${selectedTrain.train_number} ${selectedTrain.train_name}`);
    }
  }, [selectedTrain]);

  const stops = selectedTrain?.stops ?? [];
  const todayIso = getTodayIso();
  const maxDateIso = getMaxDateIso();

  return (
    <section
      aria-label="Train search and journey segment"
      className="rounded-lg border border-[#E2DDD3] bg-[#FFFFFF] p-4"
    >
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Train Search Input */}
        <div className="relative lg:col-span-5">
          <label
            htmlFor="train-search-input"
            className="mb-1 flex items-center justify-between text-xs font-semibold text-[#18181B]"
          >
            <span>Train Number or Name</span>
            {selectedTrain && (
              <span className="tabular-mono text-[11px] font-medium text-[#57534E]">
                Source: {selectedTrain.data_source}
              </span>
            )}
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#57534E]"
              strokeWidth={1.5}
            />
            <input
              id="train-search-input"
              type="text"
              value={query}
              onFocus={() => {
                setDropdownOpen(true);
                void searchTrains('');
              }}
              onBlur={() => setTimeout(() => setDropdownOpen(false), 180)}
              onChange={(e) => {
                setQuery(e.target.value);
                setDropdownOpen(true);
              }}
              placeholder="Search 12952, Rajdhani, Vande Bharat..."
              className="w-full rounded-md border border-[#E2DDD3] bg-[#F7F5F0] py-2 pl-9 pr-3 text-sm font-medium text-[#18181B] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
            />
          </div>

          {dropdownOpen && searchResults.length > 0 && (
            <ul
              role="listbox"
              aria-label="Matching trains"
              className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-[#E2DDD3] bg-white py-1 shadow-sm"
            >
              {searchResults.map((t) => (
                <li key={t.train_number}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setDropdownOpen(false);
                      void selectTrain(t.train_number);
                    }}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-[#F7F5F0]"
                  >
                    <div>
                      <span className="tabular-mono mr-2 font-bold text-[#1E3A5F]">
                        {t.train_number}
                      </span>
                      <span className="font-semibold text-[#18181B]">{t.train_name}</span>
                    </div>
                    <span className="tabular-mono text-[11px] text-[#57534E]">
                      {t.source_code} → {t.dest_code}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* From Station */}
        <div className="lg:col-span-3">
          <label
            htmlFor="from-station-select"
            className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#18181B]"
          >
            <MapPin className="h-3.5 w-3.5 text-[#1E3A5F]" strokeWidth={1.5} />
            Boarding Station
          </label>
          <select
            id="from-station-select"
            value={fromStop}
            onChange={(e) => {
              const nextFrom = Number(e.target.value);
              const nextTo = nextFrom >= toStop ? nextFrom + 1 : toStop;
              void updateJourney({ fromStop: nextFrom, toStop: nextTo });
            }}
            className="w-full rounded-md border border-[#E2DDD3] bg-[#F7F5F0] px-2.5 py-2 text-xs font-semibold text-[#18181B] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
          >
            {stops.slice(0, -1).map((stop) => (
              <option key={stop.stop_order} value={stop.stop_order}>
                #{stop.stop_order} {stop.station_code} — {stop.station_name}{' '}
                {stop.departure_time ? `(${stop.departure_time})` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* To Station */}
        <div className="lg:col-span-2">
          <label
            htmlFor="to-station-select"
            className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#18181B]"
          >
            <ArrowRight className="h-3.5 w-3.5 text-[#1E3A5F]" strokeWidth={1.5} />
            Destination Station
          </label>
          <select
            id="to-station-select"
            value={toStop}
            onChange={(e) => void updateJourney({ toStop: Number(e.target.value) })}
            className="w-full rounded-md border border-[#E2DDD3] bg-[#F7F5F0] px-2.5 py-2 text-xs font-semibold text-[#18181B] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
          >
            {stops
              .filter((stop) => stop.stop_order > fromStop)
              .map((stop) => (
                <option key={stop.stop_order} value={stop.stop_order}>
                  #{stop.stop_order} {stop.station_code} — {stop.station_name}{' '}
                  {stop.arrival_time ? `(${stop.arrival_time})` : ''}
                </option>
              ))}
          </select>
        </div>

        {/* Journey Date */}
        <div className="lg:col-span-2">
          <label
            htmlFor="journey-date-input"
            className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#18181B]"
          >
            <Calendar className="h-3.5 w-3.5 text-[#1E3A5F]" strokeWidth={1.5} />
            Journey Date
          </label>
          <input
            id="journey-date-input"
            type="date"
            min={todayIso}
            max={maxDateIso}
            value={journeyDate}
            onChange={(e) => {
              if (e.target.value) void updateJourney({ journeyDate: e.target.value });
            }}
            className="tabular-mono w-full rounded-md border border-[#E2DDD3] bg-[#F7F5F0] px-2.5 py-1.5 text-xs font-semibold text-[#18181B] focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {/* Quick Train Chips */}
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#E2DDD3] pt-2.5">
        <span className="text-[11px] font-semibold text-[#57534E]">Quick load:</span>
        {QUICK_TRAINS.map((qt) => {
          const active = selectedTrain?.train_number === qt.number;
          return (
            <button
              key={qt.number}
              type="button"
              onClick={() => void selectTrain(qt.number)}
              className={`tabular-mono rounded border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                active
                  ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white'
                  : 'border-[#E2DDD3] bg-[#F7F5F0] text-[#18181B] hover:border-[#1E3A5F]/40'
              }`}
            >
              {qt.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}
