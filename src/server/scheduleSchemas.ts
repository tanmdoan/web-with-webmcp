import { z } from "zod"

import {
  IsoDateSchema,
  ShiftSchema,
  TimeOffRequestSchema,
} from "@/lib/schedule/types"

export const DATASET_IDS = ["main", "baseline"] as const
export const DatasetIdSchema = z.enum(DATASET_IDS)
export type DatasetId = z.infer<typeof DatasetIdSchema>

export const MAIN_DATASET_ID: DatasetId = "main"
export const BASELINE_DATASET_ID: DatasetId = "baseline"

export const LoadDatasetInputSchema = z.object({
  datasetId: DatasetIdSchema,
})
export type LoadDatasetInput = z.infer<typeof LoadDatasetInputSchema>

export const SaveDatasetInputSchema = z.object({
  datasetId: DatasetIdSchema,
  shifts: z.array(ShiftSchema),
  timeOff: z.array(TimeOffRequestSchema),
})
export type SaveDatasetInput = z.infer<typeof SaveDatasetInputSchema>

export const ResetDatasetInputSchema = z.object({
  datasetId: DatasetIdSchema,
  anchorDate: IsoDateSchema.optional(),
})
export type ResetDatasetInput = z.infer<typeof ResetDatasetInputSchema>
