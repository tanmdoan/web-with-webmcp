import * as React from "react"
import { createFileRoute } from "@tanstack/react-router"

import {
  ScheduleWorkspace,
  validateScheduleSearch,
  type ScheduleRouteSearch,
  type ScheduleWorkspaceProps,
} from "@/components/workspace"
import { createScheduleStore } from "@/store/scheduleStore"

export const BASELINE_STORAGE_KEY = "roast-hearth-schedule-baseline-v1"

export const baselineScheduleStore = createScheduleStore({
  storageKey: BASELINE_STORAGE_KEY,
})

export type BaselineWorkspaceProps = Omit<ScheduleWorkspaceProps, "overlay">

export const Route = createFileRoute("/baseline")({
  validateSearch: (search): ScheduleRouteSearch =>
    validateScheduleSearch(search),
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
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  const handleSearchSync = React.useCallback(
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
      store={baselineScheduleStore}
      search={search}
      onSearchSync={handleSearchSync}
    />
  )
}

export function BaselineShiftStudioWorkspace(props: BaselineWorkspaceProps) {
  const store = props.store ?? baselineScheduleStore

  return <ScheduleWorkspace {...props} store={store} />
}
