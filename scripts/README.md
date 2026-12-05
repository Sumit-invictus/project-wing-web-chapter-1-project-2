
# SocietyDex Statistics Engine

A Python utility for calculating normalized performance statistics
for KIIT University societies.

This module processes manually maintained JSON data, validates
society records, calculates five performance metrics, and exports
database-compatible JSON for the SocietyDex application.

## Features

- Five independent scoring algorithms.
- Normalization into integer scores between 0 and 100.
- Configurable reference maxima.
- Missing-data handling with proportional weight redistribution.
- Input validation and meaningful error messages.
- Batch processing of multiple societies.
- JSON output compatible with Supabase PostgreSQL.
- Automated unit tests.

## Project Structure

scripts/
├── stats_engine.py
├── README.md
├── data/
│   └── societies.json
├── output/
│   └── society_stats.json
└── tests/
    └── test_stats_engine.py

## Requirements

- Python 3.10 or newer.
- No external Python packages required.

## Running the Engine

Run from the repository root:

```bash
python scripts/stats_engine.py
```

The engine reads:

scripts/data/societies.json

The generated output is saved to:

scripts/output/society_stats.json

## Input Data

Each society requires a unique society_id.

The input contains five categories:

### 1. Activity
- events_last_90_days
- updates_last_30_days

### 2. Events
- total_events_last_12_months

### 3. Community
- total_members
- active_members
- followers
- engaged_followers_last_30_days

### 4. Innovation
- hackathon_wins
- research_papers
- technical_projects

### 5. Technical Skill
- technical_workshops
- domain_complexity (integer from 1 to 5)

Individual metrics may be omitted or set to null.

A zero represents confirmed absence of an activity.
A null value represents unavailable information.

## Scoring Methodology

All component scores are normalized to a 0–100 scale.

### Activity

- Recent event frequency: 60%
- Recent updates: 40%

Reference maxima:
- 6 events in 90 days.
- 8 updates in 30 days.

### Events

- Total events in 12 months: 100%

Reference maximum:
- 12 events per year.

### Community

- Member size: 50%
- Active member ratio: 25%
- Follower engagement: 25%

Reference maximum:
- 200 members.

### Innovation

- Hackathon wins: 30%
- Research papers: 30%
- Technical projects: 40%

Reference maxima:
- 5 hackathon wins.
- 3 research papers.
- 10 technical projects.

### Technical Skill

- Domain complexity: 60%
- Technical workshops: 40%

Reference maxima:
- Domain complexity: levels 1–5.
- 8 workshops per year.

These are initial configurable scoring assumptions,
not official KIIT performance standards.

## Missing Data Handling

Missing metrics are excluded from calculations.

The weights of available components are redistributed
proportionally.

If no component is available for a category,
the resulting score is null.

Missing data is never automatically treated as zero.

## Validation

The engine rejects:

- Negative counts.
- Invalid numeric types.
- Duplicate society IDs.
- Active members exceeding total members.
- Engaged followers exceeding total followers.
- Recent events exceeding annual events.
- Domain complexity outside 1–5.

Invalid input prevents score generation.

## Output Format

The generated JSON contains:

- society_id
- activity
- events
- community
- innovation
- technical_skill
- updated_at

The five score fields are integers between 0 and 100,
or null when no component is available.

The output is structured for insertion into
the Supabase society_stats table.

The engine does not directly connect to Supabase.

## Running Tests

Run the automated test suite:

```bash
python -m unittest discover -s scripts/tests -v
```

Check Python compilation:

```bash
python -m compileall -q scripts
```

## Configuration

Reference maxima and scoring weights are defined
in stats_engine.py and can be adjusted as the project
collects real society activity data.

## Integration

The engine is designed to operate independently
of the frontend.

Its JSON output can later be supplied to the
Supabase database integration.
