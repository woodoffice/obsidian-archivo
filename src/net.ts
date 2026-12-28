import { requestUrl } from 'obsidian';
import type { Fetcher } from './types.ts';

export const USER_AGENT = 'Archivo/0.1 (Obsidian plugin by WOOD OFFICE; https://woodoffice.co)';

export const fetchJson: Fetcher = async (url: string): Promise<unknown> => {
  const res = await requestUrl({
    url,
    headers: {
      Accept: 'application/json, application/ld+json;q=0.9',
      'Api-User-Agent': USER_AGENT,
      'User-Agent': USER_AGENT,
    },
  });
  return res.json as unknown;
};
