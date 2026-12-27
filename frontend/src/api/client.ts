import type {
  AuthResponse,
  BookingReceipt,
  CoachLayout,
  HoldResponse,
  RecommendResponse,
  SeatTemplate,
  SimulateRaceResponse,
  TrainDetail,
  TrainSearchResult,
  User,
} from '../types/train';

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '') || '';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let authTokenGetter: () => string | null = () => localStorage.getItem('railview_token');
let unauthorizedHandler: (() => void) | null = null;

export function configureApiClient(
  getToken: () => string | null,
  onUnauthorized: () => void,
) {
  authTokenGetter = getToken;
  unauthorizedHandler = onUnauthorized;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = authTokenGetter();
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  if (res.status === 401 && unauthorizedHandler) {
    unauthorizedHandler();
  }

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body?.detail === 'string') {
        detail = body.detail;
      }
    } catch {
      // ignore non-JSON error
    }
    throw new ApiError(res.status, detail);
  }

  return (await res.json()) as T;
}

export const api = {
  register(email: string, full_name: string, password: string) {
    return request<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, full_name, password }),
    });
  },
  login(email: string, password: string) {
    return request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },
  demoLogin() {
    return request<AuthResponse>('/api/auth/demo', { method: 'POST' });
  },
  getMe() {
    return request<User>('/api/auth/me');
  },
  searchTrains(q: string) {
    return request<TrainSearchResult[]>(`/api/trains/search?q=${encodeURIComponent(q)}`);
  },
  getTrainDetail(
    trainNumber: string,
    params?: { journey_date?: string; from_stop?: number; to_stop?: number },
  ) {
    const qs = new URLSearchParams();
    if (params?.journey_date) qs.set('journey_date', params.journey_date);
    if (params?.from_stop) qs.set('from_stop', String(params.from_stop));
    if (params?.to_stop) qs.set('to_stop', String(params.to_stop));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<TrainDetail>(`/api/trains/${encodeURIComponent(trainNumber)}${suffix}`);
  },
  getCoachLayout(
    trainNumber: string,
    coachCode: string,
    date: string,
    fromStop: number,
    toStop: number,
  ) {
    const qs = new URLSearchParams({
      date,
      from_stop: String(fromStop),
      to_stop: String(toStop),
    });
    return request<CoachLayout>(
      `/api/trains/${encodeURIComponent(trainNumber)}/coaches/${encodeURIComponent(coachCode)}/layout?${qs.toString()}`,
    );
  },
  lookupSeat(coachType: string, seatNumber: number) {
    const qs = new URLSearchParams({
      coach_type: coachType,
      seat_number: String(seatNumber),
    });
    return request<SeatTemplate>(`/api/coaches/lookup?${qs.toString()}`);
  },
  holdSeats(payload: {
    train_number: string;
    journey_date: string;
    coach_code: string;
    seat_numbers: number[];
    from_stop_order: number;
    to_stop_order: number;
  }) {
    return request<HoldResponse>('/api/bookings/hold', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  releaseHolds(payload: {
    train_number: string;
    journey_date: string;
    coach_code: string;
    seat_numbers: number[];
    from_stop_order: number;
    to_stop_order: number;
  }) {
    return request<{ released: number }>('/api/bookings/hold', {
      method: 'DELETE',
      body: JSON.stringify(payload),
    });
  },
  confirmBooking(payload: {
    train_number: string;
    journey_date: string;
    coach_code: string;
    from_stop_order: number;
    to_stop_order: number;
    passengers: { seat_number: number; passenger_name: string; passenger_age: number }[];
  }) {
    return request<BookingReceipt>('/api/bookings/confirm', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  getMyBookings() {
    return request<BookingReceipt[]>('/api/bookings/my');
  },
  cancelBooking(pnr: string) {
    return request<BookingReceipt>(`/api/bookings/${encodeURIComponent(pnr)}/cancel`, {
      method: 'POST',
    });
  },
  recommendSeats(payload: {
    train_number: string;
    journey_date: string;
    coach_code: string;
    from_stop_order: number;
    to_stop_order: number;
    passenger_count: number;
    senior_count: number;
    prefer_same_bay: boolean;
    away_from_washroom: boolean;
    prefer_side_berths: boolean;
  }) {
    return request<RecommendResponse>('/api/bookings/recommend', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  simulateRace(payload: {
    train_number: string;
    journey_date: string;
    coach_code: string;
    seat_number: number;
    from_stop_order: number;
    to_stop_order: number;
    concurrency: number;
  }) {
    return request<SimulateRaceResponse>('/api/bookings/simulate-race', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
