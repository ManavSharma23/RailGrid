import { LogIn, LogOut, Search, Ticket, TrainFront, User as UserIcon } from 'lucide-react';
import { useTrainStore } from '../store/useTrainStore';

export function Navbar() {
  const user = useTrainStore((s) => s.user);
  const myBookings = useTrainStore((s) => s.myBookings);
  const setAuthModalOpen = useTrainStore((s) => s.setAuthModalOpen);
  const setBookingsDrawerOpen = useTrainStore((s) => s.setBookingsDrawerOpen);
  const setSeatLookupOpen = useTrainStore((s) => s.setSeatLookupOpen);
  const fetchMyBookings = useTrainStore((s) => s.fetchMyBookings);
  const logout = useTrainStore((s) => s.logout);

  const activeBookingsCount = myBookings.filter((b) => b.status === 'CONFIRMED').length;

  return (
    <header className="sticky top-0 z-30 border-b border-[#E2DDD3] bg-[#FFFFFF]">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#1E3A5F]/20 bg-[#1E3A5F] text-white">
            <TrainFront className="h-5 w-5" strokeWidth={1.5} />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-[#18181B]">
              RailView
            </h1>
            <p className="text-xs text-[#57534E]">
              2D Coach Blueprint &amp; Segment Reservation Engine
            </p>
          </div>
        </div>

        <nav aria-label="Primary" className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSeatLookupOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E2DDD3] bg-[#F7F5F0] px-3 py-1.5 text-xs font-semibold text-[#18181B] transition-colors hover:border-[#1E3A5F]/40 hover:bg-[#EFECE6]"
          >
            <Search className="h-3.5 w-3.5 text-[#1E3A5F]" strokeWidth={1.5} />
            Quick Seat Lookup
          </button>

          {user ? (
            <>
              <button
                type="button"
                onClick={() => {
                  void fetchMyBookings();
                  setBookingsDrawerOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#E2DDD3] bg-white px-3 py-1.5 text-xs font-semibold text-[#18181B] transition-colors hover:border-[#1E3A5F]/40 hover:bg-[#F7F5F0]"
              >
                <Ticket className="h-3.5 w-3.5 text-[#1E3A5F]" strokeWidth={1.5} />
                My Bookings
                <span className="tabular-mono rounded bg-[#1E3A5F] px-1.5 py-0.5 text-[11px] font-semibold text-white">
                  {activeBookingsCount}
                </span>
              </button>

              <div className="flex items-center gap-2 rounded-md border border-[#E2DDD3] bg-[#F7F5F0] px-2.5 py-1">
                <UserIcon className="h-3.5 w-3.5 text-[#57534E]" strokeWidth={1.5} />
                <span className="text-xs font-medium text-[#18181B]">{user.full_name}</span>
                <button
                  type="button"
                  onClick={logout}
                  aria-label="Sign out"
                  className="ml-1 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-[#57534E] hover:bg-[#E2DDD3]/60 hover:text-[#18181B]"
                >
                  <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Logout
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#1E3A5F] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#162C49]"
            >
              <LogIn className="h-3.5 w-3.5" strokeWidth={1.5} />
              Sign In / Demo
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}
