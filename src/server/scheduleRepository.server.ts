import "@tanstack/react-start/server-only"
import type { DatabaseSync } from "node:sqlite"
import { z } from "zod"

import { createSeedData } from "@/lib/schedule/seed"
import {
  AvailabilityWindowSchema,
  EmployeeSchema,
  IsoDateSchema,
  LocationSchema,
  RoleSchema,
  ShiftSchema,
  TimeOffRequestSchema,
  type AvailabilityWindow,
  type Employee,
  type Location,
  type Role,
  type ScheduleDataset,
  type Shift,
  type TimeOffRequest,
} from "@/lib/schedule/types"

import { DatasetIdSchema, type DatasetId } from "./scheduleSchemas"

interface DatasetRow {
  id: string
  current_week_start: string
  created_at: string
  updated_at: string
}

interface LocationRow {
  id: string
  name: string
  address: string
  timezone: string
  weekly_labor_budget: number
  open_time: string
  close_time: string
}

interface EmployeeRow {
  id: string
  name: string
  initials: string
  email: string
  primary_location_id: string
  primary_role: string
  hourly_rate: number
  max_weekly_hours: number
}

interface EmployeeLocationRow {
  employee_id: string
  location_id: string
}

interface EmployeeRoleRow {
  employee_id: string
  role: string
}

interface AvailabilityRow {
  employee_id: string
  day_of_week: number
  start_time: string
  end_time: string
}

interface ShiftRow {
  id: string
  location_id: string
  employee_id: string | null
  date: string
  start_time: string
  end_time: string
  role: string
  status: string
  break_minutes: number
  notes: string
}

interface TimeOffRow {
  id: string
  employee_id: string
  start_date: string
  end_date: string
  status: string
  reason: string
  type: string
}

export interface SaveDatasetResult {
  datasetId: DatasetId
  savedAt: string
  shiftCount: number
  timeOffCount: number
}

const ShiftsArraySchema = z.array(ShiftSchema)
const TimeOffArraySchema = z.array(TimeOffRequestSchema)

function runInTransaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec("BEGIN IMMEDIATE;")
  try {
    const result = work()
    db.exec("COMMIT;")
    return result
  } catch (error) {
    try {
      db.exec("ROLLBACK;")
    } catch {
      // Ignore rollback failure when transaction is already closed
    }
    throw error
  }
}

function insertShifts(
  db: DatabaseSync,
  datasetId: DatasetId,
  shifts: readonly Shift[],
): void {
  const stmt = db.prepare(`
    INSERT INTO shifts (
      dataset_id,
      id,
      location_id,
      employee_id,
      date,
      start_time,
      end_time,
      role,
      status,
      break_minutes,
      notes,
      sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  for (let i = 0; i < shifts.length; i += 1) {
    const shift = shifts[i]
    stmt.run(
      datasetId,
      shift.id,
      shift.locationId,
      shift.employeeId,
      shift.date,
      shift.startTime,
      shift.endTime,
      shift.role,
      shift.status,
      shift.breakMinutes,
      shift.notes,
      i,
    )
  }
}

function insertTimeOff(
  db: DatabaseSync,
  datasetId: DatasetId,
  timeOff: readonly TimeOffRequest[],
): void {
  const stmt = db.prepare(`
    INSERT INTO time_off (
      dataset_id,
      id,
      employee_id,
      start_date,
      end_date,
      status,
      reason,
      type,
      sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  for (let i = 0; i < timeOff.length; i += 1) {
    const req = timeOff[i]
    stmt.run(
      datasetId,
      req.id,
      req.employeeId,
      req.startDate,
      req.endDate,
      req.status,
      req.reason,
      req.type,
      i,
    )
  }
}

/**
 * Seeds (or replaces) a single dataset in SQLite from `createSeedData()`.
 * Leaves all other datasets completely untouched.
 */
export function seedDataset(
  db: DatabaseSync,
  rawDatasetId: DatasetId,
  anchorDate?: Date | string,
): ScheduleDataset {
  const datasetId = DatasetIdSchema.parse(rawDatasetId)
  const seed = createSeedData(anchorDate)
  const now = new Date().toISOString()

  runInTransaction(db, () => {
    // Delete only this dataset's rows (CASCADE cleans child tables, explicit deletes guarantee cleanliness)
    db.prepare("DELETE FROM time_off WHERE dataset_id = ?").run(datasetId)
    db.prepare("DELETE FROM shifts WHERE dataset_id = ?").run(datasetId)
    db.prepare("DELETE FROM availability WHERE dataset_id = ?").run(datasetId)
    db.prepare("DELETE FROM employee_roles WHERE dataset_id = ?").run(datasetId)
    db.prepare("DELETE FROM employee_locations WHERE dataset_id = ?").run(
      datasetId,
    )
    db.prepare("DELETE FROM employees WHERE dataset_id = ?").run(datasetId)
    db.prepare("DELETE FROM locations WHERE dataset_id = ?").run(datasetId)
    db.prepare("DELETE FROM datasets WHERE id = ?").run(datasetId)

    db.prepare(`
      INSERT INTO datasets (id, current_week_start, created_at, updated_at)
      VALUES (?, ?, ?, ?)
    `).run(datasetId, seed.currentWeekStart, now, now)

    const insertLocation = db.prepare(`
      INSERT INTO locations (
        dataset_id,
        id,
        name,
        address,
        timezone,
        weekly_labor_budget,
        open_time,
        close_time,
        sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    for (let i = 0; i < seed.locations.length; i += 1) {
      const loc = LocationSchema.parse(seed.locations[i])
      insertLocation.run(
        datasetId,
        loc.id,
        loc.name,
        loc.address,
        loc.timezone,
        loc.weeklyLaborBudget,
        loc.openTime,
        loc.closeTime,
        i,
      )
    }

    const insertEmployee = db.prepare(`
      INSERT INTO employees (
        dataset_id,
        id,
        name,
        initials,
        email,
        primary_location_id,
        primary_role,
        hourly_rate,
        max_weekly_hours,
        sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    const insertEmployeeLocation = db.prepare(`
      INSERT INTO employee_locations (
        dataset_id,
        employee_id,
        location_id,
        sort_order
      ) VALUES (?, ?, ?, ?)
    `)

    const insertEmployeeRole = db.prepare(`
      INSERT INTO employee_roles (
        dataset_id,
        employee_id,
        role,
        sort_order
      ) VALUES (?, ?, ?, ?)
    `)

    const insertAvailability = db.prepare(`
      INSERT INTO availability (
        dataset_id,
        employee_id,
        day_of_week,
        start_time,
        end_time,
        sort_order
      ) VALUES (?, ?, ?, ?, ?, ?)
    `)

    for (let i = 0; i < seed.employees.length; i += 1) {
      const emp = EmployeeSchema.parse(seed.employees[i])
      insertEmployee.run(
        datasetId,
        emp.id,
        emp.name,
        emp.initials,
        emp.email,
        emp.primaryLocationId,
        emp.primaryRole,
        emp.hourlyRate,
        emp.maxWeeklyHours,
        i,
      )

      for (let j = 0; j < emp.locationIds.length; j += 1) {
        insertEmployeeLocation.run(datasetId, emp.id, emp.locationIds[j], j)
      }

      for (let j = 0; j < emp.roles.length; j += 1) {
        insertEmployeeRole.run(datasetId, emp.id, emp.roles[j], j)
      }

      for (let j = 0; j < emp.availability.length; j += 1) {
        const window = emp.availability[j]
        insertAvailability.run(
          datasetId,
          emp.id,
          window.dayOfWeek,
          window.startTime,
          window.endTime,
          j,
        )
      }
    }

    insertShifts(db, datasetId, ShiftsArraySchema.parse(seed.shifts))
    insertTimeOff(db, datasetId, TimeOffArraySchema.parse(seed.timeOff))
  })

  return readDataset(db, datasetId)
}

/**
 * Ensures the dataset has been initialized in SQLite; seeds from `createSeedData()`
 * on first start or if the dataset has no locations/metadata rows yet.
 */
export function ensureDatasetSeeded(
  db: DatabaseSync,
  rawDatasetId: DatasetId,
  anchorDate?: Date | string,
): void {
  const datasetId = DatasetIdSchema.parse(rawDatasetId)
  const datasetRow = db
    .prepare("SELECT id FROM datasets WHERE id = ?")
    .get(datasetId) as { id: string } | undefined

  if (!datasetRow) {
    seedDataset(db, datasetId, anchorDate)
    return
  }

  const locationCountRow = db
    .prepare("SELECT COUNT(*) AS count FROM locations WHERE dataset_id = ?")
    .get(datasetId) as { count: number } | undefined

  if (!locationCountRow || locationCountRow.count === 0) {
    seedDataset(db, datasetId, anchorDate)
  }
}

function readDataset(db: DatabaseSync, datasetId: DatasetId): ScheduleDataset {
  const datasetRow = db
    .prepare(
      "SELECT id, current_week_start, created_at, updated_at FROM datasets WHERE id = ?",
    )
    .get(datasetId) as DatasetRow | undefined

  if (!datasetRow) {
    throw new Error(`Schedule dataset "${datasetId}" not found`)
  }

  const currentWeekStart = IsoDateSchema.parse(datasetRow.current_week_start)

  const locationRows = db
    .prepare(`
      SELECT id, name, address, timezone, weekly_labor_budget, open_time, close_time
      FROM locations
      WHERE dataset_id = ?
      ORDER BY sort_order ASC, id ASC
    `)
    .all(datasetId) as unknown as LocationRow[]

  const locations: Location[] = locationRows.map((row) =>
    LocationSchema.parse({
      id: row.id,
      name: row.name,
      address: row.address,
      timezone: row.timezone,
      weeklyLaborBudget: row.weekly_labor_budget,
      openTime: row.open_time,
      closeTime: row.close_time,
    }),
  )

  const empLocationRows = db
    .prepare(`
      SELECT employee_id, location_id
      FROM employee_locations
      WHERE dataset_id = ?
      ORDER BY sort_order ASC, location_id ASC
    `)
    .all(datasetId) as unknown as EmployeeLocationRow[]

  const locationsByEmployee = new Map<string, string[]>()
  for (const row of empLocationRows) {
    const list = locationsByEmployee.get(row.employee_id) ?? []
    list.push(row.location_id)
    locationsByEmployee.set(row.employee_id, list)
  }

  const empRoleRows = db
    .prepare(`
      SELECT employee_id, role
      FROM employee_roles
      WHERE dataset_id = ?
      ORDER BY sort_order ASC, role ASC
    `)
    .all(datasetId) as unknown as EmployeeRoleRow[]

  const rolesByEmployee = new Map<string, Role[]>()
  for (const row of empRoleRows) {
    const list = rolesByEmployee.get(row.employee_id) ?? []
    list.push(RoleSchema.parse(row.role))
    rolesByEmployee.set(row.employee_id, list)
  }

  const availabilityRows = db
    .prepare(`
      SELECT employee_id, day_of_week, start_time, end_time
      FROM availability
      WHERE dataset_id = ?
      ORDER BY sort_order ASC, day_of_week ASC, start_time ASC
    `)
    .all(datasetId) as unknown as AvailabilityRow[]

  const availabilityByEmployee = new Map<string, AvailabilityWindow[]>()
  for (const row of availabilityRows) {
    const list = availabilityByEmployee.get(row.employee_id) ?? []
    list.push(
      AvailabilityWindowSchema.parse({
        dayOfWeek: row.day_of_week,
        startTime: row.start_time,
        endTime: row.end_time,
      }),
    )
    availabilityByEmployee.set(row.employee_id, list)
  }

  const employeeRows = db
    .prepare(`
      SELECT
        id,
        name,
        initials,
        email,
        primary_location_id,
        primary_role,
        hourly_rate,
        max_weekly_hours
      FROM employees
      WHERE dataset_id = ?
      ORDER BY sort_order ASC, id ASC
    `)
    .all(datasetId) as unknown as EmployeeRow[]

  const employees: Employee[] = employeeRows.map((row) =>
    EmployeeSchema.parse({
      id: row.id,
      name: row.name,
      initials: row.initials,
      email: row.email,
      locationIds: locationsByEmployee.get(row.id) ?? [],
      primaryLocationId: row.primary_location_id,
      primaryRole: row.primary_role,
      roles: rolesByEmployee.get(row.id) ?? [],
      hourlyRate: row.hourly_rate,
      maxWeeklyHours: row.max_weekly_hours,
      availability: availabilityByEmployee.get(row.id) ?? [],
    }),
  )

  const shiftRows = db
    .prepare(`
      SELECT
        id,
        location_id,
        employee_id,
        date,
        start_time,
        end_time,
        role,
        status,
        break_minutes,
        notes
      FROM shifts
      WHERE dataset_id = ?
      ORDER BY sort_order ASC, id ASC
    `)
    .all(datasetId) as unknown as ShiftRow[]

  const shifts: Shift[] = shiftRows.map((row) =>
    ShiftSchema.parse({
      id: row.id,
      locationId: row.location_id,
      employeeId: row.employee_id,
      date: row.date,
      startTime: row.start_time,
      endTime: row.end_time,
      role: row.role,
      status: row.status,
      breakMinutes: row.break_minutes,
      notes: row.notes,
    }),
  )

  const timeOffRows = db
    .prepare(`
      SELECT id, employee_id, start_date, end_date, status, reason, type
      FROM time_off
      WHERE dataset_id = ?
      ORDER BY sort_order ASC, id ASC
    `)
    .all(datasetId) as unknown as TimeOffRow[]

  const timeOff: TimeOffRequest[] = timeOffRows.map((row) =>
    TimeOffRequestSchema.parse({
      id: row.id,
      employeeId: row.employee_id,
      startDate: row.start_date,
      endDate: row.end_date,
      status: row.status,
      reason: row.reason,
      type: row.type,
    }),
  )

  return {
    locations,
    employees,
    shifts,
    timeOff,
    currentWeekStart,
  }
}

/**
 * Loads the complete validated `ScheduleDataset` for `datasetId`, seeding it first
 * if the dataset has not been initialized yet.
 */
export function loadDataset(
  db: DatabaseSync,
  rawDatasetId: DatasetId,
  anchorDate?: Date | string,
): ScheduleDataset {
  const datasetId = DatasetIdSchema.parse(rawDatasetId)
  ensureDatasetSeeded(db, datasetId, anchorDate)
  return readDataset(db, datasetId)
}

/**
 * Replaces the persisted domain rows (`shifts` and `time_off`) for `datasetId`
 * atomically in a single SQLite transaction.
 */
export function saveDatasetDomainData(
  db: DatabaseSync,
  rawDatasetId: DatasetId,
  payload: {
    shifts: Shift[]
    timeOff: TimeOffRequest[]
  },
): SaveDatasetResult {
  const datasetId = DatasetIdSchema.parse(rawDatasetId)
  const shifts = ShiftsArraySchema.parse(payload.shifts)
  const timeOff = TimeOffArraySchema.parse(payload.timeOff)

  ensureDatasetSeeded(db, datasetId)

  const savedAt = new Date().toISOString()

  runInTransaction(db, () => {
    db.prepare("DELETE FROM shifts WHERE dataset_id = ?").run(datasetId)
    db.prepare("DELETE FROM time_off WHERE dataset_id = ?").run(datasetId)
    insertShifts(db, datasetId, shifts)
    insertTimeOff(db, datasetId, timeOff)
    db.prepare("UPDATE datasets SET updated_at = ? WHERE id = ?").run(
      savedAt,
      datasetId,
    )
  })

  return {
    datasetId,
    savedAt,
    shiftCount: shifts.length,
    timeOffCount: timeOff.length,
  }
}

/**
 * Re-seeds ONLY the target `datasetId` from `createSeedData()` and returns
 * the fresh dataset.
 */
export function resetDataset(
  db: DatabaseSync,
  rawDatasetId: DatasetId,
  anchorDate?: Date | string,
): ScheduleDataset {
  return seedDataset(db, rawDatasetId, anchorDate)
}
