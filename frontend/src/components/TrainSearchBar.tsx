import { Calendar, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTrainStore } from '../store/useTrainStore';

const QUICK_TRAINS = [
  { number: '12952', label: '12952 Mumbai Rajdhani' },
  { number: '22436', label: '22436 Vande Bharat' },
  { number: '12627', label: '12627 Karnataka Exp' },
  { number: '12002', label: '12002 Shatabdi' },
];

const MONTHS_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const WEEKDAYS_LONG = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function parseIsoLocal(isoDate: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return new Date();
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function toIsoLocal(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysIso(isoDate: string, days: number): string {
  const dt = parseIsoLocal(isoDate);
  dt.setDate(dt.getDate() + days);
  return toIsoLocal(dt);
}

function addMonths(ym: { year: number; month: number }, delta: number): {
  year: number;
  month: number;
} {
  const dt = new Date(ym.year, ym.month + delta, 1);
  return { year: dt.getFullYear(), month: dt.getMonth() };
}

function compareYearMonth(
  a: { year: number; month: number },
  b: { year: number; month: number },
): number {
  return (a.year - b.year) * 12 + (a.month - b.month);
}

function getMonthCells(
  year: number,
  month: number,
): ({ iso: string; dayNum: number } | null)[] {
  const firstDay = new Date(year, month, 1);
  const leadingBlanks = firstDay.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: ({ iso: string; dayNum: number } | null)[] = Array.from(
    { length: leadingBlanks },
    () => null,
  );
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({
      iso: toIsoLocal(new Date(year, month, day)),
      dayNum: day,
    });
  }
  return cells;
}

function getTodayIso(): string {
  return toIsoLocal(new Date());
}

function getMaxDateIso(): string {
  return addDaysIso(getTodayIso(), 120);
}

function formatShortChip(isoDate: string): string {
  const dt = parseIsoLocal(isoDate);
  return `${dt.getDate()} ${MONTHS_SHORT[dt.getMonth()] ?? ''}`;
}

function formatCalendarDisplay(isoDate: string): { main: string; sub: string } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return { main: isoDate, sub: '' };
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  // Construct local calendar date without UTC-shift drift
  const dt = new Date(year, monthIdx, day);
  const weekday = WEEKDAYS_LONG[dt.getDay()] ?? '';
  const todayIso = getTodayIso();
  const tomorrowIso = addDaysIso(todayIso, 1);
  let sub = weekday;
  if (isoDate === todayIso) sub = `${weekday}, today`;
  else if (isoDate === tomorrowIso) sub = `${weekday}, tomorrow`;
  return {
    main: `${day} ${MONTHS_SHORT[monthIdx] ?? ''} ${year}`,
    sub,
  };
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
  const [trainDropdownOpen, setTrainDropdownOpen] = useState(false);

  const [openPicker, setOpenPicker] = useState<'from' | 'to' | 'date' | null>(null);
  const [stationFilter, setStationFilter] = useState('');
  const [pendingDest, setPendingDest] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const dt = parseIsoLocal(getTodayIso());
    return { year: dt.getFullYear(), month: dt.getMonth() };
  });

  const routeContainerRef = useRef<HTMLDivElement>(null);
  const dateContainerRef = useRef<HTMLDivElement>(null);
  const stationSearchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!trainDropdownOpen) return;
    const timer = setTimeout(() => {
      void searchTrains(query);
    }, 150);
    return () => clearTimeout(timer);
  }, [query, trainDropdownOpen, searchTrains]);

  useEffect(() => {
    if (selectedTrain) {
      setQuery(`${selectedTrain.train_number} ${selectedTrain.train_name}`);
      setOpenPicker(null);
      setPendingDest(false);
    }
  }, [selectedTrain]);

  // Dismiss active station/date popover on outside click or Escape
  useEffect(() => {
    if (!openPicker) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const inRoute = routeContainerRef.current?.contains(target) ?? false;
      const inDate = dateContainerRef.current?.contains(target) ?? false;
      if (!inRoute && !inDate) {
        setOpenPicker(null);
        setPendingDest(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenPicker(null);
        setPendingDest(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openPicker]);

  useEffect(() => {
    if (openPicker === 'from' || openPicker === 'to') {
      setStationFilter('');
      requestAnimationFrame(() => stationSearchRef.current?.focus());
    } else if (openPicker === 'date') {
      const todayDt = parseIsoLocal(getTodayIso());
      const minYm = { year: todayDt.getFullYear(), month: todayDt.getMonth() };
      const selDt = parseIsoLocal(journeyDate);
      const selYm = { year: selDt.getFullYear(), month: selDt.getMonth() };
      setCalendarMonth(compareYearMonth(selYm, minYm) < 0 ? minYm : selYm);
    }
  }, [openPicker, journeyDate]);

  const stops = selectedTrain?.stops ?? [];
  const lastStopOrder = stops[stops.length - 1]?.stop_order ?? toStop;
  const boardingStop = stops.find((s) => s.stop_order === fromStop) ?? stops[0];
  const destinationStop = stops.find((s) => s.stop_order === toStop) ?? stops[stops.length - 1];

  const todayIso = getTodayIso();
  const tomorrowIso = addDaysIso(todayIso, 1);
  const maxDateIso = getMaxDateIso();
  const todayDt = parseIsoLocal(todayIso);
  const maxDt = parseIsoLocal(maxDateIso);
  const minYearMonth = { year: todayDt.getFullYear(), month: todayDt.getMonth() };
  const maxYearMonth = { year: maxDt.getFullYear(), month: maxDt.getMonth() };
  const calendarCells = getMonthCells(calendarMonth.year, calendarMonth.month);
  const canGoPrevMonth = compareYearMonth(calendarMonth, minYearMonth) > 0;
  const canGoNextMonth = compareYearMonth(calendarMonth, maxYearMonth) < 0;
  const dateDisplay = formatCalendarDisplay(journeyDate);

  const normalizedFilter = stationFilter.trim().toLowerCase();
  const filteredStops = normalizedFilter
    ? stops.filter(
        (s) =>
          s.station_name.toLowerCase().includes(normalizedFilter) ||
          s.station_code.toLowerCase().includes(normalizedFilter),
      )
    : stops;

  const toggleStationPicker = (which: 'from' | 'to') => {
    if (stops.length === 0) return;
    setTrainDropdownOpen(false);
    setOpenPicker((prev) => {
      const next = prev === which ? null : which;
      if (!next) setPendingDest(false);
      return next;
    });
  };

  const handleSelectStation = (stopOrder: number) => {
    if (openPicker === 'from') {
      if (stopOrder >= lastStopOrder) return;
      if (stopOrder >= toStop) {
        // Keep backend segment valid with last stop, prompt destination selection
        void updateJourney({ fromStop: stopOrder, toStop: lastStopOrder });
        setPendingDest(true);
        setOpenPicker('to');
      } else {
        void updateJourney({ fromStop: stopOrder });
        setPendingDest(false);
        setOpenPicker(null);
      }
      return;
    }

    if (openPicker === 'to') {
      if (stopOrder <= fromStop) return;
      void updateJourney({ toStop: stopOrder });
      setPendingDest(false);
      setOpenPicker(null);
    }
  };

  return (
    <section
      aria-label="Train search and journey segment"
      className="rounded-xl border border-[#E2DDD3] bg-[#FFFFFF]"
    >
      <div className="grid grid-cols-1 divide-y divide-[#E2DDD3] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        {/* Train Search Input */}
        <div className="relative px-4 py-3 lg:col-span-4">
          <label
            htmlFor="train-search-input"
            className="mb-0.5 block text-[11px] font-medium text-[#57534E]"
          >
            Train number or name
          </label>
          <div className="relative flex items-center gap-2">
            <Search
              className="h-4 w-4 shrink-0 text-[#1E3A5F]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              id="train-search-input"
              type="text"
              value={query}
              onFocus={() => {
                setOpenPicker(null);
                setTrainDropdownOpen(true);
                void searchTrains('');
              }}
              onBlur={() => setTimeout(() => setTrainDropdownOpen(false), 180)}
              onChange={(e) => {
                setQuery(e.target.value);
                setTrainDropdownOpen(true);
              }}
              placeholder="Search 12952, Rajdhani, Vande Bharat..."
              className="w-full bg-transparent text-sm font-bold text-[#18181B] placeholder:font-normal placeholder:text-[#A8A29E] focus:outline-none"
            />
          </div>
          {selectedTrain && (
            <span className="tabular-mono mt-0.5 block pl-6 text-[11px] font-medium text-[#57534E]">
              Source: {selectedTrain.data_source}
            </span>
          )}

          {trainDropdownOpen && searchResults.length > 0 && (
            <ul
              role="listbox"
              aria-label="Matching trains"
              className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border border-[#E2DDD3] bg-white py-1 shadow-lg"
            >
              {searchResults.map((t) => (
                <li key={t.train_number}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setTrainDropdownOpen(false);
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

        {/* Boarding · Stops Connector · Destination (with interactive Timeline Popover) */}
        <div ref={routeContainerRef} className="relative px-4 py-3 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            {/* Boarding Trigger */}
            <button
              id="from-station-button"
              type="button"
              aria-expanded={openPicker === 'from'}
              onClick={() => toggleStationPicker('from')}
              className={`min-w-0 flex-1 rounded-md px-1.5 py-0.5 text-left transition-colors hover:bg-[#F7F5F0] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A5F] ${
                openPicker === 'from' ? 'bg-[#F7F5F0]' : ''
              }`}
            >
              <span className="block text-[11px] font-medium text-[#57534E]">Boarding</span>
              <span className="mt-0.5 flex items-center gap-1 text-sm font-bold text-[#18181B]">
                <span className="truncate">{boardingStop?.station_name ?? 'Select station'}</span>
                {openPicker === 'from' ? (
                  <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#57534E]" strokeWidth={2} />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#57534E]" strokeWidth={2} />
                )}
              </span>
              <span className="tabular-mono mt-0.5 block text-[11px] text-[#57534E]">
                {boardingStop
                  ? `${boardingStop.station_code}${boardingStop.departure_time ? ` · ${boardingStop.departure_time}` : ''}`
                  : '—'}
              </span>
            </button>

            {/* Stops Timeline Divider */}
            <div className="hidden w-28 shrink-0 flex-col items-center px-1 sm:flex">
              <div className="h-px w-full bg-[#D6D3D1]" />
              <span className="tabular-mono mt-1.5 text-[11px] font-medium text-[#57534E]">
                {stops.length > 0 ? `${stops.length} stops` : '—'}
              </span>
            </div>

            {/* Destination Trigger */}
            <button
              id="to-station-button"
              type="button"
              aria-expanded={openPicker === 'to'}
              onClick={() => toggleStationPicker('to')}
              className={`min-w-0 flex-1 rounded-md px-1.5 py-0.5 text-left transition-colors hover:bg-[#F7F5F0] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A5F] ${
                openPicker === 'to' ? 'bg-[#F7F5F0]' : ''
              }`}
            >
              <span className="block text-[11px] font-medium text-[#57534E]">Destination</span>
              <span className="mt-0.5 flex items-center gap-1 text-sm font-bold text-[#18181B]">
                <span className="truncate">
                  {pendingDest
                    ? 'Choose station'
                    : destinationStop?.station_name ?? 'Choose station'}
                </span>
                {openPicker === 'to' ? (
                  <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#57534E]" strokeWidth={2} />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#57534E]" strokeWidth={2} />
                )}
              </span>
              <span className="tabular-mono mt-0.5 block text-[11px] text-[#57534E]">
                {pendingDest && boardingStop
                  ? `After ${boardingStop.station_name}`
                  : destinationStop
                    ? `${destinationStop.station_code}${destinationStop.arrival_time ? ` · ${destinationStop.arrival_time}` : ''}`
                    : '—'}
              </span>
            </button>
          </div>

          {/* Interactive Station Timeline Popover */}
          {(openPicker === 'from' || openPicker === 'to') && stops.length > 0 && (
            <div
              aria-label={
                openPicker === 'from' ? 'Select boarding station' : 'Select destination station'
              }
              className={`absolute top-full z-30 mt-2 w-full max-w-md rounded-xl border border-[#E2DDD3] bg-white p-3 shadow-lg ${
                openPicker === 'to' ? 'right-0' : 'left-0'
              }`}
            >
              <div className="mb-2">
                <input
                  ref={stationSearchRef}
                  type="text"
                  value={stationFilter}
                  onChange={(e) => setStationFilter(e.target.value)}
                  placeholder="Search station name or code"
                  aria-label="Search station name or code"
                  className="w-full rounded-lg border-2 border-[#1E3A5F] bg-white px-3 py-2 text-xs font-medium text-[#18181B] placeholder:text-[#78716C] focus:outline-none"
                />
              </div>

              <div className="max-h-72 overflow-y-auto pr-1">
                {filteredStops.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[#57534E]">
                    No stations match &ldquo;{stationFilter}&rdquo;.
                  </p>
                ) : (
                  <ul className="relative space-y-0.5">
                    {filteredStops.map((stop, idx) => {
                      const isFirstVisible = idx === 0;
                      const isLastVisible = idx === filteredStops.length - 1;

                      const isBeforeBoarding = openPicker === 'to' && stop.stop_order < fromStop;
                      const isCurrentBoarding = stop.stop_order === fromStop;
                      const isCurrentDest = !pendingDest && stop.stop_order === toStop;
                      const isLastRouteStop = stop.stop_order === lastStopOrder;

                      const isDisabled =
                        openPicker === 'to'
                          ? stop.stop_order <= fromStop
                          : stop.stop_order >= lastStopOrder;

                      const isFilledDot =
                        (openPicker === 'to' &&
                          (isCurrentBoarding || isCurrentDest || isLastRouteStop)) ||
                        (openPicker === 'from' && isCurrentBoarding);

                      let statusText = '';
                      if (openPicker === 'to') {
                        if (isBeforeBoarding) statusText = 'Before boarding';
                        else if (isCurrentBoarding) statusText = 'Boarding';
                        else if (isLastRouteStop) {
                          statusText = stop.arrival_time
                            ? `${stop.arrival_time} · Last stop`
                            : 'Last stop';
                        } else if (stop.arrival_time) {
                          statusText = stop.arrival_time;
                        }
                      } else {
                        if (isCurrentBoarding) statusText = 'Boarding';
                        else if (isLastRouteStop) statusText = 'Last stop';
                        else if (stop.departure_time) statusText = stop.departure_time;
                      }

                      return (
                        <li key={stop.stop_order} className="relative">
                          <button
                            type="button"
                            disabled={isDisabled}
                            onClick={() => handleSelectStation(stop.stop_order)}
                            className={`flex w-full items-center justify-between rounded-md px-2 py-2 text-left transition-colors ${
                              isDisabled
                                ? 'cursor-default'
                                : isCurrentDest || (openPicker === 'from' && isCurrentBoarding)
                                  ? 'bg-[#F7F5F0]'
                                  : 'hover:bg-[#F7F5F0]'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              {/* Vertical timeline rail + node dot */}
                              <div className="relative flex h-6 w-4 shrink-0 items-center justify-center">
                                {!isFirstVisible && (
                                  <span
                                    aria-hidden="true"
                                    className={`absolute bottom-1/2 top-[-8px] w-0.5 ${
                                      isBeforeBoarding ? 'bg-[#D6D3D1]' : 'bg-[#1E3A5F]'
                                    }`}
                                  />
                                )}
                                {!isLastVisible && (
                                  <span
                                    aria-hidden="true"
                                    className={`absolute bottom-[-8px] top-1/2 w-0.5 ${
                                      isBeforeBoarding ? 'bg-[#D6D3D1]' : 'bg-[#1E3A5F]'
                                    }`}
                                  />
                                )}
                                <span
                                  aria-hidden="true"
                                  className={`relative z-10 h-3 w-3 rounded-full border-2 ${
                                    isDisabled && isBeforeBoarding
                                      ? 'border-[#D6D3D1] bg-white'
                                      : isDisabled && openPicker === 'from' && isLastRouteStop
                                        ? 'border-[#D6D3D1] bg-white'
                                        : isFilledDot
                                          ? 'border-[#1E3A5F] bg-[#1E3A5F]'
                                          : 'border-[#1E3A5F] bg-white'
                                  }`}
                                />
                              </div>

                              <div className="flex min-w-0 items-baseline gap-2">
                                <span
                                  className={`truncate text-sm font-semibold ${
                                    isDisabled && !isCurrentBoarding && !isLastRouteStop
                                      ? 'text-[#A8A29E]'
                                      : isDisabled && openPicker === 'from' && isLastRouteStop
                                        ? 'text-[#A8A29E]'
                                        : 'text-[#18181B]'
                                  }`}
                                >
                                  {stop.station_name}
                                </span>
                                <span
                                  className={`tabular-mono shrink-0 text-xs ${
                                    isDisabled && !isCurrentBoarding
                                      ? 'text-[#A8A29E]'
                                      : 'text-[#57534E]'
                                  }`}
                                >
                                  {stop.station_code}
                                </span>
                              </div>
                            </div>

                            {statusText && (
                              <span
                                className={`tabular-mono ml-3 shrink-0 text-xs ${
                                  isDisabled && !isCurrentBoarding
                                    ? 'text-[#A8A29E]'
                                    : 'font-medium text-[#57534E]'
                                }`}
                              >
                                {statusText}
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Journey Date Picker */}
        <div ref={dateContainerRef} className="relative px-4 py-3 lg:col-span-2">
          <button
            id="journey-date-button"
            type="button"
            aria-expanded={openPicker === 'date'}
            onClick={() => {
              setTrainDropdownOpen(false);
              setPendingDest(false);
              setOpenPicker((prev) => (prev === 'date' ? null : 'date'));
            }}
            className={`flex w-full items-center justify-between gap-2 rounded-md px-1.5 py-0.5 text-left transition-colors hover:bg-[#F7F5F0] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A5F] ${
              openPicker === 'date' ? 'bg-[#F7F5F0]' : ''
            }`}
          >
            <div>
              <span className="block text-[11px] font-medium text-[#57534E]">Journey date</span>
              <span className="tabular-mono mt-0.5 block text-sm font-bold text-[#18181B]">
                {dateDisplay.main}
              </span>
              <span className="block text-[11px] text-[#57534E]">{dateDisplay.sub}</span>
            </div>
            <Calendar className="h-4 w-4 shrink-0 text-[#1E3A5F]" strokeWidth={1.75} />
          </button>

          {openPicker === 'date' && (
            <div
              aria-label="Choose journey date"
              className="absolute right-0 top-full z-30 mt-2 w-[312px] rounded-xl border border-[#E2DDD3] bg-white p-4 shadow-lg"
            >
              {/* Today / Tomorrow Quick Pills */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void updateJourney({ journeyDate: todayIso });
                    setOpenPicker(null);
                  }}
                  className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors ${
                    journeyDate === todayIso
                      ? 'bg-[#1E3A5F] text-white'
                      : 'border border-[#E2DDD3] bg-[#F7F5F0] text-[#18181B] hover:border-[#1E3A5F]/40'
                  }`}
                >
                  Today, {formatShortChip(todayIso)}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void updateJourney({ journeyDate: tomorrowIso });
                    setOpenPicker(null);
                  }}
                  className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors ${
                    journeyDate === tomorrowIso
                      ? 'bg-[#1E3A5F] text-white'
                      : 'border border-[#E2DDD3] bg-[#F7F5F0] text-[#18181B] hover:border-[#1E3A5F]/40'
                  }`}
                >
                  Tomorrow, {formatShortChip(tomorrowIso)}
                </button>
              </div>

              {/* Single-Month Header & Paging Arrows */}
              <div className="mt-4 flex items-center justify-between">
                <span className="text-sm font-bold text-[#18181B]">
                  {MONTHS_FULL[calendarMonth.month]} {calendarMonth.year}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Previous month"
                    disabled={!canGoPrevMonth}
                    onClick={() => {
                      if (!canGoPrevMonth) return;
                      setCalendarMonth(addMonths(calendarMonth, -1));
                    }}
                    className={`rounded p-1 transition-colors ${
                      canGoPrevMonth
                        ? 'text-[#1E3A5F] hover:bg-[#F7F5F0]'
                        : 'cursor-not-allowed text-[#D6D3D1]'
                    }`}
                  >
                    <ChevronLeft className="h-4 w-4" strokeWidth={2} />
                  </button>
                  <button
                    type="button"
                    aria-label="Next month"
                    disabled={!canGoNextMonth}
                    onClick={() => {
                      if (!canGoNextMonth) return;
                      setCalendarMonth(addMonths(calendarMonth, 1));
                    }}
                    className={`rounded p-1 transition-colors ${
                      canGoNextMonth
                        ? 'text-[#1E3A5F] hover:bg-[#F7F5F0]'
                        : 'cursor-not-allowed text-[#D6D3D1]'
                    }`}
                  >
                    <ChevronRight className="h-4 w-4" strokeWidth={2} />
                  </button>
                </div>
              </div>

              {/* Weekday Labels */}
              <div className="mt-3 grid grid-cols-7 text-center text-[11px] font-medium text-[#57534E]">
                {WEEKDAYS_SHORT.map((day) => (
                  <span key={day}>{day}</span>
                ))}
              </div>

              {/* Single-Month Calendar Grid */}
              <div className="mt-1.5 grid grid-cols-7 gap-y-1 text-center">
                {calendarCells.map((cell, idx) => {
                  if (!cell) {
                    return <span key={`blank-${idx}`} className="h-9 w-9" aria-hidden="true" />;
                  }
                  const { iso, dayNum } = cell;
                  const isDisabled = iso < todayIso || iso > maxDateIso;
                  const isSelected = iso === journeyDate;
                  return (
                    <button
                      key={iso}
                      type="button"
                      disabled={isDisabled}
                      onClick={() => {
                        void updateJourney({ journeyDate: iso });
                        setOpenPicker(null);
                      }}
                      aria-label={iso}
                      aria-pressed={isSelected}
                      className={`tabular-mono mx-auto flex h-9 w-9 items-center justify-center rounded-lg text-xs font-semibold transition-colors ${
                        isDisabled
                          ? 'cursor-not-allowed text-[#A8A29E]'
                          : isSelected
                            ? 'bg-[#1E3A5F] text-white'
                            : 'text-[#18181B] hover:bg-[#F7F5F0]'
                      }`}
                    >
                      {dayNum}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Quick Train Chips */}
      <div className="flex flex-wrap items-center gap-2 border-t border-[#E2DDD3] px-4 py-2.5">
        <span className="text-[11px] font-semibold text-[#57534E]">Quick load</span>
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
