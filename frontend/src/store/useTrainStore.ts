import { create } from 'zustand';
import { ApiError, api, configureApiClient } from '../api/client';
import type {
  BookingReceipt,
  CoachLayout,
  RecommendationCluster,
  SeatItem,
  TierFilter,
  TrainDetail,
  TrainSearchResult,
  User,
} from '../types/train';

function isTierValidForCoachType(tier: TierFilter, coachType?: string): boolean {
  if (tier === 'ALL') return true;
  if (!coachType || coachType === 'CC') return false;
  if (tier === 'MIDDLE') return coachType === '3A' || coachType === 'SL';
  if (tier === 'SIDE') return coachType !== '1A';
  return true;
}

function getTodayIso(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  const local = new Date(now.getTime() - offset * 60_000);
  return local.toISOString().slice(0, 10);
}

export interface ToastMessage {
  type: 'info' | 'success' | 'error';
  message: string;
}

interface TrainStoreState {
  user: User | null;
  token: string | null;
  isAuthModalOpen: boolean;
  isBookingsDrawerOpen: boolean;
  isSeatLookupOpen: boolean;

  searchResults: TrainSearchResult[];
  selectedTrain: TrainDetail | null;
  isLoadingTrain: boolean;

  journeyDate: string;
  fromStop: number;
  toStop: number;

  activeCoachCode: string | null;
  coachLayout: CoachLayout | null;
  isLoadingLayout: boolean;

  tierFilter: TierFilter;
  hoveredSeat: SeatItem | null;
  inspectedSeat: SeatItem | null;

  selectedSeats: number[];
  holdExpiresAt: string | null;

  recommendations: RecommendationCluster[];
  recommendedSeats: number[];
  isRecommending: boolean;

  lastReceipt: BookingReceipt | null;
  myBookings: BookingReceipt[];
  isLoadingBookings: boolean;

  toast: ToastMessage | null;

  setToast: (toast: ToastMessage | null) => void;
  setAuthModalOpen: (open: boolean) => void;
  setBookingsDrawerOpen: (open: boolean) => void;
  setSeatLookupOpen: (open: boolean) => void;
  setTierFilter: (tier: TierFilter) => void;
  setHoveredSeat: (seat: SeatItem | null) => void;
  setInspectedSeat: (seat: SeatItem | null) => void;
  setRecommendedSeats: (seats: number[]) => void;
  clearLastReceipt: () => void;

  hydrateAuth: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, fullName: string, password: string) => Promise<void>;
  demoLogin: () => Promise<void>;
  logout: () => void;

  searchTrains: (query: string) => Promise<void>;
  selectTrain: (trainNumber: string) => Promise<void>;
  updateJourney: (params: {
    journeyDate?: string;
    fromStop?: number;
    toStop?: number;
  }) => Promise<void>;
  selectCoach: (coachCode: string) => Promise<void>;
  refreshCoachLayout: () => Promise<void>;
  refreshTrainDetail: () => Promise<void>;

  toggleSeatSelection: (seat: SeatItem) => Promise<void>;
  holdCluster: (seatNumbers: number[]) => Promise<void>;
  confirmBooking: (
    passengers: { seat_number: number; passenger_name: string; passenger_age: number }[],
  ) => Promise<BookingReceipt | null>;
  fetchMyBookings: () => Promise<void>;
  cancelBooking: (pnr: string) => Promise<void>;
  runRecommender: (params: {
    passenger_count: number;
    senior_count: number;
    prefer_same_bay: boolean;
    away_from_washroom: boolean;
    prefer_side_berths: boolean;
  }) => Promise<void>;
}

export const useTrainStore = create<TrainStoreState>()((set, get) => ({
  user: null,
  token: localStorage.getItem('railview_token'),
  isAuthModalOpen: false,
  isBookingsDrawerOpen: false,
  isSeatLookupOpen: false,

  searchResults: [],
  selectedTrain: null,
  isLoadingTrain: false,

  journeyDate: getTodayIso(),
  fromStop: 1,
  toStop: 2,

  activeCoachCode: null,
  coachLayout: null,
  isLoadingLayout: false,

  tierFilter: 'ALL',
  hoveredSeat: null,
  inspectedSeat: null,

  selectedSeats: [],
  holdExpiresAt: null,

  recommendations: [],
  recommendedSeats: [],
  isRecommending: false,

  lastReceipt: null,
  myBookings: [],
  isLoadingBookings: false,

  toast: null,

  setToast: (toast) => set({ toast }),
  setAuthModalOpen: (open) => set({ isAuthModalOpen: open }),
  setBookingsDrawerOpen: (open) => set({ isBookingsDrawerOpen: open }),
  setSeatLookupOpen: (open) => set({ isSeatLookupOpen: open }),
  setTierFilter: (tier) => set({ tierFilter: tier }),
  setHoveredSeat: (seat) => set({ hoveredSeat: seat }),
  setInspectedSeat: (seat) => set({ inspectedSeat: seat }),
  setRecommendedSeats: (seats) => set({ recommendedSeats: seats }),
  clearLastReceipt: () => set({ lastReceipt: null }),

  hydrateAuth: async () => {
    configureApiClient(
      () => get().token,
      () => {
        localStorage.removeItem('railview_token');
        set({ token: null, user: null, isAuthModalOpen: true });
      },
    );
    const token = get().token;
    if (!token) return;
    try {
      const user = await api.getMe();
      set({ user });
      await get().fetchMyBookings();
    } catch {
      localStorage.removeItem('railview_token');
      set({ token: null, user: null });
    }
  },

  login: async (email, password) => {
    const res = await api.login(email, password);
    localStorage.setItem('railview_token', res.access_token);
    set({ token: res.access_token, user: res.user, isAuthModalOpen: false });
    await Promise.all([get().refreshCoachLayout(), get().fetchMyBookings()]);
    set({ toast: { type: 'success', message: `Signed in as ${res.user.full_name}` } });
  },

  register: async (email, fullName, password) => {
    const res = await api.register(email, fullName, password);
    localStorage.setItem('railview_token', res.access_token);
    set({ token: res.access_token, user: res.user, isAuthModalOpen: false });
    await Promise.all([get().refreshCoachLayout(), get().fetchMyBookings()]);
    set({ toast: { type: 'success', message: `Welcome to RailView, ${res.user.full_name}` } });
  },

  demoLogin: async () => {
    const res = await api.demoLogin();
    localStorage.setItem('railview_token', res.access_token);
    set({ token: res.access_token, user: res.user, isAuthModalOpen: false });
    await Promise.all([get().refreshCoachLayout(), get().fetchMyBookings()]);
    set({ toast: { type: 'success', message: 'Signed in as Demo Traveler (demo@railview.in)' } });
  },

  logout: () => {
    localStorage.removeItem('railview_token');
    set({
      token: null,
      user: null,
      myBookings: [],
      selectedSeats: [],
      holdExpiresAt: null,
      hoveredSeat: null,
      inspectedSeat: null,
      isBookingsDrawerOpen: false,
    });
    void get().refreshCoachLayout();
  },

  searchTrains: async (query) => {
    const results = await api.searchTrains(query);
    set({ searchResults: results });
  },

  selectTrain: async (trainNumber) => {
    set({ isLoadingTrain: true, recommendations: [], recommendedSeats: [], lastReceipt: null });
    try {
      const detail = await api.getTrainDetail(trainNumber, {
        journey_date: get().journeyDate,
      });
      const firstStop = detail.stops[0]?.stop_order ?? 1;
      const lastStop = detail.stops[detail.stops.length - 1]?.stop_order ?? 2;
      const preferredCoach =
        detail.coaches.find((c) => c.coach_code === 'B1' && c.is_bookable) ??
        detail.coaches.find((c) => c.is_bookable);

      const nextCoachType = preferredCoach?.coach_type;
      const currentTier = get().tierFilter;
      const resetTier = !isTierValidForCoachType(currentTier, nextCoachType);

      set({
        selectedTrain: detail,
        fromStop: firstStop,
        toStop: lastStop,
        activeCoachCode: preferredCoach?.coach_code ?? null,
        selectedSeats: [],
        holdExpiresAt: null,
        hoveredSeat: null,
        inspectedSeat: null,
        tierFilter: resetTier ? 'ALL' : currentTier,
        isLoadingTrain: false,
      });

      if (preferredCoach) {
        await get().refreshCoachLayout();
      }
    } catch (err) {
      set({
        isLoadingTrain: false,
        toast: {
          type: 'error',
          message: err instanceof Error ? err.message : 'Failed to load train',
        },
      });
    }
  },

  updateJourney: async ({ journeyDate, fromStop, toStop }) => {
    const nextDate = journeyDate ?? get().journeyDate;
    const nextFrom = fromStop ?? get().fromStop;
    const nextTo = toStop ?? get().toStop;
    if (nextFrom >= nextTo) {
      set({
        toast: {
          type: 'error',
          message: 'Boarding station must precede destination station.',
        },
      });
      return;
    }
    set({
      journeyDate: nextDate,
      fromStop: nextFrom,
      toStop: nextTo,
      recommendations: [],
      recommendedSeats: [],
      hoveredSeat: null,
    });
    await Promise.all([get().refreshTrainDetail(), get().refreshCoachLayout()]);
  },

  selectCoach: async (coachCode) => {
    const targetCoach = get().selectedTrain?.coaches.find((c) => c.coach_code === coachCode);
    const currentTier = get().tierFilter;
    const resetTier =
      targetCoach !== undefined && !isTierValidForCoachType(currentTier, targetCoach.coach_type);

    set({
      activeCoachCode: coachCode,
      recommendations: [],
      recommendedSeats: [],
      hoveredSeat: null,
      inspectedSeat: null,
      tierFilter: resetTier ? 'ALL' : currentTier,
    });
    await get().refreshCoachLayout();
  },

  refreshTrainDetail: async () => {
    const { selectedTrain, journeyDate, fromStop, toStop } = get();
    if (!selectedTrain) return;
    try {
      const detail = await api.getTrainDetail(selectedTrain.train_number, {
        journey_date: journeyDate,
        from_stop: fromStop,
        to_stop: toStop,
      });
      set({ selectedTrain: detail });
    } catch {
      // ignore transient error
    }
  },

  refreshCoachLayout: async () => {
    const { selectedTrain, activeCoachCode, journeyDate, fromStop, toStop } = get();
    if (!selectedTrain || !activeCoachCode) return;
    set({ isLoadingLayout: true });
    try {
      const layout = await api.getCoachLayout(
        selectedTrain.train_number,
        activeCoachCode,
        journeyDate,
        fromStop,
        toStop,
      );
      const selected = layout.seats
        .filter((s) => s.status === 'SELECTED')
        .map((s) => s.seat_number);
      const firstSelected = layout.seats.find((s) => s.status === 'SELECTED');
      const currentTier = get().tierFilter;
      const tierAvailable =
        currentTier === 'ALL' ||
        (layout.coach_type !== 'CC' &&
          (currentTier === 'SIDE'
            ? layout.seats.some((s) => s.side === 'SIDE')
            : layout.seats.some((s) => s.side === 'MAIN' && s.tier === currentTier)));

      const currentInspected = get().inspectedSeat;
      const syncedInspected = currentInspected
        ? (layout.seats.find((s) => s.seat_number === currentInspected.seat_number) ?? null)
        : null;

      set({
        coachLayout: layout,
        selectedSeats: selected,
        holdExpiresAt: firstSelected?.hold_expires_at ?? null,
        tierFilter: tierAvailable ? currentTier : 'ALL',
        inspectedSeat: syncedInspected,
        isLoadingLayout: false,
      });
    } catch (err) {
      set({
        isLoadingLayout: false,
        toast: {
          type: 'error',
          message: err instanceof Error ? err.message : 'Failed to load coach layout',
        },
      });
    }
  },

  toggleSeatSelection: async (seat) => {
    const { user, selectedTrain, activeCoachCode, journeyDate, fromStop, toStop } = get();
    if (!selectedTrain || !activeCoachCode) return;
    set({ inspectedSeat: seat });

    if (seat.status === 'BOOKED' || seat.status === 'HELD') {
      set({
        toast: {
          type: 'info',
          message:
            seat.status === 'BOOKED'
              ? `Seat ${seat.seat_number} is already booked on this segment.`
              : `Seat ${seat.seat_number} is temporarily held by another passenger.`,
        },
      });
      return;
    }

    if (!user) {
      set({ isAuthModalOpen: true });
      return;
    }

    try {
      if (seat.status === 'SELECTED') {
        await api.releaseHolds({
          train_number: selectedTrain.train_number,
          journey_date: journeyDate,
          coach_code: activeCoachCode,
          seat_numbers: [seat.seat_number],
          from_stop_order: fromStop,
          to_stop_order: toStop,
        });
      } else {
        await api.holdSeats({
          train_number: selectedTrain.train_number,
          journey_date: journeyDate,
          coach_code: activeCoachCode,
          seat_numbers: [seat.seat_number],
          from_stop_order: fromStop,
          to_stop_order: toStop,
        });
      }
      await Promise.all([get().refreshCoachLayout(), get().refreshTrainDetail()]);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Seat hold action failed';
      set({ toast: { type: 'error', message: msg } });
      await get().refreshCoachLayout();
    }
  },

  holdCluster: async (seatNumbers) => {
    const { user, selectedTrain, activeCoachCode, journeyDate, fromStop, toStop } = get();
    if (!selectedTrain || !activeCoachCode) return;
    if (!user) {
      set({ isAuthModalOpen: true });
      return;
    }
    try {
      await api.holdSeats({
        train_number: selectedTrain.train_number,
        journey_date: journeyDate,
        coach_code: activeCoachCode,
        seat_numbers: seatNumbers,
        from_stop_order: fromStop,
        to_stop_order: toStop,
      });
      set({
        recommendedSeats: [],
        toast: {
          type: 'success',
          message: `Held seats ${seatNumbers.join(', ')} for 5 minutes.`,
        },
      });
      await Promise.all([get().refreshCoachLayout(), get().refreshTrainDetail()]);
    } catch (err) {
      set({
        toast: {
          type: 'error',
          message: err instanceof Error ? err.message : 'Unable to hold recommended seats',
        },
      });
    }
  },

  confirmBooking: async (passengers) => {
    const { user, selectedTrain, activeCoachCode, journeyDate, fromStop, toStop } = get();
    if (!selectedTrain || !activeCoachCode) return null;
    if (!user) {
      set({ isAuthModalOpen: true });
      return null;
    }
    try {
      const receipt = await api.confirmBooking({
        train_number: selectedTrain.train_number,
        journey_date: journeyDate,
        coach_code: activeCoachCode,
        from_stop_order: fromStop,
        to_stop_order: toStop,
        passengers,
      });
      set({
        lastReceipt: receipt,
        selectedSeats: [],
        holdExpiresAt: null,
        toast: {
          type: 'success',
          message: `Booking confirmed! PNR ${receipt.pnr}`,
        },
      });
      await Promise.all([
        get().refreshCoachLayout(),
        get().refreshTrainDetail(),
        get().fetchMyBookings(),
      ]);
      return receipt;
    } catch (err) {
      set({
        toast: {
          type: 'error',
          message: err instanceof Error ? err.message : 'Booking failed',
        },
      });
      await get().refreshCoachLayout();
      return null;
    }
  },

  fetchMyBookings: async () => {
    if (!get().token) return;
    set({ isLoadingBookings: true });
    try {
      const bookings = await api.getMyBookings();
      set({ myBookings: bookings, isLoadingBookings: false });
    } catch {
      set({ isLoadingBookings: false });
    }
  },

  cancelBooking: async (pnr) => {
    try {
      await api.cancelBooking(pnr);
      set({
        toast: {
          type: 'success',
          message: `PNR ${pnr} cancelled and seats returned to inventory.`,
        },
      });
      await Promise.all([
        get().fetchMyBookings(),
        get().refreshCoachLayout(),
        get().refreshTrainDetail(),
      ]);
    } catch (err) {
      set({
        toast: {
          type: 'error',
          message: err instanceof Error ? err.message : 'Failed to cancel booking',
        },
      });
    }
  },

  runRecommender: async (params) => {
    const { selectedTrain, activeCoachCode, journeyDate, fromStop, toStop } = get();
    if (!selectedTrain || !activeCoachCode) return;
    set({ isRecommending: true });
    try {
      const res = await api.recommendSeats({
        train_number: selectedTrain.train_number,
        journey_date: journeyDate,
        coach_code: activeCoachCode,
        from_stop_order: fromStop,
        to_stop_order: toStop,
        ...params,
      });
      set({
        recommendations: res.recommendations,
        recommendedSeats: res.recommendations[0]?.seat_numbers ?? [],
        isRecommending: false,
      });
      if (res.recommendations.length === 0) {
        set({
          toast: {
            type: 'info',
            message: 'No cluster in this coach fits the requested group size.',
          },
        });
      }
    } catch (err) {
      set({
        isRecommending: false,
        toast: {
          type: 'error',
          message: err instanceof Error ? err.message : 'Recommendation failed',
        },
      });
    }
  },
}));
