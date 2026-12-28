import { Modal, Notice, TFile, type App } from 'obsidian';
import type ArchivoPlugin from '../main.ts';
import { fetchJson } from '../net.ts';
import { findAll } from '../providers/find.ts';
import {
  formatCitation,
  formatFactValue,
  formatYearLabel,
  hasAuthoredBio,
  type Change,
  type Role,
} from '../record.ts';
import { SOURCE_INFO, type BioSnippet, type EntityKind, type FactCandidate, type SourceId, type Subject } from '../types.ts';

const KIND_LABELS: Record<EntityKind, string> = {
  person: 'Person',
  place: 'Place',
  work: 'Work',
  book: 'Book',
  article: 'Article',
  organisation: 'Organisation',
  other: 'Record',
};

function candidateSubtitle(c: FactCandidate): string {
  const kind = KIND_LABELS[c.kind];
  const raw = (c.description || c.sourceLabel).trim();
  if (!raw) return kind;
  // Avoid repeating "Book · Book by ..." or "Place · Place ..."
  const stripped = raw.replace(new RegExp(`^${kind}(?:\\s+by)?\\s*[:\\-·]?\\s*`, 'i'), '').trim();
  return stripped ? `${kind} · ${stripped}` : kind;
}

function yearText(c: FactCandidate): string {
  if (c.kind === 'person') {
    if (c.born !== undefined && c.died !== undefined) {
      return `${formatYearLabel(c.born)}–${formatYearLabel(c.died)}`;
    }
    if (c.born !== undefined) return `b. ${formatYearLabel(c.born)}`;
  }
  if (c.year !== undefined) return formatYearLabel(c.year);
  return c.dateLabel ?? '';
}

export class ArchivoModal extends Modal {
  private readonly queue: TFile[];
  private queueIndex = 0;

  private currentFile: TFile;
  private subject: Subject;
  private noteHasBio = false;

  private batchStripEl!: HTMLElement;
  private batchProgressEl!: HTMLElement;
  private batchPathEl!: HTMLElement;
  private batchAutoBtn!: HTMLButtonElement;
  private queryInput!: HTMLInputElement;
  private bodyEl!: HTMLElement;
  private listEl!: HTMLElement;
  private detailEl!: HTMLElement;
  private skipBtn!: HTMLButtonElement;
  private copyBtn!: HTMLButtonElement;
  private applyBtn!: HTMLButtonElement;

  private candidates: FactCandidate[] = [];
  private failedSources: SourceId[] = [];
  private selectedIndex = 0;
  private bioIndex = 0;
  private includeBio = false;
  private includeCitation: boolean;
  private replaceRoles = new Set<Role>();
  private skipRoles = new Set<Role>();
  private searchGen = 0;
  private searchTimer: number | undefined;
  private loading = false;
  private busyAuto = false;
  private cancelAuto = false;
  private closed = false;

  constructor(
    app: App,
    private readonly plugin: ArchivoPlugin,
    file: TFile,
    queue?: TFile[],
  ) {
    super(app);
    this.queue = queue && queue.length > 0 ? queue : [];
    this.currentFile = this.queue[0] ?? file;
    this.subject = plugin.subject(this.currentFile);
    this.includeCitation = plugin.settings.appendCitation;
  }

  onOpen(): void {
    this.modalEl.addClass('archivo-modal');

    const { contentEl } = this;
    contentEl.empty();

    // Seamless batch strip (only visible in folder review mode)
    this.batchStripEl = contentEl.createDiv({ cls: 'archivo-batch-strip' });
    const batchLeft = this.batchStripEl.createDiv({ cls: 'archivo-batch-left' });
    this.batchProgressEl = batchLeft.createSpan({ cls: 'archivo-batch-progress' });
    this.batchPathEl = batchLeft.createSpan({ cls: 'archivo-batch-path' });
    this.batchAutoBtn = this.batchStripEl.createEl('button', {
      cls: 'archivo-text-action',
      attr: { type: 'button' },
    });
    this.batchAutoBtn.addEventListener('click', () => {
      if (this.busyAuto) {
        this.cancelAuto = true;
        this.batchAutoBtn.disabled = true;
        this.batchAutoBtn.textContent = 'Stopping…';
      } else {
        void this.runBatchAutoFill();
      }
    });

    // Aligned 64px header bar (uses Obsidian's native close button positioned in styles.css)
    const head = contentEl.createDiv({ cls: 'archivo-head' });
    this.queryInput = head.createEl('input', {
      cls: 'archivo-query',
      attr: {
        type: 'search',
        placeholder: 'Name, title, Wikidata ID, ISBN or DOI',
        'aria-label': 'Search reference records',
      },
    });

    this.bodyEl = contentEl.createDiv({ cls: 'archivo-body is-single' });
    this.listEl = this.bodyEl.createDiv({
      cls: 'archivo-list',
      attr: { role: 'listbox', 'aria-label': 'Matching records' },
    });
    this.detailEl = this.bodyEl.createDiv({ cls: 'archivo-detail' });

    // Calm right-aligned footer
    const foot = contentEl.createDiv({ cls: 'archivo-foot' });
    this.skipBtn = foot.createEl('button', {
      cls: 'archivo-text-action',
      text: 'Skip',
      attr: { type: 'button' },
    });
    this.copyBtn = foot.createEl('button', {
      cls: 'archivo-text-action',
      text: 'Copy citation',
      attr: { type: 'button' },
    });
    this.applyBtn = foot.createEl('button', {
      cls: 'archivo-primary-btn mod-cta',
      text: 'Add to note',
      attr: { type: 'button' },
    });

    this.skipBtn.addEventListener('click', () => void this.advanceQueue());
    this.copyBtn.addEventListener('click', () => void this.copyCitation());
    this.applyBtn.addEventListener('click', () => void this.applySelected());

    this.queryInput.addEventListener('input', () => {
      window.clearTimeout(this.searchTimer);
      this.searchTimer = window.setTimeout(() => void this.runSearch(this.queryInput.value, true), 320);
    });

    this.queryInput.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        window.clearTimeout(this.searchTimer);
        void this.runSearch(this.queryInput.value, this.queryInput.value.trim() !== this.subject.title);
      }
    });

    this.modalEl.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown') {
        if (this.candidates.length <= 1) return;
        event.preventDefault();
        this.selectIndex(Math.min(this.candidates.length - 1, this.selectedIndex + 1));
      } else if (event.key === 'ArrowUp') {
        if (this.candidates.length <= 1) return;
        event.preventDefault();
        this.selectIndex(Math.max(0, this.selectedIndex - 1));
      } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        void this.applySelected();
      }
    });

    void this.loadFile(this.currentFile);
  }

  onClose(): void {
    this.closed = true;
    this.cancelAuto = true;
    window.clearTimeout(this.searchTimer);
    this.contentEl.empty();
  }

  private inBatchMode(): boolean {
    return this.queue.length > 0;
  }

  private selected(): FactCandidate | undefined {
    return this.candidates[this.selectedIndex];
  }

  private activeBio(c: FactCandidate | undefined): BioSnippet | undefined {
    if (!c || c.bios.length === 0) return undefined;
    return c.bios[this.bioIndex] ?? c.bios[0];
  }

  private async loadFile(file: TFile): Promise<void> {
    this.currentFile = file;
    this.subject = this.plugin.subject(file);
    const content = await this.app.vault.cachedRead(file);
    this.noteHasBio = hasAuthoredBio(content, this.plugin.settings.bioHeading);
    this.queryInput.value = this.subject.title;
    this.includeCitation = this.plugin.settings.appendCitation;
    this.renderBatchStrip();
    await this.runSearch(this.subject.title, false);
  }

  private renderBatchStrip(): void {
    if (!this.inBatchMode()) {
      this.batchStripEl.hidden = true;
      this.skipBtn.hidden = true;
      return;
    }
    this.batchStripEl.hidden = false;
    this.skipBtn.hidden = false;
    this.batchProgressEl.textContent = `${this.queueIndex + 1} of ${this.queue.length}`;
    this.batchPathEl.textContent = this.currentFile.path.replace(/\.md$/i, '');

    const withIds = this.remainingFilesWithIdentifiers();
    if (this.busyAuto) {
      this.batchAutoBtn.hidden = false;
      this.batchAutoBtn.disabled = this.cancelAuto;
      this.batchAutoBtn.textContent = this.cancelAuto ? 'Stopping…' : 'Stop';
    } else if (withIds.length > 0) {
      this.batchAutoBtn.hidden = false;
      this.batchAutoBtn.disabled = false;
      this.batchAutoBtn.textContent = `Look up ${withIds.length} ${withIds.length === 1 ? 'note' : 'notes'} with identifiers`;
    } else {
      this.batchAutoBtn.hidden = true;
    }
  }

  private remainingFilesWithIdentifiers(): TFile[] {
    return this.queue.slice(this.queueIndex).filter(file => {
      const s = this.plugin.subject(file);
      return Boolean(s.wikidata || s.wikipediaTitle || s.isbn || s.doi);
    });
  }

  private async runBatchAutoFill(): Promise<void> {
    if (this.busyAuto) return;
    const targets = this.remainingFilesWithIdentifiers();
    if (targets.length === 0) return;

    this.busyAuto = true;
    this.cancelAuto = false;
    this.renderBatchStrip();

    const completed = new Set<TFile>();
    let updated = 0;
    let unchanged = 0;
    let unresolved = 0;
    let processed = 0;

    for (let i = 0; i < targets.length; i++) {
      if (this.cancelAuto || this.closed) break;
      const file = targets[i];
      this.batchProgressEl.textContent = `Looking up ${i + 1} of ${targets.length}`;
      this.batchPathEl.textContent = file.path.replace(/\.md$/i, '');

      const outcome = await this.plugin.quickFillSilent(file);
      processed++;
      if (outcome === 'updated') {
        updated++;
        completed.add(file);
      } else if (outcome === 'unchanged') {
        unchanged++;
        completed.add(file);
      } else {
        unresolved++;
      }

      // Gentle pacing between notes to avoid hammering public reference APIs.
      if (i < targets.length - 1 && !this.cancelAuto && !this.closed) {
        await new Promise<void>(resolve => window.setTimeout(resolve, 300));
      }
    }

    const wasStopped = this.cancelAuto && processed < targets.length;
    this.busyAuto = false;
    this.cancelAuto = false;

    const parts: string[] = [];
    if (updated > 0) parts.push(`updated ${updated}`);
    if (unchanged > 0) parts.push(`${unchanged} unchanged`);
    if (unresolved > 0) parts.push(`${unresolved} need review`);
    const prefix = wasStopped ? `Stopped (${processed}/${targets.length})` : 'Batch lookup';
    new Notice(`${prefix}: ${parts.length > 0 ? parts.join(' · ') : 'nothing changed'}.`);

    if (this.closed) return;

    // Remove only completed files from the remaining queue; keep unresolved or unvisited files for review.
    const nextIdx = this.queue.findIndex((f, i) => i >= this.queueIndex && !completed.has(f));
    if (nextIdx >= 0) {
      this.queueIndex = nextIdx;
      await this.loadFile(this.queue[this.queueIndex]);
    } else {
      this.close();
    }
  }

  private selectIndex(index: number): void {
    if (index === this.selectedIndex && this.candidates.length > 0) return;
    this.selectedIndex = index;
    this.bioIndex = 0;
    this.replaceRoles.clear();
    this.skipRoles.clear();
    const cand = this.selected();
    this.includeBio = this.plugin.settings.insertBio && Boolean(cand?.bios.length) && !this.noteHasBio;
    this.renderAll();
  }

  private renderSkeleton(): void {
    this.detailEl.empty();
    const hero = this.detailEl.createDiv({ cls: 'archivo-grid-row archivo-skel-hero', attr: { 'aria-busy': 'true', 'aria-label': 'Loading reference record' } });
    hero.createDiv({ cls: 'archivo-skel archivo-skel-thumb' });
    const bioCol = hero.createDiv({ cls: 'archivo-skel-col' });
    bioCol.createDiv({ cls: 'archivo-skel archivo-skel-line is-short' });
    bioCol.createDiv({ cls: 'archivo-skel archivo-skel-line is-full' });
    bioCol.createDiv({ cls: 'archivo-skel archivo-skel-line is-wide' });
    bioCol.createDiv({ cls: 'archivo-skel archivo-skel-line is-mid' });

    const ledger = this.detailEl.createDiv({ cls: 'archivo-ledger' });
    const widths = ['is-sm', 'is-sm', 'is-mid', 'is-wide'];
    for (const w of widths) {
      const row = ledger.createDiv({ cls: 'archivo-grid-row archivo-skel-row' });
      row.createDiv({ cls: 'archivo-skel archivo-skel-key' });
      row.createDiv({ cls: `archivo-skel archivo-skel-val ${w}` });
    }
  }

  private async runSearch(query: string, isCustomQuery: boolean): Promise<void> {
    const gen = ++this.searchGen;
    this.loading = true;
    this.failedSources = [];
    this.bodyEl.addClass('is-single');
    this.listEl.empty();
    this.renderSkeleton();
    this.renderFooter();

    try {
      const result = await findAll(fetchJson, query, this.subject, {
        lang: this.plugin.settings.language,
        sources: this.plugin.settings.sources,
        isCustomQuery,
      });
      if (gen !== this.searchGen) return;
      this.loading = false;
      this.candidates = result.candidates.slice(0, 6);
      this.failedSources = result.failed;
      this.selectedIndex = 0;
      this.bioIndex = 0;
      this.replaceRoles.clear();
      this.skipRoles.clear();
      const first = this.selected();
      this.includeBio = this.plugin.settings.insertBio && Boolean(first?.bios.length) && !this.noteHasBio;
      this.renderAll();
    } catch (err) {
      if (gen !== this.searchGen) return;
      this.loading = false;
      console.error('Archivo', err);
      this.candidates = [];
      this.bodyEl.addClass('is-single');
      this.listEl.empty();
      this.detailEl.empty();
      this.detailEl.createDiv({ cls: 'archivo-empty', text: 'Could not reach reference sources. Check your connection and try again.' });
      this.renderFooter();
    }
  }

  private renderAll(): void {
    this.bodyEl.toggleClass('is-single', this.candidates.length <= 1);
    this.renderList();
    this.renderDetail();
    this.renderFooter();
  }

  private renderList(): void {
    this.listEl.empty();
    if (this.candidates.length <= 1) return;

    this.candidates.forEach((c, idx) => {
      const selected = idx === this.selectedIndex;
      const row = this.listEl.createEl('button', {
        cls: `archivo-row${selected ? ' is-selected' : ''}`,
        attr: { type: 'button', role: 'option', 'aria-selected': String(selected) },
      });

      const top = row.createDiv({ cls: 'archivo-row-top' });
      top.createSpan({ cls: 'archivo-row-title', text: c.title });
      const yr = yearText(c);
      if (yr) top.createSpan({ cls: 'archivo-row-year', text: yr });

      row.createDiv({ cls: 'archivo-row-sub', text: candidateSubtitle(c) });
      row.addEventListener('click', () => this.selectIndex(idx));
    });

    if (this.failedSources.length > 0) {
      const names = this.failedSources.map(id => SOURCE_INFO[id].name).join(', ');
      this.listEl.createDiv({ cls: 'archivo-source-warn', text: `Unavailable: ${names}` });
    }
  }

  private currentPlan(): Change[] {
    const c = this.selected();
    if (!c) return [];
    return this.plugin.plan(this.currentFile, c, this.replaceRoles, this.skipRoles);
  }

  private renderDetail(): void {
    this.detailEl.empty();
    const c = this.selected();
    if (!c) {
      this.detailEl.createDiv({ cls: 'archivo-empty', text: 'No matching records found. Try another name, Wikidata ID, ISBN or DOI.' });
      return;
    }

    // 1. Unified Swiss Grid Row: Left 112px (portrait or label) | Right 1fr (flush-aligned bio)
    const bio = this.activeBio(c);
    if (bio || c.thumbnail || c.description) {
      const hero = this.detailEl.createDiv({ cls: 'archivo-grid-row archivo-hero' });
      const leftSlot = hero.createDiv({ cls: 'archivo-left-slot' });
      const kindLabel = KIND_LABELS[c.kind];

      if (c.thumbnail) {
        const thumb = leftSlot.createEl('img', {
          cls: 'archivo-thumb',
          attr: { src: c.thumbnail, alt: c.title, loading: 'lazy', decoding: 'async' },
        });
        const caption = leftSlot.createDiv({ cls: 'archivo-kind-label', text: kindLabel });
        thumb.addEventListener('error', () => {
          thumb.remove();
          caption.addClass('is-solo');
        });
      } else {
        leftSlot.createDiv({ cls: 'archivo-kind-label is-solo', text: kindLabel });
      }

      const bioCol = hero.createDiv({ cls: 'archivo-bio' });

      if (bio) {
        const bar = bioCol.createDiv({ cls: 'archivo-bio-bar' });

        if (c.bios.length > 1) {
          const tabs = bar.createDiv({ cls: 'archivo-tabs', attr: { role: 'tablist' } });
          c.bios.forEach((b, i) => {
            const tab = tabs.createEl('button', {
              cls: `archivo-tab${i === this.bioIndex ? ' is-active' : ''}`,
              text: b.label,
              attr: { type: 'button', role: 'tab', 'aria-selected': String(i === this.bioIndex) },
            });
            tab.addEventListener('click', () => {
              this.bioIndex = i;
              this.renderDetail();
            });
          });
        } else {
          bar.createSpan({ cls: 'archivo-meta', text: bio.label });
        }

        // Only surface an explicit Replace control when the note already has authored prose.
        // For empty About sections, use the same quiet hover × as property rows.
        if (this.noteHasBio) {
          const repBtn = bar.createEl('button', {
            cls: `archivo-replace-btn${this.includeBio ? ' is-overwrite' : ''}`,
            text: this.includeBio ? `Replacing ${this.plugin.settings.bioHeading}` : `Replace existing ${this.plugin.settings.bioHeading}`,
            attr: { type: 'button', 'aria-pressed': String(this.includeBio) },
          });
          repBtn.addEventListener('click', () => {
            this.includeBio = !this.includeBio;
            this.renderDetail();
            this.renderFooter();
          });
        } else {
          const skipBioBtn = bar.createEl('button', {
            cls: `archivo-row-toggle${this.includeBio ? '' : ' is-visible'}`,
            text: this.includeBio ? '\u00d7' : 'Restore',
            attr: { type: 'button', 'aria-label': this.includeBio ? 'Skip bio' : 'Include bio' },
          });
          skipBioBtn.addEventListener('click', () => {
            this.includeBio = !this.includeBio;
            this.renderDetail();
            this.renderFooter();
          });
        }

        bioCol.createDiv({
          cls: `archivo-bio-text${this.includeBio ? '' : ' is-dim'}`,
          text: bio.text,
        });
        bioCol.createDiv({ cls: 'archivo-meta', text: bio.licence });
      } else if (c.description) {
        bioCol.createDiv({ cls: 'archivo-bio-text', text: c.description });
        bioCol.createDiv({ cls: 'archivo-meta', text: c.sourceLabel });
      }
    }

    // 2. Swiss 2-column Property Ledger (exact same 112px + 24px grid; monospace ONLY here)
    const actionable = this.currentPlan().filter(ch => ch.action !== 'same');
    if (actionable.length > 0) {
      const ledger = this.detailEl.createDiv({ cls: 'archivo-ledger' });
      for (const ch of actionable) {
        this.renderLedgerRow(ledger, ch);
      }
    }

    // 3. Unified Swiss Grid Source Row (exact same 112px + 24px grid; hover × to skip citing)
    const sourceRow = this.detailEl.createDiv({
      cls: `archivo-grid-row archivo-source-row${this.includeCitation ? '' : ' is-skip'}`,
    });
    sourceRow.createSpan({ cls: 'archivo-ledger-key', text: 'source' });

    const sourceMain = sourceRow.createDiv({ cls: 'archivo-source-main' });
    const links = sourceMain.createDiv({ cls: 'archivo-source-links' });

    links.createEl('a', {
      text: c.source === 'wikidata' && c.wikidata ? `Wikidata ${c.wikidata}` : c.sourceLabel,
      href: c.sourceUrl,
      attr: { target: '_blank', rel: 'noopener' },
    });
    if (c.secondaryUrl && c.secondaryLabel && c.secondaryUrl !== c.sourceUrl) {
      links.createSpan({ cls: 'archivo-meta', text: ' · ' });
      links.createEl('a', {
        text: c.secondaryLabel,
        href: c.secondaryUrl,
        attr: { target: '_blank', rel: 'noopener' },
      });
    }
    if (c.wikipediaUrl && c.wikipediaUrl !== c.sourceUrl && c.wikipediaUrl !== c.secondaryUrl) {
      links.createSpan({ cls: 'archivo-meta', text: ' · ' });
      links.createEl('a', {
        text: 'Wikipedia',
        href: c.wikipediaUrl,
        attr: { target: '_blank', rel: 'noopener' },
      });
    }

    const citeToggle = sourceMain.createEl('button', {
      cls: `archivo-row-toggle${this.includeCitation ? '' : ' is-visible'}`,
      text: this.includeCitation ? '\u00d7' : 'Restore',
      attr: { type: 'button', 'aria-label': this.includeCitation ? 'Skip citation' : 'Include citation' },
    });
    citeToggle.addEventListener('click', () => {
      this.includeCitation = !this.includeCitation;
      this.renderDetail();
      this.renderFooter();
    });
  }

  private renderLedgerRow(parent: HTMLElement, ch: Change): void {
    const row = parent.createDiv({ cls: `archivo-grid-row archivo-ledger-row is-${ch.action}` });
    row.createSpan({ cls: 'archivo-ledger-key', text: ch.property });

    const right = row.createDiv({ cls: 'archivo-ledger-right' });
    const val = right.createSpan({ cls: 'archivo-ledger-val' });
    if (ch.action === 'keep' || ch.action === 'replace') {
      val.createSpan({ cls: 'archivo-old', text: formatFactValue(ch.current) });
      val.createSpan({ cls: 'archivo-arrow', text: ' → ' });
      val.createSpan({ text: formatFactValue(ch.proposed) });
    } else {
      val.textContent = formatFactValue(ch.proposed);
    }

    if (ch.action === 'add' || ch.action === 'skip') {
      const btn = right.createEl('button', {
        cls: `archivo-row-toggle${ch.action === 'skip' ? ' is-visible' : ''}`,
        text: ch.action === 'skip' ? 'Restore' : '\u00d7',
        attr: {
          type: 'button',
          'aria-label': ch.action === 'skip' ? `Include ${ch.property}` : `Skip ${ch.property}`,
        },
      });
      btn.addEventListener('click', () => {
        if (ch.action === 'add') this.skipRoles.add(ch.role);
        else this.skipRoles.delete(ch.role);
        this.renderDetail();
        this.renderFooter();
      });
    } else {
      const btn = right.createEl('button', {
        cls: `archivo-replace-btn${ch.action === 'replace' ? ' is-overwrite' : ''}`,
        text: ch.action === 'replace' ? 'Replacing' : 'Replace',
        attr: { type: 'button', 'aria-pressed': String(ch.action === 'replace') },
      });
      btn.addEventListener('click', () => {
        if (ch.action === 'replace') this.replaceRoles.delete(ch.role);
        else this.replaceRoles.add(ch.role);
        this.renderDetail();
        this.renderFooter();
      });
    }
  }

  private renderFooter(): void {
    const c = this.selected();
    if (this.loading || !c) {
      this.copyBtn.disabled = true;
      this.applyBtn.disabled = true;
      return;
    }

    const plan = this.currentPlan();
    const writes = plan.filter(ch => ch.action === 'add' || ch.action === 'replace').length;
    const bio = this.includeBio ? this.activeBio(c) : undefined;
    const hasWork = writes > 0 || Boolean(bio) || this.includeCitation;

    this.copyBtn.disabled = false;
    this.applyBtn.textContent = this.inBatchMode() ? 'Add and continue' : 'Add to note';
    this.applyBtn.disabled = !hasWork;
  }

  private async copyCitation(): Promise<void> {
    const c = this.selected();
    if (!c) return;
    const bio = this.includeBio ? this.activeBio(c) : undefined;
    await navigator.clipboard.writeText(formatCitation(c, bio));
    new Notice('Citation copied.');
  }

  private async applySelected(): Promise<void> {
    const c = this.selected();
    if (!c || this.applyBtn.disabled) return;
    const bio = this.includeBio ? this.activeBio(c) : undefined;
    await this.plugin.commit(this.currentFile, c, {
      replace: this.replaceRoles,
      skip: this.skipRoles,
      chosenBio: bio,
      replaceBio: this.noteHasBio && this.includeBio,
      appendCitation: this.includeCitation,
    });

    if (this.inBatchMode()) {
      await this.advanceQueue();
    } else {
      this.close();
    }
  }

  private async advanceQueue(): Promise<void> {
    this.queueIndex++;
    if (this.queueIndex < this.queue.length) {
      await this.loadFile(this.queue[this.queueIndex]);
    } else {
      this.close();
      new Notice('Folder review complete.');
    }
  }
}
