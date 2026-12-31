import { createServerFn } from "@tanstack/react-start"
import { setResponseHeader } from "@tanstack/react-start/server"

import { getWeekStart } from "@/lib/schedule/engine"
import type { ScheduleDataset, Shift, TimeOffRequest } from "@/lib/schedule/types"

import { getScheduleDatabase } from "./db.server"
import {
  loadDataset,
  resetDataset,
  saveDatasetDomainData,
} from "./scheduleRepository.server"
import {
  LoadDatasetInputSchema,
  ResetDatasetInputSchema,
  SaveDatasetInputSchema,
  type DatasetId,
} from "./scheduleSchemas"

export const loadScheduleDataset = createServerFn({ method: "GET" })
  .validator(LoadDatasetInputSchema)
  .handler(async ({ data }): Promise<ScheduleDataset> => {
    setResponseHeader("Cache-Control", "no-store")
    const db = getScheduleDatabase()
    return loadDataset(db, data.datasetId)
  })

export const saveScheduleDataset = createServerFn({ method: "POST" })
  .validator(SaveDatasetInputSchema)
  .handler(async ({ data }) => {
    const db = getScheduleDatabase()
    return saveDatasetDomainData(db, data.datasetId, {
      shifts: data.shifts,
      timeOff: data.timeOff,
    })
  })

export const resetScheduleDataset = createServerFn({ method: "POST" })
  .validator(ResetDatasetInputSchema)
  .handler(async ({ data }): Promise<ScheduleDataset> => {
    const db = getScheduleDatabase()
    return resetDataset(db, data.datasetId, data.anchorDate)
  })

export interface ServerSchedulePersistenceAdapter {
  load: () => Promise<ScheduleDataset>
  save: (snapshot: {
    shifts: Shift[]
    timeOff: TimeOffRequest[]
  }) => Promise<void>
  reset: (anchorDate?: Date | string) => Promise<ScheduleDataset>
}

/**
 * Creates a client-safe persistence adapter wired to TanStack Start server functions
 * for the given SQLite dataset (`"main"` or `"baseline"`).
 */
export function createServerSchedulePersistence(
  datasetId: DatasetId,
): ServerSchedulePersistenceAdapter {
  return {
    load: () => loadScheduleDataset({ data: { datasetId } }),
    save: async (snapshot) => {
      await saveScheduleDataset({
        data: {
          datasetId,
          shifts: snapshot.shifts,
          timeOff: snapshot.timeOff,
        },
      })
    },
    reset: (anchorDate) =>
      resetScheduleDataset({
        data: {
          datasetId,
          ...(anchorDate !== undefined
            ? {
                anchorDate:
                  typeof anchorDate === "string"
                    ? anchorDate
                    : getWeekStart(anchorDate),
              }
            : {}),
        },
      }),
  }
}
