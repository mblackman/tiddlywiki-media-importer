import {
  MediaDraftFields,
  MediaFinalFields,
  MediaImporterConfig,
  MediaSearchPageResult,
} from './types';
import { formatCustomDate, getPagedSlice, makeList } from './utils';

interface TmdbPageCacheEntry {
  results: any[];
  totalResults: number;
  totalPages: number;
}

const tmdbSearchCache = new Map<string, TmdbPageCacheEntry>();

function fetchTmdbSearchPage(
  endpoint: 'movie' | 'tv',
  query: string,
  apiKey: string,
  apiPage: number,
): Promise<TmdbPageCacheEntry> {
  const cacheKey = `${endpoint}:${query.trim().toLowerCase()}:${apiPage}`;
  const cached = tmdbSearchCache.get(cacheKey);
  if (cached) {
    return Promise.resolve(cached);
  }
  const url =
    'https://api.themoviedb.org/3/search/' +
    endpoint +
    '?api_key=' +
    apiKey +
    '&page=' +
    apiPage +
    '&query=' +
    encodeURIComponent(query);
  return fetch(url)
    .then(res => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then(data => {
      const entry: TmdbPageCacheEntry = {
        results: Array.isArray(data.results) ? data.results : [],
        totalResults: Number(data.total_results) || 0,
        totalPages: Number(data.total_pages) || 0,
      };
      if (tmdbSearchCache.size > 40) {
        const firstKey = tmdbSearchCache.keys().next().value;
        if (firstKey) tmdbSearchCache.delete(firstKey);
      }
      tmdbSearchCache.set(cacheKey, entry);
      return entry;
    });
}

export const TmdbMovieConfig: MediaImporterConfig = {
  type: 'Movie',
  providerName: 'TMDB',
  apiKeyTiddler: '$:/plugins/mblackman/media-importer/configs/tmdb-api-key',
  searchTag: 'MovieSearchResult',
  prefix: 'movie-result',
  searchFn: function (
    query: string,
    apiKey: string,
    page: number,
  ): Promise<MediaSearchPageResult> {
    const uiPage = page || 1;
    const paging = getPagedSlice(uiPage, 10, 20);
    return fetchTmdbSearchPage('movie', query, apiKey, paging.apiPage).then(
      entry => {
        const sliced = entry.results.slice(paging.start, paging.end);
        const results: MediaDraftFields[] = sliced.map((movie: any) => ({
          draft_title: movie.title,
          draft_original_title:
            movie.original_title && movie.original_title !== movie.title
              ? movie.original_title
              : '',
          draft_year: movie.release_date
            ? movie.release_date.substring(0, 4)
            : '0000',
          draft_id: String(movie.id),
          draft_poster: movie.poster_path
            ? 'https://image.tmdb.org/t/p/w500' + movie.poster_path
            : '',
          draft_overview: movie.overview || '',
          draft_rating: movie.vote_average
            ? (movie.vote_average / 2).toFixed(1)
            : '',
        }));
        const hasMore = uiPage * 10 < entry.totalResults;
        return { results, hasMore, totalResults: entry.totalResults };
      },
    );
  },
  fetchFn: function (
    draftFields: MediaDraftFields,
    apiKey: string,
  ): Promise<MediaFinalFields> {
    const url =
      'https://api.themoviedb.org/3/movie/' +
      draftFields.draft_id +
      '?api_key=' +
      apiKey +
      '&append_to_response=credits';
    return fetch(url)
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then(data => {
        const year = data.release_date
          ? data.release_date.substring(0, 4)
          : '0000';
        const finalTitle = data.title + ' (' + year + ')';

        let directors: string[] = [];
        let cast: string[] = [];
        if (data.credits) {
          if (data.credits.crew) {
            directors = data.credits.crew
              .filter((p: any) => p.job === 'Director')
              .map((p: any) => p.name);
          }
          if (data.credits.cast) {
            cast = data.credits.cast.slice(0, 5).map((c: any) => c.name);
          }
        }

        return {
          title: finalTitle,
          englishTitle: data.title || data.original_title,
          year: year,
          dataSource: 'TMDB',
          url: 'https://www.themoviedb.org/movie/' + data.id,
          id: String(data.id),
          director: makeList(directors),
          cast: makeList(cast),
          genres: makeList(data.genres),
          runtime: data.runtime ? String(data.runtime) : '',
          onlineRating: data.vote_average
            ? (data.vote_average / 2).toFixed(1)
            : '0',
          image: data.poster_path
            ? 'https://image.tmdb.org/t/p/w500' + data.poster_path
            : '',
          status: 'Backlog',
          tags: '$:/tags/media-importer/Media',
          'media-type': 'Movie',
          modified: formatCustomDate(),
          plot: data.overview || '',
        };
      });
  },
};

export const TmdbTvConfig: MediaImporterConfig = {
  type: 'TV Show',
  providerName: 'TMDB',
  apiKeyTiddler: '$:/plugins/mblackman/media-importer/configs/tmdb-api-key',
  searchTag: 'TVShowSearchResult',
  prefix: 'tv-result',
  searchFn: function (
    query: string,
    apiKey: string,
    page: number,
  ): Promise<MediaSearchPageResult> {
    const uiPage = page || 1;
    const paging = getPagedSlice(uiPage, 10, 20);
    return fetchTmdbSearchPage('tv', query, apiKey, paging.apiPage).then(
      entry => {
        const sliced = entry.results.slice(paging.start, paging.end);
        const results: MediaDraftFields[] = sliced.map((show: any) => ({
          draft_title: show.name,
          draft_original_title:
            show.original_name && show.original_name !== show.name
              ? show.original_name
              : '',
          draft_year: show.first_air_date
            ? show.first_air_date.substring(0, 4)
            : '0000',
          draft_id: String(show.id),
          draft_poster: show.poster_path
            ? 'https://image.tmdb.org/t/p/w500' + show.poster_path
            : '',
          draft_overview: show.overview || '',
          draft_rating: show.vote_average
            ? (show.vote_average / 2).toFixed(1)
            : '',
        }));
        const hasMore = uiPage * 10 < entry.totalResults;
        return { results, hasMore, totalResults: entry.totalResults };
      },
    );
  },
  fetchFn: function (
    draftFields: MediaDraftFields,
    apiKey: string,
  ): Promise<MediaFinalFields> {
    const url =
      'https://api.themoviedb.org/3/tv/' +
      draftFields.draft_id +
      '?api_key=' +
      apiKey +
      '&append_to_response=credits';
    return fetch(url)
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then(data => {
        const year = data.first_air_date
          ? data.first_air_date.substring(0, 4)
          : '0000';
        const finalTitle = data.name + ' (' + year + ')';

        let creators: string[] = [];
        let cast: string[] = [];
        if (data.created_by) creators = data.created_by.map((p: any) => p.name);
        if (data.credits && data.credits.cast) {
          cast = data.credits.cast.slice(0, 5).map((c: any) => c.name);
        }

        return {
          title: finalTitle,
          englishTitle: data.name || data.original_name,
          year: year,
          dataSource: 'TMDB',
          url: 'https://www.themoviedb.org/tv/' + data.id,
          id: String(data.id),
          creator: makeList(creators),
          cast: makeList(cast),
          genres: makeList(data.genres),
          seasons: data.number_of_seasons ? String(data.number_of_seasons) : '',
          episodes: data.number_of_episodes
            ? String(data.number_of_episodes)
            : '',
          onlineRating: data.vote_average
            ? (data.vote_average / 2).toFixed(1)
            : '0',
          image: data.poster_path
            ? 'https://image.tmdb.org/t/p/w500' + data.poster_path
            : '',
          status: 'Backlog',
          tags: '$:/tags/media-importer/Media',
          'media-type': 'TV Show',
          modified: formatCustomDate(),
          plot: data.overview || '',
        };
      });
  },
};
