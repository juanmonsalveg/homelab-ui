import {
  Alert,
  Box,
  Button,
  Container,
  Group,
  Popover,
  Stack,
  Text,
  Title,
  UnstyledButton,
} from '@mantine/core'
import { useId, useState, type ReactNode } from 'react'
import {
  ConnectionContext,
  useConnection,
  type Connection,
} from './connection.js'
import { LanguageSwitch } from './LanguageSwitch.js'
import { PersonAvatar } from './PersonAvatar.js'
import { useForgetSavedQueries } from './savedQueries.js'
import { useAppUpdateReady, type AppUpdate } from './update.js'
import { useUIStrings } from './strings.js'

/** Who's logged in, as Authelia says (README.md §6). */
export interface ShellUser {
  /** The display name, or the username without one (personName). */
  name: string
  username: string
}

export interface HomelabShellProps {
  /** The app's name in the current language: the page's only h1. */
  appName: string
  /** Undefined until the app knows, or if it can't find out. */
  user?: ShellUser
  /** Authelia's logout page (logoutUrlFor), which logs out of every homelab app. */
  logoutUrl: string
  /**
   * The API client's connection state (`api.connection`). With it, the shell says when the app is
   * offline or can't reach the server, and `useConnection()` inside it follows the state.
   */
  connection?: Connection
  /** The service worker's updates (registerHomelabSW): the shell offers Reload when one waits. */
  update?: AppUpdate
  children: ReactNode
}

/**
 * The page every homelab app shares (README.md §6): a header with the app's name and the account
 * menu, over the connection banner and the app's `children` in <main>. The header scrolls away
 * with the page.
 */
export function HomelabShell({
  appName,
  user,
  logoutUrl,
  connection,
  update,
  children,
}: HomelabShellProps) {
  return (
    <ConnectionContext value={connection ?? null}>
      <Container size="sm" py="md">
        <Group component="header" justify="space-between" wrap="nowrap">
          <Title order={1} miw={0} style={{ overflowWrap: 'anywhere' }}>
            {appName}
          </Title>
          <AccountMenu user={user} logoutUrl={logoutUrl} />
        </Group>
        <UpdateBar update={update} />
        <ConnectionBanner />
        <Box component="main">{children}</Box>
      </Container>
    </ConnectionContext>
  )
}

/**
 * Says a new version is ready, with Reload (README.md §8). Nothing reloads on its own, so nothing
 * being typed is lost.
 */
function UpdateBar({ update }: { update: AppUpdate | undefined }) {
  const t = useUIStrings()
  const ready = useAppUpdateReady(update)
  const [reloading, setReloading] = useState(false)
  return (
    ready &&
    update && (
      // A status, not Mantine's default alert: a screen reader reads it without interrupting. It
      // exists only while shown, so the page has no empty live region.
      <Alert role="status" variant="light" p="sm" mt="md">
        <Group justify="space-between" wrap="nowrap">
          <Text size="sm">{t.update.ready}</Text>
          <Button
            size="xs"
            loading={reloading}
            onClick={() => {
              setReloading(true)
              void update.reload()
            }}
          >
            {t.update.reload}
          </Button>
        </Group>
      </Alert>
    )
  )
}

/**
 * Says the app is offline or can't reach its server, and that changes are off meanwhile
 * (README.md §6).
 */
function ConnectionBanner() {
  const t = useUIStrings()
  const status = useConnection()
  return (
    status !== 'online' && (
      <Alert role="status" variant="light" color="yellow" p="sm" mt="md">
        {status === 'offline' ? t.connection.offline : t.connection.unreachable}
      </Alert>
    )
  )
}

/**
 * My avatar, with my name beside it on wider screens. It opens a panel with who I am, the language
 * and Log out, the things an app rarely needs, so a phone's header holds only the name and this.
 */
function AccountMenu({
  user,
  logoutUrl,
}: Pick<HomelabShellProps, 'user' | 'logoutUrl'>) {
  const t = useUIStrings()
  const logOutDetailId = useId()
  const forgetSavedQueries = useForgetSavedQueries()
  // The visible name is part of the label, so speech input can say what it sees.
  const label = user ? t.accountOf(user.name) : t.account

  return (
    <Popover
      position="bottom-end"
      shadow="md"
      width={260}
      trapFocus
      returnFocus
    >
      <Popover.Target>
        <UnstyledButton aria-label={label}>
          <Group gap="xs" wrap="nowrap">
            {user && (
              <Text fw={500} visibleFrom="xs">
                {user.name}
              </Text>
            )}
            <PersonAvatar name={user?.name} aria-hidden />
          </Group>
        </UnstyledButton>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack>
          {user && (
            <Box miw={0}>
              <Text fw={500} truncate>
                {user.name}
              </Text>
              {user.username !== user.name && (
                <Text size="sm" c="dimmed" truncate>
                  {user.username}
                </Text>
              )}
            </Box>
          )}
          <Stack gap={4}>
            <Text size="sm" fw={500} aria-hidden>
              {t.language}
            </Text>
            <LanguageSwitch />
          </Stack>
          <Stack gap={4}>
            <Button
              component="a"
              href={logoutUrl}
              variant="default"
              aria-describedby={logOutDetailId}
              onClick={(event) => {
                // The saved data goes first, so the next person on this device never sees it. A
                // click that opens a new tab leaves this page, and its data, where they are.
                if (
                  !forgetSavedQueries ||
                  event.button !== 0 ||
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey
                ) {
                  return
                }
                event.preventDefault()
                void forgetSavedQueries().finally(() => {
                  location.assign(logoutUrl)
                })
              }}
            >
              {t.logOut}
            </Button>
            <Text id={logOutDetailId} size="xs" c="dimmed">
              {t.logOutDetail}
            </Text>
          </Stack>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}
