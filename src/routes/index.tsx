import { useCallback, useMemo, useRef } from "react"
import { createFileRoute } from "@tanstack/react-router"

import { WebMcpInspector, WebMcpProvider } from "@/components/webmcp"
import {
  ScheduleWorkspace,
  buildSearchFromStoreState,
  validateScheduleSearch,
  type ScheduleRouteSearch,
  type ScheduleWorkspaceProps,
} from "@/components/workspace"
import type { ScheduleDataset } from "@/lib/schedule/types"
import { loadScheduleDataset } from "@/server/schedule.functions"
import { MAIN_DATASET_ID } from "@/server/scheduleSchemas"
import { createScheduleStore, scheduleStore } from "@/store/scheduleStore"

export {
  buildSearchFromStoreState,
  validateScheduleSearch,
  type ScheduleRouteSearch,
}

export type ShiftStudioWorkspaceProps = Omit<ScheduleWorkspaceProps, "overlay">

export const Route = createFileRoute("/")({
  validateSearch: (search): ScheduleRouteSearch =>
    validateScheduleSearch(search),
  loader: () =>
    loadScheduleDataset({ data: { datasetId: MAIN_DATASET_ID } }),
  component: HomebaseShiftStudioRoute,
})

function HomebaseShiftStudioRoute() {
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
    return scheduleStore
  }, [initialDataset])

  const hydratedDatasetRef = useRef<ScheduleDataset | null>(null)
  if (
    typeof window !== "undefined" &&
    hydratedDatasetRef.current !== initialDataset
  ) {
    hydratedDatasetRef.current = initialDataset
    scheduleStore.hydrate(initialDataset, { silent: true })
  }

  const handleSearchSync = useCallback(
    (nextSearch: ScheduleRouteSearch) => {
      void navigate({
        to: "/",
        search: nextSearch,
        replace: true,
      })
    },
    [navigate],
  )

  return (
    <ShiftStudioWorkspace
      store={store}
      search={search}
      onSearchSync={handleSearchSync}
    />
  )
}

export function ShiftStudioWorkspace(props: ShiftStudioWorkspaceProps) {
  const store = props.store ?? scheduleStore

  return (
    <WebMcpProvider store={store}>
      <ScheduleWorkspace
        {...props}
        store={store}
        overlay={<WebMcpInspector store={store} />}
      />
    </WebMcpProvider>
  )
}
