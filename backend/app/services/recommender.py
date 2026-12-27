"""Smart Group Seat Recommender: weighted bay/cluster scoring engine."""

from itertools import combinations
from sqlalchemy.orm import Session

from app.schemas import RecommendRequest, RecommendResponse, RecommendationCluster, SeatTemplate
from app.services.booking_service import (
    _resolve_train_and_coach,
    get_overlapping_seat_maps,
    lazy_cleanup_expired_locks,
)
from app.services.coach_templates import generate_coach_template


def _is_lower_berth(seat: SeatTemplate) -> bool:
    return seat.berth_type in {"LB", "SL"}


def _pick_seats_from_pool(
    pool: list[SeatTemplate],
    passenger_count: int,
    senior_count: int,
    prefer_side_berths: bool,
) -> list[SeatTemplate]:
    """Greedily pick seniors onto Lower/Side-Lower berths, then remaining seats."""
    def sort_key(s: SeatTemplate) -> tuple[int, int, int]:
        side_prio = 0 if (prefer_side_berths and s.side == "SIDE") or (not prefer_side_berths and s.side == "MAIN") else 1
        lower_prio = 0 if _is_lower_berth(s) else 1
        return (lower_prio, side_prio, s.seat_number)

    lower_pool = sorted([s for s in pool if _is_lower_berth(s)], key=sort_key)
    other_pool = sorted([s for s in pool if not _is_lower_berth(s)], key=sort_key)

    chosen: list[SeatTemplate] = []
    seniors_assigned = 0

    for seat in lower_pool:
        if len(chosen) >= passenger_count:
            break
        if seniors_assigned < senior_count:
            chosen.append(seat)
            seniors_assigned += 1

    remaining_pool = [
        s for s in [*lower_pool, *other_pool] if s.seat_number not in {c.seat_number for c in chosen}
    ]
    remaining_pool.sort(
        key=lambda s: (
            0 if (prefer_side_berths and s.side == "SIDE") or (not prefer_side_berths and s.side == "MAIN") else 1,
            0 if _is_lower_berth(s) else 1,
            s.seat_number,
        )
    )
    for seat in remaining_pool:
        if len(chosen) >= passenger_count:
            break
        chosen.append(seat)

    return sorted(chosen, key=lambda s: s.seat_number)


def recommend_group_seats(db: Session, req: RecommendRequest) -> RecommendResponse:
    """Rank and return Top 3 optimal seat clusters for group & senior constraints."""
    train, coach, _ = _resolve_train_and_coach(
        db, req.train_number, req.coach_code, req.from_stop_order, req.to_stop_order
    )
    lazy_cleanup_expired_locks(db)
    db.commit()

    total_bays, templates = generate_coach_template(coach.coach_type)
    booked_seats, lock_by_seat = get_overlapping_seat_maps(
        db, train.id, req.journey_date, coach.coach_code, req.from_stop_order, req.to_stop_order
    )
    unavailable = booked_seats | set(lock_by_seat.keys())
    available = [t for t in templates if t.seat_number not in unavailable]

    if len(available) < req.passenger_count:
        return RecommendResponse(coach_code=coach.coach_code, recommendations=[])

    by_bay: dict[int, list[SeatTemplate]] = {}
    for s in available:
        by_bay.setdefault(s.bay, []).append(s)

    candidates: list[tuple[int, list[int], list[SeatTemplate], list[str]]] = []
    seen_seat_sets: set[tuple[int, ...]] = set()

    # 1. Single-bay clusters
    for bay, seats in by_bay.items():
        if len(seats) >= req.passenger_count:
            chosen = _pick_seats_from_pool(
                seats,
                req.passenger_count,
                0 if coach.coach_type == "CC" else req.senior_count,
                False if coach.coach_type == "CC" else req.prefer_side_berths,
            )
            _score_and_add_candidate(
                candidates,
                seen_seat_sets,
                [bay],
                chosen,
                req,
                is_single_bay=True,
                is_adjacent=False,
                coach_type=coach.coach_type,
            )

    # 2. Adjacent bay pairs (bay i, bay i+1)
    for bay in range(1, total_bays):
        pair_seats = by_bay.get(bay, []) + by_bay.get(bay + 1, [])
        if len(pair_seats) >= req.passenger_count and by_bay.get(bay) and by_bay.get(bay + 1):
            chosen = _pick_seats_from_pool(
                pair_seats,
                req.passenger_count,
                0 if coach.coach_type == "CC" else req.senior_count,
                False if coach.coach_type == "CC" else req.prefer_side_berths,
            )
            bays_used = sorted({s.bay for s in chosen})
            _score_and_add_candidate(
                candidates,
                seen_seat_sets,
                bays_used,
                chosen,
                req,
                is_single_bay=(len(bays_used) == 1),
                is_adjacent=(len(bays_used) == 2),
                coach_type=coach.coach_type,
            )

    # 3. Fallback global clusters if coach is heavily booked
    if len(candidates) < 3:
        if req.passenger_count <= 2 or len(available) <= 16:
            # Also try top non-adjacent bay pairs / global best
            pass
        chosen = _pick_seats_from_pool(
            available,
            req.passenger_count,
            0 if coach.coach_type == "CC" else req.senior_count,
            False if coach.coach_type == "CC" else req.prefer_side_berths,
        )
        bays_used = sorted({s.bay for s in chosen})
        _score_and_add_candidate(
            candidates,
            seen_seat_sets,
            bays_used,
            chosen,
            req,
            is_single_bay=(len(bays_used) == 1),
            is_adjacent=(len(bays_used) == 2 and bays_used[1] - bays_used[0] == 1),
            coach_type=coach.coach_type,
        )
        # Try any 2-bay combinations with enough seats
        bay_keys = sorted(by_bay.keys())
        for b1, b2 in combinations(bay_keys, 2):
            if len(candidates) >= 12:
                break
            pair = by_bay[b1] + by_bay[b2]
            if len(pair) >= req.passenger_count:
                chosen_pair = _pick_seats_from_pool(
                    pair,
                    req.passenger_count,
                    0 if coach.coach_type == "CC" else req.senior_count,
                    False if coach.coach_type == "CC" else req.prefer_side_berths,
                )
                bays_used = sorted({s.bay for s in chosen_pair})
                _score_and_add_candidate(
                    candidates,
                    seen_seat_sets,
                    bays_used,
                    chosen_pair,
                    req,
                    is_single_bay=(len(bays_used) == 1),
                    is_adjacent=(len(bays_used) == 2 and bays_used[1] - bays_used[0] == 1),
                    coach_type=coach.coach_type,
                )

    candidates.sort(key=lambda item: (-item[0], len(item[1]), item[2][0].seat_number))

    top_clusters = [
        RecommendationCluster(
            rank=idx,
            score=score,
            bays=bays,
            seat_numbers=[s.seat_number for s in seats],
            berth_summary=[f"{s.seat_number} ({s.berth_type})" for s in seats],
            reasons=reasons,
        )
        for idx, (score, bays, seats, reasons) in enumerate(candidates[:3], start=1)
    ]

    return RecommendResponse(coach_code=coach.coach_code, recommendations=top_clusters)


def _score_and_add_candidate(
    candidates: list[tuple[int, list[int], list[SeatTemplate], list[str]]],
    seen_seat_sets: set[tuple[int, ...]],
    bays: list[int],
    chosen: list[SeatTemplate],
    req: RecommendRequest,
    is_single_bay: bool,
    is_adjacent: bool,
    coach_type: str = "3A",
) -> None:
    seat_tuple = tuple(s.seat_number for s in chosen)
    if seat_tuple in seen_seat_sets:
        return
    seen_seat_sets.add(seat_tuple)

    unit_singular = "Row" if coach_type == "CC" else "Bay"
    unit_plural = "Rows" if coach_type == "CC" else "Bays"

    score = 0
    reasons: list[str] = []

    if is_single_bay:
        score += 50 if req.prefer_same_bay else 30
        reasons.append(f"All together in {unit_singular} {bays[0]}")
    elif is_adjacent:
        score += 20
        reasons.append(f"Adjacent {unit_plural} {bays[0]} & {bays[1]}")
    else:
        reasons.append(f"Across {unit_plural} {', '.join(str(b) for b in bays)}")

    if coach_type != "CC":
        lower_count = sum(1 for s in chosen if _is_lower_berth(s))
        if req.senior_count > 0:
            satisfied = min(lower_count, req.senior_count)
            missing = req.senior_count - satisfied
            score += satisfied * 30 - missing * 40
            if missing == 0:
                reasons.append(f"{satisfied} Lower Berth(s) for senior(s)")
            else:
                reasons.append(f"Only {satisfied}/{req.senior_count} Lower Berth(s) available")
        elif lower_count > 0:
            score += lower_count * 5
            reasons.append(f"Includes {lower_count} Lower Berth(s)")

    any_near_washroom = any(s.near_washroom for s in chosen)
    if req.away_from_washroom:
        if not any_near_washroom:
            score += 20
            reasons.append(
                "Quiet mid-coach row (away from doorway)"
                if coach_type == "CC"
                else "Quiet middle bay (away from washroom)"
            )
        else:
            score -= 25
            reasons.append(
                "Near doorway / vestibule row"
                if coach_type == "CC"
                else "Near door/washroom end bay"
            )

    if coach_type != "CC" and req.prefer_side_berths:
        side_count = sum(1 for s in chosen if s.side == "SIDE")
        if side_count > 0:
            score += side_count * 15
            reasons.append(f"{side_count} Side Berth(s) included")

    candidates.append((score, bays, chosen, reasons))
