import "@tanstack/react-start/server-only"
import type { DatabaseSync } from "node:sqlite"

export const SCHEMA_VERSION = 1

export const SCHEDULE_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS datasets (
  id TEXT PRIMARY KEY,
  current_week_start TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS locations (
  dataset_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  timezone TEXT NOT NULL,
  weekly_labor_budget REAL NOT NULL,
  open_time TEXT NOT NULL,
  close_time TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (dataset_id, id),
  FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS employees (
  dataset_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  initials TEXT NOT NULL,
  email TEXT NOT NULL,
  primary_location_id TEXT NOT NULL,
  primary_role TEXT NOT NULL,
  hourly_rate REAL NOT NULL,
  max_weekly_hours REAL NOT NULL DEFAULT 40,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (dataset_id, id),
  FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE CASCADE,
  FOREIGN KEY (dataset_id, primary_location_id) REFERENCES locations(dataset_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS employee_locations (
  dataset_id TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  location_id TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (dataset_id, employee_id, location_id),
  FOREIGN KEY (dataset_id, employee_id) REFERENCES employees(dataset_id, id) ON DELETE CASCADE,
  FOREIGN KEY (dataset_id, location_id) REFERENCES locations(dataset_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS employee_roles (
  dataset_id TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  role TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (dataset_id, employee_id, role),
  FOREIGN KEY (dataset_id, employee_id) REFERENCES employees(dataset_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS availability (
  dataset_id TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  day_of_week INTEGER NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (dataset_id, employee_id, day_of_week, start_time, end_time),
  FOREIGN KEY (dataset_id, employee_id) REFERENCES employees(dataset_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS shifts (
  dataset_id TEXT NOT NULL,
  id TEXT NOT NULL,
  location_id TEXT NOT NULL,
  employee_id TEXT,
  date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  role TEXT NOT NULL,
  status TEXT NOT NULL,
  break_minutes INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (dataset_id, id),
  FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE CASCADE,
  FOREIGN KEY (dataset_id, location_id) REFERENCES locations(dataset_id, id) ON DELETE CASCADE,
  FOREIGN KEY (dataset_id, employee_id) REFERENCES employees(dataset_id, id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS time_off (
  dataset_id TEXT NOT NULL,
  id TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  status TEXT NOT NULL,
  reason TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'pto',
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (dataset_id, id),
  FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE CASCADE,
  FOREIGN KEY (dataset_id, employee_id) REFERENCES employees(dataset_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_shifts_dataset_date ON shifts (dataset_id, date);
CREATE INDEX IF NOT EXISTS idx_shifts_dataset_employee ON shifts (dataset_id, employee_id);
CREATE INDEX IF NOT EXISTS idx_time_off_dataset_employee ON time_off (dataset_id, employee_id);
CREATE INDEX IF NOT EXISTS idx_availability_dataset_employee ON availability (dataset_id, employee_id);
`

/**
 * Applies the normalized SQLite schema idempotently and enforces foreign keys.
 */
export function applyScheduleSchema(db: DatabaseSync): void {
  db.exec("PRAGMA foreign_keys = ON;")
  db.exec(SCHEDULE_SCHEMA_SQL)
}
