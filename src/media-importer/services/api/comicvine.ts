import {
  MediaDraftFields,
  MediaFinalFields,
  MediaImporterConfig,
} from './types';
import { formatCustomDate, fetchJSONP, makeList, stripHtml } from './utils';

export const ComicVineConfig: MediaImporterConfig = {
  type: 'Comic',
  providerName: 'ComicVine',
  apiKeyTiddler:
    '$:/plugins/mblackman/media-importer/configs/comicvine-api-key',
  searchTag: 'ComicSearchResult',
  prefix: 'comic-result',
  searchFn: function (query: string, apiKey: string, page: number) {
    const p = page || 1;
    const limit = 10;
    const url =
      'https://comicvine.gamespot.com/api/search/?api_key=' +
      apiKey +
      '&format=jsonp&resources=volume&limit=' +
      limit +
      '&page=' +
      p +
      '&query=' +
      encodeURIComponent(query);
    return fetchJSONP(url).then(data => {
      if (data.error && data.error !== 'OK') throw new Error(data.error);
      const list = Array.isArray(data.results) ? data.results : [];
      const totalResults = Number(data.number_of_total_results) || list.length;
      const results = list.map((comic: any) => ({
        draft_title: comic.name,
        draft_year: comic.start_year || '0000',
        draft_id: comic.api_detail_url || String(comic.id || ''),
        draft_numeric_id: comic.id ? String(comic.id) : '',
        draft_publisher: comic.publisher ? comic.publisher.name : 'Unknown',
        draft_issues: comic.count_of_issues
          ? String(comic.count_of_issues)
          : '',
        draft_image: comic.image
          ? comic.image.small_url ||
            comic.image.thumb_url ||
            comic.image.icon_url ||
            ''
          : '',
      }));
      return {
        results,
        hasMore: p * limit < totalResults,
        totalResults,
      };
    });
  },
  fetchFn: function (
    draftFields: MediaDraftFields,
    apiKey: string,
  ): Promise<MediaFinalFields> {
    const rawId = draftFields.draft_id || '';
    const detailUrl = rawId.startsWith('http')
      ? rawId
      : 'https://comicvine.gamespot.com/api/volume/' +
        (rawId.startsWith('4050-') ? rawId : '4050-' + rawId) +
        '/';
    const url = detailUrl + '?api_key=' + apiKey + '&format=jsonp';
    return fetchJSONP(url).then(data => {
      if (data.error && data.error !== 'OK') throw new Error(data.error);
      const comic = data.results;
      const year = comic.start_year || draftFields.draft_year || '0000';
      const finalTitle = comic.name + ' (' + year + ')';
      const publisherName =
        comic.publisher && comic.publisher.name
          ? makeList([comic.publisher.name])
          : draftFields.draft_publisher
            ? makeList([draftFields.draft_publisher])
            : '';

      return {
        title: finalTitle,
        englishTitle: comic.name,
        year: year,
        dataSource: 'ComicVine',
        url: comic.site_detail_url,
        id: String(comic.id),
        publisher: publisherName,
        count_of_issues: comic.count_of_issues
          ? String(comic.count_of_issues)
          : 'unknown',
        image: comic.image ? comic.image.super_url : '',
        plot: stripHtml(comic.deck || comic.description || ''),
        status: 'Backlog',
        tags: '$:/tags/media-importer/Media',
        'media-type': 'Comic',
        modified: formatCustomDate(),
      };
    });
  },
};
