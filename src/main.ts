import { MarkdownView, Notice, Plugin, TFile, type Editor } from 'obsidian';
import { fetchJson } from './net.ts';
import { findAll } from './providers/find.ts';
import {
  applyChanges,
  formatCitation,
  hasAuthoredBio,
  isEmpty,
  placeBio,
  placeCitation,
  planChanges,
  proposedValues,
  restore,
  type Change,
  type Role,
} from './record.ts';
import { ArchivoSettingTab } from './settings-tab.ts';
import { DEFAULT_SETTINGS, normalizeSettings, type ArchivoSettings } from './settings.ts';
import { subjectFrom } from './subject.ts';
import type { FactCandidate, Subject } from './types.ts';
import { ArchivoModal } from './ui/archivo-modal.ts';

export interface CommitOptions {
  replace: ReadonlySet<Role>;
  skip: ReadonlySet<Role>;
  bioText?: string;
  replaceBio?: boolean;
  appendCitation: boolean;
}

interface UndoRecord {
  file: TFile;
  previous: Record<string, unknown>;
  bodyBefore: string;
  bodyAfter: string;
}

export default class ArchivoPlugin extends Plugin {
  settings: ArchivoSettings = DEFAULT_SETTINGS;

  async onload(): Promise<void> {
    this.settings = normalizeSettings(await this.loadData());

    this.addCommand({
      id: 'find',
      name: 'Find facts and bio for this note',
      checkCallback: checking => this.withNote(checking, file => this.openFind(file)),
    });

    this.addCommand({
      id: 'quick-fill',
      name: 'Quick fill empty facts for this note',
      checkCallback: checking => this.withNote(checking, file => void this.quickFill(file)),
    });

    this.addCommand({
      id: 'add-bio',
      name: 'Add bio for this note',
      checkCallback: checking => this.withNote(checking, file => void this.addBioOnly(file)),
    });

    this.addCommand({
      id: 'batch-folder',
      name: 'Review incomplete notes in this folder',
      checkCallback: checking => this.withNote(checking, file => void this.openBatchFolder(file)),
    });

    this.addSettingTab(new ArchivoSettingTab(this.app, this));
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  private withNote(checking: boolean, run: (file: TFile) => void): boolean {
    const file = this.app.workspace.getActiveFile();
    if (!file || file.extension !== 'md') return false;
    if (!checking) run(file);
    return true;
  }

  private frontmatter(file: TFile): Record<string, unknown> | undefined {
    return this.app.metadataCache.getFileCache(file)?.frontmatter;
  }

  subject(file: TFile): Subject {
    const m = this.settings.mapping;
    return subjectFrom(file.basename, this.frontmatter(file), {
      wikidata: m.wikidata.property,
      isbn: m.isbn.property,
      doi: m.doi.property,
      makers: m.makers.property,
    });
  }

  editorFor(file: TFile): Editor | undefined {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    return view?.file?.path === file.path ? view.editor : undefined;
  }

  openFind(file: TFile): void {
    new ArchivoModal(this.app, this, file).open();
  }

  async openBatchFolder(activeFile: TFile): Promise<void> {
    const parent = activeFile.parent;
    if (!parent) {
      this.openFind(activeFile);
      return;
    }

    const mdFiles = parent.children
      .filter((child): child is TFile => child instanceof TFile && child.extension === 'md')
      .sort((a, b) => a.basename.localeCompare(b.basename));

    const incomplete: TFile[] = [];
    const wikidataProp = this.settings.mapping.wikidata.property;

    for (const file of mdFiles) {
      const fm = this.frontmatter(file);
      const hasId = !isEmpty(fm?.[wikidataProp]);
      const content = await this.app.vault.cachedRead(file);
      const hasBio = hasAuthoredBio(content, this.settings.bioHeading);
      if (!hasId || !hasBio) incomplete.push(file);
    }

    if (incomplete.length === 0) {
      new Notice('Every note in this folder already has a Wikidata ID and text.');
      return;
    }

    new ArchivoModal(this.app, this, incomplete[0], incomplete).open();
  }

  plan(
    file: TFile,
    candidate: FactCandidate,
    replace: ReadonlySet<Role> = new Set(),
    skip: ReadonlySet<Role> = new Set(),
  ): Change[] {
    const values = proposedValues(candidate, { linkMakers: this.settings.linkMakers });
    return planChanges(this.frontmatter(file), this.settings.mapping, values, replace, skip);
  }

  async addBioOnly(file: TFile): Promise<void> {
    const content = await this.app.vault.cachedRead(file);
    if (hasAuthoredBio(content, this.settings.bioHeading)) {
      new Notice(`This note already has text under ${this.settings.bioHeading}. Use find facts and bio to replace it.`);
      return;
    }
    const loading = new Notice('Looking up bio…', 0);
    try {
      const subject = this.subject(file);
      const { candidates } = await findAll(fetchJson, subject.title, subject, {
        lang: this.settings.language,
        sources: this.settings.sources,
        isCustomQuery: false,
      });
      loading.hide();
      const best = candidates.find(c => c.bios.length > 0);
      if (!best || !best.bios[0]) {
        new Notice('Archivo found no bio for this note.');
        return;
      }
      await this.commit(file, best, {
        replace: new Set(),
        skip: new Set(['wikidata', 'born', 'died', 'year', 'dateLabel', 'nationality', 'coordinates', 'makers', 'publisher', 'heldIn', 'isbn', 'doi', 'url']),
        bioText: best.bios[0].text,
        replaceBio: false,
        appendCitation: this.settings.appendCitation,
      });
    } catch (err) {
      loading.hide();
      console.error('Archivo', err);
      new Notice('Archivo could not reach its sources. Check your connection and try again.');
    }
  }

  async quickFill(file: TFile): Promise<void> {
    const subject = this.subject(file);
    if (!subject.wikidata && !subject.wikipediaTitle && !subject.isbn && !subject.doi) {
      new Notice('No Wikidata ID, Wikipedia link, ISBN or DOI on this note. Opening Archivo…');
      this.openFind(file);
      return;
    }

    const loading = new Notice('Looking up reference record…', 0);
    try {
      const { candidates } = await findAll(fetchJson, subject.title, subject, {
        lang: this.settings.language,
        sources: this.settings.sources,
        isCustomQuery: false,
      });
      loading.hide();

      const best = candidates.find(c => c.evidence === 'exact-id' || c.evidence === 'wikipedia');
      if (!best) {
        new Notice('No direct match found. Opening Archivo…');
        this.openFind(file);
        return;
      }

      const content = await this.app.vault.cachedRead(file);
      const bioText = this.settings.insertBio && !hasAuthoredBio(content, this.settings.bioHeading)
        ? best.bios[0]?.text
        : undefined;

      await this.commit(file, best, {
        replace: new Set(),
        skip: new Set(),
        bioText,
        replaceBio: false,
        appendCitation: this.settings.appendCitation,
      });
    } catch (err) {
      loading.hide();
      console.error('Archivo', err);
      new Notice('Archivo could not reach its sources. Check your connection and try again.');
    }
  }

  /** Silent exact-ID fill used by the batch queue's one-click exact-match action. */
  async quickFillSilent(file: TFile): Promise<boolean> {
    const subject = this.subject(file);
    if (!subject.wikidata && !subject.wikipediaTitle && !subject.isbn && !subject.doi) return false;
    try {
      const { candidates } = await findAll(fetchJson, subject.title, subject, {
        lang: this.settings.language,
        sources: this.settings.sources,
        isCustomQuery: false,
      });
      const best = candidates.find(c => c.evidence === 'exact-id' || c.evidence === 'wikipedia');
      if (!best) return false;

      const content = await this.app.vault.cachedRead(file);
      const bioText = this.settings.insertBio && !hasAuthoredBio(content, this.settings.bioHeading)
        ? best.bios[0]?.text
        : undefined;

      return await this.commit(file, best, {
        replace: new Set(),
        skip: new Set(),
        bioText,
        replaceBio: false,
        appendCitation: this.settings.appendCitation,
      }, true);
    } catch {
      return false;
    }
  }

  async commit(file: TFile, candidate: FactCandidate, opts: CommitOptions, silent = false): Promise<boolean> {
    const changes = this.plan(file, candidate, opts.replace, opts.skip);
    const activeChanges = changes.filter(ch => ch.action === 'add' || ch.action === 'replace');
    const undo: UndoRecord = { file, previous: {}, bodyBefore: '', bodyAfter: '' };

    if (activeChanges.length > 0) {
      await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
        undo.previous = applyChanges(fm, activeChanges);
      });
    }

    let bodyChanged = false;
    let bioAdded = false;
    let cited = false;

    if (opts.bioText || opts.appendCitation) {
      const citation = opts.appendCitation ? formatCitation(candidate) : '';
      await this.app.vault.process(file, text => {
        let next = text;
        if (opts.bioText) {
          const withBio = placeBio(next, opts.bioText, this.settings.bioHeading, opts.replaceBio === true);
          if (withBio !== next) {
            next = withBio;
            bioAdded = true;
          }
        }
        if (citation) {
          const withCite = placeCitation(next, citation, candidate.sourceUrl, this.settings.citationHeading);
          if (withCite !== next) {
            next = withCite;
            cited = true;
          }
        }
        if (next !== text) {
          undo.bodyBefore = text;
          undo.bodyAfter = next;
          bodyChanged = true;
        }
        return next;
      });
    }

    const changed = activeChanges.length > 0 || bodyChanged;
    if (silent) return changed;

    if (!changed) {
      new Notice('Nothing new to add.');
      return false;
    }

    const parts: string[] = [];
    if (activeChanges.length > 0) {
      parts.push(`${activeChanges.length} ${activeChanges.length === 1 ? 'fact' : 'facts'}`);
    }
    if (bioAdded) parts.push('bio');
    if (cited) parts.push('citation');

    const frag = createFragment(f => {
      f.createSpan({ text: `Updated ${file.basename} (${parts.join(', ')}). ` });
      const btn = f.createEl('button', { text: 'Undo', cls: 'archivo-undo' });
      btn.addEventListener('click', () => void this.undo(undo));
    });
    new Notice(frag, 8000);
    return true;
  }

  private async undo(u: UndoRecord): Promise<void> {
    const editor = this.editorFor(u.file);
    if (u.bodyAfter && editor && editor.getValue() === u.bodyAfter) {
      editor.setValue(u.bodyBefore);
    } else if (u.bodyAfter) {
      await this.app.vault.process(u.file, text => (text === u.bodyAfter ? u.bodyBefore : text));
    }
    if (Object.keys(u.previous).length > 0) {
      await this.app.fileManager.processFrontMatter(u.file, (fm: Record<string, unknown>) => {
        restore(fm, u.previous);
      });
    }
    new Notice('Undone.');
  }
}
