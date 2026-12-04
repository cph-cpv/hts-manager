/// <reference types="vite/client" />
import { useEffect, type ReactNode } from 'react'
import {
  Outlet,
  HeadContent,
  Scripts,
  createRootRouteWithContext,
  useRouterState,
} from '@tanstack/react-router'
import type { QueryClient } from '@tanstack/react-query'
import { TopBar } from '~/components/TopBar'
import { getClientSentryConfig } from '~/functions/sentry.fn'
import { initClientSentry } from '~/lib/sentry'
import appCss from '~/styles/app.css?url'

export interface RouterContext {
  queryClient: QueryClient
}

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'hts-manager' },
    ],
    links: [{ rel: 'stylesheet', href: appCss }],
  }),
  loader: () => getClientSentryConfig(),
  // The Sentry settings do not change while the server runs.
  staleTime: Infinity,
  component: RootComponent,
})

function RootComponent() {
  // The login page is public; the top bar polls an authed endpoint, so keep it
  // off /login and render it around every other (protected) route.
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const showTopBar = pathname !== '/login'
  const sentryConfig = Route.useLoaderData()

  useEffect(() => {
    if (sentryConfig) initClientSentry(sentryConfig)
  }, [sentryConfig])

  return (
    <RootDocument>
      {showTopBar ? <TopBar /> : null}
      <Outlet />
    </RootDocument>
  )
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
