import * as React from "react"
import { createFileRoute } from "@tanstack/react-router"

import { WebMcpInspector, WebMcpProvider } from "@/components/webmcp"
import {
  ScheduleWorkspace,
  buildSearchFromStoreState,
  validateScheduleSearch,
  type ScheduleRouteSearch,
  type ScheduleWorkspaceProps,
} from "@/components/workspace"
import { scheduleStore } from "@/store/scheduleStore"

export {
  buildSearchFromStoreState,
  validateScheduleSearch,
  type ScheduleRouteSearch,
}

export type ShiftStudioWorkspaceProps = Omit<ScheduleWorkspaceProps, "overlay">

export const Route = createFileRoute("/")({
  validateSearch: (search): ScheduleRouteSearch =>
    validateScheduleSearch(search),
  component: HomebaseShiftStudioRoute,
})

function HomebaseShiftStudioRoute() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  const handleSearchSync = React.useCallback(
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
      store={scheduleStore}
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
