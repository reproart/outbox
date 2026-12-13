import NiceModal from '@ebay/nice-modal-react'
import { ActionIcon, Flex, Menu, Select, Text, Tooltip } from '@mantine/core'
import { type Artifact, artifactFile, currentVersion } from '@shared/artifacts'
import {
  IconArrowsMaximize,
  IconCheck,
  IconChevronDown,
  IconCopy,
  IconDownload,
  IconRefresh,
  IconX,
} from '@tabler/icons-react'
import { type FC, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Artifact as HtmlFrame } from '@/components/Artifact'
import Markdown from '@/components/Markdown'
import { ScalableIcon } from '@/components/common/ScalableIcon'
import { useIsSmallScreen } from '@/hooks/useScreenChange'
import { cn } from '@/lib/utils'
import platform from '@/platform'
import { artifactPanelStore, useArtifactPanel } from '@/stores/artifactPanelStore'

/** What the preview frame loads: an html artifact as it is; an svg centred on a plain page */
export function frameHtml(kind: Artifact['kind'], content: string): string {
  if (kind === 'svg') {
    return `<!doctype html><html><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#fff">${content}</body></html>`
  }
  return content
}

function ArtifactBody({ kind, content, reloadSign }: { kind: Artifact['kind']; content: string; reloadSign: number }) {
  if (kind === 'html' || kind === 'svg') {
    return <HtmlFrame htmlCode={frameHtml(kind, content)} reloadSign={reloadSign} className="h-full" />
  }
  const markdown = kind === 'mermaid' ? `\`\`\`mermaid\n${content}\n\`\`\`` : content
  return (
    <div className="h-full overflow-y-auto p-4">
      <Markdown hiddenCodeCopyButton={kind === 'mermaid'}>{markdown}</Markdown>
    </div>
  )
}

/**
 * The panel next to a chat that shows its artifacts. It is closed until the model makes one (or the user opens it from
 * the chat), and hides again with its cross, so the window stays clean.
 */
export const ArtifactPanel: FC<{ sessionId: string; artifacts: Artifact[] }> = ({ sessionId, artifacts }) => {
  const { t } = useTranslation()
  const isSmallScreen = useIsSmallScreen()
  const { artifactId, version, setVersion } = useArtifactPanel()
  const [reloadSign, setReloadSign] = useState(0)
  const [copied, setCopied] = useState(false)

  const artifact = useMemo(
    () => artifacts.find((a) => a.id === artifactId) ?? artifacts[artifacts.length - 1],
    [artifacts, artifactId]
  )
  if (!artifact) return null
  const shown =
    (version !== null ? artifact.versions.find((v) => v.n === version) : undefined) ?? currentVersion(artifact)
  const latest = shown.n === currentVersion(artifact).n

  const copy = async () => {
    await navigator.clipboard.writeText(shown.content)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  const save = () => {
    void platform.exporter.exportTextFile(artifactFile(artifact).name, shown.content)
  }
  const fullscreen = () => {
    void NiceModal.show('artifact-preview', { htmlCode: frameHtml(artifact.kind, shown.content) })
  }

  return (
    <div
      data-testid="artifact-panel"
      className={cn(
        'flex flex-col bg-chatbox-background-primary',
        isSmallScreen
          ? 'fixed inset-0 z-50'
          : 'w-[46%] min-w-[340px] max-w-[780px] flex-none border-0 border-l border-solid border-chatbox-border-primary'
      )}
    >
      <Flex align="center" gap={4} px="sm" h={40} className="flex-none">
        {artifacts.length > 1 ? (
          <Select
            size="xs"
            variant="unstyled"
            value={artifact.id}
            data={artifacts.map((a) => ({ value: a.id, label: a.title }))}
            allowDeselect={false}
            onChange={(id) => id && artifactPanelStore.getState().show(sessionId, id)}
            className="min-w-0 flex-1"
            comboboxProps={{ withinPortal: true }}
          />
        ) : (
          <Text size="sm" fw={500} lineClamp={1} className="min-w-0 flex-1">
            {artifact.title}
          </Text>
        )}

        <Menu shadow="md" width={220} position="bottom-end">
          <Menu.Target>
            <ActionIcon variant="subtle" size="sm" color="chatbox-tertiary" w="auto" px={6} aria-label={t('Versions')}>
              <Text size="xs">v{shown.n}</Text>
              <ScalableIcon icon={IconChevronDown} size={12} />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            {[...artifact.versions].reverse().map((v) => (
              <Menu.Item
                key={v.n}
                onClick={() => setVersion(v.n === currentVersion(artifact).n ? null : v.n)}
                rightSection={v.n === shown.n ? <ScalableIcon icon={IconCheck} size={14} /> : undefined}
              >
                <Text size="xs">
                  v{v.n} · {new Date(v.createdAt).toLocaleTimeString()}
                </Text>
                {v.note && (
                  <Text size="xs" c="chatbox-tertiary" lineClamp={1}>
                    {v.note}
                  </Text>
                )}
              </Menu.Item>
            ))}
          </Menu.Dropdown>
        </Menu>

        {(artifact.kind === 'html' || artifact.kind === 'svg') && (
          <Tooltip label={t('Reload')} withArrow>
            <ActionIcon
              variant="subtle"
              size="sm"
              color="chatbox-tertiary"
              onClick={() => setReloadSign(Math.random())}
            >
              <ScalableIcon icon={IconRefresh} size={16} />
            </ActionIcon>
          </Tooltip>
        )}
        {(artifact.kind === 'html' || artifact.kind === 'svg') && (
          <Tooltip label={t('Full screen')} withArrow>
            <ActionIcon variant="subtle" size="sm" color="chatbox-tertiary" onClick={fullscreen}>
              <ScalableIcon icon={IconArrowsMaximize} size={16} />
            </ActionIcon>
          </Tooltip>
        )}
        <Tooltip label={copied ? t('Copied') : t('Copy')} withArrow>
          <ActionIcon variant="subtle" size="sm" color="chatbox-tertiary" onClick={() => void copy()}>
            <ScalableIcon icon={copied ? IconCheck : IconCopy} size={16} />
          </ActionIcon>
        </Tooltip>
        <Tooltip label={t('Save as file')} withArrow>
          <ActionIcon variant="subtle" size="sm" color="chatbox-tertiary" onClick={save}>
            <ScalableIcon icon={IconDownload} size={16} />
          </ActionIcon>
        </Tooltip>
        <Tooltip label={t('Hide')} withArrow>
          <ActionIcon
            variant="subtle"
            size="sm"
            color="chatbox-tertiary"
            onClick={() => artifactPanelStore.getState().hide()}
          >
            <ScalableIcon icon={IconX} size={16} />
          </ActionIcon>
        </Tooltip>
      </Flex>
      {!latest && (
        <Text size="xs" c="chatbox-tertiary" px="sm" pb={4}>
          {t('An earlier version; the newest is v{{n}}.', { n: currentVersion(artifact).n })}
        </Text>
      )}
      <div className="min-h-0 flex-1">
        <ArtifactBody kind={artifact.kind} content={shown.content} reloadSign={reloadSign} />
      </div>
    </div>
  )
}
