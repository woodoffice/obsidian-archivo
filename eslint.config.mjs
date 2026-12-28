import js from '@eslint/js';
import obsidianmd from 'eslint-plugin-obsidianmd';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['main.js', 'node_modules/**', '.review/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...obsidianmd.configs.recommended,
  {
    files: ['src/**/*.ts', 'test/**/*.ts'],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      'obsidianmd/ui/sentence-case': [
        'warn',
        {
          brands: [
            'Archivo',
            'Art Institute of Chicago',
            'Atlas',
            'CC0',
            'CC BY-SA 4.0',
            'Crossref',
            'DOI',
            'Getty',
            'Getty TGN',
            'Getty ULAN',
            'ISBN',
            'Markdown',
            'Obsidian',
            'ODC-By',
            'Open Library',
            'Publico',
            'TGN',
            'The Met',
            'ULAN',
            'WGS84',
            'Wikidata',
            'Wikipedia',
          ],
        },
      ],
    },
  },
  { files: ['test/**/*.ts'], rules: { 'obsidianmd/no-nodejs-modules': 'off' } },
);
