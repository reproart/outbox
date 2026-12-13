import {
  Alert,
  Badge,
  Button,
  Code,
  Group,
  NumberInput,
  PasswordInput,
  Stack,
  Switch,
  Text,
  Title,
} from '@mantine/core'
import { LOCAL_API_DEFAULT_PORT, type LocalApiStatus } from '@shared/local-api'
import { IconAlertTriangle, IconCopy } from '@tabler/icons-react'
import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { copyToClipboard } from '@/packages/navigator'
import { add as addToast } from '@/stores/toastActions'

export const Route = createFileRoute('/settings/local-api')({
  component: RouteComponent,
})

const invoke = <T,>(channel: string, ...args: unknown[]) => window.electronAPI.invoke(channel, ...args) as Promise<T>

const DOCS_URL = 'https://github.com/reproart/rebox/blob/main/docs/local-api.md'

function useLocalApiStatus(): [LocalApiStatus | null, (s: LocalApiStatus) => void] {
  const [status, setStatus] = useState<LocalApiStatus | null>(null)
  useEffect(() => {
    const api = window.electronAPI
    if (!api) return
    let alive = true
    void invoke<LocalApiStatus>('local-api:status')
      .then((s) => alive && setStatus(s))
      .catch(() => {})
    const off = api.onLocalApiStatus((s) => alive && setStatus(s))
    return () => {
      alive = false
      off()
    }
  }, [])
  return [status, setStatus]
}

export function RouteComponent() {
  const { t } = useTranslation()
  const [status, setStatus] = useLocalApiStatus()
  const [port, setPort] = useState<number | string>(LOCAL_API_DEFAULT_PORT)
  useEffect(() => {
    if (status) setPort(status.port)
  }, [status])

  const update = async (change: { enabled?: boolean; port?: number; debug?: boolean }) => {
    setStatus(await invoke<LocalApiStatus>('local-api:update', change))
  }
  if (!status) return null
  const url = `http://127.0.0.1:${status.port}`
  const example = `curl -s ${url}/v1/chats \\\n  -H "Authorization: Bearer ${status.token || '<token>'}"`

  return (
    <Stack gap="md" p="md">
      <Title order={5}>{t('Local API')}</Title>
      <Text size="sm" c="chatbox-tertiary">
        {t(
          'A program on this computer can put a message into a chat and get the answer, or add a note, through an HTTP interface on 127.0.0.1. It is off by default, needs the token below, and works while Rebox is open.'
        )}
      </Text>

      <Switch
        label={t('Turn on the local API')}
        checked={status.enabled}
        disabled={status.forcedByEnvironment}
        onChange={(e) => void update({ enabled: e.currentTarget.checked })}
      />
      {status.forcedByEnvironment && (
        <Text size="xs" c="chatbox-tertiary">
          {t('Switched on by an environment variable (REBOX_API).')}
        </Text>
      )}

      {status.enabled && (
        <>
          <Group gap="xs">
            {status.running ? (
              <Badge color="green" variant="light">
                {t('Listening on {{url}}', { url })}
              </Badge>
            ) : (
              <Badge color="gray" variant="light">
                {t('Not running')}
              </Badge>
            )}
          </Group>
          {status.error && (
            <Alert color="red" icon={<IconAlertTriangle size={16} />}>
              {status.error}
            </Alert>
          )}

          <Group align="flex-end" gap="xs">
            <NumberInput
              label={t('Port')}
              min={1024}
              max={65535}
              allowDecimal={false}
              value={port}
              onChange={setPort}
              w={140}
            />
            <Button
              variant="light"
              disabled={Number(port) === status.port}
              onClick={() => void update({ port: Number(port) })}
            >
              {t('Apply')}
            </Button>
          </Group>

          <Stack gap={4}>
            <PasswordInput label={t('Token')} value={status.token} readOnly />
            <Group gap="xs">
              <Button
                size="compact-sm"
                variant="light"
                leftSection={<IconCopy size={14} />}
                onClick={() => {
                  copyToClipboard(status.token)
                  addToast(t('copied to clipboard'), 2000)
                }}
              >
                {t('Copy')}
              </Button>
              <Button
                size="compact-sm"
                variant="subtle"
                color="red"
                onClick={() => void invoke<LocalApiStatus>('local-api:rotate').then(setStatus)}
              >
                {t('New token')}
              </Button>
            </Group>
            <Text size="xs" c="chatbox-tertiary">
              {t(
                'Every request must carry it. Programs on this computer can also read it, with the address, from the file below. A new token stops the old one.'
              )}
            </Text>
            {status.discoveryFile && <Code>{status.discoveryFile}</Code>}
          </Stack>

          <Switch
            label={t('Developer endpoint: the last requests sent to the model')}
            description={t(
              'GET /v1/debug/last-request shows what really went to the model: the messages with the per-request block, and the tools. Requests are kept in memory only while this is on.'
            )}
            checked={status.debug}
            disabled={status.forcedByEnvironment && status.debug}
            onChange={(e) => void update({ debug: e.currentTarget.checked })}
          />

          <Stack gap={4}>
            <Text size="sm" fw={500}>
              {t('Example')}
            </Text>
            <Code block>{example}</Code>
            <Text size="xs" c="chatbox-tertiary">
              {t(
                'Messages from the API run without Shell and without changing files, and are marked "API". The reference:'
              )}{' '}
              <a href={DOCS_URL} target="_blank" rel="noreferrer">
                docs/local-api.md
              </a>
            </Text>
          </Stack>
        </>
      )}
    </Stack>
  )
}
