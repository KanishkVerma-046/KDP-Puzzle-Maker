import { useRef } from 'preact/hooks';
import SeedField from '@components/generator/SeedField';
import { Button } from '@components/ui/Button';
import { Callout } from '@components/ui/Callout';
import { Icon } from '@components/ui/Icon';
import { ProgressBar } from '@components/ui/ProgressBar';
import type { BookIssue } from '@lib/book/layout';
import type { PreflightReport } from '@lib/book/preflight';
import { formatCoverInches, formatCoverSize, formatLength, formatPages, inkPaperPhrase, roundForDisplay } from '@lib/kdp';
import { PART_IDS } from '@lib/tools/builder';
import { parseSeed } from '@lib/tools/generator';
import { CoverTemplateDownloads } from '../shared/CoverTemplateDownloads';
import { PreviewSlot } from './PreviewSlot';
import { state } from './state';

/** Margins and other page lengths (0.375 in); spine and cover use `formatCoverInches`. */
const inches = (n: number) => formatLength(roundForDisplay(n, 3));


/** One fact of the report: its name, value and a note under it. */
function Fact({ name, value, note }: { name: string; value: preact.ComponentChildren; note?: preact.ComponentChildren }) {
  return (
    <div class="flex flex-col gap-1 border-t border-border pt-3">
      <dt class="text-body-md text-mute">{name}</dt>
      <dd class="text-label-sm text-ink tabular-nums">{value}</dd>
      {note && <dd class="text-body-sm text-body">{note}</dd>}
    </div>
  );
}

function IssueList({ issues, tone }: { issues: BookIssue[]; tone: 'error' | 'warning' }) {
  return (
    <ul class="flex flex-col gap-2">
      {issues.map((issue) => (
        <li key={issue.code + issue.message}>
          <Callout tone={tone} title={issue.message}>
            {tone === 'error' && (
              <button type="button" class="text-link underline underline-offset-2 rounded-sm focus-visible:focus-ring" onClick={() => state.goToIssue(issue)}>
                Go to the setting
              </button>
            )}
          </Callout>
        </li>
      ))}
    </ul>
  );
}

function Report({ report }: { report: PreflightReport }) {
  const { pages, margins, spine, cover, coverCalculator } = report;
  const rounding = pages.addedByRounding > 0 ? `${formatPages(pages.beforeRounding)} of content, plus a blank page: KDP prints an even number.` : undefined;
  // The rounding line already names its blank page; the count shows only when there are others.
  const blank = pages.blank === 0 ? 'No blank pages.' : pages.blank > pages.addedByRounding ? `${formatPages(pages.blank).replace('page', 'blank page')} in all.` : null;
  return (
    <dl class="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
      <Fact
        name="Pages"
        value={formatPages(pages.total)}
        note={
          <>
            {rounding && <span class="block">{rounding}</span>}
            {blank && <span class="block">{blank}</span>}
            {pages.limits && <span class="block">KDP allows {pages.limits.min} to {formatPages(pages.limits.max)} here.</span>}
          </>
        }
      />
      <Fact
        name="Spine"
        value={spine ? formatCoverInches(spine.width) : 'Not yet: fix the page count'}
        note={spine ? (spine.textAllowed ? 'Long enough for text on the spine.' : `Too thin for spine text: KDP needs ${spine.textMinPages} pages or more.`) : undefined}
      />
      <Fact
        name="Cover, full wrap"
        value={cover ? formatCoverSize(cover.width, cover.height) : 'Not yet: fix the page count'}
        note={
          coverCalculator && (
            <span class="flex flex-col gap-2">
              <a href={coverCalculator.href} class="self-start text-link underline underline-offset-2 rounded-sm focus-visible:focus-ring">
                Open the cover calculator for this book
              </a>
              {state.invalid.value.size === 0 && <CoverTemplateDownloads id="builder-cover-template" variant="disclosure" book={{ trim: coverCalculator.params.trim, pageCount: coverCalculator.params.pages, paper: coverCalculator.params.paper }} />}
            </span>
          )
        }
      />
      <Fact
        name="Trim and paper"
        value={`${report.trim.label}, ${inkPaperPhrase(report.paper.id)}`}
        note={report.bleed ? 'With bleed.' : 'No bleed: puzzles stay inside the margins.'}
      />
      <Fact
        name="Margins"
        value={`Inside ${inches(margins.inside)}, outside ${inches(margins.outside)}, top and bottom ${inches(margins.top)}`}
        note={`${margins.profileName}. KDP’s minimum here: inside ${inches(margins.kdpMinimum.inside)}, others ${inches(margins.kdpMinimum.outside)}.`}
      />
    </dl>
  );
}

export function ReviewPart() {
  const report = state.report.value;
  const spec = state.spec.value;
  const blocking = state.blocking.value;
  const warnings = state.warnings.value;
  const exporting = state.exporting.value;
  const progress = state.progress.value;
  const unfinished = [...state.invalid.value];
  const count = unfinished.length + blocking.length;
  const goToFirst = () => (unfinished.length > 0 ? (state.pendingFocus.value = unfinished[0]![0]) : state.goToIssue(blocking[0]!));
  const fileInput = useRef<HTMLInputElement>(null);
  const loaded = state.loadedFile.value;
  const fileError = state.fileError.value;

  return (
    <section aria-labelledby={PART_IDS.review} class="builder-part rounded-lg border border-border bg-surface p-5 sm:p-8">
      <h2 id={PART_IDS.review} tabIndex={-1} class="rounded-sm text-heading-md text-ink focus-visible:focus-ring">
        Review and export
      </h2>
      <p class="mt-2 max-w-reading text-body-md text-body">Every number here comes from your book’s own layout and KDP’s rules.</p>

      <div class="mt-6 flex flex-col gap-8">
        {report && <Report report={report} />}

        <PreviewSlot />

        <div class="flex flex-col gap-3">
          <h3 class="text-body-lg font-semibold text-ink">Issues</h3>
          {state.checking.value && <p class="text-body-md text-body">Checking that the words fit each shape…</p>}
          {count === 0 && warnings.length === 0 && !state.checking.value && (
            <p class="flex items-center gap-2 text-body-md text-success">
              <Icon name="success" size={18} />
              No issues. The book is ready to export.
            </p>
          )}
          {count > 0 && (
            <>
              <p class="text-body-md text-ink">{count === 1 ? 'One thing stops' : `${count} things stop`} the PDF being made:</p>
              {unfinished.length > 0 && (
                <ul class="flex flex-col gap-2">
                  {unfinished.map(([id, message]) => (
                    <li key={id}>
                      <Callout tone="error" title={message}>
                        <button type="button" class="text-link underline underline-offset-2 rounded-sm focus-visible:focus-ring" onClick={() => (state.pendingFocus.value = id)}>
                          Go to the setting
                        </button>
                      </Callout>
                    </li>
                  ))}
                </ul>
              )}
              <IssueList issues={blocking} tone="error" />
            </>
          )}
          {warnings.length > 0 && (
            <>
              <p class="text-body-md text-ink">Worth knowing (they don’t stop the PDF):</p>
              <IssueList issues={warnings} tone="warning" />
            </>
          )}
        </div>

        {report && (
          <div class="flex flex-col gap-3">
            <h3 class="text-body-lg font-semibold text-ink">Before you publish on KDP</h3>
            <ol class="flex list-decimal flex-col gap-2 pl-5 text-body-md text-body marker:text-mute">
              {report.checklist.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        )}

        <div class="grid items-start gap-8 lg:grid-cols-2">
          <SeedField
            key={state.version.value}
            id="builder-seed"
            seed={spec.seed}
            parse={parseSeed}
            onSeed={(seed) => state.update({ seed })}
            onNewPuzzle={state.newSeed}
            newLabel="New puzzles"
            onValidity={(valid) => state.setInvalid('builder-seed', valid ? null : 'Seed: use a whole number from 0 to 4294967295.')}
            hint="Every puzzle in the book comes from this number. The same settings and seed make the same book."
          />

          <div class="flex flex-col gap-3">
            <div class="flex flex-wrap items-center gap-3">
              <Button id="builder-export" leadingIcon="download" onClick={() => void state.exportPdf()} loading={exporting} loadingText="Making your book…" showLoadingText disabled={count > 0}>
                Export PDF
              </Button>
            </div>
            {count > 0 ? (
              <p class="text-body-md text-body">
                Fix{' '}
                <button type="button" class="text-link underline underline-offset-2 rounded-sm focus-visible:focus-ring" onClick={goToFirst}>
                  {count === 1 ? 'the issue' : `the ${count} issues`}
                </button>{' '}
                above to export.
              </p>
            ) : (
              <p class="text-body-md text-body">Keep this tab open until your download starts. A big book can take a minute.</p>
            )}
            {/* No Cancel here: the summary bar's is the one Cancel, in view at every width. */}
            {exporting && (
              <ProgressBar
                id="builder-progress"
                label="Making your book"
                progress={progress ? { done: Math.round(progress.fraction * 1000), total: 1000 } : null}
                valueText={progress?.message}
                pendingText="Starting…"
              />
            )}
            {state.exportError.value && (
              <Callout tone="error" title={state.exportError.value.title} live>
                <p>{state.exportError.value.message}</p>
                {state.exportError.value.items && (
                  <ul class="mt-2 list-disc pl-5">
                    {state.exportError.value.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
              </Callout>
            )}
          </div>
        </div>

        <div class="flex flex-col gap-3 border-t border-border pt-6">
          <h3 class="text-body-lg font-semibold text-ink">Save these settings</h3>
          <p class="max-w-reading text-body-md text-body">
            Your book is kept in this browser as you work{state.restored.value ? ', and came back from your last visit' : ''}. Download its settings to make the same book again later, on any computer.
          </p>
          <div class="flex flex-wrap items-center gap-3">
            <Button variant="secondary" size="sm" leadingIcon="download" onClick={state.downloadSettings}>
              Download settings (.json)
            </Button>
            <Button id="builder-load-settings" variant="secondary" size="sm" leadingIcon="upload" onClick={() => fileInput.current?.click()}>
              Load settings
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept=".json,application/json"
              class="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void state.readSettings(file);
              }}
            />
            <Button variant="tertiary" size="sm" onClick={() => (state.confirmReset.value = true)}>
              Start over
            </Button>
          </div>
          {loaded && (
            <Callout tone="info" title={`Replace your book with “${loaded.name}”?`} live>
              <p>Its settings replace everything above. Download your current settings first if you want to keep them.</p>
              <div class="mt-3 flex flex-wrap gap-3">
                <Button id="builder-replace" size="sm" onClick={state.replaceBook}>
                  Replace book
                </Button>
                <Button size="sm" variant="secondary" onClick={state.cancelReplace}>
                  Keep my book
                </Button>
              </div>
            </Callout>
          )}
          {state.confirmReset.value && (
            <Callout tone="info" title="Start over with the sample book?" live>
              <p>This replaces everything above.</p>
              <div class="mt-3 flex flex-wrap gap-3">
                <Button size="sm" onClick={state.startOver}>
                  Start over
                </Button>
                <Button size="sm" variant="secondary" onClick={() => (state.confirmReset.value = false)}>
                  Keep my book
                </Button>
              </div>
            </Callout>
          )}
          {fileError && (
            <Callout tone="error" title={fileError.title} live>
              <p>{fileError.message}</p>
              {fileError.items && (
                <ul class="mt-2 list-disc pl-5">
                  {fileError.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </Callout>
          )}
        </div>
      </div>
    </section>
  );
}
