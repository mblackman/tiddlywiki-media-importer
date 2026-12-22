export interface MediaDraftFields {
  draft_title?: string;
  draft_year?: string;
  draft_id?: string;
  draft_numeric_id?: string;
  draft_image?: string;
  draft_cover?: string;
  draft_poster?: string;
  draft_author?: string;
  draft_artist?: string;
  draft_publisher?: string;
  draft_overview?: string;
  draft_rating?: string;
  draft_platforms?: string;
  draft_format?: string;
  draft_volumes?: string;
  draft_issues?: string;
  draft_original_title?: string;
  [key: string]: any;
}

export interface MediaSearchPageResult {
  results: MediaDraftFields[];
  hasMore: boolean;
  totalResults?: number;
}

export interface MediaFinalFields {
  title: string;
  englishTitle?: string;
  year: string;
  dataSource: string;
  url: string;
  id: string;
  status: string;
  tags: string | string[];
  'media-type': string;
  modified: Date | string;
  image?: string;
  plot?: string;
  onlineRating?: string;
  released?: string;
  [key: string]: any;
}

export interface MediaImporterConfig {
  type: string;
  providerName?: string;
  apiKeyTiddler?: string;
  searchTag: string;
  prefix: string;
  searchFn: (
    query: string,
    apiKey: string,
    page: number,
  ) => Promise<MediaDraftFields[] | MediaSearchPageResult>;
  fetchFn: (
    draftFields: MediaDraftFields,
    apiKey: string,
  ) => Promise<MediaFinalFields>;
}
