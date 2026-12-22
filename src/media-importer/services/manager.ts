/*\
title: $:/plugins/mblackman/media-importer/services/manager.ts
type: application/javascript
module-type: startup

Unified Media Manager for Books, Comics, Games, Manga, Movies, Music, and TV Shows.
Fetches data from various APIs and formats them into fields.
\*/

import { AniListConfig } from './api/anilist';
import { ComicVineConfig } from './api/comicvine';
import { MusicBrainzConfig } from './api/musicbrainz';
import { OpenLibraryConfig } from './api/openlibrary';
import { RawgConfig } from './api/rawg';
import { TmdbMovieConfig, TmdbTvConfig } from './api/tmdb';
import {
  MediaDraftFields,
  MediaFinalFields,
  MediaImporterConfig,
  MediaSearchPageResult,
} from './api/types';
import {
  formatCustomDate,
  inferImageMimeType,
  makeList,
  normalizeMediaId,
} from './api/utils';

declare const $tw: any;

export const name = 'media-manager-startup';
export const platforms = ['browser'];
export const after = ['startup'];
export const synchronous = true;

const registeredConfigs = new Map<string, MediaImporterConfig>();
const searchSeqByType = new Map<string, number>();
const previewCache = new Map<string, MediaFinalFields>();

function getPreviewCacheKey(
  type: string,
  draftFields: Record<string, any>,
): string {
  const rawId = String(
    draftFields.draft_numeric_id || draftFields.draft_id || '',
  ).trim();
  const normalized = normalizeMediaId(type, rawId);
  return normalized ? `${type}:${normalized}` : '';
}

function setPreviewCache(key: string, fields: MediaFinalFields) {
  if (!key) return;
  if (previewCache.size > 60) {
    const firstKey = previewCache.keys().next().value;
    if (firstKey) previewCache.delete(firstKey);
  }
  previewCache.set(key, fields);
}

const RESERVED_DRAFT_FIELDS = new Set([
  'title',
  'tags',
  'text',
  'type',
  'created',
  'modified',
  'creator',
  'modifier',
  'extra_tags',
  'silent',
  'cleanup_draft',
  'result_index',
  'imported_title',
  'batch_selected',
]);

function mergeTagLists(
  ...tagInputs: Array<string | string[] | undefined>
): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const raw of tagInputs) {
    if (!raw) continue;
    const parsed: string[] = Array.isArray(raw)
      ? raw
      : $tw.utils.parseStringArray(raw) || [];
    for (const tag of parsed) {
      if (tag && !seen.has(tag)) {
        seen.add(tag);
        merged.push(tag);
      }
    }
  }
  return merged;
}

function formatLogError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function classifySearchError(error: unknown): { code: string; detail: string } {
  const detail = formatLogError(error);
  const lower = detail.toLowerCase();
  if (
    lower.includes('http 401') ||
    lower.includes('http 403') ||
    lower.includes('invalid api key')
  ) {
    return { code: 'unauthorized', detail };
  }
  if (
    lower.includes('http 429') ||
    lower.includes('http 503') ||
    lower.includes('rate limit')
  ) {
    return { code: 'rate-limited', detail };
  }
  if (lower.includes('timed out') || lower.includes('timeout')) {
    return { code: 'timeout', detail };
  }
  return { code: 'error', detail };
}

function getTodayDateString(): string {
  return $tw.utils.formatDateString(new Date(), 'YYYY-0MM-0DD');
}

function logMediaToday(mediaTitle: string) {
  const todayDate = getTodayDateString();
  const todayLogTitle = '$:/media-log/' + todayDate;
  const existingLog =
    $tw.wiki.getTiddler(todayLogTitle) ||
    new $tw.Tiddler({ title: todayLogTitle });
  const currentItems: string[] =
    $tw.wiki.getTiddlerList(todayLogTitle, 'media-log') || [];
  if (!currentItems.includes(mediaTitle)) {
    currentItems.push(mediaTitle);
  }
  const existingTags: string[] = (existingLog.fields.tags || []).slice();
  if (!existingTags.includes('$:/tags/media-importer/Log')) {
    existingTags.push('$:/tags/media-importer/Log');
  }
  const listString = currentItems
    .map((item: string) => '[[' + item + ']]')
    .join(' ');
  $tw.wiki.addTiddler(
    new $tw.Tiddler(existingLog, {
      'media-log': listString,
      tags: existingTags,
      'log-date': todayDate,
      modified: new Date(),
    }),
  );
}

function openTiddlerInStory(finalTitle: string) {
  const storyList = ($tw.wiki.getTiddlerList('$:/StoryList') || []).slice();
  const existingIndex = storyList.indexOf(finalTitle);
  if (existingIndex !== -1) {
    storyList.splice(existingIndex, 1);
  }
  storyList.unshift(finalTitle);
  $tw.wiki.addTiddler(
    new $tw.Tiddler($tw.wiki.getTiddler('$:/StoryList'), {
      title: '$:/StoryList',
      list: storyList,
    }),
  );
}

function clearStageTiddlersForPrefix(searchPrefix: string) {
  const openPrefix = '$:/temp/media-importer/stage-open/' + searchPrefix;
  const stagePrefix = '$:/temp/media-importer/stage/' + searchPrefix;
  const previewPrefix = '$:/temp/media-importer/preview/' + searchPrefix;
  for (const title of $tw.wiki.filterTiddlers(
    '[prefix[' +
      openPrefix +
      ']] [prefix[' +
      stagePrefix +
      ']] [prefix[' +
      previewPrefix +
      ']]',
  )) {
    $tw.wiki.deleteTiddler(title);
  }
  const selected = (
    $tw.wiki.getTiddlerText('$:/temp/media-importer/selected-result', '') || ''
  ).trim();
  if (selected.startsWith(searchPrefix)) {
    $tw.wiki.deleteTiddler('$:/temp/media-importer/selected-result');
  }
}

function findExistingMediaByTypeAndId(
  mediaType: string,
  rawId: string | undefined,
): any {
  const normalized = normalizeMediaId(mediaType, rawId);
  if (!normalized) return null;
  const mediaTitles = $tw.wiki.filterTiddlers(
    '[tag[$:/tags/media-importer/Media]]',
  );
  for (const title of mediaTitles) {
    const tid = $tw.wiki.getTiddler(title);
    if (!tid) continue;
    if (String(tid.fields['media-type'] || '') !== mediaType) continue;
    if (
      normalizeMediaId(mediaType, String(tid.fields.id || '')) === normalized
    ) {
      return tid;
    }
  }
  return null;
}

function getStagedOverride(
  temporaryTitle: string,
  fieldName: string,
  legacyFallback: any,
): string {
  const isolated = $tw.wiki.getTiddlerText(
    `$:/temp/media-importer/stage/${temporaryTitle}/${fieldName}`,
  );
  if (isolated !== undefined && isolated !== null) {
    return String(isolated).trim();
  }
  return String(legacyFallback || '').trim();
}

function fetchSingleResult(
  config: MediaImporterConfig,
  temporaryTitle: string,
  options: {
    silent?: boolean;
    cleanupDraft?: boolean;
    logToday?: boolean;
    autoOpen?: boolean;
    extraTags?: string;
    suppressToast?: boolean;
  } = {},
): Promise<{ ok: boolean; title?: string; wasCreated?: boolean }> {
  const type = config.type;
  const temporaryTiddler = $tw.wiki.getTiddler(temporaryTitle);
  if (!temporaryTiddler) return Promise.resolve({ ok: false });

  const draftFields: Record<string, any> = temporaryTiddler.fields || {};
  const isSilent = Boolean(options.silent || draftFields.silent === 'yes');
  const cleanupDraft = Boolean(
    options.cleanupDraft || draftFields.cleanup_draft === 'yes',
  );
  const suppressToast = Boolean(options.suppressToast || isSilent);

  const fetchingStateTitle = '$:/temp/fetching/' + temporaryTitle;
  if (!isSilent) {
    $tw.wiki.setText(fetchingStateTitle, 'text', null, 'loading');
  }

  const apiKey = config.apiKeyTiddler
    ? ($tw.wiki.getTiddlerText(config.apiKeyTiddler) || '').trim()
    : '';

  const defaultStatus = (
    $tw.wiki.getTiddlerText(
      '$:/state/mblackman/media-importer/staging/status',
      'Backlog',
    ) || 'Backlog'
  ).trim();
  const namingPattern = (
    $tw.wiki.getTiddlerText(
      '$:/state/mblackman/media-importer/staging/naming',
      'title-year',
    ) || 'title-year'
  ).trim();
  const globalCustomTags = (
    $tw.wiki.getTiddlerText(
      '$:/state/mblackman/media-importer/staging/tags',
      '',
    ) || ''
  ).trim();
  const autoLogToday =
    !isSilent &&
    ((
      $tw.wiki.getTiddlerText(
        '$:/state/mblackman/media-importer/staging/log-today',
        'no',
      ) || 'no'
    ).trim() === 'yes' ||
      Boolean(options.logToday));
  const autoOpen =
    !isSilent &&
    !options.suppressToast &&
    ((
      $tw.wiki.getTiddlerText(
        '$:/state/mblackman/media-importer/staging/auto-open',
        'no',
      ) || 'no'
    ).trim() === 'yes' ||
      Boolean(options.autoOpen));

  const cacheKey = getPreviewCacheKey(type, draftFields);
  const cachedPreview = cacheKey ? previewCache.get(cacheKey) : undefined;
  const fetchPromise: Promise<MediaFinalFields> = cachedPreview
    ? Promise.resolve({ ...cachedPreview })
    : config.fetchFn(draftFields, apiKey).then(result => {
        setPreviewCache(cacheKey, { ...result });
        return result;
      });

  return fetchPromise
    .then(fields => {
      if (!isSilent) {
        $tw.wiki.deleteTiddler(fetchingStateTitle);
      }

      const stagedTitle = getStagedOverride(
        temporaryTitle,
        'title',
        draftFields.staged_title,
      );
      const stagedStatus = getStagedOverride(
        temporaryTitle,
        'status',
        draftFields.staged_status,
      );
      const stagedNotes = getStagedOverride(
        temporaryTitle,
        'notes',
        draftFields.staged_notes,
      );
      const stagedSource = getStagedOverride(
        temporaryTitle,
        'source',
        draftFields.staged_source,
      );
      const stagedTags = getStagedOverride(
        temporaryTitle,
        'tags',
        draftFields.staged_tags,
      );
      const stagedCoverUri = getStagedOverride(
        temporaryTitle,
        'cover-uri',
        draftFields.staged_cover_uri,
      );
      const stagedCoverMode = getStagedOverride(
        temporaryTitle,
        'cover-mode',
        draftFields.staged_cover_mode,
      );

      let finalTitle = fields.title;
      if (stagedTitle) {
        finalTitle = stagedTitle;
      } else if (namingPattern === 'title-only' && fields.englishTitle) {
        finalTitle = String(fields.englishTitle).trim();
      }
      fields.title = finalTitle;

      const existingByTitle = $tw.wiki.getTiddler(finalTitle);
      const existingById = !existingByTitle
        ? findExistingMediaByTypeAndId(
            type,
            String(
              fields.id ||
                draftFields.draft_numeric_id ||
                draftFields.draft_id ||
                '',
            ),
          )
        : null;
      const existingTiddler = existingByTitle || existingById;
      if (existingById && !stagedTitle) {
        finalTitle = existingById.fields.title;
        fields.title = finalTitle;
      }

      const wasCreated = !existingTiddler;

      if (existingTiddler) {
        fields.created =
          existingTiddler.fields.created || fields.created || new Date();
        if (stagedStatus) {
          fields.status = stagedStatus;
        } else if (existingTiddler.fields.status) {
          fields.status = existingTiddler.fields.status;
        } else {
          fields.status = defaultStatus;
        }
        if (existingTiddler.fields.favorite) {
          fields.favorite = existingTiddler.fields.favorite;
        }
        if (existingTiddler.fields.rating) {
          fields.rating = existingTiddler.fields.rating;
        }
        for (const bKey of [
          'backlog-rank',
          'backlog-notes',
          'backlog-source',
          'backlog-commitment',
        ]) {
          if (existingTiddler.fields[bKey] !== undefined) {
            fields[bKey] = existingTiddler.fields[bKey];
          }
        }
      } else {
        if (!fields.created) {
          fields.created = draftFields.created || new Date();
        }
        fields.status = stagedStatus || defaultStatus || 'Backlog';
      }

      if (stagedNotes) {
        fields['backlog-notes'] = stagedNotes;
      }
      if (stagedSource) {
        fields['backlog-source'] = stagedSource;
      }

      if (fields.plot && !fields.description) {
        fields.description = fields.plot;
      }

      fields.tags = mergeTagLists(
        existingTiddler ? existingTiddler.fields.tags : undefined,
        '$:/tags/media-importer/Media',
        fields.tags,
        !isSilent ? globalCustomTags : undefined,
        stagedTags,
        draftFields.extra_tags as string | undefined,
        options.extraTags,
      );

      for (const key of Object.keys(draftFields)) {
        if (
          !key.startsWith('draft_') &&
          !key.startsWith('staged_') &&
          !RESERVED_DRAFT_FIELDS.has(key)
        ) {
          fields[key] = draftFields[key];
        }
      }

      if (stagedCoverUri) {
        fields.image = stagedCoverUri;
        fields['cover-storage'] =
          stagedCoverMode ||
          (stagedCoverUri.startsWith('data:') ? 'embedded' : 'external-uri');
      } else if (fields.image) {
        fields['cover-storage'] = String(fields.image).startsWith('data:')
          ? 'embedded'
          : 'external-uri';
      }

      if (autoLogToday) {
        logMediaToday(finalTitle);
        if (!fields.status || fields.status === 'Backlog') {
          fields.status = 'Active';
        }
      }

      $tw.wiki.addTiddler(new $tw.Tiddler(existingTiddler, fields));

      if (cleanupDraft) {
        $tw.wiki.deleteTiddler(temporaryTitle);
      } else {
        const latestTemporary = $tw.wiki.getTiddler(temporaryTitle);
        if (latestTemporary) {
          $tw.wiki.addTiddler(
            new $tw.Tiddler(latestTemporary, {
              imported_title: finalTitle,
              batch_selected: 'no',
            }),
          );
        }
      }

      // Close stage drawer after import
      $tw.wiki.deleteTiddler(
        '$:/temp/media-importer/stage-open/' + temporaryTitle,
      );

      if (!suppressToast) {
        $tw.wiki.addTiddler(
          new $tw.Tiddler({
            title: '$:/temp/media-importer/last-imported',
            text: finalTitle,
            'media-type': type,
            'was-created': wasCreated ? 'yes' : 'no',
            timestamp: $tw.utils.formatDateString(new Date(), '0hh:0mm:0ss'),
          }),
        );

        $tw.notifier.display(
          '$:/plugins/mblackman/media-importer/ui/notification',
          {
            variables: { title: finalTitle },
          },
        );

        if (autoOpen) {
          openTiddlerInStory(finalTitle);
        }
      }

      return { ok: true, title: finalTitle, wasCreated };
    })
    .catch(error => {
      if (!isSilent) {
        $tw.wiki.deleteTiddler(fetchingStateTitle);
      }
      console.error(type + ' Fetch Error: ' + formatLogError(error));
      if (!suppressToast) {
        $tw.notifier.display(
          '$:/plugins/mblackman/media-importer/ui/error-notification',
          {
            variables: { title: 'Error fetching ' + type + ' details.' },
          },
        );
      }
      return { ok: false };
    });
}

// --- CORE LOGIC: REGISTER IMPORTER ---
function registerMediaImporter(config: MediaImporterConfig) {
  registeredConfigs.set(config.type, config);
  const type = config.type; // e.g., "Book", "Game"
  const stateTiddler = '$:/state/' + type + '-search';
  const errorDetailTiddler = '$:/state/' + type + '-search-error';
  const hasMoreTiddler = '$:/state/' + type + '-search-has-more';
  const totalTiddler = '$:/state/' + type + '-search-total';
  const searchPrefix =
    '$:/temp/search/' + (config.prefix || type + '-result') + '/';

  // 1. SEARCH LISTENER
  $tw.rootWidget.addEventListener('tm-search-' + type, function (event: any) {
    const query = String(event.param || '').trim();
    if (!query) {
      $tw.wiki.deleteTiddler(errorDetailTiddler);
      return;
    }

    let page = 1;
    if (event.paramObject && event.paramObject.page) {
      page = parseInt(event.paramObject.page, 10);
    } else if (event.page) {
      page = parseInt(event.page, 10);
    }
    if (!Number.isFinite(page) || page < 1) page = 1;

    // Check API Key if required
    let apiKey = '';
    if (config.apiKeyTiddler) {
      apiKey = ($tw.wiki.getTiddlerText(config.apiKeyTiddler) || '').trim();
      if (!apiKey) {
        $tw.wiki.setText(stateTiddler, 'text', null, 'missing-key');
        $tw.wiki.deleteTiddler(errorDetailTiddler);
        return;
      }
    }

    const seq = (searchSeqByType.get(type) || 0) + 1;
    searchSeqByType.set(type, seq);

    $tw.wiki.setText(stateTiddler, 'text', null, 'loading');
    $tw.wiki.deleteTiddler(errorDetailTiddler);

    // Clear previous results and stale stage-open / isolated stage state
    const oldResults = $tw.wiki.filterTiddlers(
      '[prefix[' + searchPrefix + ']]',
    );
    for (let index = 0; index < oldResults.length; index++) {
      $tw.wiki.deleteTiddler(oldResults[index]);
    }
    clearStageTiddlersForPrefix(searchPrefix);

    // Execute Search Strategy
    config
      .searchFn(query, apiKey, page)
      .then((rawPayload: MediaDraftFields[] | MediaSearchPageResult) => {
        // Ignore stale out-of-order responses
        if (searchSeqByType.get(type) !== seq) return;

        const isStructured = rawPayload && !Array.isArray(rawPayload);
        const results: MediaDraftFields[] = isStructured
          ? rawPayload.results || []
          : rawPayload || [];
        const hasMore: boolean = isStructured
          ? Boolean(rawPayload.hasMore)
          : results.length >= 10;
        const totalResults: number | undefined = isStructured
          ? rawPayload.totalResults
          : undefined;

        $tw.wiki.setText(hasMoreTiddler, 'text', null, hasMore ? 'yes' : 'no');
        if (typeof totalResults === 'number' && Number.isFinite(totalResults)) {
          $tw.wiki.setText(totalTiddler, 'text', null, String(totalResults));
        } else {
          $tw.wiki.deleteTiddler(totalTiddler);
        }

        if (results.length === 0) {
          $tw.wiki.setText(stateTiddler, 'text', null, 'done');
          return;
        }

        results.forEach(function (item, index) {
          const fields = Object.assign(
            {
              title: searchPrefix + String(index).padStart(2, '0'),
              tags: config.searchTag || 'SearchResult',
              result_index: String(index),
            },
            item,
          );
          $tw.wiki.addTiddler(new $tw.Tiddler(fields));
        });
        $tw.wiki.setText(stateTiddler, 'text', null, 'done');
      })
      .catch(error => {
        if (searchSeqByType.get(type) !== seq) return;
        const classified = classifySearchError(error);
        console.error(type + ' Search Error: ' + classified.detail);
        $tw.wiki.setText(errorDetailTiddler, 'text', null, classified.detail);
        $tw.wiki.setText(stateTiddler, 'text', null, classified.code);
      });
  });

  // 2. FETCH DETAILS LISTENER
  $tw.rootWidget.addEventListener('tm-fetch-' + type, function (event: any) {
    const temporaryTitle = event.param;
    if (!temporaryTitle) return;
    void fetchSingleResult(config, temporaryTitle, {
      silent: Boolean(event.paramObject && event.paramObject.silent === 'yes'),
      cleanupDraft: Boolean(
        event.paramObject && event.paramObject.cleanupDraft === 'yes',
      ),
      logToday: Boolean(
        event.paramObject && event.paramObject.logToday === 'yes',
      ),
      autoOpen: Boolean(
        event.paramObject && event.paramObject.autoOpen === 'yes',
      ),
      extraTags: event.paramObject
        ? (event.paramObject.extraTags as string | undefined)
        : undefined,
    });
  });
}

export function startup() {
  registerMediaImporter(OpenLibraryConfig);
  registerMediaImporter(ComicVineConfig);
  registerMediaImporter(RawgConfig);
  registerMediaImporter(AniListConfig);
  registerMediaImporter(TmdbMovieConfig);
  registerMediaImporter(MusicBrainzConfig);
  registerMediaImporter(TmdbTvConfig);

  // 3. SEQUENTIAL BATCH IMPORT SELECTED SEARCH RESULTS (Rate-limit safe, skips already-imported)
  $tw.rootWidget.addEventListener(
    'tm-batch-fetch-media',
    function (event: any) {
      const type = (
        event.param ||
        ($tw.wiki &&
          $tw.wiki.getTiddlerText('$:/state/media-importer-selected')) ||
        'Book'
      ).trim();
      const config = registeredConfigs.get(type);
      if (!config) return;
      const resultTag = config.searchTag || 'SearchResult';
      const selectedResults = $tw.wiki.filterTiddlers(
        `[tag[${resultTag}]field:batch_selected[yes]sort[title]]`,
      );
      if (selectedResults.length === 0) return;

      const progressTiddler = '$:/temp/media-importer/batch-progress';

      void (async () => {
        let importedCount = 0;
        let failedCount = 0;
        let lastTitle = '';

        for (let index = 0; index < selectedResults.length; index++) {
          const temporaryTitle = selectedResults[index];
          const tempTid = $tw.wiki.getTiddler(temporaryTitle);
          const draftLabel = String(
            tempTid?.fields?.draft_title || temporaryTitle,
          );

          // Skip already-imported items defensively
          const existingById = findExistingMediaByTypeAndId(
            type,
            String(
              tempTid?.fields?.draft_numeric_id ||
                tempTid?.fields?.draft_id ||
                '',
            ),
          );
          if (existingById) {
            if (tempTid) {
              $tw.wiki.addTiddler(
                new $tw.Tiddler(tempTid, { batch_selected: 'no' }),
              );
            }
            continue;
          }

          $tw.wiki.setText(
            progressTiddler,
            'text',
            null,
            `Importing ${index + 1} of ${selectedResults.length}: ${draftLabel}...`,
          );
          const outcome = await fetchSingleResult(config, temporaryTitle, {
            suppressToast: true,
          });
          if (outcome.ok && outcome.title) {
            importedCount += 1;
            lastTitle = outcome.title;
          } else {
            failedCount += 1;
          }
        }

        $tw.wiki.deleteTiddler(progressTiddler);
        $tw.wiki.setText(
          '$:/temp/media-importer/batch-mode',
          'text',
          null,
          'no',
        );

        if (importedCount > 0) {
          $tw.wiki.addTiddler(
            new $tw.Tiddler({
              title: '$:/temp/media-importer/last-imported',
              text: lastTitle,
              'media-type': type,
              'was-created': importedCount === 1 ? 'yes' : 'no',
              'batch-count': String(importedCount),
              timestamp: $tw.utils.formatDateString(new Date(), '0hh:0mm:0ss'),
            }),
          );
          $tw.notifier.display(
            '$:/plugins/mblackman/media-importer/ui/notification',
            {
              variables: {
                title:
                  importedCount === 1
                    ? lastTitle
                    : `${importedCount} ${type} items${failedCount > 0 ? ` (${failedCount} failed)` : ''}`,
              },
            },
          );
        } else if (failedCount > 0) {
          $tw.notifier.display(
            '$:/plugins/mblackman/media-importer/ui/error-notification',
            {
              variables: {
                title: `Failed to import ${failedCount} selected ${type} item(s).`,
              },
            },
          );
        }
      })();
    },
  );

  // 4. UNDO LAST NEWLY CREATED IMPORT
  $tw.rootWidget.addEventListener('tm-undo-last-import', function () {
    const banner = $tw.wiki.getTiddler('$:/temp/media-importer/last-imported');
    if (!banner) return;
    const targetTitle = String(banner.fields.text || '').trim();
    const wasCreated = String(banner.fields['was-created'] || 'no') === 'yes';
    if (targetTitle && wasCreated) {
      $tw.wiki.deleteTiddler(targetTitle);
      const coverTid = $tw.wiki.getTiddler(targetTitle + '/Cover');
      if (coverTid && coverTid.fields['media-parent'] === targetTitle) {
        $tw.wiki.deleteTiddler(targetTitle + '/Cover');
      }
    }
    $tw.wiki.deleteTiddler('$:/temp/media-importer/last-imported');
  });

  // 5. MANUAL / CUSTOM MEDIA ENTRY & COVER DROPZONE IMPORT
  $tw.rootWidget.addEventListener(
    'tm-import-manual-media',
    function (event: any) {
      const statePrefix = '$:/temp/media-importer/manual';
      const rawTitle = (
        $tw.wiki.getTiddlerText(statePrefix + '/title', '') || ''
      ).trim();
      if (!rawTitle) {
        $tw.wiki.setText(
          statePrefix + '/error',
          'text',
          null,
          'Please enter a title before importing.',
        );
        return;
      }
      $tw.wiki.deleteTiddler(statePrefix + '/error');

      const mediaType = (
        $tw.wiki.getTiddlerText(statePrefix + '/type', 'Book') || 'Book'
      ).trim();
      const year = (
        $tw.wiki.getTiddlerText(statePrefix + '/year', '') || ''
      ).trim();
      const creator = (
        $tw.wiki.getTiddlerText(statePrefix + '/creator', '') || ''
      ).trim();

      // Inherit Global Staging Bar defaults for Status and Batch Tags when manual overrides are not set
      const globalStatus = (
        $tw.wiki.getTiddlerText(
          '$:/state/mblackman/media-importer/staging/status',
          'Backlog',
        ) || 'Backlog'
      ).trim();
      const globalTags = (
        $tw.wiki.getTiddlerText(
          '$:/state/mblackman/media-importer/staging/tags',
          '',
        ) || ''
      ).trim();
      const status =
        ($tw.wiki.getTiddlerText(statePrefix + '/status', '') || '').trim() ||
        globalStatus ||
        'Backlog';
      const manualTagsRaw = (
        $tw.wiki.getTiddlerText(statePrefix + '/tags', '') || ''
      ).trim();

      const genresRaw = (
        $tw.wiki.getTiddlerText(statePrefix + '/genres', '') || ''
      ).trim();
      const coverUri = (
        $tw.wiki.getTiddlerText(statePrefix + '/cover-uri', '') || ''
      ).trim();
      const coverMode = (
        $tw.wiki.getTiddlerText(statePrefix + '/cover-mode', 'external-uri') ||
        'external-uri'
      ).trim();
      const externalUrl = (
        $tw.wiki.getTiddlerText(statePrefix + '/url', '') || ''
      ).trim();
      const plot = (
        $tw.wiki.getTiddlerText(statePrefix + '/plot', '') || ''
      ).trim();
      const namingPattern = (
        $tw.wiki.getTiddlerText(
          '$:/state/mblackman/media-importer/staging/naming',
          'title-year',
        ) || 'title-year'
      ).trim();
      const autoLogToday =
        (
          $tw.wiki.getTiddlerText(
            '$:/state/mblackman/media-importer/staging/log-today',
            'no',
          ) || 'no'
        ).trim() === 'yes';
      const autoOpen =
        (
          $tw.wiki.getTiddlerText(
            '$:/state/mblackman/media-importer/staging/auto-open',
            'no',
          ) || 'no'
        ).trim() === 'yes' ||
        (event.paramObject && event.paramObject.autoOpen === 'yes');

      const hasYearSuffix = /\(\d{4}\)$/.test(rawTitle);
      const finalTitle =
        namingPattern === 'title-only' || hasYearSuffix || !year
          ? rawTitle
          : `${rawTitle} (${year})`;

      const existingTiddler = $tw.wiki.getTiddler(finalTitle);
      const wasCreated = !existingTiddler;

      const genresList = genresRaw
        ? makeList(
            genresRaw
              .split(',')
              .map((g: string) => g.trim())
              .filter(Boolean),
          )
        : '';
      const creatorList = creator
        ? makeList(
            creator
              .split(',')
              .map((c: string) => c.trim())
              .filter(Boolean),
          )
        : '';

      const tags = mergeTagLists(
        existingTiddler ? existingTiddler.fields.tags : undefined,
        '$:/tags/media-importer/Media',
        globalTags,
        manualTagsRaw,
      );

      // Wire companion _canonical_uri cover tiddler cleanly when external URI is provided
      let resolvedImage = coverUri;
      let resolvedCoverStorage = coverUri ? coverMode : '';
      const createCanonicalCoverTiddler =
        (
          $tw.wiki.getTiddlerText(
            statePrefix + '/create-canonical-tiddler',
            'no',
          ) || 'no'
        ).trim() === 'yes';
      if (
        createCanonicalCoverTiddler &&
        coverUri &&
        !coverUri.startsWith('data:')
      ) {
        const coverTiddlerTitle = finalTitle + '/Cover';
        $tw.wiki.addTiddler(
          new $tw.Tiddler({
            title: coverTiddlerTitle,
            type: inferImageMimeType(coverUri),
            _canonical_uri: coverUri,
            tags: '$:/tags/media-importer/Cover',
            'media-parent': finalTitle,
            modified: formatCustomDate(),
          }),
        );
        resolvedImage = coverTiddlerTitle;
        resolvedCoverStorage = 'external-uri';
      }

      const fields: Record<string, any> = {
        title: finalTitle,
        englishTitle: rawTitle,
        year: year,
        dataSource: 'Manual',
        url: externalUrl,
        id: existingTiddler?.fields?.id || '',
        status: status,
        tags: tags,
        'media-type': mediaType,
        image: resolvedImage,
        'cover-storage': resolvedCoverStorage,
        genres: genresList,
        plot: plot,
        description: plot,
        onlineRating: existingTiddler?.fields?.onlineRating || '0',
        created: existingTiddler?.fields?.created || new Date(),
        modified: formatCustomDate(),
      };

      if (existingTiddler) {
        if (existingTiddler.fields.favorite)
          fields.favorite = existingTiddler.fields.favorite;
        if (existingTiddler.fields.rating)
          fields.rating = existingTiddler.fields.rating;
        for (const bKey of [
          'backlog-rank',
          'backlog-notes',
          'backlog-source',
          'backlog-commitment',
        ]) {
          if (existingTiddler.fields[bKey] !== undefined) {
            fields[bKey] = existingTiddler.fields[bKey];
          }
        }
      }

      if (mediaType === 'Book' || mediaType === 'Manga') {
        if (creatorList) fields.author = creatorList;
        if (mediaType === 'Book') {
          fields.book_title = rawTitle;
        }
      } else if (mediaType === 'Movie') {
        if (creatorList) fields.director = creatorList;
      } else if (mediaType === 'TV Show') {
        if (creatorList) fields.creator = creatorList;
      } else if (mediaType === 'Game') {
        if (creatorList) fields.developers = creatorList;
      } else if (mediaType === 'Comic') {
        if (creatorList) fields.publisher = creatorList;
      } else if (mediaType === 'Music') {
        if (creatorList) fields.artist = creatorList;
      }

      if (autoLogToday) {
        logMediaToday(finalTitle);
        if (fields.status === 'Backlog') {
          fields.status = 'Active';
        }
      }

      $tw.wiki.addTiddler(new $tw.Tiddler(existingTiddler, fields));

      // Clear manual form inputs
      for (const suffix of [
        '/title',
        '/year',
        '/creator',
        '/genres',
        '/tags',
        '/cover-uri',
        '/url',
        '/plot',
        '/cover-filename',
        '/error',
      ]) {
        $tw.wiki.deleteTiddler(statePrefix + suffix);
      }

      $tw.wiki.addTiddler(
        new $tw.Tiddler({
          title: '$:/temp/media-importer/last-imported',
          text: finalTitle,
          'media-type': mediaType,
          'was-created': wasCreated ? 'yes' : 'no',
          timestamp: $tw.utils.formatDateString(new Date(), '0hh:0mm:0ss'),
        }),
      );

      $tw.notifier.display(
        '$:/plugins/mblackman/media-importer/ui/notification',
        {
          variables: { title: finalTitle },
        },
      );

      if (autoOpen) {
        openTiddlerInStory(finalTitle);
      }
    },
  );

  // 6. REFRESH EXISTING MEDIA METADATA FROM ORIGINAL SOURCE (Protects custom image & plot by default)
  $tw.rootWidget.addEventListener('tm-refresh-media', function (event: any) {
    const targetTitle = event.param;
    if (!targetTitle) return;

    const existingTiddler = $tw.wiki.getTiddler(targetTitle);
    if (!existingTiddler) return;

    const existingFields = existingTiddler.fields;
    const mediaType = existingFields['media-type'] as string;
    const config = registeredConfigs.get(mediaType);
    if (!config || !existingFields.id) return;

    const refreshStateTitle = '$:/temp/refreshing/' + targetTitle;

    let apiKey = '';
    if (config.apiKeyTiddler) {
      apiKey = ($tw.wiki.getTiddlerText(config.apiKeyTiddler) || '').trim();
      if (!apiKey) {
        $tw.wiki.setText(refreshStateTitle, 'text', null, 'missing-key');
        setTimeout(() => {
          $tw.wiki.deleteTiddler(refreshStateTitle);
        }, 3500);
        return;
      }
    }

    $tw.wiki.setText(refreshStateTitle, 'text', null, 'loading');

    const draftFields = {
      draft_id: String(existingFields.id),
      draft_title: String(
        existingFields.englishTitle ||
          existingFields.book_title ||
          existingFields.title ||
          '',
      ),
      draft_year: String(existingFields.year || '0000'),
      draft_image: String(existingFields.image || ''),
      draft_cover: String(existingFields.image || ''),
      draft_poster: String(existingFields.image || ''),
      draft_author: String(
        existingFields.author || existingFields.artist || '',
      ),
      draft_artist: String(existingFields.artist || ''),
      draft_publisher: String(existingFields.publisher || ''),
      draft_pages:
        existingFields.pages && existingFields.pages !== 'unknown'
          ? String(existingFields.pages)
          : '',
      draft_isbn:
        existingFields.isbn && existingFields.isbn !== 'unknown'
          ? String(existingFields.isbn)
          : '',
    };

    config
      .fetchFn(draftFields, apiKey)
      .then(updatedFields => {
        // Keep the existing tiddler title so all WatchLogs and Daily Logs remain linked
        updatedFields.title = targetTitle;
        updatedFields.created = existingFields.created || new Date();
        if (existingFields.status) updatedFields.status = existingFields.status;
        if (existingFields.favorite)
          updatedFields.favorite = existingFields.favorite;
        if (existingFields.rating) updatedFields.rating = existingFields.rating;

        for (const bKey of [
          'backlog-rank',
          'backlog-notes',
          'backlog-source',
          'backlog-commitment',
        ]) {
          if (existingFields[bKey] !== undefined) {
            updatedFields[bKey] = existingFields[bKey];
          }
        }

        // Protect user-customized image & non-empty plot by default unless explicitly opted-in via Diff Card
        const overwriteImage = Boolean(
          (event.paramObject && event.paramObject.overwriteImage === 'yes') ||
          (
            $tw.wiki.getTiddlerText(
              '$:/temp/media-importer/diff-overwrite-image',
              'no',
            ) || 'no'
          ).trim() === 'yes',
        );
        const overwritePlot = Boolean(
          (event.paramObject && event.paramObject.overwritePlot === 'yes') ||
          (
            $tw.wiki.getTiddlerText(
              '$:/temp/media-importer/diff-overwrite-plot',
              'no',
            ) || 'no'
          ).trim() === 'yes',
        );

        const existingImage = String(existingFields.image || '').trim();
        if (existingImage && !overwriteImage) {
          updatedFields.image = existingImage;
          updatedFields['cover-storage'] =
            existingFields['cover-storage'] ||
            (existingImage.startsWith('data:') ? 'embedded' : 'external-uri');
        } else if (updatedFields.image) {
          updatedFields['cover-storage'] = String(
            updatedFields.image,
          ).startsWith('data:')
            ? 'embedded'
            : 'external-uri';
        }

        const existingPlot = String(
          existingFields.plot || existingFields.description || '',
        ).trim();
        if (existingPlot && !overwritePlot) {
          updatedFields.plot = existingPlot;
          updatedFields.description = existingPlot;
        } else if (updatedFields.plot && !updatedFields.description) {
          updatedFields.description = updatedFields.plot;
        }

        const existingTags = (existingFields.tags || []).slice();
        if (!existingTags.includes('$:/tags/media-importer/Media')) {
          existingTags.push('$:/tags/media-importer/Media');
        }
        updatedFields.tags = existingTags;

        $tw.wiki.addTiddler(new $tw.Tiddler(existingTiddler, updatedFields));
        $tw.wiki.setText(refreshStateTitle, 'text', null, 'done');
        setTimeout(() => {
          $tw.wiki.deleteTiddler(refreshStateTitle);
        }, 2500);
      })
      .catch(error => {
        console.error(mediaType + ' Refresh Error: ' + formatLogError(error));
        $tw.wiki.setText(refreshStateTitle, 'text', null, 'error');
        setTimeout(() => {
          $tw.wiki.deleteTiddler(refreshStateTitle);
        }, 3500);
      });
  });

  // 7. LIVE PREVIEW FETCH (Cached per session for P2 Split-Pane Inspector)
  $tw.rootWidget.addEventListener('tm-preview-media', function (event: any) {
    const temporaryTitle = String(event.param || '').trim();
    if (!temporaryTitle) return;
    const tempTid = $tw.wiki.getTiddler(temporaryTitle);
    if (!tempTid) return;

    const type = String(
      (event.paramObject && event.paramObject.type) ||
        $tw.wiki.getTiddlerText('$:/state/media-importer-selected', 'Book') ||
        'Book',
    ).trim();
    const config = registeredConfigs.get(type);
    if (!config) return;

    const previewTitle = '$:/temp/media-importer/preview/' + temporaryTitle;
    const draftFields: Record<string, any> = tempTid.fields || {};
    const cacheKey = getPreviewCacheKey(type, draftFields);
    const cached = cacheKey ? previewCache.get(cacheKey) : undefined;
    if (cached) {
      $tw.wiki.addTiddler(
        new $tw.Tiddler({
          title: previewTitle,
          type: 'application/json',
          status: 'ready',
          text: JSON.stringify(cached),
        }),
      );
      return;
    }

    const apiKey = config.apiKeyTiddler
      ? ($tw.wiki.getTiddlerText(config.apiKeyTiddler) || '').trim()
      : '';
    if (config.apiKeyTiddler && !apiKey) {
      $tw.wiki.addTiddler(
        new $tw.Tiddler({
          title: previewTitle,
          status: 'missing-key',
          text: '',
        }),
      );
      return;
    }

    $tw.wiki.addTiddler(
      new $tw.Tiddler({ title: previewTitle, status: 'loading', text: '' }),
    );

    config
      .fetchFn(draftFields, apiKey)
      .then(fields => {
        setPreviewCache(cacheKey, { ...fields });
        $tw.wiki.addTiddler(
          new $tw.Tiddler({
            title: previewTitle,
            type: 'application/json',
            status: 'ready',
            text: JSON.stringify(fields),
          }),
        );
      })
      .catch(error => {
        $tw.wiki.addTiddler(
          new $tw.Tiddler({
            title: previewTitle,
            status: 'error',
            error: formatLogError(error),
            text: '',
          }),
        );
      });
  });

  // 8. GLOBAL Alt+M SHORTCUT FOR P1 QUICK-CAPTURE MODAL
  if (typeof document !== 'undefined' && !(window as any).__miModalKeyBound) {
    (window as any).__miModalKeyBound = true;
    document.addEventListener('keydown', (event: KeyboardEvent) => {
      if (
        event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        event.key.toLowerCase() === 'm'
      ) {
        event.preventDefault();
        const isOpen =
          (
            $tw.wiki.getTiddlerText(
              '$:/state/media-importer/modal-open',
              'no',
            ) || 'no'
          ).trim() === 'yes';
        $tw.wiki.setText(
          '$:/state/media-importer/modal-open',
          'text',
          null,
          isOpen ? 'no' : 'yes',
        );
      } else if (event.key === 'Escape') {
        const isOpen =
          (
            $tw.wiki.getTiddlerText(
              '$:/state/media-importer/modal-open',
              'no',
            ) || 'no'
          ).trim() === 'yes';
        if (isOpen) {
          $tw.wiki.setText(
            '$:/state/media-importer/modal-open',
            'text',
            null,
            'no',
          );
        }
      }
    });
  }
}
