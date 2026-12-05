
"""
KIIT SocietyDex - Society Statistics Engine

Reads raw society information from JSON.
"""

import json
from pathlib import Path
from typing import Any
from datetime import datetime, timezone


# Locate the data directory relative to this Python file.
SCRIPT_DIR = Path(__file__).resolve().parent

DEFAULT_INPUT_PATH = SCRIPT_DIR / "data" / "societies.json"

DEFAULT_OUTPUT_PATH = SCRIPT_DIR / "output" / "society_stats.json"


class StatsEngineError(Exception):
    """Raised when the scoring engine encounters invalid input."""


def load_input(file_path: str | Path = DEFAULT_INPUT_PATH) -> dict[str, Any]:
    """
    Load society information from a JSON file.

    Args:
        file_path: Location of the input JSON file.

    Returns:
        Parsed JSON dictionary.

    Raises:
        StatsEngineError: If the file is missing or invalid.
    """

    path = Path(file_path)

    try:
        with path.open("r", encoding="utf-8") as file:
            data = json.load(file)

    except FileNotFoundError:
        raise StatsEngineError(
            f"Input file not found: {path}"
        ) from None

    except json.JSONDecodeError as error:
        raise StatsEngineError(
            f"Invalid JSON at line {error.lineno}, "
            f"column {error.colno}: {error.msg}"
        ) from None

    if not isinstance(data, dict):
        raise StatsEngineError(
            "The input must be a JSON object."
        )

    if not isinstance(data.get("societies"), list):
        raise StatsEngineError(
            "Input must contain a 'societies' list."
        )

    return data


# Raw metrics accepted by the scoring engine.
COUNT_FIELDS = {
    "activity": (
        "events_last_90_days",
        "updates_last_30_days",
    ),
    "events": (
        "total_events_last_12_months",
    ),
    "community": (
        "total_members",
        "active_members",
        "followers",
        "engaged_followers_last_30_days",
    ),
    "innovation": (
        "hackathon_wins",
        "research_papers",
        "technical_projects",
    ),
    "technical_skill": (
        "technical_workshops",
    ),
}


def validate_input(data: dict[str, Any]) -> None:
    """
    Validate all society records before scoring.

    Missing and null metrics are allowed.
    Negative counts, invalid types, impossible ratios,
    and duplicate society IDs are rejected.
    """

    societies = data["societies"]
    seen_ids = set()

    for index, society in enumerate(societies):
        prefix = f"societies[{index}]"

        if not isinstance(society, dict):
            raise StatsEngineError(
                f"{prefix} must be a JSON object."
            )

        society_id = society.get("society_id")

        if not isinstance(society_id, str) or not society_id.strip():
            raise StatsEngineError(
                f"{prefix}.society_id must be a non-empty string."
            )

        if society_id in seen_ids:
            raise StatsEngineError(
                f"Duplicate society ID: {society_id}"
            )

        seen_ids.add(society_id)

        if "name" in society:
            name = society["name"]
            if not isinstance(name, str) or not name.strip():
                raise StatsEngineError(
                    f"{prefix}.name must be a non-empty string."
                )

        # Validate individual categories and metrics.
        for category, fields in COUNT_FIELDS.items():
            category_data = society.get(category)

            # An entirely missing category is allowed.
            if category_data is None:
                continue

            if not isinstance(category_data, dict):
                raise StatsEngineError(
                    f"{prefix}.{category} must be an object or null."
                )

            for field in fields:
                value = category_data.get(field)

                # Missing and null values mean unavailable.
                if value is None:
                    continue

                # bool is a subclass of int in Python,
                # so explicitly reject it.
                if isinstance(value, bool) or not isinstance(value, int):
                    raise StatsEngineError(
                        f"{prefix}.{category}.{field} must be an integer or null."
                    )

                if value < 0:
                    raise StatsEngineError(
                        f"{prefix}.{category}.{field} cannot be negative."
                    )

        # Domain complexity must be between 1 and 5.
        technical = society.get("technical_skill")

        if technical is not None:
            complexity = technical.get("domain_complexity")

            if complexity is not None:
                if (
                    isinstance(complexity, bool)
                    or not isinstance(complexity, int)
                    or not 1 <= complexity <= 5
                ):
                    raise StatsEngineError(
                        f"{prefix}.technical_skill.domain_complexity "
                        "must be an integer between 1 and 5."
                    )

        # Active members cannot exceed total members.
        community = society.get("community") or {}

        members = community.get("total_members")
        active = community.get("active_members")

        if members is not None and active is not None:
            if active > members:
                raise StatsEngineError(
                    f"{prefix}: active_members cannot exceed total_members."
                )

        # Engaged followers cannot exceed total followers.
        followers = community.get("followers")
        engaged = community.get("engaged_followers_last_30_days")

        if followers is not None and engaged is not None:
            if engaged > followers:
                raise StatsEngineError(
                    f"{prefix}: engaged followers cannot exceed total followers."
                )

        # Events in 90 days cannot exceed events in 12 months.
        activity = society.get("activity") or {}
        events = society.get("events") or {}

        recent_events = activity.get("events_last_90_days")
        annual_events = events.get("total_events_last_12_months")

        if recent_events is not None and annual_events is not None:
            if recent_events > annual_events:
                raise StatsEngineError(
                    f"{prefix}: 90-day events cannot exceed 12-month events."
                )

    return None



# ============================================================
# SCORING CONFIGURATION
# ============================================================

REFERENCE_MAXIMA = {
    "activity_events": 6,
    "activity_updates": 8,
    "annual_events": 12,
    "members": 200,
    "hackathon_wins": 5,
    "research_papers": 3,
    "technical_projects": 10,
    "technical_workshops": 8,
}

# ============================================================
# COMMON SCORING UTILITIES
# ============================================================

def normalize_count(
    value: int | None,
    reference_max: int
) -> float | None:
    """
    Convert a raw count into a score between 0 and 100.

    Missing values remain None.
    Scores are capped at 100.
    """

    if value is None:
        return None

    return min((value / reference_max) * 100, 100.0)


def ratio_score(
    numerator: int | None,
    denominator: int | None
) -> float | None:
    """
    Calculate a percentage from two available counts.

    Returns None when either value is unavailable.
    """

    if numerator is None or denominator is None:
        return None

    if denominator == 0:
        return 0.0

    return (numerator / denominator) * 100


def weighted_average(
    components: list[tuple[float | None, float]]
) -> int | None:
    """
    Calculate a weighted average using available components.

    Missing scores are excluded and remaining weights
    are redistributed proportionally.

    Returns None when no component is available.
    """

    available = [
        (score, weight)
        for score, weight in components
        if score is not None
    ]

    if not available:
        return None

    total_weight = sum(weight for _, weight in available)

    weighted_sum = sum(
        score * weight
        for score, weight in available
    )

    result = weighted_sum / total_weight

    # Round positive values using conventional half-up rounding.
    return int(result + 0.5)


# ============================================================
# 1. ACTIVITY SCORE
# ============================================================

def calculate_activity(society: dict) -> int | None:
    activity = society.get("activity") or {}

    event_score = normalize_count(
        activity.get("events_last_90_days"),
        REFERENCE_MAXIMA["activity_events"]
    )

    update_score = normalize_count(
        activity.get("updates_last_30_days"),
        REFERENCE_MAXIMA["activity_updates"]
    )

    return weighted_average([
        (event_score, 0.60),
        (update_score, 0.40),
    ])


# ============================================================
# 2. EVENTS SCORE
# ============================================================

def calculate_events(society: dict) -> int | None:
    events = society.get("events") or {}

    score = normalize_count(
        events.get("total_events_last_12_months"),
        REFERENCE_MAXIMA["annual_events"]
    )

    return int(score + 0.5) if score is not None else None


# ============================================================
# 3. COMMUNITY SCORE
# ============================================================

def calculate_community(society: dict) -> int | None:
    community = society.get("community") or {}

    member_score = normalize_count(
        community.get("total_members"),
        REFERENCE_MAXIMA["members"]
    )

    active_ratio = ratio_score(
        community.get("active_members"),
        community.get("total_members")
    )

    follower_engagement = ratio_score(
        community.get("engaged_followers_last_30_days"),
        community.get("followers")
    )

    return weighted_average([
        (member_score, 0.50),
        (active_ratio, 0.25),
        (follower_engagement, 0.25),
    ])


# ============================================================
# 4. INNOVATION SCORE
# ============================================================

def calculate_innovation(society: dict) -> int | None:
    innovation = society.get("innovation") or {}

    hackathon_score = normalize_count(
        innovation.get("hackathon_wins"),
        REFERENCE_MAXIMA["hackathon_wins"]
    )

    research_score = normalize_count(
        innovation.get("research_papers"),
        REFERENCE_MAXIMA["research_papers"]
    )

    project_score = normalize_count(
        innovation.get("technical_projects"),
        REFERENCE_MAXIMA["technical_projects"]
    )

    return weighted_average([
        (hackathon_score, 0.30),
        (research_score, 0.30),
        (project_score, 0.40),
    ])


# ============================================================
# 5. TECHNICAL SKILL SCORE
# ============================================================

def calculate_technical_skill(society: dict) -> int | None:
    technical = society.get("technical_skill") or {}

    complexity = technical.get("domain_complexity")

    complexity_score = (
        ((complexity - 1) / 4) * 100
        if complexity is not None
        else None
    )

    workshop_score = normalize_count(
        technical.get("technical_workshops"),
        REFERENCE_MAXIMA["technical_workshops"]
    )

    return weighted_average([
        (complexity_score, 0.60),
        (workshop_score, 0.40),
    ])


# ============================================================
# COMPLETE SOCIETY STATISTICS
# ============================================================

def calculate_society_stats(society: dict) -> dict:
    """
    Calculate all five scores for one society.

    Returns a database-compatible statistics record.
    """

    return {
        "society_id": society["society_id"],
        "activity": calculate_activity(society),
        "events": calculate_events(society),
        "community": calculate_community(society),
        "innovation": calculate_innovation(society),
        "technical_skill": calculate_technical_skill(society),
        "updated_at": datetime.now(timezone.utc)
            .isoformat(timespec="seconds")
            .replace("+00:00", "Z"),
    }



def write_output(
    records: list[dict],
    file_path: str | Path = DEFAULT_OUTPUT_PATH
) -> None:
    """
    Save calculated society statistics as formatted JSON.

    Creates the output directory if it does not exist.
    """

    path = Path(file_path)

    try:
        path.parent.mkdir(parents=True, exist_ok=True)

        with path.open("w", encoding="utf-8") as file:
            json.dump(
                records,
                file,
                indent=4,
                ensure_ascii=False
            )
            file.write("\n")

    except OSError as error:
        raise StatsEngineError(
            f"Could not write output file: {error}"
        ) from error



def main() -> None:
    """Load, validate, calculate and export society statistics."""

    try:
        # 1. Load input data
        data = load_input()

        # 2. Validate input
        validate_input(data)

        # 3. Calculate all society statistics
        results = [
            calculate_society_stats(society)
            for society in data["societies"]
        ]

        # 4. Export JSON output
        write_output(results)

        print(f"Successfully processed {len(results)} societies.")
        print(f"Output saved to: {DEFAULT_OUTPUT_PATH}")

    except StatsEngineError as error:
        print(f"Engine error: {error}")
        raise SystemExit(1)


if __name__ == "__main__":
    main()
