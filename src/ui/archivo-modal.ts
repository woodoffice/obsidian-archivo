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
import { SOURCE_INFO, type BioSnippet, type FactCandidate, type SourceId, type Subject } from '../types.ts';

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
  private summaryEl!: HTMLElement;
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

    // Seamless batch strip (hidden in single-note mode)
    this.batchStripEl = contentEl.createDiv({ cls: 'archivo-batch-strip' });
    const batchLeft = this.batchStripEl.createDiv({ cls: 'archivo-batch-left' });
    this.batchProgressEl = batchLeft.createSpan({ cls: 'archivo-batch-progress' });
    this.batchPathEl = batchLeft.createSpan({ cls: 'archivo-batch-path' });
    this.batchAutoBtn = this.batchStripEl.createEl('button', {
      cls: 'archivo-link-btn',
      attr: { type: 'button' },
    });
    this.batchAutoBtn.addEventListener('click', () => void this.runBatchAutoFill());

    // Borderless search field (the only larger text)
    this.queryInput = contentEl.createEl('input', {
      cls: 'archivo-query',
      attr: {
        type: 'search',
        placeholder: 'Name, title, Wikidata ID, ISBN or DOI',
        'aria-label': 'Search reference records',
      },
    });

    this.bodyEl = contentEl.createDiv({ cls: 'archivo-body' });
    this.listEl = this.bodyEl.createDiv({
      cls: 'archivo-list',
      attr: { role: 'listbox', 'aria-label': 'Matching records' },
    });
    this.detailEl = this.bodyEl.createDiv({ cls: 'archivo-detail' });

    const foot = contentEl.createDiv({ cls: 'archivo-foot' });
    this.summaryEl = foot.createSpan({ cls: 'archivo-summary' });
    const actions = foot.createDiv({ cls: 'archivo-actions' });

    this.skipBtn = actions.createEl('button', {
      cls: 'archivo-text-btn',
      text: 'Skip',
      attr: { type: 'button' },
    });
    this.copyBtn = actions.createEl('button', {
      cls: 'archivo-text-btn',
      text: 'Copy citation',
      attr: { type: 'button' },
    });
    this.applyBtn = actions.createEl('button', {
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
      } else if (event.key === 'Tab' && this.inBatchMode()) {
        event.preventDefault();
        void this.advanceQueue();
      } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        void this.applySelected();
      }
    });

    void this.loadFile(this.currentFile);
  }

  onClose(): void {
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

    const exactRemaining = this.remainingExactFiles();
    if (exactRemaining.length > 0) {
      this.batchAutoBtn.hidden = false;
      this.batchAutoBtn.disabled = this.busyAuto;
      this.batchAutoBtn.textContent = this.busyAuto
        ? 'Filling exact matches…'
        : `Auto-fill ${exactRemaining.length} exact ${exactRemaining.length === 1 ? 'match' : 'matches'}`;
    } else {
      this.batchAutoBtn.hidden = true;
    }
  }

  private remainingExactFiles(): TFile[] {
    return this.queue.slice(this.queueIndex).filter(file => {
      const s = this.plugin.subject(file);
      return Boolean(s.wikidata || s.wikipediaTitle || s.isbn || s.doi);
    });
  }

  private async runBatchAutoFill(): Promise<void> {
    if (this.busyAuto) return;
    const targets = this.remainingExactFiles();
    if (targets.length === 0) return;

    this.busyAuto = true;
    this.renderBatchStrip();
    let updated = 0;

    for (const file of targets) {
      const ok = await this.plugin.quickFillSilent(file);
      if (ok) updated++;
    }

    this.busyAuto = false;
    new Notice(updated > 0 ? `Archivo filled ${updated} exact-match ${updated === 1 ? 'note' : 'notes'}.` : 'No empty fields left on exact-match notes.');

    // Advance past already-handled exact files.
    const nextIdx = this.queue.findIndex((f, i) => i >= this.queueIndex && !targets.includes(f));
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

  private async runSearch(query: string, isCustomQuery: boolean): Promise<void> {
    const gen = ++this.searchGen;
    this.loading = true;
    this.failedSources = [];
    this.bodyEl.addClass('is-single');
    this.listEl.empty();
    this.detailEl.empty();
    this.detailEl.createDiv({ cls: 'archivo-empty', text: 'Looking up reference records…' });
    this.renderFooter();

    try {
      const result = await findAll(fetchJson, query, this.subject, {
        lang: this.plugin.settings.language,
        sources: this.plugin.settings.sources,
        isCustomQuery,
      });
      if (gen !== this.searchGen) return;
      this.loading = false;
      this.candidates = result.candidates;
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
    // Collapse left column when unambiguous (0 or 1 candidate).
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

      const sub = row.createDiv({ cls: 'archivo-row-sub' });
      const exactLabel = c.evidence === 'exact-id' ? ' · Exact ID' : c.evidence === 'wikipedia' ? ' · Wikipedia' : '';
      sub.textContent = `${c.sourceLabel}${exactLabel}`;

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

    // 1. Prose / Bio FIRST (content before metadata)
    const bio = this.activeBio(c);
    if (bio) {
      const bioSec = this.detailEl.createDiv({ cls: 'archivo-bio' });
      const head = bioSec.createDiv({ cls: 'archivo-bio-head' });

      const toggle = head.createEl('label', { cls: 'archivo-bio-toggle' });
      const cb = toggle.createEl('input', { attr: { type: 'checkbox' } });
      cb.checked = this.includeBio;
      cb.addEventListener('change', () => {
        this.includeBio = cb.checked;
        this.renderDetail();
        this.renderFooter();
      });
      const bioLabelText = this.noteHasBio
        ? `Replace existing ${this.plugin.settings.bioHeading} text`
        : `Add to ${this.plugin.settings.bioHeading}`;
      toggle.createSpan({
        cls: this.noteHasBio && this.includeBio ? 'archivo-overwrite' : 'archivo-muted',
        text: bioLabelText,
      });

      if (c.bios.length > 1) {
        const tabs = head.createDiv({ cls: 'archivo-bio-tabs' });
        c.bios.forEach((b, i) => {
          const tab = tabs.createEl('button', {
            cls: `archivo-tab${i === this.bioIndex ? ' is-active' : ''}`,
            text: b.label,
            attr: { type: 'button' },
          });
          tab.addEventListener('click', () => {
            this.bioIndex = i;
            this.renderDetail();
          });
        });
      }

      bioSec.createDiv({
        cls: `archivo-bio-text${this.includeBio ? '' : ' is-dim'}`,
        text: bio.text,
      });
      bioSec.createDiv({
        cls: 'archivo-bio-meta',
        text: `${bio.label} · ${bio.licence}`,
      });
    } else if (c.description) {
      const lead = this.detailEl.createDiv({ cls: 'archivo-bio' });
      lead.createDiv({ cls: 'archivo-bio-text', text: c.description });
      lead.createDiv({ cls: 'archivo-bio-meta', text: c.sourceLabel });
    }

    // 2. Hairline Fact Ledger
    const plan = this.currentPlan();
    if (plan.length > 0) {
      const ledger = this.detailEl.createDiv({ cls: 'archivo-ledger' });
      for (const ch of plan) {
        this.renderLedgerRow(ledger, ch);
      }
    }

    // 3. Quiet Source & Citation line
    const citeSec = this.detailEl.createDiv({ cls: 'archivo-cite' });
    const citeToggle = citeSec.createEl('label', { cls: 'archivo-cite-toggle' });
    const citeCb = citeToggle.createEl('input', { attr: { type: 'checkbox' } });
    citeCb.checked = this.includeCitation;
    citeCb.addEventListener('change', () => {
      this.includeCitation = citeCb.checked;
      this.renderFooter();
    });
    citeToggle.createSpan({ cls: 'archivo-cite-text', text: formatCitation(c) });

    const links = citeSec.createDiv({ cls: 'archivo-cite-links' });
    links.createEl('a', {
      text: c.source === 'wikidata' && c.wikidata ? `Wikidata ${c.wikidata}` : c.sourceLabel,
      href: c.sourceUrl,
      attr: { target: '_blank', rel: 'noopener' },
    });
    if (c.secondaryUrl && c.secondaryLabel && c.secondaryUrl !== c.sourceUrl) {
      links.createSpan({ text: ' · ' });
      links.createEl('a', {
        text: c.secondaryLabel,
        href: c.secondaryUrl,
        attr: { target: '_blank', rel: 'noopener' },
      });
    } else if (c.wikipediaUrl && c.wikipediaUrl !== c.sourceUrl) {
      links.createSpan({ text: ' · ' });
      links.createEl('a', {
        text: 'Wikipedia',
        href: c.wikipediaUrl,
        attr: { target: '_blank', rel: 'noopener' },
      });
    }
  }

  private renderLedgerRow(parent: HTMLElement, ch: Change): void {
    const row = parent.createEl('label', { cls: `archivo-ledger-row is-${ch.action}` });
    const cb = row.createEl('input', { attr: { type: 'checkbox' } });

    if (ch.action === 'same') {
      cb.checked = true;
      cb.disabled = true;
    } else {
      cb.checked = ch.action === 'add' || ch.action === 'replace';
    }

    cb.addEventListener('change', () => {
      if (ch.action === 'add' || ch.action === 'skip') {
        if (cb.checked) this.skipRoles.delete(ch.role);
        else this.skipRoles.add(ch.role);
      } else if (ch.action === 'keep' || ch.action === 'replace') {
        if (cb.checked) this.replaceRoles.add(ch.role);
        else this.replaceRoles.delete(ch.role);
      }
      this.renderDetail();
      this.renderFooter();
    });

    row.createSpan({ cls: 'archivo-ledger-key', text: ch.property });

    const val = row.createSpan({ cls: 'archivo-ledger-val' });
    if (ch.action === 'keep' || ch.action === 'replace') {
      val.createSpan({ cls: 'archivo-old', text: formatFactValue(ch.current) });
      val.createSpan({ cls: 'archivo-arrow', text: ' → ' });
      val.createSpan({ text: formatFactValue(ch.proposed) });
    } else {
      val.textContent = formatFactValue(ch.proposed);
    }

    const stateLabel = ch.action === 'add' ? '' : ch.action;
    row.createSpan({
      cls: `archivo-ledger-state${ch.action === 'replace' ? ' archivo-overwrite' : ''}`,
      text: stateLabel,
    });
  }

  private renderFooter(): void {
    const c = this.selected();
    if (this.loading) {
      this.summaryEl.textContent = 'Searching…';
      this.copyBtn.disabled = true;
      this.applyBtn.disabled = true;
      return;
    }

    if (!c) {
      this.summaryEl.textContent = '';
      this.copyBtn.disabled = true;
      this.applyBtn.disabled = true;
      return;
    }

    const plan = this.currentPlan();
    const adds = plan.filter(ch => ch.action === 'add').length;
    const replaces = plan.filter(ch => ch.action === 'replace').length;
    const bio = this.includeBio ? this.activeBio(c) : undefined;

    const parts: string[] = [];
    if (adds > 0) parts.push(`${adds} ${adds === 1 ? 'fact' : 'facts'}`);
    if (replaces > 0) parts.push(`${replaces} replaced`);
    if (bio) parts.push('bio');
    if (this.includeCitation) parts.push('citation');

    this.summaryEl.textContent = parts.length > 0 ? parts.join(' · ') : 'Nothing to change';
    this.copyBtn.disabled = false;
    this.applyBtn.textContent = this.inBatchMode() ? 'Add and next' : 'Add to note';
    this.applyBtn.disabled = parts.length === 0;
  }

  private async copyCitation(): Promise<void> {
    const c = this.selected();
    if (!c) return;
    await navigator.clipboard.writeText(formatCitation(c));
    new Notice('Citation copied.');
  }

  private async applySelected(): Promise<void> {
    const c = this.selected();
    if (!c || this.applyBtn.disabled) return;
    const bio = this.includeBio ? this.activeBio(c) : undefined;
    await this.plugin.commit(this.currentFile, c, {
      replace: this.replaceRoles,
      skip: this.skipRoles,
      bioText: bio?.text,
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
