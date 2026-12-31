import { addDays, getWeekStart, shiftWeek } from "./engine"
import type {
  AvailabilityWindow,
  Employee,
  IsoDayOfWeek,
  Location,
  Role,
  ScheduleDataset,
  Shift,
  ShiftStatus,
  TimeOffRequest,
} from "./types"

export const SEED_LOCATIONS: Location[] = [
  {
    id: "loc-downtown",
    name: "Downtown Roastery",
    address: "412 Market St, San Francisco, CA",
    timezone: "America/Los_Angeles",
    weeklyLaborBudget: 5200,
    openTime: "06:00",
    closeTime: "22:00",
  },
  {
    id: "loc-riverside",
    name: "Riverside Cafe",
    address: "88 Embarcadero Way, San Francisco, CA",
    timezone: "America/Los_Angeles",
    weeklyLaborBudget: 2900,
    openTime: "06:30",
    closeTime: "20:00",
  },
]

function buildAvailability(
  days: readonly IsoDayOfWeek[],
  startTime: string,
  endTime: string,
): AvailabilityWindow[] {
  return days.map((dayOfWeek) => ({ dayOfWeek, startTime, endTime }))
}

const ALL_DAYS: readonly IsoDayOfWeek[] = [0, 1, 2, 3, 4, 5, 6]

export const SEED_EMPLOYEES: Employee[] = [
  // Downtown Roastery (6 primary staff)
  {
    id: "emp-maya",
    name: "Maya Chen",
    initials: "MC",
    email: "maya.chen@roastandhearth.com",
    locationIds: ["loc-downtown", "loc-riverside"],
    primaryLocationId: "loc-downtown",
    primaryRole: "manager",
    roles: ["manager", "barista", "frontdesk"],
    hourlyRate: 30,
    maxWeeklyHours: 40,
    availability: buildAvailability(ALL_DAYS, "06:00", "22:00"),
  },
  {
    id: "emp-devon",
    name: "Devon Brooks",
    initials: "DB",
    email: "devon.brooks@roastandhearth.com",
    locationIds: ["loc-downtown"],
    primaryLocationId: "loc-downtown",
    primaryRole: "barista",
    roles: ["barista", "frontdesk"],
    hourlyRate: 20.5,
    maxWeeklyHours: 40,
    availability: buildAvailability(ALL_DAYS, "06:00", "22:00"),
  },
  {
    id: "emp-sofia",
    name: "Sofia Ramirez",
    initials: "SR",
    email: "sofia.ramirez@roastandhearth.com",
    locationIds: ["loc-downtown"],
    primaryLocationId: "loc-downtown",
    primaryRole: "kitchen",
    roles: ["kitchen", "barista"],
    hourlyRate: 23,
    maxWeeklyHours: 40,
    availability: buildAvailability(ALL_DAYS, "06:00", "22:00"),
  },
  {
    id: "emp-marcus",
    name: "Marcus Reid",
    initials: "MR",
    email: "marcus.reid@roastandhearth.com",
    locationIds: ["loc-downtown"],
    primaryLocationId: "loc-downtown",
    primaryRole: "barista",
    roles: ["barista"],
    hourlyRate: 19.5,
    maxWeeklyHours: 40,
    availability: buildAvailability([0, 1, 2, 3, 4, 5], "06:00", "20:00"),
  },
  {
    id: "emp-priya",
    name: "Priya Patel",
    initials: "PP",
    email: "priya.patel@roastandhearth.com",
    locationIds: ["loc-downtown"],
    primaryLocationId: "loc-downtown",
    primaryRole: "frontdesk",
    roles: ["frontdesk", "barista"],
    hourlyRate: 19,
    maxWeeklyHours: 40,
    availability: buildAvailability(ALL_DAYS, "07:00", "21:00"),
  },
  {
    id: "emp-liam",
    name: "Liam O'Connor",
    initials: "LO",
    email: "liam.oconnor@roastandhearth.com",
    locationIds: ["loc-downtown"],
    primaryLocationId: "loc-downtown",
    primaryRole: "kitchen",
    roles: ["kitchen"],
    hourlyRate: 22,
    maxWeeklyHours: 40,
    availability: buildAvailability([0, 1, 2, 3, 4, 5, 6], "06:00", "20:00"),
  },

  // Riverside Cafe (4 primary staff)
  {
    id: "emp-hannah",
    name: "Hannah Kim",
    initials: "HK",
    email: "hannah.kim@roastandhearth.com",
    locationIds: ["loc-riverside"],
    primaryLocationId: "loc-riverside",
    primaryRole: "manager",
    roles: ["manager", "barista", "frontdesk"],
    hourlyRate: 29,
    maxWeeklyHours: 40,
    availability: buildAvailability(ALL_DAYS, "06:30", "20:00"),
  },
  {
    id: "emp-carlos",
    name: "Carlos Mendez",
    initials: "CM",
    email: "carlos.mendez@roastandhearth.com",
    locationIds: ["loc-riverside", "loc-downtown"],
    primaryLocationId: "loc-riverside",
    primaryRole: "barista",
    roles: ["barista", "frontdesk"],
    hourlyRate: 20,
    maxWeeklyHours: 40,
    availability: buildAvailability(ALL_DAYS, "06:30", "20:00"),
  },
  {
    id: "emp-zoe",
    name: "Zoe Alvarez",
    initials: "ZA",
    email: "zoe.alvarez@roastandhearth.com",
    locationIds: ["loc-riverside"],
    primaryLocationId: "loc-riverside",
    primaryRole: "kitchen",
    roles: ["kitchen"],
    hourlyRate: 22.5,
    maxWeeklyHours: 40,
    availability: buildAvailability([0, 1, 2, 3, 4, 5], "06:30", "18:00"),
  },
  {
    id: "emp-noah",
    name: "Noah Takahashi",
    initials: "NT",
    email: "noah.takahashi@roastandhearth.com",
    locationIds: ["loc-riverside"],
    primaryLocationId: "loc-riverside",
    primaryRole: "frontdesk",
    roles: ["frontdesk", "barista"],
    hourlyRate: 18.5,
    maxWeeklyHours: 36,
    availability: buildAvailability([0, 1, 2, 3, 4, 5, 6], "07:00", "20:00"),
  },
]

interface ShiftTemplate {
  id: string
  locationId: string
  employeeId: string | null
  dayOffset: number // 0 = Mon .. 6 = Sun
  startTime: string
  endTime: string
  role: Role
  status: ShiftStatus
  breakMinutes: number
  notes?: string
}

function materializeWeekShifts(
  weekStart: string,
  prefix: string,
  templates: readonly ShiftTemplate[],
): Shift[] {
  return templates.map((t) => ({
    id: `${prefix}-${t.id}`,
    locationId: t.locationId,
    employeeId: t.employeeId,
    date: addDays(weekStart, t.dayOffset),
    startTime: t.startTime,
    endTime: t.endTime,
    role: t.role,
    status: t.status,
    breakMinutes: t.breakMinutes,
    notes: t.notes ?? "",
  }))
}

/**
 * Previous week: 23 published, conflict-free shifts across both locations.
 */
const PREVIOUS_WEEK_TEMPLATES: readonly ShiftTemplate[] = [
  // Downtown Roastery (14 shifts)
  { id: "d1", locationId: "loc-downtown", employeeId: "emp-maya", dayOffset: 0, startTime: "06:00", endTime: "14:00", role: "manager", status: "published", breakMinutes: 30, notes: "Weekly inventory & opener" },
  { id: "d2", locationId: "loc-downtown", employeeId: "emp-maya", dayOffset: 1, startTime: "07:00", endTime: "15:00", role: "manager", status: "published", breakMinutes: 30 },
  { id: "d3", locationId: "loc-downtown", employeeId: "emp-maya", dayOffset: 3, startTime: "08:00", endTime: "16:00", role: "manager", status: "published", breakMinutes: 30 },
  { id: "d4", locationId: "loc-downtown", employeeId: "emp-maya", dayOffset: 4, startTime: "08:00", endTime: "16:00", role: "manager", status: "published", breakMinutes: 30 },
  { id: "d5", locationId: "loc-downtown", employeeId: "emp-devon", dayOffset: 0, startTime: "06:00", endTime: "14:00", role: "barista", status: "published", breakMinutes: 30, notes: "Dial in espresso" },
  { id: "d6", locationId: "loc-downtown", employeeId: "emp-devon", dayOffset: 2, startTime: "06:00", endTime: "14:00", role: "barista", status: "published", breakMinutes: 30 },
  { id: "d7", locationId: "loc-downtown", employeeId: "emp-devon", dayOffset: 4, startTime: "10:00", endTime: "18:00", role: "barista", status: "published", breakMinutes: 30 },
  { id: "d8", locationId: "loc-downtown", employeeId: "emp-sofia", dayOffset: 1, startTime: "06:00", endTime: "14:00", role: "kitchen", status: "published", breakMinutes: 30, notes: "Morning pastry bake" },
  { id: "d9", locationId: "loc-downtown", employeeId: "emp-sofia", dayOffset: 3, startTime: "06:00", endTime: "14:00", role: "kitchen", status: "published", breakMinutes: 30 },
  { id: "d10", locationId: "loc-downtown", employeeId: "emp-sofia", dayOffset: 5, startTime: "06:00", endTime: "14:00", role: "kitchen", status: "published", breakMinutes: 30 },
  { id: "d11", locationId: "loc-downtown", employeeId: "emp-marcus", dayOffset: 1, startTime: "12:00", endTime: "19:30", role: "barista", status: "published", breakMinutes: 30 },
  { id: "d12", locationId: "loc-downtown", employeeId: "emp-marcus", dayOffset: 4, startTime: "12:00", endTime: "19:30", role: "barista", status: "published", breakMinutes: 30 },
  { id: "d13", locationId: "loc-downtown", employeeId: "emp-priya", dayOffset: 2, startTime: "08:00", endTime: "16:00", role: "frontdesk", status: "published", breakMinutes: 30 },
  { id: "d14", locationId: "loc-downtown", employeeId: "emp-liam", dayOffset: 0, startTime: "06:00", endTime: "14:00", role: "kitchen", status: "published", breakMinutes: 30, notes: "Sourdough prep" },

  // Riverside Cafe (9 shifts)
  { id: "r1", locationId: "loc-riverside", employeeId: "emp-hannah", dayOffset: 0, startTime: "06:30", endTime: "14:30", role: "manager", status: "published", breakMinutes: 30 },
  { id: "r2", locationId: "loc-riverside", employeeId: "emp-hannah", dayOffset: 2, startTime: "06:30", endTime: "14:30", role: "manager", status: "published", breakMinutes: 30 },
  { id: "r3", locationId: "loc-riverside", employeeId: "emp-hannah", dayOffset: 4, startTime: "08:00", endTime: "16:00", role: "manager", status: "published", breakMinutes: 30 },
  { id: "r4", locationId: "loc-riverside", employeeId: "emp-carlos", dayOffset: 1, startTime: "07:00", endTime: "15:00", role: "barista", status: "published", breakMinutes: 30 },
  { id: "r5", locationId: "loc-riverside", employeeId: "emp-carlos", dayOffset: 3, startTime: "07:00", endTime: "15:00", role: "barista", status: "published", breakMinutes: 30 },
  { id: "r6", locationId: "loc-riverside", employeeId: "emp-carlos", dayOffset: 5, startTime: "08:00", endTime: "16:00", role: "barista", status: "published", breakMinutes: 30 },
  { id: "r7", locationId: "loc-riverside", employeeId: "emp-zoe", dayOffset: 0, startTime: "06:30", endTime: "14:30", role: "kitchen", status: "published", breakMinutes: 30 },
  { id: "r8", locationId: "loc-riverside", employeeId: "emp-zoe", dayOffset: 2, startTime: "06:30", endTime: "14:30", role: "kitchen", status: "published", breakMinutes: 30 },
  { id: "r9", locationId: "loc-riverside", employeeId: "emp-noah", dayOffset: 4, startTime: "10:00", endTime: "18:00", role: "frontdesk", status: "published", breakMinutes: 30 },
]

/**
 * Current week: 31 shifts with rich, intentional alerts so managers immediately see:
 * - Overtime (>40h): Devon Brooks = 43.5h paid hours (6 shifts)
 * - Overtime warning (>35h, <=40h): Maya Chen = 37.5h paid hours (5 shifts)
 * - Overlap: Marcus Reid has 08:00-14:00 & 12:00-17:00 on Wednesday
 * - Short turnaround (<10h clopening): Sofia Ramirez closes Tue 14:00-22:00 & opens Wed 06:00-14:00 (8h rest)
 * - Approved PTO conflict: Priya Patel has approved PTO on Thu + draft shift on Thu
 * - Open shifts: 3 at Downtown Roastery + 2 at Riverside Cafe (ready for drag or Auto-Fill)
 * - Mix of published & draft shifts for Publish CTA badge
 */
const CURRENT_WEEK_TEMPLATES: readonly ShiftTemplate[] = [
  // Maya Chen (Downtown) — 5 * 7.5h = 37.5h -> overtime-warning
  { id: "d1", locationId: "loc-downtown", employeeId: "emp-maya", dayOffset: 0, startTime: "06:00", endTime: "14:00", role: "manager", status: "published", breakMinutes: 30, notes: "Morning opener & cash count" },
  { id: "d2", locationId: "loc-downtown", employeeId: "emp-maya", dayOffset: 1, startTime: "07:00", endTime: "15:00", role: "manager", status: "published", breakMinutes: 30 },
  { id: "d3", locationId: "loc-downtown", employeeId: "emp-maya", dayOffset: 2, startTime: "08:00", endTime: "16:00", role: "manager", status: "published", breakMinutes: 30, notes: "Roast vendor tasting" },
  { id: "d4", locationId: "loc-downtown", employeeId: "emp-maya", dayOffset: 3, startTime: "08:00", endTime: "16:00", role: "manager", status: "published", breakMinutes: 30 },
  { id: "d5", locationId: "loc-downtown", employeeId: "emp-maya", dayOffset: 4, startTime: "08:00", endTime: "16:00", role: "manager", status: "draft", breakMinutes: 30, notes: "Payroll review" },

  // Devon Brooks (Downtown) — 5 * 7.5h + 6h = 43.5h -> overtime (>40h)
  { id: "d6", locationId: "loc-downtown", employeeId: "emp-devon", dayOffset: 0, startTime: "06:00", endTime: "14:00", role: "barista", status: "published", breakMinutes: 30, notes: "Espresso calibration" },
  { id: "d7", locationId: "loc-downtown", employeeId: "emp-devon", dayOffset: 1, startTime: "06:00", endTime: "14:00", role: "barista", status: "published", breakMinutes: 30 },
  { id: "d8", locationId: "loc-downtown", employeeId: "emp-devon", dayOffset: 2, startTime: "06:00", endTime: "14:00", role: "barista", status: "published", breakMinutes: 30 },
  { id: "d9", locationId: "loc-downtown", employeeId: "emp-devon", dayOffset: 3, startTime: "06:00", endTime: "14:00", role: "barista", status: "published", breakMinutes: 30 },
  { id: "d10", locationId: "loc-downtown", employeeId: "emp-devon", dayOffset: 4, startTime: "06:00", endTime: "14:00", role: "barista", status: "published", breakMinutes: 30 },
  { id: "d11", locationId: "loc-downtown", employeeId: "emp-devon", dayOffset: 5, startTime: "08:00", endTime: "14:30", role: "barista", status: "draft", breakMinutes: 30, notes: "Saturday rush coverage" },

  // Sofia Ramirez (Downtown) — Tue close 14:00-22:00 + Wed open 06:00-14:00 -> short-turnaround (8h)
  { id: "d12", locationId: "loc-downtown", employeeId: "emp-sofia", dayOffset: 1, startTime: "14:00", endTime: "22:00", role: "kitchen", status: "published", breakMinutes: 30, notes: "Evening bread prep & close" },
  { id: "d13", locationId: "loc-downtown", employeeId: "emp-sofia", dayOffset: 2, startTime: "06:00", endTime: "14:00", role: "kitchen", status: "draft", breakMinutes: 30, notes: "Croissant bake (clopening alert)" },
  { id: "d14", locationId: "loc-downtown", employeeId: "emp-sofia", dayOffset: 4, startTime: "06:00", endTime: "14:00", role: "kitchen", status: "published", breakMinutes: 30 },

  // Marcus Reid (Downtown) — Wed overlap: 08:00-14:00 & 12:00-17:00
  { id: "d15", locationId: "loc-downtown", employeeId: "emp-marcus", dayOffset: 0, startTime: "12:00", endTime: "19:30", role: "barista", status: "published", breakMinutes: 30 },
  { id: "d16", locationId: "loc-downtown", employeeId: "emp-marcus", dayOffset: 2, startTime: "08:00", endTime: "14:00", role: "barista", status: "published", breakMinutes: 30, notes: "Mid-morning bar" },
  { id: "d17", locationId: "loc-downtown", employeeId: "emp-marcus", dayOffset: 2, startTime: "12:00", endTime: "17:00", role: "barista", status: "draft", breakMinutes: 0, notes: "Double-booked tasting shift" },
  { id: "d18", locationId: "loc-downtown", employeeId: "emp-marcus", dayOffset: 4, startTime: "12:00", endTime: "19:30", role: "barista", status: "published", breakMinutes: 30 },

  // Priya Patel (Downtown) — Thu shift collides with approved PTO
  { id: "d19", locationId: "loc-downtown", employeeId: "emp-priya", dayOffset: 0, startTime: "08:00", endTime: "15:30", role: "frontdesk", status: "published", breakMinutes: 30 },
  { id: "d20", locationId: "loc-downtown", employeeId: "emp-priya", dayOffset: 3, startTime: "09:00", endTime: "16:30", role: "frontdesk", status: "draft", breakMinutes: 30, notes: "Needs reassignment (PTO)" },
  { id: "d21", locationId: "loc-downtown", employeeId: "emp-priya", dayOffset: 5, startTime: "09:00", endTime: "16:30", role: "frontdesk", status: "published", breakMinutes: 30 },

  // Liam O'Connor (Downtown) — Light hours (15h) so Auto-Fill can assign open kitchen shift
  { id: "d22", locationId: "loc-downtown", employeeId: "emp-liam", dayOffset: 0, startTime: "06:00", endTime: "14:00", role: "kitchen", status: "published", breakMinutes: 30, notes: "Hearth ovens" },
  { id: "d23", locationId: "loc-downtown", employeeId: "emp-liam", dayOffset: 3, startTime: "06:00", endTime: "14:00", role: "kitchen", status: "published", breakMinutes: 30 },

  // Downtown Open Shifts (3)
  { id: "open-d1", locationId: "loc-downtown", employeeId: null, dayOffset: 1, startTime: "10:00", endTime: "17:00", role: "barista", status: "draft", breakMinutes: 30, notes: "Afternoon espresso bar" },
  { id: "open-d2", locationId: "loc-downtown", employeeId: null, dayOffset: 5, startTime: "06:00", endTime: "14:00", role: "kitchen", status: "draft", breakMinutes: 30, notes: "Weekend pastry rush" },
  { id: "open-d3", locationId: "loc-downtown", employeeId: null, dayOffset: 6, startTime: "08:00", endTime: "15:00", role: "frontdesk", status: "draft", breakMinutes: 30, notes: "Sunday counter lead" },

  // Riverside Cafe (8 assigned + 2 open = 10 shifts, clean & realistic)
  { id: "r1", locationId: "loc-riverside", employeeId: "emp-hannah", dayOffset: 0, startTime: "06:30", endTime: "14:30", role: "manager", status: "published", breakMinutes: 30 },
  { id: "r2", locationId: "loc-riverside", employeeId: "emp-hannah", dayOffset: 2, startTime: "06:30", endTime: "14:30", role: "manager", status: "published", breakMinutes: 30 },
  { id: "r3", locationId: "loc-riverside", employeeId: "emp-hannah", dayOffset: 4, startTime: "08:00", endTime: "16:00", role: "manager", status: "draft", breakMinutes: 30 },
  { id: "r4", locationId: "loc-riverside", employeeId: "emp-carlos", dayOffset: 1, startTime: "07:00", endTime: "15:00", role: "barista", status: "published", breakMinutes: 30 },
  { id: "r5", locationId: "loc-riverside", employeeId: "emp-carlos", dayOffset: 3, startTime: "07:00", endTime: "15:00", role: "barista", status: "published", breakMinutes: 30 },
  { id: "r6", locationId: "loc-riverside", employeeId: "emp-zoe", dayOffset: 0, startTime: "06:30", endTime: "14:30", role: "kitchen", status: "published", breakMinutes: 30 },
  { id: "r7", locationId: "loc-riverside", employeeId: "emp-zoe", dayOffset: 2, startTime: "06:30", endTime: "14:30", role: "kitchen", status: "published", breakMinutes: 30 },
  { id: "r8", locationId: "loc-riverside", employeeId: "emp-noah", dayOffset: 1, startTime: "10:00", endTime: "18:00", role: "frontdesk", status: "published", breakMinutes: 30 },
  { id: "open-r1", locationId: "loc-riverside", employeeId: null, dayOffset: 4, startTime: "08:00", endTime: "15:00", role: "barista", status: "draft", breakMinutes: 30, notes: "Friday riverfront rush" },
  { id: "open-r2", locationId: "loc-riverside", employeeId: null, dayOffset: 5, startTime: "09:00", endTime: "16:00", role: "frontdesk", status: "draft", breakMinutes: 30, notes: "Saturday patio host" },
]

/**
 * Next week: 18 draft/planning shifts (including 2 open shifts) so managers can navigate forward
 * and also test Copy Previous Week / Publish workflows.
 */
const NEXT_WEEK_TEMPLATES: readonly ShiftTemplate[] = [
  // Downtown Roastery (11 shifts)
  { id: "d1", locationId: "loc-downtown", employeeId: "emp-maya", dayOffset: 0, startTime: "06:00", endTime: "14:00", role: "manager", status: "draft", breakMinutes: 30 },
  { id: "d2", locationId: "loc-downtown", employeeId: "emp-maya", dayOffset: 2, startTime: "08:00", endTime: "16:00", role: "manager", status: "draft", breakMinutes: 30 },
  { id: "d3", locationId: "loc-downtown", employeeId: "emp-devon", dayOffset: 0, startTime: "06:00", endTime: "14:00", role: "barista", status: "draft", breakMinutes: 30 },
  { id: "d4", locationId: "loc-downtown", employeeId: "emp-devon", dayOffset: 2, startTime: "06:00", endTime: "14:00", role: "barista", status: "draft", breakMinutes: 30 },
  { id: "d5", locationId: "loc-downtown", employeeId: "emp-sofia", dayOffset: 1, startTime: "06:00", endTime: "14:00", role: "kitchen", status: "draft", breakMinutes: 30 },
  { id: "d6", locationId: "loc-downtown", employeeId: "emp-sofia", dayOffset: 3, startTime: "06:00", endTime: "14:00", role: "kitchen", status: "draft", breakMinutes: 30 },
  { id: "d7", locationId: "loc-downtown", employeeId: "emp-marcus", dayOffset: 1, startTime: "12:00", endTime: "19:30", role: "barista", status: "draft", breakMinutes: 30 },
  { id: "d8", locationId: "loc-downtown", employeeId: "emp-priya", dayOffset: 2, startTime: "08:00", endTime: "16:00", role: "frontdesk", status: "draft", breakMinutes: 30 },
  { id: "d9", locationId: "loc-downtown", employeeId: "emp-liam", dayOffset: 3, startTime: "06:00", endTime: "14:00", role: "kitchen", status: "draft", breakMinutes: 30 },
  { id: "open-d1", locationId: "loc-downtown", employeeId: null, dayOffset: 4, startTime: "07:00", endTime: "15:00", role: "barista", status: "draft", breakMinutes: 30, notes: "Friday morning bar" },
  { id: "open-d2", locationId: "loc-downtown", employeeId: null, dayOffset: 5, startTime: "08:00", endTime: "15:00", role: "frontdesk", status: "draft", breakMinutes: 30 },

  // Riverside Cafe (7 shifts)
  { id: "r1", locationId: "loc-riverside", employeeId: "emp-hannah", dayOffset: 0, startTime: "06:30", endTime: "14:30", role: "manager", status: "draft", breakMinutes: 30 },
  { id: "r2", locationId: "loc-riverside", employeeId: "emp-hannah", dayOffset: 3, startTime: "08:00", endTime: "16:00", role: "manager", status: "draft", breakMinutes: 30 },
  { id: "r3", locationId: "loc-riverside", employeeId: "emp-carlos", dayOffset: 1, startTime: "07:00", endTime: "15:00", role: "barista", status: "draft", breakMinutes: 30 },
  { id: "r4", locationId: "loc-riverside", employeeId: "emp-carlos", dayOffset: 4, startTime: "07:00", endTime: "15:00", role: "barista", status: "draft", breakMinutes: 30 },
  { id: "r5", locationId: "loc-riverside", employeeId: "emp-zoe", dayOffset: 0, startTime: "06:30", endTime: "14:30", role: "kitchen", status: "draft", breakMinutes: 30 },
  { id: "r6", locationId: "loc-riverside", employeeId: "emp-noah", dayOffset: 2, startTime: "10:00", endTime: "18:00", role: "frontdesk", status: "draft", breakMinutes: 30 },
  { id: "open-r1", locationId: "loc-riverside", employeeId: null, dayOffset: 5, startTime: "08:00", endTime: "15:00", role: "barista", status: "draft", breakMinutes: 30 },
]

/**
 * Generates the complete 3-week Roast & Hearth Bakery seed dataset dynamically
 * anchored around `anchorDate`'s ISO week (defaults to today).
 * Total shifts: 23 (prev) + 36 (current) + 18 (next) = 77 shifts.
 */
export function createSeedData(anchorDate: Date | string = new Date()): ScheduleDataset {
  const currentWeekStart = getWeekStart(anchorDate)
  const prevWeekStart = shiftWeek(currentWeekStart, -1)
  const nextWeekStart = shiftWeek(currentWeekStart, 1)

  const shifts: Shift[] = [
    ...materializeWeekShifts(prevWeekStart, "prev", PREVIOUS_WEEK_TEMPLATES),
    ...materializeWeekShifts(currentWeekStart, "curr", CURRENT_WEEK_TEMPLATES),
    ...materializeWeekShifts(nextWeekStart, "next", NEXT_WEEK_TEMPLATES),
  ]

  const timeOff: TimeOffRequest[] = [
    {
      id: "pto-priya-thu",
      employeeId: "emp-priya",
      startDate: addDays(currentWeekStart, 3), // Current week Thu (conflicts with curr-d20)
      endDate: addDays(currentWeekStart, 3),
      status: "approved",
      reason: "Dentist appointment",
      type: "pto",
    },
    {
      id: "pto-noah-fri",
      employeeId: "emp-noah",
      startDate: addDays(currentWeekStart, 4), // Current week Fri (no shift; blocks drops)
      endDate: addDays(currentWeekStart, 4),
      status: "approved",
      reason: "Family visit",
      type: "pto",
    },
    {
      id: "pto-liam-next-mon",
      employeeId: "emp-liam",
      startDate: addDays(nextWeekStart, 0), // Next week Mon (used by skipPtoConflicts copy)
      endDate: addDays(nextWeekStart, 1),
      status: "approved",
      reason: "Personal days",
      type: "pto",
    },
    {
      id: "pto-marcus-pending",
      employeeId: "emp-marcus",
      startDate: addDays(nextWeekStart, 5), // Pending request (should NOT trigger conflict)
      endDate: addDays(nextWeekStart, 5),
      status: "pending",
      reason: "Concert weekend",
      type: "unpaid",
    },
  ]

  return {
    locations: SEED_LOCATIONS.map((l) => ({ ...l })),
    employees: SEED_EMPLOYEES.map((e) => ({
      ...e,
      locationIds: [...e.locationIds],
      roles: [...e.roles],
      availability: e.availability.map((a) => ({ ...a })),
    })),
    shifts,
    timeOff,
    currentWeekStart,
  }
}
