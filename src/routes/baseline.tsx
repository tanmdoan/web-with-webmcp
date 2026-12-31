import { useCallback, useMemo, useRef } from "react"
import { createFileRoute } from "@tanstack/react-router"

import {
  ScheduleWorkspace,
  validateScheduleSearch,
  type ScheduleRouteSearch,
  type ScheduleWorkspaceProps,
} from "@/components/workspace"
import type { ScheduleDataset } from "@/lib/schedule/types"
import {
  createServerSchedulePersistence,
  loadScheduleDataset,
} from "@/server/schedule.functions"
import { BASELINE_DATASET_ID } from "@/server/scheduleSchemas"
import { createScheduleStore } from "@/store/scheduleStore"

export { BASELINE_DATASET_ID }

export const baselineScheduleStore = createScheduleStore({
  persistence: createServerSchedulePersistence(BASELINE_DATASET_ID),
})

export type BaselineWorkspaceProps = Omit<ScheduleWorkspaceProps, "overlay">

export const Route = createFileRoute("/baseline")({
  validateSearch: (search): ScheduleRouteSearch =>
    validateScheduleSearch(search),
  loader: () =>
    loadScheduleDataset({ data: { datasetId: BASELINE_DATASET_ID } }),
  head: () => ({
    meta: [
      {
        name: "description",
        content:
          "Weekly shift scheduling workspace for Roast & Hearth Bakery with tactile drag-and-drop and live conflict detection.",
      },
    ],
  }),
  component: BaselineShiftStudioRoute,
})

function BaselineShiftStudioRoute() {
  const initialDataset = Route.useLoaderData()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  const store = useMemo(() => {
    if (typeof window === "undefined") {
      return createScheduleStore({
        persist: false,
        initialDataset,
      })
    }
    return baselineScheduleStore
  }, [initialDataset])

  const hydratedDatasetRef = useRef<ScheduleDataset | null>(null)
  if (
    typeof window !== "undefined" &&
    hydratedDatasetRef.current !== initialDataset
  ) {
    hydratedDatasetRef.current = initialDataset
    baselineScheduleStore.hydrate(initialDataset, { silent: true })
  }

  const handleSearchSync = useCallback(
    (nextSearch: ScheduleRouteSearch) => {
      void navigate({
        to: "/baseline",
        search: nextSearch,
        replace: true,
      })
    },
    [navigate],
  )

  return (
    <BaselineShiftStudioWorkspace
      store={store}
      search={search}
      onSearchSync={handleSearchSync}
    />
  )
}

export function BaselineShiftStudioWorkspace(props: BaselineWorkspaceProps) {
  const store = props.store ?? baselineScheduleStore

  return <ScheduleWorkspace {...props} store={store} />
}
