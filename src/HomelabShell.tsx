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
import { useId, type ReactNode } from 'react'
import {
  ConnectionContext,
  useConnection,
  type Connection,
} from './connection.js'
import { LanguageSwitch } from './LanguageSwitch.js'
import { PersonAvatar } from './PersonAvatar.js'
import { useForgetSavedQueries } from './savedQueries.js'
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
        <ConnectionBanner />
        <Box component="main">{children}</Box>
      </Container>
    </ConnectionContext>
  )
}

/**
 * Says the app is offline or can't reach its server, and that changes are off meanwhile
 * (README.md §6). The status role reads it out when it appears, without interrupting.
 */
function ConnectionBanner() {
  const t = useUIStrings()
  const status = useConnection()
  return (
    <Box role="status" mt={status === 'online' ? 0 : 'md'}>
      {status !== 'online' && (
        <Alert variant="light" color="yellow" p="sm">
          {status === 'offline'
            ? t.connection.offline
            : t.connection.unreachable}
        </Alert>
      )}
    </Box>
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
