# Neurotica – entity relationship diagram (Phase 0)

Every user-owned table has `user_id → auth.users` and row-level security (owner only). Those links are left out of the diagram to keep it readable. Reference tables (`reward_rules`, `fruit_varieties`, `rooms`, `catalog_items`) are read-only to users.

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : has
  AUTH_USERS ||--o{ VACATIONS : pauses

  SCHEDULES ||--o{ SCHEDULE_PAUSES : "paused by"
  SCHEDULES ||--o{ ROUTINES : drives
  SCHEDULES ||--o{ TASKS : "repeats"
  SCHEDULES ||--o{ HABITS : drives

  PROJECTS ||--o{ TASKS : contains
  TASKS ||--o{ TASKS : "subtask of"
  TASKS ||--o{ TASK_DEPENDENCIES : blocks
  TASKS ||--o{ TASK_TAGS : tagged
  TAGS ||--o{ TASK_TAGS : labels

  ROUTINES ||--o{ ROUTINE_STEPS : "ordered steps"
  ROUTINE_STEPS }o--o| ROUTINES : "nested routine (reference)"
  ROUTINE_STEPS }o--o| INVENTORY_ITEMS : "uses product / medication"
  HABITS }o--o| ROUTINES : "counts when routine done"
  HABITS ||--o| HABIT_PLANTS : grows
  FRUIT_VARIETIES ||--o{ HABIT_PLANTS : species

  OCCURRENCES ||..o| COMPLETIONS : "occurrence_key"
  COMPLETIONS ||--o{ STEP_LOGS : details
  ROUTINE_STEPS ||--o{ STEP_LOGS : "logged as"
  COMPLETIONS ||--o{ GROWTH_EVENTS : "grows plant"
  HABIT_PLANTS ||--o{ GROWTH_EVENTS : receives
  HABIT_PLANTS ||--o{ HARVESTS : yields
  COMPLETIONS ||--o{ INVENTORY_EVENTS : "uses stock"
  INVENTORY_ITEMS ||--o{ INVENTORY_EVENTS : "quantity ledger"
  COMPLETIONS ||..o{ REWARD_LEDGER : "ref = completion:key"
  COMPLETIONS ||..o{ STRIKE_EVENTS : "cleared by"

  REMINDER_POLICIES ||..o{ REMINDERS : "per source"
  OCCURRENCES ||..o| REMINDERS : "occurrence_key"
  REMINDERS ||--o{ NOTIFICATION_LOG : delivered
  AUTH_USERS ||--o{ PUSH_SUBSCRIPTIONS : devices

  PHOTOS ||--o{ ATTACHMENTS : "attached to any entity"

  ROOMS ||--o{ CATALOG_ITEMS : "anchors"
  CATALOG_ITEMS ||--o{ OWNED_ITEMS : owned
  ROOMS ||--o{ ROOM_CONFIGS : "layout presets"
  FRUIT_VARIETIES ||--o{ FRUIT_LEDGER : "fruit inventory"
  AUTH_USERS ||--o{ CLIENT_OPS : "idempotent ops"

  COMPLETIONS {
    uuid id PK "made on device"
    text occurrence_key "type:id@date#time"
    enum source_type
    uuid source_id
    date occurs_on
    enum status "full essential partial skipped rescheduled missed"
    bool low_energy
    text title_snapshot
    timestamptz voided_at "undo; never deleted"
  }
  REWARD_LEDGER {
    uuid id PK
    text idem_key UK "per user"
    text ref "grouping for net/undo"
    int xp
    int coins
  }
  SCHEDULES {
    uuid id PK
    enum repeat "once daily weekly monthly yearly dates after_completion"
    int every_n
    int[] weekdays
    time[] times
    date start_date
    date[] skip_dates
    date[] extra_dates
  }
  ROUTINE_STEPS {
    uuid id PK
    uuid routine_id FK
    int position
    enum type "check timer quantity medication product photo measurement journal finance inventory input routine"
    bool essential "kept in low-energy mode"
    uuid linked_routine_id FK
    uuid linked_item_id FK
  }
  GROWTH_EVENTS {
    uuid plant_id FK
    uuid completion_id FK
    text growth_key "habit:id@date (unique while live)"
  }
```

## Uniqueness rules that prevent duplicates

| Guarantee | Enforced by |
|---|---|
| One live outcome per occurrence | `completions_one_live` unique index `(user_id, occurrence_key) where voided_at is null` |
| A queued action applies once | `client_ops.op_id` primary key, checked first in every RPC |
| Rewards paid once per occurrence | `reward_ledger (user_id, idem_key)` unique + net-per-`ref` check |
| One growth point per habit per day | `growth_once (plant_id, growth_key) where voided_at is null` |
| Stock used once per occurrence | `inventory_events_once_per_occurrence (user_id, occurrence_key, item_id) where reason='use' and undone_at is null` |
| One harvest per number | `harvests (plant_id, harvest_number)` |
| One active layout per room | `room_configs_one_active` |
