import {
  MediaDraftFields,
  MediaFinalFields,
  MediaImporterConfig,
} from './types';
import { formatCustomDate, makeList } from './utils';

export const RawgConfig: MediaImporterConfig = {
  type: 'Game',
  providerName: 'RAWG',
  apiKeyTiddler: '$:/plugins/mblackman/media-importer/configs/rawg-api-key',
  searchTag: 'GameSearchResult',
  prefix: 'game-result',
  searchFn: function (query: string, apiKey: string, page: number) {
    const p = page || 1;
    const limit = 10;
    const url =
      'https://api.rawg.io/api/games?key=' +
      apiKey +
      '&page_size=' +
      limit +
      '&page=' +
      p +
      '&search=' +
      encodeURIComponent(query);
    return fetch(url)
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then(data => {
        const list = Array.isArray(data.results) ? data.results : [];
        const results = list.slice(0, limit).map((game: any) => ({
          draft_title: game.name,
          draft_year: game.released ? game.released.substring(0, 4) : '0000',
          draft_id: String(game.id),
          draft_image: game.background_image || '',
          draft_genres: Array.isArray(game.genres)
            ? game.genres
                .map((g: any) => g.name)
                .filter(Boolean)
                .join(', ')
            : '',
          draft_platforms: Array.isArray(game.platforms)
            ? game.platforms
                .map((entry: any) => entry?.platform?.name)
                .filter(Boolean)
                .slice(0, 3)
                .join(', ')
            : '',
          draft_rating: game.rating ? Number(game.rating).toFixed(1) : '',
        }));
        return {
          results,
          hasMore: Boolean(data.next),
          totalResults: Number(data.count) || results.length,
        };
      });
  },
  fetchFn: function (
    draftFields: MediaDraftFields,
    apiKey: string,
  ): Promise<MediaFinalFields> {
    const url =
      'https://api.rawg.io/api/games/' +
      draftFields.draft_id +
      '?key=' +
      apiKey;
    return fetch(url)
      .then(res => {
        if (!res.ok) throw new Error('API Request failed');
        return res.json();
      })
      .then(data => {
        const year = data.released
          ? data.released.substring(0, 4)
          : draftFields.draft_year || '0000';
        const finalTitle = data.name + ' (' + year + ')';
        return {
          title: finalTitle,
          englishTitle: data.name,
          year: year,
          dataSource: 'RAWG',
          url: 'https://rawg.io/games/' + data.slug,
          id: String(data.id),
          developers: makeList(data.developers),
          publishers: makeList(data.publishers),
          genres: makeList(data.genres),
          onlineRating: String(data.rating),
          image: data.background_image,
          released: 'true',
          releaseDate: data.released,
          status: 'Backlog',
          tags: '$:/tags/media-importer/Media',
          'media-type': 'Game',
          modified: formatCustomDate(),
          plot: data.description_raw || '',
        };
      });
  },
};
