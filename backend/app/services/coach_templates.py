"""Deterministic Indian Railways coach layout engine (2D & 3D-ready spatial coordinates)."""

from fastapi import HTTPException, status

from app.schemas import SeatTemplate


def generate_coach_template(coach_type: str) -> tuple[int, list[SeatTemplate]]:
    """
    Generate deterministic spatial coordinates and metadata for every berth/seat
    in an Indian Railways coach of type 3A, SL, 2A, 1A, or CC.
    Returns (total_bays, list[SeatTemplate]).
    """
    ctype = coach_type.strip().upper()
    if ctype in {"3A", "3E", "SL"}:
        return _build_3a_sl()
    if ctype == "2A":
        return _build_2a()
    if ctype == "1A":
        return _build_1a()
    if ctype == "CC":
        return _build_cc()

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f"Unsupported bookable coach type: {coach_type}",
    )


def _build_3a_sl() -> tuple[int, list[SeatTemplate]]:
    """72 berths across 9 bays of 8 (6 Main + 2 Side)."""
    seats: list[SeatTemplate] = []
    for n in range(1, 73):
        bay = ((n - 1) // 8) + 1
        pos = ((n - 1) % 8) + 1
        near_washroom = bay in (1, 9)
        is_emergency_window = bay in (3, 7)

        if pos in (1, 4):
            berth_type, tier, side = "LB", "LOWER", "MAIN"
            is_window, has_socket = True, True
            daytime_note = "Lower berth serves as daytime seating for bay passengers (6:00 AM – 10:00 PM)."
        elif pos in (2, 5):
            berth_type, tier, side = "MB", "MIDDLE", "MAIN"
            is_window, has_socket = False, False
            daytime_note = "Middle berth must remain folded down between 6:00 AM and 10:00 PM."
        elif pos in (3, 6):
            berth_type, tier, side = "UB", "UPPER", "MAIN"
            is_window = False
            has_socket = pos == 3
            daytime_note = "Upper berth remains accessible for sleeping during daytime hours."
        elif pos == 7:
            berth_type, tier, side = "SL", "LOWER", "SIDE"
            is_window, has_socket = True, True
            daytime_note = "Converts to 2 daytime window seats shared with the Side Upper passenger."
        else:
            berth_type, tier, side = "SU", "UPPER", "SIDE"
            is_window, has_socket = False, True
            daytime_note = "Shares Side Lower daytime window seating between 6:00 AM and 10:00 PM."

        seats.append(
            SeatTemplate(
                seat_number=n,
                bay=bay,
                berth_type=berth_type,
                tier=tier,
                side=side,
                position_in_bay=pos,
                near_washroom=near_washroom,
                has_socket=has_socket,
                is_window=is_window,
                is_emergency_window=is_emergency_window,
                daytime_note=daytime_note,
            )
        )
    return 9, seats


def _build_2a() -> tuple[int, list[SeatTemplate]]:
    """46 berths across 7 full bays of 6 (4 Main + 2 Side) + Bay 8 half-bay of 4."""
    seats: list[SeatTemplate] = []
    for n in range(1, 47):
        if n <= 42:
            bay = ((n - 1) // 6) + 1
            pos = ((n - 1) % 6) + 1
            pos_map = {
                1: ("LB", "LOWER", "MAIN", True),
                2: ("UB", "UPPER", "MAIN", False),
                3: ("LB", "LOWER", "MAIN", True),
                4: ("UB", "UPPER", "MAIN", False),
                5: ("SL", "LOWER", "SIDE", True),
                6: ("SU", "UPPER", "SIDE", False),
            }
            berth_type, tier, side, is_window = pos_map[pos]
        else:
            bay = 8
            pos = n - 42
            pos_map_8 = {
                1: ("LB", "LOWER", "MAIN", True),
                2: ("UB", "UPPER", "MAIN", False),
                3: ("SL", "LOWER", "SIDE", True),
                4: ("SU", "UPPER", "SIDE", False),
            }
            berth_type, tier, side, is_window = pos_map_8[pos]

        daytime_note = (
            "Individual curtain-equipped 2AC berth; lower berth hosts daytime seating."
            if tier == "LOWER"
            else "Individual curtain-equipped 2AC upper berth with dedicated reading lamp."
        )
        seats.append(
            SeatTemplate(
                seat_number=n,
                bay=bay,
                berth_type=berth_type,
                tier=tier,
                side=side,
                position_in_bay=pos,
                near_washroom=bay in (1, 8),
                has_socket=True,
                is_window=is_window,
                is_emergency_window=bay in (3, 6),
                daytime_note=daytime_note,
            )
        )
    return 8, seats


def _build_1a() -> tuple[int, list[SeatTemplate]]:
    """18 berths across 5 lockable compartments (Coupe A: 2, Cabins B–E: 4 each)."""
    seats: list[SeatTemplate] = []
    compartments = [(1, 2), (2, 4), (3, 4), (4, 4), (5, 4)]
    seat_num = 1
    for bay, count in compartments:
        for pos in range(1, count + 1):
            is_lower = pos % 2 == 1
            berth_type = "LB" if is_lower else "UB"
            tier = "LOWER" if is_lower else "UPPER"
            seats.append(
                SeatTemplate(
                    seat_number=seat_num,
                    bay=bay,
                    berth_type=berth_type,
                    tier=tier,
                    side="MAIN",
                    position_in_bay=pos,
                    near_washroom=bay in (1, 5),
                    has_socket=True,
                    is_window=is_lower,
                    is_emergency_window=bay == 3,
                    daytime_note="Private lockable First AC compartment with steward call bell and footrest.",
                )
            )
            seat_num += 1
    return 5, seats


def _build_cc() -> tuple[int, list[SeatTemplate]]:
    """78 seats across 16 rows (15 rows of 3+2 + Row 16 of 3)."""
    seats: list[SeatTemplate] = []
    for n in range(1, 79):
        if n <= 75:
            bay = ((n - 1) // 5) + 1
            pos = ((n - 1) % 5) + 1
            pos_map = {
                1: ("WS", "MAIN", True),
                2: ("MS", "MAIN", False),
                3: ("AS", "MAIN", False),
                4: ("AS", "SIDE", False),
                5: ("WS", "SIDE", True),
            }
            berth_type, side, is_window = pos_map[pos]
        else:
            bay = 16
            pos = n - 75
            pos_map_16 = {
                1: ("WS", "MAIN", True),
                2: ("MS", "MAIN", False),
                3: ("AS", "MAIN", False),
            }
            berth_type, side, is_window = pos_map_16[pos]

        seats.append(
            SeatTemplate(
                seat_number=n,
                bay=bay,
                berth_type=berth_type,
                tier="LOWER",
                side=side,
                position_in_bay=pos,
                near_washroom=bay in (1, 16),
                has_socket=True,
                is_window=is_window,
                is_emergency_window=bay in (5, 11),
                daytime_note="Reclining AC Chair Car seat with fold-out tray table.",
            )
        )
    return 16, seats
