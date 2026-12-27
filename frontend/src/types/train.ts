export interface User {
  id: number;
  email: string;
  full_name: string;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface TrainSearchResult {
  train_number: string;
  train_name: string;
  source_code: string;
  dest_code: string;
  data_source: string;
}

export interface TrainStop {
  stop_order: number;
  station_code: string;
  station_name: string;
  arrival_time: string | null;
  departure_time: string | null;
  distance_km: number;
}

export interface TrainCoach {
  position: number;
  coach_code: string;
  coach_type: string;
  display_badge: string | null;
  is_bookable: boolean;
  total_seats: number;
  available_seats: number | null;
}

export interface TrainDetail {
  train_number: string;
  train_name: string;
  source_code: string;
  dest_code: string;
  data_source: string;
  stops: TrainStop[];
  coaches: TrainCoach[];
}

export type SeatStatus = 'AVAILABLE' | 'SELECTED' | 'HELD' | 'BOOKED';
export type SeatTier = 'LOWER' | 'MIDDLE' | 'UPPER';
export type TierFilter = 'ALL' | SeatTier | 'SIDE';

export interface SeatTemplate {
  seat_number: number;
  bay: number;
  berth_type: string;
  tier: SeatTier;
  side: 'MAIN' | 'SIDE';
  position_in_bay: number;
  near_washroom: boolean;
  has_socket: boolean;
  is_window: boolean;
  is_emergency_window: boolean;
  daytime_note: string;
}

export interface OccupiedSegment {
  from_seq: number;
  to_seq: number;
  from_code: string;
  to_code: string;
  kind: 'BOOKED' | 'HELD' | 'YOUR_HOLD';
}

export interface SeatItem extends SeatTemplate {
  status: SeatStatus;
  hold_expires_at: string | null;
  occupied_segments: OccupiedSegment[];
}

export interface CoachLayout {
  train_number: string;
  train_name: string;
  journey_date: string;
  from_stop_order: number;
  to_stop_order: number;
  coach_code: string;
  coach_type: string;
  display_badge: string | null;
  total_seats: number;
  available_count: number;
  held_count: number;
  booked_count: number;
  selected_count: number;
  total_bays: number;
  seats: SeatItem[];
}

export interface HoldResponse {
  coach_code: string;
  held_seats: number[];
  expires_at: string;
}

export interface BookedSeatDetail {
  seat_number: number;
  passenger_name: string;
  passenger_age: number;
  berth_type: string;
}

export interface BookingReceipt {
  pnr: string;
  status: 'CONFIRMED' | 'CANCELLED' | string;
  train_number: string;
  train_name: string;
  journey_date: string;
  coach_code: string;
  from_stop_order: number;
  from_station_code: string;
  from_station_name: string;
  to_stop_order: number;
  to_station_code: string;
  to_station_name: string;
  created_at: string;
  passengers: BookedSeatDetail[];
}

export interface RecommendationCluster {
  rank: number;
  score: number;
  bays: number[];
  seat_numbers: number[];
  berth_summary: string[];
  reasons: string[];
}

export interface RecommendResponse {
  coach_code: string;
  recommendations: RecommendationCluster[];
}

export interface SimulateRaceResponse {
  seat_number: number;
  total_requests: number;
  confirmed: number;
  conflicts_409: number;
  other_errors: number;
  elapsed_ms: number;
  winning_pnr: string | null;
}
