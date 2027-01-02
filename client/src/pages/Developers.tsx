import docs from '../../data/developers.json'
import server from '../../data/server_surface.json'
import flags from '../../data/site_flags.json'
import { useI18n } from '../lib/i18n'
import { usePageMeta } from '../lib/usePageMeta'
import { Card, External, P, REPO, Section } from './Info'

function Code({ children }: { children: string }) {
  return (
    <pre dir="ltr" className="overflow-x-auto bg-ink p-4 text-start font-mono text-xs leading-relaxed text-canvas">
      <code>{children}</code>
    </pre>
  )
}

function Endpoints({ items }: { items: { path: string; en: string; he: string }[] }) {
  const { lang } = useI18n()
  return (
    <dl className="divide-y divide-hairline border-y border-hairline">
      {items.map((item) => (
        <div key={item.path} className="space-y-1 py-3">
          <dt dir="ltr" className="text-start font-mono text-xs break-all text-ink">
            GET {item.path}
          </dt>
          <dd className="text-sm leading-relaxed text-ink-muted">{item[lang]}</dd>
        </div>
      ))}
    </dl>
  )
}

/** The same content is prerendered for machines by scripts/lib/developers.mjs, from the same data. */
export default function Developers() {
  const { lang, t } = useI18n()
  usePageMeta(t('devTitle'), t('devDescription'))

  const files = [
    ['/openapi.json', t('devFilesOpenapi')],
    ['/.well-known/ard.json', t('devFilesCatalog')],
    ['/llms.txt', t('devFilesLlms')],
    ['/feeds/concepts.jsonl', t('devFilesFeeds')],
  ]

  return (
    <Card title={t('devTitle')}>
      <P>{t('devIntro')}</P>

      <Section title={t('devStartTitle')}>
        <P>{t('devStartText')}</P>
        <Code>{docs.examples.curl}</Code>
        <P>{t('devResponseText')}</P>
        <Code>{docs.examples.response}</Code>
        <P>{t('devLoopText')}</P>
        <Code>{docs.examples.javascript}</Code>
      </Section>

      <Section title={t('devAuthTitle')}>
        <P>{t('devAuthText')}</P>
      </Section>

      <Section title={t('devEndpointsTitle')}>
        <P>{t('devEndpointsText')}</P>
        <Endpoints items={docs.endpoints} />
        {__SERVER__ && (
          <>
            <P>{t('devQueryText')}</P>
            <Endpoints items={server.queryEndpoints} />
            <Code>{server.examples.query}</Code>
          </>
        )}
      </Section>

      <Section title={t('devPagingTitle')}>
        <P>{t('devPagingText')}</P>
      </Section>

      <Section title={t('devErrorsTitle')}>
        {__SERVER__ ? (
          <>
            <P>{t('devErrorsTextServer')}</P>
            <Code>{server.examples.error}</Code>
          </>
        ) : (
          <P>{t('devErrorsText')}</P>
        )}
      </Section>

      <Section title={t('devVersionTitle')}>
        <P>{t('devVersionText')}</P>
        {__SERVER__ && <P>{t('devVersionTextServer')}</P>}
      </Section>

      <Section title={t('devLimitsTitle')}>
        <P>{t('devLimitsText')}</P>
        {__SERVER__ && <P>{t('devLimitsTextServer')}</P>}
      </Section>

      {__SERVER__ && (
        <Section title={t('devMcpTitle')}>
          <P>{t('devMcpText')}</P>
          <Code>{server.examples.mcp}</Code>
          <ul className="list-disc space-y-1 ps-6 text-sm leading-relaxed text-ink-muted">
            {server.mcpTools.map((tool) => (
              <li key={tool.name}>
                <code dir="ltr">{tool.name}</code>: {tool[lang]}
              </li>
            ))}
          </ul>
          <P>{t('devMcpDocsText')}</P>
        </Section>
      )}

      <Section title={t('devSdkTitle')}>
        {flags.sdkOnNpm ? (
          <>
            <P>{t('devSdkTextNpm')}</P>
            <Code>{docs.examples.sdk}</Code>
            <Code>{docs.examples.cli}</Code>
            <P>
              <External href="https://www.npmjs.com/package/ai-know">npmjs.com/package/ai-know</External>
            </P>
          </>
        ) : (
          <P>{t('devSdkText')}</P>
        )}
        <P>
          <External href={`${REPO}/tree/main/sdk`}>github.com/LeonMelamud/AI-Knowledge/tree/main/sdk</External>
        </P>
      </Section>

      <Section title={t('devBrowserTitle')}>
        <P>{t('devBrowserText')}</P>
      </Section>

      <Section title={t('devFilesTitle')}>
        <ul className="list-disc space-y-1 ps-6 text-sm leading-relaxed text-ink-muted">
          {files.map(([path, label]) => (
            <li key={path}>
              <External href={path}>
                <bdi dir="ltr">{path}</bdi>
              </External>{' '}
              ({label})
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t('devHelpTitle')}>
        <P>
          {t('devHelpText')} <External href={`${REPO}/issues`}>{`${REPO}/issues`}</External>
        </P>
      </Section>
    </Card>
  )
}
