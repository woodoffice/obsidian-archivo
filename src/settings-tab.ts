import { PluginSettingTab, type App, type SettingDefinitionItem, type SettingGroupItem } from 'obsidian';
import type ArchivoPlugin from './main.ts';
import { ROLES, type Role } from './record.ts';
import { applyPreset, normalizeSettings, ROLE_LABELS, type PresetName } from './settings.ts';
import { SOURCE_IDS, SOURCE_INFO, type SourceId } from './types.ts';

/** Declarative settings tab matching Publico. Nested keys: on.<role>, prop.<role>, src.<id>. */
export class ArchivoSettingTab extends PluginSettingTab {
  constructor(app: App, private readonly plugin: ArchivoPlugin) {
    super(app, plugin);
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    const s = () => this.plugin.settings;
    return [
      {
        name: 'Preset',
        desc: 'Sets property names and formatting defaults. Choose Atlas for the Atlas vault schema.',
        control: { type: 'dropdown', key: 'preset', options: { generic: 'Generic', atlas: 'Atlas' } },
      },
      {
        type: 'group',
        heading: 'Sources',
        items: [
          ...SOURCE_IDS.map((id): SettingGroupItem => ({
            name: SOURCE_INFO[id].name,
            desc: SOURCE_INFO[id].desc,
            control: { type: 'toggle', key: `src.${id}` },
          })),
          {
            name: 'Language',
            desc: 'Preferred Wikidata and Wikipedia language code, such as en, sv, de or ja.',
            control: { type: 'text', key: 'language' },
          },
        ],
      },
      {
        type: 'group',
        heading: 'Bio and citations',
        items: [
          {
            name: 'Propose bio when empty',
            desc: 'Pre-select adding a short bio from Getty, Wikipedia or museum catalogues when the note has no body text.',
            control: { type: 'toggle', key: 'insertBio' },
          },
          {
            name: 'Bio heading',
            desc: 'Heading under which bios are inserted (created if missing).',
            control: { type: 'text', key: 'bioHeading' },
            visible: () => s().insertBio,
          },
          {
            name: 'Append citation by default',
            desc: 'Add a formatted citation bullet with its source link when applying facts.',
            control: { type: 'toggle', key: 'appendCitation' },
          },
          {
            name: 'Citation heading',
            desc: 'Heading under which citations are appended (created at the end of the note if missing).',
            control: { type: 'text', key: 'citationHeading' },
            visible: () => s().appendCitation,
          },
          {
            name: 'Link makers as wikilinks',
            desc: 'Format author and maker names as [[name]] links instead of plain text.',
            control: { type: 'toggle', key: 'linkMakers' },
          },
        ],
      },
      {
        type: 'group',
        heading: 'Properties',
        items: ROLES.map((role): SettingGroupItem => ({
          name: ROLE_LABELS[role],
          control: { type: 'toggle', key: `on.${role}` },
        })),
      },
      {
        type: 'group',
        heading: 'Property names',
        items: ROLES.map((role): SettingGroupItem => ({
          name: ROLE_LABELS[role],
          control: { type: 'text', key: `prop.${role}` },
          visible: () => s().mapping[role].enabled,
        })),
      },
    ];
  }

  getControlValue(key: string): unknown {
    const s = this.plugin.settings;
    const [kind, rest] = key.split('.') as [string, string | undefined];
    if (kind === 'on' && rest) return s.mapping[rest as Role].enabled;
    if (kind === 'prop' && rest) return s.mapping[rest as Role].property;
    if (kind === 'src' && rest) return s.sources[rest as SourceId];
    return (s as unknown as Record<string, unknown>)[key];
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    const s = this.plugin.settings;
    const [kind, rest] = key.split('.') as [string, string | undefined];
    if (key === 'preset') {
      this.plugin.settings = applyPreset(s, value as PresetName);
    } else if (kind === 'on' && rest) {
      s.mapping[rest as Role].enabled = value === true;
    } else if (kind === 'prop' && rest) {
      if (typeof value === 'string' && value.trim()) s.mapping[rest as Role].property = value.trim();
    } else if (kind === 'src' && rest) {
      s.sources[rest as SourceId] = value === true;
    } else {
      this.plugin.settings = normalizeSettings({ ...s, [key]: value });
    }
    await this.plugin.saveSettings();
    if (key === 'preset' || key === 'insertBio' || key === 'appendCitation' || kind === 'on') this.update();
  }
}
