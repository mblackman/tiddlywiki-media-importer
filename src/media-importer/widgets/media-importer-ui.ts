/*\
title: $:/plugins/mblackman/media-importer/widget-media-importer-ui.ts
type: application/javascript
module-type: widget

Media Importer UI Widget, P2 Split-Pane Inspector, Focus-Safe Stage Editor & Cover Dropzone
\*/

import { widget as Widget } from '$:/core/modules/widgets/widget.js';
import { IChangedTiddlers, IParseTreeNode } from 'tiddlywiki';
import { normalizeMediaId } from '../services/api/utils';

declare const $tw: any;

// Helper to create element nodes
const h = (
  tag: string,
  attributes: Record<string, any> = {},
  children: IParseTreeNode[] = [],
): IParseTreeNode => {
  const attributes_: Record<string, any> = {};
  for (const key in attributes) {
    if (attributes[key] !== undefined) {
      attributes_[key] = { type: 'string', value: String(attributes[key]) };
    }
  }
  return { type: 'element', tag, attributes: attributes_, children };
};

// Helper for text nodes
const text = (string_: string): IParseTreeNode => ({
  type: 'text',
  text: string_,
});

const SEARCH_PREFIX_MAP: Record<string, string> = {
  book: 'Book',
  books: 'Book',
  comic: 'Comic',
  comics: 'Comic',
  game: 'Game',
  games: 'Game',
  manga: 'Manga',
  movie: 'Movie',
  movies: 'Movie',
  film: 'Movie',
  music: 'Music',
  album: 'Music',
  tv: 'TV Show',
  show: 'TV Show',
  series: 'TV Show',
};

function parseSearchPrefix(rawInput: string): {
  matchedType: string | null;
  query: string;
} {
  const trimmed = (rawInput || '').trim();
  const match = trimmed.match(/^([a-zA-Z]+):\s*(.*)$/);
  if (!match) return { matchedType: null, query: trimmed };
  const key = match[1].toLowerCase();
  const mapped = SEARCH_PREFIX_MAP[key];
  if (!mapped) return { matchedType: null, query: trimmed };
  return { matchedType: mapped, query: (match[2] || '').trim() };
}

function cleanWikiList(raw: string | undefined): string {
  if (!raw) return '';
  return ($tw.utils.parseStringArray(raw) || [])
    .map((s: string) => s.replace(/_/g, ' '))
    .filter(Boolean)
    .join(', ');
}

function findExistingMediaTiddler(
  wiki: any,
  mediaType: string,
  rawId: string,
  resolvedTitle: string,
  fallbackTitleYear: string,
): any {
  const normalizedId = normalizeMediaId(mediaType, rawId);
  if (normalizedId) {
    const mediaTitles: string[] = wiki.filterTiddlers(
      '[tag[$:/tags/media-importer/Media]]',
    );
    for (const mTitle of mediaTitles) {
      const mTid = wiki.getTiddler(mTitle);
      if (!mTid) continue;
      if (String(mTid.fields['media-type'] || '') !== mediaType) continue;
      if (
        normalizeMediaId(mediaType, String(mTid.fields.id || '')) ===
        normalizedId
      ) {
        return mTid;
      }
    }
  }

  const byResolved = wiki.getTiddler(resolvedTitle);
  if (byResolved && byResolved.hasTag('$:/tags/media-importer/Media'))
    return byResolved;
  const byFallback = wiki.getTiddler(fallbackTitleYear);
  if (byFallback && byFallback.hasTag('$:/tags/media-importer/Media'))
    return byFallback;
  return null;
}

class MediaImporterStageEditorWidget extends Widget {
  execute() {
    this.computeAttributes();
    const targetTitle = this.getAttribute('targetTitle', '');
    const defaultExpectedTitle = this.getAttribute('defaultTitle', '');
    const defaultStatus = this.getAttribute('defaultStatus', 'Backlog');
    const defaultCover = this.getAttribute('defaultCover', '');
    const type = this.getAttribute('type', 'Book');
    const submitLabel = this.getAttribute(
      'submitLabel',
      'Import with Overrides',
    );
    const showReset = this.getAttribute('showReset', 'no') === 'yes';
    const statusOptions = this.wiki.filterTiddlers(
      '[enlist{$:/plugins/mblackman/media-importer/data/statuses}]',
    );
    const stageBase = `$:/temp/media-importer/stage/${targetTitle}`;

    const previewTitleNode: IParseTreeNode = {
      type: 'text',
      attributes: {
        text: {
          type: 'filtered',
          filter: `[[${stageBase}/title]get[text]trim[]!is[blank]else[${defaultExpectedTitle}]]`,
        } as any,
      },
    };

    const footerButtons: IParseTreeNode[] = [];
    if (showReset) {
      footerButtons.push({
        type: 'button',
        attributes: {
          class: { type: 'string', value: 'mi-btn mi-btn-sm' },
          message: { type: 'string', value: 'ui-reset-stage-item' },
          param: { type: 'string', value: targetTitle },
        },
        children: [text('Reset Overrides')],
      });
    }
    footerButtons.push({
      type: 'button',
      attributes: {
        class: { type: 'string', value: 'mi-btn mi-btn-primary mi-btn-sm' },
        message: { type: 'string', value: `tm-fetch-${type}` },
        param: { type: 'string', value: targetTitle },
      },
      children: [text(submitLabel)],
    });

    const drawer = h('div', { class: 'mi-inline-stage-drawer' }, [
      h('div', { class: 'mi-stage-preview-line' }, [
        h('span', { class: 'mi-sublabel' }, [text('Will create: ')]),
        h('code', { class: 'mi-stage-preview-title' }, [
          text('[['),
          previewTitleNode,
          text(']]'),
        ]),
      ]),
      h('div', { class: 'mi-inline-stage-grid' }, [
        h('div', { class: 'mi-stage-field' }, [
          h('label', { class: 'mi-sublabel' }, [
            text('Tiddler Title Override'),
          ]),
          {
            type: 'edit-text',
            attributes: {
              tiddler: { type: 'string', value: `${stageBase}/title` },
              tag: { type: 'string', value: 'input' },
              default: { type: 'string', value: defaultExpectedTitle },
              placeholder: { type: 'string', value: defaultExpectedTitle },
              class: {
                type: 'string',
                value: 'mi-input mi-input-sm mi-stage-title-input',
              },
            },
            children: [],
          },
        ]),
        h('div', { class: 'mi-stage-field' }, [
          h('label', { class: 'mi-sublabel' }, [text('Initial Status')]),
          {
            type: 'select',
            attributes: {
              tiddler: { type: 'string', value: `${stageBase}/status` },
              default: { type: 'string', value: defaultStatus },
              class: { type: 'string', value: 'mi-input mi-input-sm' },
            },
            children: statusOptions.map((s: string) =>
              h('option', { value: s }, [text(s)]),
            ),
          },
        ]),
        h('div', { class: 'mi-stage-field' }, [
          h('label', { class: 'mi-sublabel' }, [
            text('Extra Tags (space-separated)'),
          ]),
          {
            type: 'edit-text',
            attributes: {
              tiddler: { type: 'string', value: `${stageBase}/tags` },
              tag: { type: 'string', value: 'input' },
              default: { type: 'string', value: '' },
              placeholder: {
                type: 'string',
                value: 'e.g. sci-fi [[Must Read]]',
              },
              class: { type: 'string', value: 'mi-input mi-input-sm' },
            },
            children: [],
          },
        ]),
        h('div', { class: 'mi-stage-field' }, [
          h('label', { class: 'mi-sublabel' }, [
            text('Cover Image URI Override'),
          ]),
          {
            type: 'edit-text',
            attributes: {
              tiddler: { type: 'string', value: `${stageBase}/cover-uri` },
              tag: { type: 'string', value: 'input' },
              default: { type: 'string', value: defaultCover },
              placeholder: {
                type: 'string',
                value: 'https://... or relative path',
              },
              class: { type: 'string', value: 'mi-input mi-input-sm' },
            },
            children: [],
          },
        ]),
        h('div', { class: 'mi-stage-field' }, [
          h('label', { class: 'mi-sublabel' }, [
            text('Backlog Source / Recommended By'),
          ]),
          {
            type: 'edit-text',
            attributes: {
              tiddler: { type: 'string', value: `${stageBase}/source` },
              tag: { type: 'string', value: 'input' },
              default: { type: 'string', value: '' },
              placeholder: {
                type: 'string',
                value: 'e.g. Recommended by Sam, Netflix...',
              },
              class: { type: 'string', value: 'mi-input mi-input-sm' },
            },
            children: [],
          },
        ]),
        h('div', { class: 'mi-stage-field' }, [
          h('label', { class: 'mi-sublabel' }, [text('Backlog Note')]),
          {
            type: 'edit-text',
            attributes: {
              tiddler: { type: 'string', value: `${stageBase}/notes` },
              tag: { type: 'string', value: 'input' },
              default: { type: 'string', value: '' },
              placeholder: {
                type: 'string',
                value: 'Why read/watch/play or mood...',
              },
              class: { type: 'string', value: 'mi-input mi-input-sm' },
            },
            children: [],
          },
        ]),
      ]),
      h('div', { class: 'mi-stage-footer-actions' }, footerButtons),
    ]);

    this.makeChildWidgets([drawer]);
  }

  refresh(changedTiddlers: IChangedTiddlers) {
    const changedAttributes = this.computeAttributes();
    if (Object.keys(changedAttributes).length > 0) {
      this.refreshSelf();
      return true;
    }
    return this.refreshChildren(changedTiddlers);
  }
}

class MediaImporterInspectorWidget extends Widget {
  execute() {
    this.computeAttributes();
    const type = this.getAttribute('type', '');
    const providerName = this.getAttribute('providerName', type);
    const aspect = this.getAttribute('aspect', 'poster');
    const resultTag = this.getAttribute('resultTag', '');
    const imageField = this.getAttribute('imageField', 'draft_image');

    const selectedTitle = (
      this.wiki.getTiddlerText('$:/temp/media-importer/selected-result', '') ||
      ''
    ).trim();
    const selectedTiddler = selectedTitle
      ? this.wiki.getTiddler(selectedTitle)
      : null;
    const isRelevantSelection = Boolean(
      selectedTiddler && (!resultTag || selectedTiddler.hasTag(resultTag)),
    );

    if (!isRelevantSelection || !selectedTiddler) {
      const results = this.wiki.filterTiddlers(`[tag[${resultTag}]]`);
      if (results.length === 0) {
        this.makeChildWidgets([]);
        return;
      }
      const emptyPane = h(
        'aside',
        {
          class: 'mi-card mi-inspector-pane mi-inspector-empty',
          'aria-label': 'Live Tiddler Inspector',
        },
        [
          h('div', { class: 'mi-inspector-empty-title' }, [
            text('Live Tiddler Inspector'),
          ]),
          h('p', { class: 'mi-inspector-empty-body' }, [
            text(
              'Click Inspect on any result to preview full metadata, customize title/tags/notes, or compare differences before importing.',
            ),
          ]),
        ],
      );
      this.makeChildWidgets([emptyPane]);
      return;
    }

    const namingPattern = (
      this.wiki.getTiddlerText(
        '$:/state/mblackman/media-importer/staging/naming',
        'title-year',
      ) || 'title-year'
    ).trim();
    const defaultStatus = (
      this.wiki.getTiddlerText(
        '$:/state/mblackman/media-importer/staging/status',
        'Backlog',
      ) || 'Backlog'
    ).trim();

    const draftTitle = String(selectedTiddler.fields['draft_title'] || '');
    const draftYear = String(selectedTiddler.fields['draft_year'] || '');
    const draftId = String(
      selectedTiddler.fields['draft_numeric_id'] ||
        selectedTiddler.fields['draft_id'] ||
        '',
    );
    const stagedTitle = (
      this.wiki.getTiddlerText(
        `$:/temp/media-importer/stage/${selectedTitle}/title`,
        '',
      ) || ''
    ).trim();
    const stagedCoverUri = (
      this.wiki.getTiddlerText(
        `$:/temp/media-importer/stage/${selectedTitle}/cover-uri`,
        '',
      ) || ''
    ).trim();
    const defaultExpectedTitle =
      namingPattern === 'title-only' || !draftYear || draftYear === '0000'
        ? draftTitle
        : `${draftTitle} (${draftYear})`;
    const resolvedTitle =
      String(selectedTiddler.fields['imported_title'] || '').trim() ||
      stagedTitle ||
      defaultExpectedTitle;

    const existingTiddler = findExistingMediaTiddler(
      this.wiki,
      type,
      draftId,
      resolvedTitle,
      `${draftTitle} (${draftYear})`,
    );
    const isAlreadyImported = Boolean(existingTiddler);
    const actualImportedTitle = isAlreadyImported
      ? existingTiddler.fields.title
      : resolvedTitle;

    // Read cached preview tiddler if loaded
    const previewTiddler = this.wiki.getTiddler(
      `$:/temp/media-importer/preview/${selectedTitle}`,
    );
    const previewStatus = String(previewTiddler?.fields?.status || '');
    let previewData: Record<string, any> | null = null;
    if (previewStatus === 'ready' && previewTiddler?.fields?.text) {
      try {
        previewData = JSON.parse(String(previewTiddler.fields.text));
      } catch {
        previewData = null;
      }
    }

    const coverUrl =
      stagedCoverUri ||
      String(previewData?.image || selectedTiddler.fields[imageField] || '');
    const creatorLine = cleanWikiList(
      String(
        previewData?.director ||
          previewData?.author ||
          previewData?.artist ||
          previewData?.creator ||
          previewData?.developers ||
          previewData?.publisher ||
          selectedTiddler.fields['draft_author'] ||
          selectedTiddler.fields['draft_artist'] ||
          selectedTiddler.fields['draft_publisher'] ||
          '',
      ),
    );
    const genresLine = cleanWikiList(
      String(
        previewData?.genres || selectedTiddler.fields['draft_genres'] || '',
      ),
    );
    const ratingVal = String(
      previewData?.onlineRating || selectedTiddler.fields['draft_rating'] || '',
    );
    const plotVal = String(
      previewData?.plot || selectedTiddler.fields['draft_overview'] || '',
    );

    const metaBits: string[] = [];
    if (draftYear && draftYear !== '0000') metaBits.push(draftYear);
    if (ratingVal && ratingVal !== '0' && ratingVal !== '0.0')
      metaBits.push(`★ ${ratingVal}/5`);
    if (previewData?.runtime && previewData.runtime !== 'unknown')
      metaBits.push(`${previewData.runtime} min`);
    if (previewData?.pages && previewData.pages !== 'unknown')
      metaBits.push(`${previewData.pages} pp`);
    if (previewData?.tracks && previewData.tracks !== 'unknown')
      metaBits.push(`${previewData.tracks} tracks`);
    if (previewData?.seasons && previewData.seasons !== 'unknown')
      metaBits.push(`${previewData.seasons} seasons`);
    if (previewData?.volumes && previewData.volumes !== 'unknown')
      metaBits.push(`${previewData.volumes} vols`);
    if (
      previewData?.count_of_issues &&
      previewData.count_of_issues !== 'unknown'
    )
      metaBits.push(`${previewData.count_of_issues} issues`);
    if (selectedTiddler.fields['draft_release_type'])
      metaBits.push(String(selectedTiddler.fields['draft_release_type']));

    const paneChildren: IParseTreeNode[] = [
      h('div', { class: 'mi-inspector-topbar' }, [
        {
          type: 'button',
          attributes: {
            class: {
              type: 'string',
              value: 'mi-btn mi-btn-sm mi-inspector-back-btn',
            },
            message: { type: 'string', value: 'ui-clear-selection' },
          },
          children: [text('← Back to Results')],
        },
        h('span', { class: 'mi-sublabel' }, [
          text(
            isAlreadyImported
              ? 'Library Match & Diff'
              : `Live Preview · ${providerName}`,
          ),
        ]),
        {
          type: 'button',
          attributes: {
            class: {
              type: 'string',
              value: 'tc-btn-invisible mi-banner-dismiss-btn',
            },
            tooltip: { type: 'string', value: 'Close inspector' },
            'aria-label': { type: 'string', value: 'Close inspector' },
            message: { type: 'string', value: 'ui-clear-selection' },
          },
          children: [text('×')],
        },
      ]),
      h('div', { class: 'mi-inspector-hero' }, [
        h(
          'div',
          { class: 'mi-inspector-cover', 'data-aspect': aspect },
          coverUrl
            ? [
                h('img', {
                  src: coverUrl,
                  class: 'mi-search-result-img',
                  alt: draftTitle,
                  onerror:
                    "this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='flex';",
                }),
                h(
                  'div',
                  {
                    class:
                      'mi-search-result-placeholder mi-search-result-placeholder-fallback',
                  },
                  [text(type)],
                ),
              ]
            : [
                h('div', { class: 'mi-search-result-placeholder' }, [
                  text(type),
                ]),
              ],
        ),
        h('div', { class: 'mi-inspector-hero-meta' }, [
          h('h3', { class: 'mi-inspector-title' }, [
            text(isAlreadyImported ? actualImportedTitle : draftTitle),
          ]),
          creatorLine
            ? h('div', { class: 'mi-inspector-creator' }, [text(creatorLine)])
            : text(''),
          metaBits.length > 0
            ? h('div', { class: 'mi-inspector-stats mi-num' }, [
                text(metaBits.join(' · ')),
              ])
            : text(''),
          genresLine
            ? h('div', { class: 'mi-inspector-genres' }, [text(genresLine)])
            : text(''),
        ]),
      ]),
    ];

    // MusicBrainz explicit preview fetch button (avoids 1 req/sec rate stalls while browsing)
    if (type === 'Music' && previewStatus !== 'ready') {
      paneChildren.push(
        h('div', { class: 'mi-inspector-fetch-bar' }, [
          previewStatus === 'loading'
            ? h('span', { class: 'mi-sublabel', role: 'status' }, [
                text('Loading tracklist & release details from MusicBrainz...'),
              ])
            : {
                type: 'button',
                attributes: {
                  class: { type: 'string', value: 'mi-btn mi-btn-sm' },
                  message: { type: 'string', value: 'tm-preview-media' },
                  param: { type: 'string', value: selectedTitle },
                },
                children: [text('Load Tracklist & Full Details')],
              },
        ]),
      );
    } else if (previewStatus === 'loading') {
      paneChildren.push(
        h('div', { class: 'mi-inspector-loading', role: 'status' }, [
          h('span', { class: 'mi-spinner', 'aria-hidden': 'true' }, []),
          h('span', {}, [
            text(`Fetching full metadata from ${providerName}...`),
          ]),
        ]),
      );
    }

    if (plotVal) {
      paneChildren.push(
        h('div', { class: 'mi-inspector-plot' }, [
          text(plotVal.length > 360 ? plotVal.slice(0, 357) + '...' : plotVal),
        ]),
      );
    }

    if (isAlreadyImported && existingTiddler) {
      const existingStatus = String(existingTiddler.fields.status || 'Backlog');
      const existingHasImage = Boolean(
        String(existingTiddler.fields.image || '').trim(),
      );
      const existingHasPlot = Boolean(
        String(
          existingTiddler.fields.plot ||
            existingTiddler.fields.description ||
            '',
        ).trim(),
      );

      paneChildren.push(
        h('div', { class: 'mi-inspector-diff' }, [
          h('div', { class: 'mi-inspector-diff-header' }, [
            h('span', { class: 'mi-imported-pill' }, [
              text(`✓ In Library · ${existingStatus}`),
            ]),
            {
              type: 'link',
              attributes: {
                to: { type: 'string', value: actualImportedTitle },
                class: {
                  type: 'string',
                  value: 'mi-btn mi-btn-primary mi-btn-sm',
                },
              },
              children: [text('↗ Open Tiddler')],
            },
          ]),
          h('div', { class: 'mi-inspector-diff-summary' }, [
            h('div', { class: 'mi-inspector-diff-row' }, [
              h('span', { class: 'mi-sublabel' }, [text('Existing Cover')]),
              h('span', {}, [
                text(
                  existingHasImage
                    ? 'Present (protected by default)'
                    : 'None (will fill from source)',
                ),
              ]),
            ]),
            h('div', { class: 'mi-inspector-diff-row' }, [
              h('span', { class: 'mi-sublabel' }, [text('Existing Plot')]),
              h('span', {}, [
                text(
                  existingHasPlot
                    ? 'Present (protected by default)'
                    : 'Empty (will fill from source)',
                ),
              ]),
            ]),
          ]),
          h('div', { class: 'mi-inspector-diff-checks' }, [
            h('label', { class: 'mi-checkbox-label' }, [
              {
                type: 'checkbox',
                attributes: {
                  tiddler: {
                    type: 'string',
                    value: '$:/temp/media-importer/diff-overwrite-image',
                  },
                  field: { type: 'string', value: 'text' },
                  checked: { type: 'string', value: 'yes' },
                  unchecked: { type: 'string', value: 'no' },
                  default: { type: 'string', value: 'no' },
                },
                children: [],
              },
              h('span', {}, [text('Replace custom cover image')]),
            ]),
            h('label', { class: 'mi-checkbox-label' }, [
              {
                type: 'checkbox',
                attributes: {
                  tiddler: {
                    type: 'string',
                    value: '$:/temp/media-importer/diff-overwrite-plot',
                  },
                  field: { type: 'string', value: 'text' },
                  checked: { type: 'string', value: 'yes' },
                  unchecked: { type: 'string', value: 'no' },
                  default: { type: 'string', value: 'no' },
                },
                children: [],
              },
              h('span', {}, [text('Replace existing plot / synopsis')]),
            ]),
          ]),
          h('div', { class: 'mi-stage-footer-actions' }, [
            {
              type: 'button',
              attributes: {
                class: {
                  type: 'string',
                  value: 'mi-btn mi-btn-primary mi-btn-sm',
                },
                message: { type: 'string', value: 'tm-refresh-media' },
                param: { type: 'string', value: actualImportedTitle },
              },
              children: [text('↻ Apply Metadata Refresh')],
            },
          ]),
        ]),
      );
    } else {
      paneChildren.push({
        type: 'MediaImporterStageEditor',
        attributes: {
          targetTitle: { type: 'string', value: selectedTitle },
          defaultTitle: { type: 'string', value: defaultExpectedTitle },
          defaultStatus: { type: 'string', value: defaultStatus },
          defaultCover: { type: 'string', value: coverUrl },
          type: { type: 'string', value: type },
          submitLabel: { type: 'string', value: '+ Import to Library' },
          showReset: { type: 'string', value: 'yes' },
        },
        children: [],
      });
    }

    const pane = h(
      'aside',
      {
        class: 'mi-card mi-inspector-pane',
        'aria-label': 'Live Tiddler Inspector',
      },
      paneChildren,
    );
    this.makeChildWidgets([pane]);
  }

  refresh(changedTiddlers: IChangedTiddlers) {
    const changedAttributes = this.computeAttributes();
    if (Object.keys(changedAttributes).length > 0) {
      this.refreshSelf();
      return true;
    }

    const type = this.getAttribute('type', '');
    const resultTag = this.getAttribute('resultTag', '');
    const selectedTitle = (
      this.wiki.getTiddlerText('$:/temp/media-importer/selected-result', '') ||
      ''
    ).trim();

    if (
      changedTiddlers['$:/temp/media-importer/selected-result'] ||
      changedTiddlers[`$:/state/${type}-search`] ||
      (selectedTitle &&
        changedTiddlers[`$:/temp/media-importer/preview/${selectedTitle}`]) ||
      changedTiddlers['$:/state/mblackman/media-importer/staging/naming'] ||
      changedTiddlers['$:/state/mblackman/media-importer/staging/status']
    ) {
      this.refreshSelf();
      return true;
    }

    // Never refreshSelf on isolated stage edits so inputs preserve focus
    const mediaOrResultChanged = Object.keys(changedTiddlers).some(t => {
      if (t.startsWith('$:/temp/media-importer/stage/')) return false;
      const tid = this.wiki.getTiddler(t);
      if (!tid) return changedTiddlers[t]?.deleted && t === selectedTitle;
      return (
        tid.hasTag('$:/tags/media-importer/Media') ||
        (resultTag && tid.hasTag(resultTag))
      );
    });

    if (mediaOrResultChanged) {
      this.refreshSelf();
      return true;
    }

    return this.refreshChildren(changedTiddlers);
  }
}

class MediaImporterResultsWidget extends Widget {
  execute() {
    this.computeAttributes();
    const type = this.getAttribute('type', '');
    const mode = this.getAttribute('mode', 'studio');
    const providerName = this.getAttribute('providerName', type);
    const apiKeyTiddler = this.getAttribute('apiKeyTiddler', '');
    const aspect = this.getAttribute('aspect', 'poster');
    const loadingText = this.getAttribute('loadingText', 'Loading...');
    const resultTag = this.getAttribute('resultTag', '');
    const imageField = this.getAttribute('imageField', 'draft_image');
    const subtitleContent = this.getAttribute('subtitleContent', '');

    const searchStateTitle = `$:/state/${type}-search`;
    const searchErrorTitle = `$:/state/${type}-search-error`;
    const searchPageTitle = `$:/state/${type}-search-page`;
    const searchHasMoreTitle = `$:/state/${type}-search-has-more`;
    const searchTotalTitle = `$:/state/${type}-search-total`;
    const batchProgressTitle = '$:/temp/media-importer/batch-progress';
    const batchModeTitle = '$:/temp/media-importer/batch-mode';

    const namingPattern = (
      this.wiki.getTiddlerText(
        '$:/state/mblackman/media-importer/staging/naming',
        'title-year',
      ) || 'title-year'
    ).trim();
    const defaultStatus = (
      this.wiki.getTiddlerText(
        '$:/state/mblackman/media-importer/staging/status',
        'Backlog',
      ) || 'Backlog'
    ).trim();
    const selectedResultTitle = (
      this.wiki.getTiddlerText('$:/temp/media-importer/selected-result', '') ||
      ''
    ).trim();

    const searchState = this.wiki.getTiddlerText(searchStateTitle, '');
    const searchErrorDetail = this.wiki.getTiddlerText(searchErrorTitle, '');
    const searchPage = parseInt(
      this.wiki.getTiddlerText(searchPageTitle, '1'),
      10,
    );
    const hasMoreState = this.wiki.getTiddlerText(searchHasMoreTitle, '');
    const totalResultsText = this.wiki.getTiddlerText(searchTotalTitle, '');
    const batchProgress = this.wiki.getTiddlerText(batchProgressTitle, '');

    const todayDate = $tw.utils.formatDateString(new Date(), 'YYYY-0MM-0DD');
    const todayLogTitle = `$:/media-log/${todayDate}`;
    const todayLoggedItems = new Set<string>(
      this.wiki.getTiddlerList(todayLogTitle, 'media-log') || [],
    );

    const resultsNodes: IParseTreeNode[] = [];
    const results = this.wiki.filterTiddlers(`[tag[${resultTag}]sort[title]]`);

    if (batchProgress) {
      resultsNodes.push(
        h(
          'div',
          {
            class: 'mi-batch-progress-bar',
            role: 'status',
            'aria-live': 'polite',
          },
          [
            h('span', { class: 'mi-spinner', 'aria-hidden': 'true' }, []),
            h('span', {}, [text(batchProgress)]),
          ],
        ),
      );
    }

    if (searchState === 'loading') {
      const skeletonCards: IParseTreeNode[] = [];
      for (let index = 0; index < 4; index++) {
        skeletonCards.push(
          h(
            'div',
            {
              class:
                'mi-card mi-flex-row mi-search-result-card mi-skeleton-card',
            },
            [
              h(
                'div',
                { class: 'mi-skeleton-thumb', 'data-aspect': aspect },
                [],
              ),
              h('div', { class: 'mi-search-result-info' }, [
                h(
                  'div',
                  { class: 'mi-skeleton-line mi-skeleton-line-title' },
                  [],
                ),
                h(
                  'div',
                  { class: 'mi-skeleton-line mi-skeleton-line-sub' },
                  [],
                ),
              ]),
              h('div', { class: 'mi-skeleton-btn' }, []),
            ],
          ),
        );
      }
      resultsNodes.push(
        h(
          'div',
          { class: 'mi-section', role: 'status', 'aria-live': 'polite' },
          [
            h('div', { class: 'mi-loading-header' }, [
              h('span', { class: 'mi-spinner', 'aria-hidden': 'true' }, []),
              h('span', {}, [text(loadingText)]),
            ]),
            ...skeletonCards,
          ],
        ),
      );
    } else if (
      searchState === 'missing-key' ||
      searchState === 'unauthorized'
    ) {
      const isUnauthorized = searchState === 'unauthorized';
      const inlineKeyChildren: IParseTreeNode[] = [];
      if (apiKeyTiddler) {
        inlineKeyChildren.push(
          h('div', { class: 'mi-inline-key-row' }, [
            {
              type: 'edit-text',
              attributes: {
                tiddler: { type: 'string', value: apiKeyTiddler },
                tag: { type: 'string', value: 'input' },
                type: { type: 'string', value: 'password' },
                default: { type: 'string', value: '' },
                placeholder: {
                  type: 'string',
                  value: `Paste your ${providerName} API key...`,
                },
                class: { type: 'string', value: 'mi-input mi-input-sm' },
              },
              children: [],
            },
            {
              type: 'button',
              attributes: {
                class: {
                  type: 'string',
                  value: 'mi-btn mi-btn-primary mi-btn-sm',
                },
                message: { type: 'string', value: 'ui-trigger-search' },
              },
              children: [text('Save & Retry')],
            },
          ]),
        );
      }
      resultsNodes.push(
        h(
          'div',
          {
            class: isUnauthorized
              ? 'mi-card mi-callout-error'
              : 'mi-card mi-callout-warning',
            role: 'alert',
          },
          [
            h('div', { class: 'mi-callout-title' }, [
              text(
                isUnauthorized
                  ? `${providerName} API Key Rejected`
                  : `${providerName} API Key Required`,
              ),
            ]),
            h('div', { class: 'mi-callout-body' }, [
              text(
                isUnauthorized
                  ? `Your ${providerName} API key was rejected (${searchErrorDetail || '401/403'}). Update it below or add this item manually.`
                  : `Enter your free ${providerName} API key below to search ${type}s online, or add this item manually with a custom cover.`,
              ),
            ]),
            ...inlineKeyChildren,
            h('div', { class: 'mi-flex-row mi-callout-actions' }, [
              {
                type: 'button',
                attributes: {
                  class: { type: 'string', value: 'mi-btn mi-btn-sm' },
                  to: {
                    type: 'string',
                    value: '$:/plugins/mblackman/media-importer/config',
                  },
                },
                children: [text('Open API Settings')],
              },
              {
                type: 'button',
                attributes: {
                  class: { type: 'string', value: 'mi-btn mi-btn-sm' },
                  message: { type: 'string', value: 'ui-switch-to-manual' },
                },
                children: [text('+ Add Manually Instead')],
              },
            ]),
          ],
        ),
      );
    } else if (
      searchState === 'rate-limited' ||
      searchState === 'timeout' ||
      searchState === 'error'
    ) {
      const errorHeadline =
        searchState === 'rate-limited'
          ? `${providerName} is temporarily rate-limiting requests`
          : searchState === 'timeout'
            ? `${providerName} search timed out`
            : `Search failed on ${providerName}`;
      const errorHint =
        searchState === 'rate-limited'
          ? 'Wait a few seconds and click Retry Search, or add this item manually.'
          : searchState === 'timeout'
            ? 'The service did not respond in time. Check your connection and retry, or add manually.'
            : apiKeyTiddler
              ? `Check your network connection or verify your ${providerName} API key, or add this item manually.`
              : `Could not reach ${providerName}. Check your network connection and retry, or add this item manually.`;

      resultsNodes.push(
        h('div', { class: 'mi-card mi-callout-error', role: 'alert' }, [
          h('div', { class: 'mi-callout-title' }, [text(errorHeadline)]),
          h('div', { class: 'mi-callout-body' }, [
            text(
              searchErrorDetail
                ? `${errorHint} (${searchErrorDetail})`
                : errorHint,
            ),
          ]),
          h('div', { class: 'mi-flex-row mi-callout-actions' }, [
            {
              type: 'button',
              attributes: {
                class: {
                  type: 'string',
                  value: 'mi-btn mi-btn-primary mi-btn-sm',
                },
                message: { type: 'string', value: 'ui-trigger-search' },
              },
              children: [text('Retry Search')],
            },
            {
              type: 'button',
              attributes: {
                class: { type: 'string', value: 'mi-btn mi-btn-sm' },
                message: { type: 'string', value: 'ui-switch-to-manual' },
              },
              children: [text('+ Add Manually')],
            },
          ]),
        ]),
      );
    } else if (results.length === 0 && searchState === 'done') {
      resultsNodes.push(
        h('div', { class: 'mi-section mi-status-banner', role: 'status' }, [
          h('div', { class: 'mi-status-banner-title' }, [
            text(`No ${type.toLowerCase()} results found on ${providerName}.`),
          ]),
          h('div', { class: 'mi-status-banner-sub' }, [
            text(
              'Try a broader title keyword, check spelling, or create a custom entry with your own cover art.',
            ),
          ]),
          {
            type: 'button',
            attributes: {
              class: {
                type: 'string',
                value: 'mi-btn mi-btn-primary mi-btn-sm',
              },
              message: { type: 'string', value: 'ui-switch-to-manual' },
            },
            children: [text('+ Create Custom Entry')],
          },
        ]),
      );
    } else if (results.length > 0) {
      const rowMeta = results.map(title => {
        const tiddler = this.wiki.getTiddler(title);
        const draftTitle = String(tiddler?.fields['draft_title'] || '');
        const draftYear = String(tiddler?.fields['draft_year'] || '');
        const draftId = String(
          tiddler?.fields['draft_numeric_id'] ||
            tiddler?.fields['draft_id'] ||
            '',
        );
        const stagedTitle = (
          this.wiki.getTiddlerText(
            `$:/temp/media-importer/stage/${title}/title`,
            '',
          ) || String(tiddler?.fields['staged_title'] || '')
        ).trim();
        const importedTitleField = String(
          tiddler?.fields['imported_title'] || '',
        ).trim();
        const defaultExpectedTitle =
          namingPattern === 'title-only' || !draftYear || draftYear === '0000'
            ? draftTitle
            : `${draftTitle} (${draftYear})`;
        const resolvedTitle =
          importedTitleField || stagedTitle || defaultExpectedTitle;
        const existingTiddler = findExistingMediaTiddler(
          this.wiki,
          type,
          draftId,
          resolvedTitle,
          `${draftTitle} (${draftYear})`,
        );
        const isAlreadyImported = Boolean(existingTiddler);
        const actualImportedTitle = isAlreadyImported
          ? existingTiddler.fields.title
          : resolvedTitle;
        const isSelected =
          !isAlreadyImported && tiddler?.fields['batch_selected'] === 'yes';
        return {
          title,
          tiddler,
          draftTitle,
          draftYear,
          stagedTitle,
          defaultExpectedTitle,
          existingTiddler,
          isAlreadyImported,
          actualImportedTitle,
          isSelected,
        };
      });

      const selectableRows = rowMeta.filter(r => !r.isAlreadyImported);
      const selectedRows = selectableRows.filter(r => r.isSelected);
      const isBatchMode =
        mode !== 'modal' &&
        (this.wiki.getTiddlerText(batchModeTitle, 'no') === 'yes' ||
          selectedRows.length > 0);

      const summaryLabel = totalResultsText
        ? `Showing ${results.length} of ${totalResultsText} results (Page ${searchPage})`
        : `Showing ${results.length} results (Page ${searchPage})`;

      const batchBarLeft: IParseTreeNode[] = [];
      if (isBatchMode && selectableRows.length > 0) {
        const allSelected = selectedRows.length === selectableRows.length;
        batchBarLeft.push(
          {
            type: 'button',
            attributes: {
              class: {
                type: 'string',
                value: 'tc-btn-invisible mi-batch-toggle-link',
              },
              message: {
                type: 'string',
                value: allSelected ? 'ui-clear-batch' : 'ui-select-all-batch',
              },
            },
            children: [
              text(
                allSelected
                  ? '☑ Deselect All'
                  : `☐ Select Unimported (${selectableRows.length})`,
              ),
            ],
          },
          selectedRows.length > 0
            ? h('span', { class: 'mi-batch-count-pill mi-num' }, [
                text(`${selectedRows.length} queued`),
              ])
            : h('span', { class: 'mi-batch-hint mi-num' }, [
                text(summaryLabel),
              ]),
        );
      } else {
        batchBarLeft.push(
          h('span', { class: 'mi-batch-hint mi-num' }, [text(summaryLabel)]),
        );
      }

      const batchBarRight: IParseTreeNode[] = [];
      if (mode !== 'modal') {
        if (selectedRows.length > 0) {
          batchBarRight.push(
            {
              type: 'button',
              attributes: {
                class: {
                  type: 'string',
                  value: 'mi-btn mi-btn-primary mi-btn-sm',
                },
                message: { type: 'string', value: 'tm-batch-fetch-media' },
                param: { type: 'string', value: type },
              },
              children: [text(`Import Selected (${selectedRows.length})`)],
            },
            {
              type: 'button',
              attributes: {
                class: { type: 'string', value: 'mi-btn mi-btn-sm' },
                message: { type: 'string', value: 'ui-clear-batch' },
              },
              children: [text('Cancel Batch')],
            },
          );
        } else if (selectableRows.length > 0) {
          batchBarRight.push({
            type: 'button',
            attributes: {
              class: {
                type: 'string',
                value: isBatchMode
                  ? 'mi-btn mi-btn-active-subtle mi-btn-sm'
                  : 'mi-btn mi-btn-sm',
              },
              message: { type: 'string', value: 'ui-toggle-batch-mode' },
            },
            children: [
              text(isBatchMode ? 'Done Selecting' : 'Select for Batch'),
            ],
          });
        }
      }

      resultsNodes.push(
        h('div', { class: 'mi-batch-queue-bar' }, [
          h('div', { class: 'mi-batch-bar-left' }, batchBarLeft),
          h('div', { class: 'mi-batch-bar-right' }, batchBarRight),
        ]),
      );

      for (const row of rowMeta) {
        if (!row.tiddler) continue;
        const {
          title,
          tiddler,
          draftTitle,
          draftYear,
          stagedTitle,
          defaultExpectedTitle,
          existingTiddler,
          isAlreadyImported,
          actualImportedTitle,
          isSelected,
        } = row;

        const stagedCoverUri = (
          this.wiki.getTiddlerText(
            `$:/temp/media-importer/stage/${title}/cover-uri`,
            '',
          ) || String(tiddler.fields['staged_cover_uri'] || '')
        ).trim();
        const imgUrl =
          stagedCoverUri || String(tiddler.fields[imageField] || '');
        const isFetching =
          this.wiki.getTiddlerText(`$:/temp/fetching/${title}`, '') ===
          'loading';
        const isStageOpen =
          !isAlreadyImported &&
          this.wiki.getTiddlerText(
            `$:/temp/media-importer/stage-open/${title}`,
            'no',
          ) === 'yes';
        const isInspected = mode !== 'modal' && selectedResultTitle === title;
        const isLoggedToday = todayLoggedItems.has(actualImportedTitle);

        const subtitleParser = this.wiki.parseText(
          'text/vnd.tiddlywiki',
          subtitleContent,
          { parseAsInline: true },
        );

        const actionButtons: IParseTreeNode[] = [];
        if (isFetching) {
          actionButtons.push({
            type: 'button',
            attributes: {
              class: { type: 'string', value: 'mi-btn mi-btn-sm' },
              disabled: { type: 'string', value: 'yes' },
            },
            children: [text('Importing...')],
          });
        } else if (isAlreadyImported) {
          if (mode !== 'modal') {
            actionButtons.push({
              type: 'button',
              attributes: {
                class: {
                  type: 'string',
                  value: isInspected
                    ? 'mi-btn mi-btn-active-subtle mi-btn-sm'
                    : 'mi-btn mi-btn-sm',
                },
                tooltip: {
                  type: 'string',
                  value: 'Compare metadata and refresh options in Inspector',
                },
                message: { type: 'string', value: 'ui-select-result' },
                param: { type: 'string', value: title },
              },
              children: [text('Inspect')],
            });
          }
          actionButtons.push({
            type: 'link',
            attributes: {
              to: { type: 'string', value: actualImportedTitle },
              class: {
                type: 'string',
                value: 'mi-btn mi-btn-primary mi-btn-sm',
              },
            },
            children: [text('↗ Jump to Media')],
          });
          actionButtons.push({
            type: 'button',
            attributes: {
              class: {
                type: 'string',
                value: isLoggedToday
                  ? 'mi-btn mi-btn-active-subtle mi-btn-sm'
                  : 'mi-btn mi-btn-sm',
              },
              tooltip: {
                type: 'string',
                value: isLoggedToday
                  ? "Logged in today's activity (click to remove)"
                  : "Add to today's daily activity log",
              },
              message: { type: 'string', value: 'ui-toggle-log-today' },
              param: { type: 'string', value: actualImportedTitle },
            },
            children: [text(isLoggedToday ? '✓ Logged Today' : '+ Log Today')],
          });
        } else {
          if (mode !== 'modal') {
            actionButtons.push({
              type: 'button',
              attributes: {
                class: {
                  type: 'string',
                  value: isInspected
                    ? 'mi-btn mi-btn-active-subtle mi-btn-sm'
                    : 'mi-btn mi-btn-sm',
                },
                tooltip: {
                  type: 'string',
                  value: 'Inspect full metadata and customize in side pane',
                },
                message: { type: 'string', value: 'ui-select-result' },
                param: { type: 'string', value: title },
              },
              children: [text(isInspected ? 'Inspecting' : 'Inspect')],
            });
          }
          actionButtons.push({
            type: 'button',
            attributes: {
              class: {
                type: 'string',
                value: isStageOpen
                  ? 'mi-btn mi-btn-active-subtle mi-btn-sm'
                  : 'mi-btn mi-btn-sm',
              },
              tooltip: { type: 'string', value: 'Quick inline customize' },
              'aria-expanded': {
                type: 'string',
                value: isStageOpen ? 'true' : 'false',
              },
              message: { type: 'string', value: 'ui-toggle-stage-item' },
              param: { type: 'string', value: title },
            },
            children: [text(isStageOpen ? 'Done' : 'Customize')],
          });
          actionButtons.push({
            type: 'button',
            attributes: {
              class: {
                type: 'string',
                value: 'mi-btn mi-btn-primary mi-btn-sm',
              },
              message: { type: 'string', value: `tm-fetch-${type}` },
              param: { type: 'string', value: title },
            },
            children: [text('Import')],
          });
        }

        const rowCells: IParseTreeNode[] = [];
        if (isBatchMode) {
          if (isAlreadyImported) {
            rowCells.push(
              h(
                'div',
                { class: 'mi-batch-checkbox-spacer', 'aria-hidden': 'true' },
                [],
              ),
            );
          } else {
            rowCells.push({
              type: 'button',
              attributes: {
                role: { type: 'string', value: 'checkbox' },
                'aria-checked': {
                  type: 'string',
                  value: isSelected ? 'true' : 'false',
                },
                class: {
                  type: 'string',
                  value: isSelected
                    ? 'tc-btn-invisible mi-batch-checkbox mi-batch-checkbox-checked'
                    : 'tc-btn-invisible mi-batch-checkbox',
                },
                tooltip: {
                  type: 'string',
                  value: isSelected
                    ? 'Remove from batch queue'
                    : 'Select for batch import',
                },
                'aria-label': {
                  type: 'string',
                  value: `Select ${draftTitle} for batch import`,
                },
                message: { type: 'string', value: 'ui-toggle-batch-item' },
                param: { type: 'string', value: title },
              },
              children: [text(isSelected ? '✓' : '')],
            });
          }
        }

        rowCells.push(
          h(
            'div',
            { class: 'mi-search-result-thumb', 'data-aspect': aspect },
            imgUrl
              ? [
                  h('img', {
                    src: imgUrl,
                    class: 'mi-search-result-img',
                    alt: draftTitle,
                    loading: 'lazy',
                    onerror:
                      "this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='flex';",
                  }),
                  h(
                    'div',
                    {
                      class:
                        'mi-search-result-placeholder mi-search-result-placeholder-fallback',
                    },
                    [text(type)],
                  ),
                ]
              : [
                  h('div', { class: 'mi-search-result-placeholder' }, [
                    text(type),
                  ]),
                ],
          ),
          h('div', { class: 'mi-search-result-info' }, [
            h('div', { class: 'mi-search-result-heading' }, [
              h('b', { class: 'mi-search-result-title' }, [
                text(
                  isAlreadyImported
                    ? actualImportedTitle
                    : stagedTitle || draftTitle,
                ),
              ]),
              !isAlreadyImported && draftYear && draftYear !== '0000'
                ? h('span', { class: 'mi-search-result-year mi-num' }, [
                    text(`(${draftYear})`),
                  ])
                : text(''),
              isAlreadyImported
                ? h('span', { class: 'mi-imported-pill' }, [
                    text(
                      `✓ In Library · ${(existingTiddler?.fields['status'] as string) || 'Backlog'}`,
                    ),
                  ])
                : text(''),
            ]),
            h('div', { class: 'mi-search-subtitle' }, subtitleParser.tree),
          ]),
          h('div', { class: 'mi-search-result-actions' }, actionButtons),
        );

        const mainRow = h(
          'div',
          { class: 'mi-flex-row mi-flex-between mi-search-result-card' },
          rowCells,
        );
        const cardChildren: IParseTreeNode[] = [mainRow];

        if (isStageOpen) {
          cardChildren.push({
            type: 'MediaImporterStageEditor',
            attributes: {
              targetTitle: { type: 'string', value: title },
              defaultTitle: { type: 'string', value: defaultExpectedTitle },
              defaultStatus: { type: 'string', value: defaultStatus },
              defaultCover: { type: 'string', value: imgUrl },
              type: { type: 'string', value: type },
            },
            children: [],
          });
        }

        const wrapperClasses = ['mi-card', 'mi-search-result-wrapper'];
        if (isSelected) wrapperClasses.push('mi-search-result-selected');
        if (isAlreadyImported) wrapperClasses.push('mi-search-result-imported');
        if (isInspected) wrapperClasses.push('mi-search-result-inspected');

        const itemCard = h(
          'div',
          { class: wrapperClasses.join(' ') },
          cardChildren,
        );

        resultsNodes.push({
          type: 'tiddler',
          attributes: { tiddler: { type: 'string', value: title } },
          children: [itemCard],
        });
      }
    }

    const hasResults = results.length > 0;
    const hasMorePages = hasMoreState
      ? hasMoreState === 'yes'
      : results.length >= 10;
    const paginationNodes: IParseTreeNode[] = [];

    if (hasResults || searchPage > 1) {
      const previousButton: IParseTreeNode =
        searchPage > 1
          ? {
              type: 'button',
              attributes: {
                class: { type: 'string', value: 'mi-btn mi-btn-sm' },
                disabled: {
                  type: 'string',
                  value: searchState === 'loading' ? 'yes' : 'no',
                },
                message: { type: 'string', value: 'ui-paginate' },
                param: { type: 'string', value: '-1' },
              },
              children: [text('← Prev')],
            }
          : text('');

      const nextButton = {
        type: 'button',
        attributes: {
          class: { type: 'string', value: 'mi-btn mi-btn-sm' },
          disabled: {
            type: 'string',
            value: hasMorePages && searchState !== 'loading' ? 'no' : 'yes',
          },
          message: { type: 'string', value: 'ui-paginate' },
          param: { type: 'string', value: '1' },
        },
        children: [text('Next →')],
      } as IParseTreeNode;

      paginationNodes.push(
        h('div', { class: 'mi-flex-row mi-pagination-row' }, [
          previousButton,
          h('span', { class: 'mi-pagination-label mi-num' }, [
            text(`Page ${searchPage}`),
          ]),
          nextButton,
        ]),
      );
    }

    const container = h(
      'div',
      { class: searchState || hasResults ? 'mi-results-container' : '' },
      resultsNodes,
    );
    this.makeChildWidgets([container, ...paginationNodes]);
  }

  refresh(changedTiddlers: IChangedTiddlers) {
    const changedAttributes = this.computeAttributes();
    if (Object.keys(changedAttributes).length > 0) {
      this.refreshSelf();
      return true;
    }

    const newType = this.getAttribute('type', '');
    const resultTag = this.getAttribute('resultTag', '');

    const watchedStateTiddlers = [
      `$:/state/${newType}-search`,
      `$:/state/${newType}-search-error`,
      `$:/state/${newType}-search-page`,
      `$:/state/${newType}-search-has-more`,
      `$:/state/${newType}-search-total`,
      '$:/state/mblackman/media-importer/staging/naming',
      '$:/state/mblackman/media-importer/staging/status',
      '$:/temp/media-importer/batch-mode',
      '$:/temp/media-importer/batch-progress',
      '$:/temp/media-importer/selected-result',
    ];

    if (watchedStateTiddlers.some(t => changedTiddlers[t])) {
      this.refreshSelf();
      return true;
    }

    const relevantChange = Object.keys(changedTiddlers).some(t => {
      if (
        t.startsWith('$:/temp/media-importer/stage/') ||
        t.startsWith('$:/temp/media-importer/preview/')
      ) {
        return false;
      }
      if (
        t.startsWith('$:/temp/fetching/') ||
        t.startsWith('$:/temp/media-importer/stage-open/') ||
        t.startsWith('$:/media-log/')
      ) {
        return true;
      }
      const tiddler = this.wiki.getTiddler(t);
      if (!tiddler) return changedTiddlers[t]?.deleted;
      return (
        (resultTag && tiddler.hasTag(resultTag)) ||
        tiddler.hasTag('$:/tags/media-importer/Media')
      );
    });

    if (relevantChange) {
      this.refreshSelf();
      return true;
    }

    return this.refreshChildren(changedTiddlers);
  }
}

class MediaImporterUiWidget extends Widget {
  constructor(parseTreeNode: any, options: any) {
    super(parseTreeNode, options);
    this.addEventListener(
      'ui-trigger-search',
      this.handleTriggerSearch.bind(this),
    );
    this.addEventListener('ui-clear-search', this.handleClearSearch.bind(this));
    this.addEventListener('ui-paginate', this.handlePaginate.bind(this));
    this.addEventListener(
      'ui-toggle-batch-mode',
      this.handleToggleBatchMode.bind(this),
    );
    this.addEventListener(
      'ui-toggle-batch-item',
      this.handleToggleBatchItem.bind(this),
    );
    this.addEventListener(
      'ui-select-all-batch',
      this.handleSelectAllBatch.bind(this),
    );
    this.addEventListener('ui-clear-batch', this.handleClearBatch.bind(this));
    this.addEventListener(
      'ui-toggle-stage-item',
      this.handleToggleStageItem.bind(this),
    );
    this.addEventListener(
      'ui-reset-stage-item',
      this.handleResetStageItem.bind(this),
    );
    this.addEventListener(
      'ui-select-result',
      this.handleSelectResult.bind(this),
    );
    this.addEventListener(
      'ui-clear-selection',
      this.handleClearSelection.bind(this),
    );
    this.addEventListener(
      'ui-toggle-log-today',
      this.handleToggleLogToday.bind(this),
    );
    this.addEventListener(
      'ui-switch-to-manual',
      this.handleSwitchToManual.bind(this),
    );
  }

  execute() {
    this.computeAttributes();
    const parseTreeChildren = (this.parseTreeNode as any).children || [];
    const mode = this.getAttribute('mode', 'studio');
    const sharedAttrs: Record<string, any> = {
      type: { type: 'string', value: this.getAttribute('type', '') },
      mode: { type: 'string', value: mode },
      providerName: {
        type: 'string',
        value: this.getAttribute('providerName', ''),
      },
      apiKeyTiddler: {
        type: 'string',
        value: this.getAttribute('apiKeyTiddler', ''),
      },
      aspect: { type: 'string', value: this.getAttribute('aspect', 'poster') },
      loadingText: {
        type: 'string',
        value: this.getAttribute('loadingText', 'Loading...'),
      },
      resultTag: { type: 'string', value: this.getAttribute('resultTag', '') },
      imageField: {
        type: 'string',
        value: this.getAttribute('imageField', 'draft_image'),
      },
      subtitleContent: {
        type: 'string',
        value: this.getAttribute('subtitleContent', ''),
      },
    };

    const resultsWidgetNode: IParseTreeNode = {
      type: 'MediaImporterResults',
      attributes: sharedAttrs,
      children: [],
    };

    if (mode === 'modal') {
      this.makeChildWidgets([...parseTreeChildren, resultsWidgetNode]);
      return;
    }

    const inspectorWidgetNode: IParseTreeNode = {
      type: 'MediaImporterInspector',
      attributes: sharedAttrs,
      children: [],
    };

    const selected = (
      this.wiki.getTiddlerText('$:/temp/media-importer/selected-result', '') ||
      ''
    ).trim();
    const splitClasses = selected
      ? 'mi-studio-split mi-studio-has-selection'
      : 'mi-studio-split';

    const splitWorkspace = h('div', { class: splitClasses }, [
      h('div', { class: 'mi-studio-results-col' }, [resultsWidgetNode]),
      h('div', { class: 'mi-studio-inspector-col' }, [inspectorWidgetNode]),
    ]);

    this.makeChildWidgets([...parseTreeChildren, splitWorkspace]);
  }

  handleTriggerSearch() {
    let type = this.getAttribute('type', '');
    const searchInputTitle =
      this.getAttribute('inputTiddler', '') || `$:/temp/${type}-search-input`;
    const rawInput = (this.wiki.getTiddlerText(searchInputTitle) || '').trim();
    if (!rawInput) return false;

    const parsed = parseSearchPrefix(rawInput);
    let query = parsed.query;
    if (parsed.matchedType) {
      type = parsed.matchedType;
      this.wiki.setText(
        '$:/state/media-importer-selected',
        'text',
        undefined,
        type,
      );
      this.wiki.setText(searchInputTitle, 'text', undefined, query);
    }
    if (!query) return false;

    this.wiki.setText(`$:/state/${type}-search-page`, 'text', undefined, '1');
    this.dispatchEvent({ type: `tm-search-${type}`, param: query, page: '1' });
    return false;
  }

  handleClearSearch() {
    const type = this.getAttribute('type', '');
    const searchInputTitle =
      this.getAttribute('inputTiddler', '') || `$:/temp/${type}-search-input`;
    const resultTag = this.getAttribute('resultTag', '');
    const tiddlersToDelete = this.wiki.filterTiddlers(`[tag[${resultTag}]]`);
    for (const title of tiddlersToDelete) {
      this.wiki.deleteTiddler(title);
      this.wiki.deleteTiddler(`$:/temp/media-importer/stage-open/${title}`);
      this.wiki.deleteTiddler(`$:/temp/media-importer/preview/${title}`);
      for (const st of this.wiki.filterTiddlers(
        `[prefix[$:/temp/media-importer/stage/${title}/]]`,
      )) {
        this.wiki.deleteTiddler(st);
      }
    }
    this.wiki.deleteTiddler('$:/temp/media-importer/selected-result');
    this.wiki.setText(`$:/state/${type}-search`, 'text', undefined, '');
    this.wiki.deleteTiddler(`$:/state/${type}-search-error`);
    this.wiki.deleteTiddler(`$:/state/${type}-search-has-more`);
    this.wiki.deleteTiddler(`$:/state/${type}-search-total`);
    this.wiki.setText(`$:/state/${type}-search-page`, 'text', undefined, '1');
    this.wiki.setText(
      '$:/temp/media-importer/batch-mode',
      'text',
      undefined,
      'no',
    );
    this.wiki.setText(searchInputTitle, 'text', undefined, '');
    return false;
  }

  handlePaginate(event: any) {
    const type = this.getAttribute('type', '');
    const searchInputTitle =
      this.getAttribute('inputTiddler', '') || `$:/temp/${type}-search-input`;
    const delta = parseInt(event.param || '0', 10);
    const currentPage = parseInt(
      this.wiki.getTiddlerText(`$:/state/${type}-search-page`, '1'),
      10,
    );
    const newPage = Math.max(1, currentPage + delta);

    this.wiki.setText(
      `$:/state/${type}-search-page`,
      'text',
      undefined,
      newPage.toString(),
    );
    const input = this.wiki.getTiddlerText(searchInputTitle);
    this.dispatchEvent({
      type: `tm-search-${type}`,
      param: input,
      page: newPage.toString(),
    });
    return false;
  }

  handleToggleBatchMode() {
    const current = this.wiki.getTiddlerText(
      '$:/temp/media-importer/batch-mode',
      'no',
    );
    const next = current === 'yes' ? 'no' : 'yes';
    this.wiki.setText(
      '$:/temp/media-importer/batch-mode',
      'text',
      undefined,
      next,
    );
    if (next === 'no') {
      this.handleClearBatch();
    }
    return false;
  }

  handleToggleBatchItem(event: any) {
    const targetTitle = event.param;
    if (!targetTitle) return false;
    const tid = this.wiki.getTiddler(targetTitle);
    if (!tid) return false;
    const nextValue = tid.fields['batch_selected'] === 'yes' ? 'no' : 'yes';
    this.wiki.addTiddler(new $tw.Tiddler(tid, { batch_selected: nextValue }));
    return false;
  }

  handleSelectAllBatch() {
    const type = this.getAttribute('type', '');
    const resultTag = this.getAttribute('resultTag', '');
    const namingPattern = (
      this.wiki.getTiddlerText(
        '$:/state/mblackman/media-importer/staging/naming',
        'title-year',
      ) || 'title-year'
    ).trim();
    const results = this.wiki.filterTiddlers(`[tag[${resultTag}]]`);
    for (const rTitle of results) {
      const tid = this.wiki.getTiddler(rTitle);
      if (!tid) continue;
      const draftTitle = String(tid.fields['draft_title'] || '');
      const draftYear = String(tid.fields['draft_year'] || '');
      const draftId = String(
        tid.fields['draft_numeric_id'] || tid.fields['draft_id'] || '',
      );
      const expected =
        namingPattern === 'title-only'
          ? draftTitle
          : `${draftTitle} (${draftYear})`;
      const existing = findExistingMediaTiddler(
        this.wiki,
        type,
        draftId,
        expected,
        `${draftTitle} (${draftYear})`,
      );
      if (existing) {
        if (tid.fields['batch_selected'] === 'yes') {
          this.wiki.addTiddler(new $tw.Tiddler(tid, { batch_selected: 'no' }));
        }
        continue;
      }
      this.wiki.addTiddler(new $tw.Tiddler(tid, { batch_selected: 'yes' }));
    }
    return false;
  }

  handleClearBatch() {
    const resultTag = this.getAttribute('resultTag', '');
    const results = this.wiki.filterTiddlers(`[tag[${resultTag}]]`);
    for (const rTitle of results) {
      const tid = this.wiki.getTiddler(rTitle);
      if (tid && tid.fields['batch_selected'] === 'yes') {
        this.wiki.addTiddler(new $tw.Tiddler(tid, { batch_selected: 'no' }));
      }
    }
    this.wiki.setText(
      '$:/temp/media-importer/batch-mode',
      'text',
      undefined,
      'no',
    );
    return false;
  }

  handleToggleStageItem(event: any) {
    const targetTitle = event.param;
    if (!targetTitle) return false;
    const stateTitle = `$:/temp/media-importer/stage-open/${targetTitle}`;
    const current = this.wiki.getTiddlerText(stateTitle, 'no');
    this.wiki.setText(
      stateTitle,
      'text',
      undefined,
      current === 'yes' ? 'no' : 'yes',
    );
    return false;
  }

  handleResetStageItem(event: any) {
    const targetTitle = event.param;
    if (!targetTitle) return false;
    for (const st of this.wiki.filterTiddlers(
      `[prefix[$:/temp/media-importer/stage/${targetTitle}/]]`,
    )) {
      this.wiki.deleteTiddler(st);
    }
    return false;
  }

  handleSelectResult(event: any) {
    const targetTitle = String(event.param || '').trim();
    if (!targetTitle) return false;
    const type = this.getAttribute('type', '');
    this.wiki.setText(
      '$:/temp/media-importer/selected-result',
      'text',
      undefined,
      targetTitle,
    );
    // Reset diff overwrite toggles to safe defaults on selection change
    this.wiki.setText(
      '$:/temp/media-importer/diff-overwrite-image',
      'text',
      undefined,
      'no',
    );
    this.wiki.setText(
      '$:/temp/media-importer/diff-overwrite-plot',
      'text',
      undefined,
      'no',
    );
    // Auto-fetch cached full details for fast providers; MusicBrainz uses explicit button
    if (type !== 'Music') {
      this.dispatchEvent({
        type: 'tm-preview-media',
        param: targetTitle,
        paramObject: { type },
      });
    }
    return false;
  }

  handleClearSelection() {
    this.wiki.deleteTiddler('$:/temp/media-importer/selected-result');
    return false;
  }

  handleToggleLogToday(event: any) {
    const mediaTitle = event.param;
    if (!mediaTitle) return false;
    const todayDate = $tw.utils.formatDateString(new Date(), 'YYYY-0MM-0DD');
    const todayLogTitle = `$:/media-log/${todayDate}`;
    const existingLog =
      this.wiki.getTiddler(todayLogTitle) ||
      new $tw.Tiddler({ title: todayLogTitle });
    const currentList: string[] =
      this.wiki.getTiddlerList(todayLogTitle, 'media-log') || [];
    const index = currentList.indexOf(mediaTitle);

    if (index !== -1) {
      currentList.splice(index, 1);
    } else {
      currentList.push(mediaTitle);
      const mediaTiddler = this.wiki.getTiddler(mediaTitle);
      if (
        mediaTiddler &&
        (!mediaTiddler.fields.status ||
          mediaTiddler.fields.status === 'Backlog')
      ) {
        this.wiki.addTiddler(
          new $tw.Tiddler(mediaTiddler, {
            status: 'Active',
            modified: new Date(),
          }),
        );
      }
    }

    const tags = ((existingLog.fields.tags as string[]) || []).slice();
    if (!tags.includes('$:/tags/media-importer/Log')) {
      tags.push('$:/tags/media-importer/Log');
    }
    const listString = currentList.map(item => `[[${item}]]`).join(' ');
    this.wiki.addTiddler(
      new $tw.Tiddler(existingLog, {
        'media-log': listString,
        tags,
        'log-date': todayDate,
        modified: new Date(),
      }),
    );
    return false;
  }

  handleSwitchToManual() {
    const type = this.getAttribute('type', 'Book');
    const searchInputTitle =
      this.getAttribute('inputTiddler', '') ||
      '$:/temp/media-importer/search-input';
    const currentQuery = (
      this.wiki.getTiddlerText(searchInputTitle, '') || ''
    ).trim();
    if (currentQuery) {
      this.wiki.setText(
        '$:/temp/media-importer/manual/title',
        'text',
        undefined,
        currentQuery,
      );
    }
    if (type && type !== 'Manual') {
      this.wiki.setText(
        '$:/temp/media-importer/manual/type',
        'text',
        undefined,
        type,
      );
    }
    this.wiki.setText(
      '$:/state/media-importer-selected',
      'text',
      undefined,
      'Manual',
    );
    this.wiki.setText(
      '$:/state/media-importer/modal-open',
      'text',
      undefined,
      'no',
    );
    this.dispatchEvent({
      type: 'tm-navigate',
      navigateTo: '$:/plugins/mblackman/media-importer/ui',
    } as any);
    return false;
  }

  refresh(changedTiddlers: IChangedTiddlers) {
    const changedAttributes = this.computeAttributes();
    if (Object.keys(changedAttributes).length > 0) {
      this.refreshSelf();
      return true;
    }
    // Update split container selection class without rebuilding search input DOM!
    if (
      changedTiddlers['$:/temp/media-importer/selected-result'] &&
      this.domNodes.length > 0
    ) {
      const selected = (
        this.wiki.getTiddlerText(
          '$:/temp/media-importer/selected-result',
          '',
        ) || ''
      ).trim();
      for (const node of this.domNodes) {
        const el = node as HTMLElement;
        if (el && el.querySelector) {
          const split = el.querySelector('.mi-studio-split');
          if (split) {
            if (selected) split.classList.add('mi-studio-has-selection');
            else split.classList.remove('mi-studio-has-selection');
          }
        }
      }
    }
    return this.refreshChildren(changedTiddlers);
  }
}

class MediaCoverDropzoneWidget extends Widget {
  private statePrefix: string = '$:/temp/media-importer/manual';
  private uriInputEl: HTMLInputElement | null = null;
  private previewColEl: HTMLElement | null = null;
  private badgeSlotEl: HTMLElement | null = null;

  execute() {
    this.statePrefix = this.getAttribute(
      'statePrefix',
      '$:/temp/media-importer/manual',
    );
  }

  private renderPreviewInto(previewCol: HTMLElement, currentUri: string) {
    previewCol.innerHTML = '';
    if (currentUri) {
      const img = this.document.createElement(
        'img',
      ) as unknown as HTMLImageElement;
      img.src = currentUri;
      img.className = 'mi-dropzone-preview-img';
      img.alt = 'Staged Cover Preview';
      previewCol.appendChild(img);
    } else {
      const emptyBox = this.document.createElement('div');
      emptyBox.className = 'mi-dropzone-preview-empty';
      emptyBox.textContent = 'Cover Preview';
      previewCol.appendChild(emptyBox);
    }
  }

  private renderBadgeInto(
    badgeSlot: HTMLElement,
    currentUri: string,
    currentMode: string,
    currentFilename: string,
  ) {
    badgeSlot.innerHTML = '';
    if (!currentUri) return;
    const badge = this.document.createElement('span');
    badge.className =
      currentMode === 'embedded'
        ? 'mi-storage-badge mi-storage-badge-embedded'
        : 'mi-storage-badge mi-storage-badge-uri';
    badge.textContent =
      currentMode === 'embedded'
        ? `Embedded Base64${currentFilename ? ` (${currentFilename})` : ''}`
        : 'External URI (_canonical_uri)';
    badgeSlot.appendChild(badge);
  }

  private optimizeDataUrl(
    dataUrl: string,
    onDone: (optimizedUrl: string, sizeKb: number) => void,
  ) {
    if (typeof Image === 'undefined' || !this.document) return;
    const img = new Image();
    img.onload = () => {
      const maxDim = 600;
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      if (width > maxDim || height > maxDim) {
        const scale = maxDim / Math.max(width, height);
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
      }
      const canvas = this.document.createElement(
        'canvas',
      ) as unknown as HTMLCanvasElement;
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext && canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, width, height);
      const compressed = canvas.toDataURL('image/jpeg', 0.82);
      const estimatedBytes = Math.round((compressed.length * 3) / 4);
      onDone(compressed, Math.max(1, Math.round(estimatedBytes / 1024)));
    };
    img.src = dataUrl;
  }

  render(parent: Element, nextSibling: Element | null) {
    this.parentDomNode = parent;
    this.computeAttributes();
    this.execute();

    const document = this.document;
    const container = document.createElement('div');
    container.className = 'mi-cover-dropzone-wrapper';
    parent.insertBefore(container, nextSibling);
    this.domNodes.push(container);

    const dropzone = document.createElement('div');
    dropzone.className = 'mi-dropzone';
    dropzone.setAttribute('tabindex', '0');
    dropzone.setAttribute('role', 'region');
    dropzone.setAttribute('aria-label', 'Cover art dropzone and paste area');
    container.appendChild(dropzone);

    const fileInput = document.createElement(
      'input',
    ) as unknown as HTMLInputElement;
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.style.display = 'none';
    container.appendChild(fileInput);

    const currentUri = (
      this.wiki.getTiddlerText(`${this.statePrefix}/cover-uri`, '') || ''
    ).trim();
    const currentMode = (
      this.wiki.getTiddlerText(
        `${this.statePrefix}/cover-mode`,
        'external-uri',
      ) || 'external-uri'
    ).trim();
    const currentFilename = (
      this.wiki.getTiddlerText(`${this.statePrefix}/cover-filename`, '') || ''
    ).trim();
    const currentSizeKb = parseInt(
      this.wiki.getTiddlerText(`${this.statePrefix}/cover-size-kb`, '0') || '0',
      10,
    );

    const layout = document.createElement('div');
    layout.className = 'mi-dropzone-inner';
    dropzone.appendChild(layout);

    const previewCol = document.createElement('div');
    previewCol.className = 'mi-dropzone-preview';
    layout.appendChild(previewCol);
    this.previewColEl = previewCol;
    this.renderPreviewInto(previewCol, currentUri);

    const controlsCol = document.createElement('div');
    controlsCol.className = 'mi-dropzone-controls';
    layout.appendChild(controlsCol);

    const headingRow = document.createElement('div');
    headingRow.className = 'mi-dropzone-heading-row';
    const titleSpan = document.createElement('span');
    titleSpan.className = 'mi-dropzone-title';
    titleSpan.textContent =
      'Drop cover image here, paste (Ctrl+V), or link external URI';
    headingRow.appendChild(titleSpan);

    const badgeSlot = document.createElement('span');
    this.badgeSlotEl = badgeSlot;
    this.renderBadgeInto(badgeSlot, currentUri, currentMode, currentFilename);
    headingRow.appendChild(badgeSlot);
    controlsCol.appendChild(headingRow);

    if (currentUri && currentMode === 'embedded' && currentSizeKb > 250) {
      const sizeWarn = document.createElement('div');
      sizeWarn.className = 'mi-dropzone-size-warning';
      sizeWarn.setAttribute('role', 'status');
      const warnText = document.createElement('span');
      warnText.textContent = `Large embedded cover (${currentSizeKb} KB) may bloat single-file wikis.`;
      sizeWarn.appendChild(warnText);

      const optimizeBtn = document.createElement(
        'button',
      ) as unknown as HTMLButtonElement;
      optimizeBtn.type = 'button';
      optimizeBtn.className = 'mi-btn mi-btn-sm';
      optimizeBtn.textContent = 'Optimize Cover (max 600px)';
      optimizeBtn.addEventListener('click', () => {
        this.optimizeDataUrl(currentUri, (optimizedUrl, newSizeKb) => {
          this.wiki.setText(
            `${this.statePrefix}/cover-uri`,
            'text',
            undefined,
            optimizedUrl,
          );
          this.wiki.setText(
            `${this.statePrefix}/cover-mode`,
            'text',
            undefined,
            'embedded',
          );
          this.wiki.setText(
            `${this.statePrefix}/cover-size-kb`,
            'text',
            undefined,
            String(newSizeKb),
          );
          this.wiki.setText(
            `${this.statePrefix}/cover-filename`,
            'text',
            undefined,
            `optimized, ${newSizeKb} KB`,
          );
        });
      });
      sizeWarn.appendChild(optimizeBtn);
      controlsCol.appendChild(sizeWarn);
    }

    const buttonRow = document.createElement('div');
    buttonRow.className = 'mi-dropzone-btn-row';

    const chooseButton = document.createElement(
      'button',
    ) as unknown as HTMLButtonElement;
    chooseButton.type = 'button';
    chooseButton.className = 'mi-btn mi-btn-sm';
    chooseButton.textContent = 'Choose Image / Photo';
    chooseButton.addEventListener('click', () => {
      fileInput.click();
    });
    buttonRow.appendChild(chooseButton);

    if (currentUri) {
      const clearButton = document.createElement(
        'button',
      ) as unknown as HTMLButtonElement;
      clearButton.type = 'button';
      clearButton.className = 'mi-btn mi-btn-sm';
      clearButton.textContent = 'Remove Cover';
      clearButton.addEventListener('click', () => {
        this.wiki.deleteTiddler(`${this.statePrefix}/cover-uri`);
        this.wiki.deleteTiddler(`${this.statePrefix}/cover-filename`);
        this.wiki.deleteTiddler(`${this.statePrefix}/cover-size-kb`);
        this.wiki.setText(
          `${this.statePrefix}/cover-mode`,
          'text',
          undefined,
          'external-uri',
        );
      });
      buttonRow.appendChild(clearButton);
    }
    controlsCol.appendChild(buttonRow);

    const uriInput = document.createElement(
      'input',
    ) as unknown as HTMLInputElement;
    uriInput.type = 'url';
    uriInput.className = 'mi-input mi-input-sm mi-dropzone-uri-input';
    uriInput.placeholder =
      'Or paste external image URL / _canonical_uri path (https://... or ./files/cover.jpg)';
    uriInput.value = currentUri.startsWith('data:') ? '' : currentUri;
    uriInput.addEventListener('input', () => {
      const value = uriInput.value.trim();
      this.wiki.setText(
        `${this.statePrefix}/cover-uri`,
        'text',
        undefined,
        value,
      );
      this.wiki.setText(
        `${this.statePrefix}/cover-mode`,
        'text',
        undefined,
        'external-uri',
      );
      this.wiki.deleteTiddler(`${this.statePrefix}/cover-filename`);
      this.wiki.deleteTiddler(`${this.statePrefix}/cover-size-kb`);
    });
    controlsCol.appendChild(uriInput);
    this.uriInputEl = uriInput;

    const handleImageFile = (file: File) => {
      if (!file || !file.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        const sizeKb = Math.max(1, Math.round(file.size / 1024));
        this.wiki.setText(
          `${this.statePrefix}/cover-uri`,
          'text',
          undefined,
          dataUrl,
        );
        this.wiki.setText(
          `${this.statePrefix}/cover-mode`,
          'text',
          undefined,
          'embedded',
        );
        this.wiki.setText(
          `${this.statePrefix}/cover-size-kb`,
          'text',
          undefined,
          String(sizeKb),
        );
        this.wiki.setText(
          `${this.statePrefix}/cover-filename`,
          'text',
          undefined,
          `${file.name || 'pasted-image'}, ${sizeKb} KB`,
        );
      };
      reader.readAsDataURL(file);
    };

    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0];
      if (file) handleImageFile(file);
    });

    const setDragActive = (active: boolean) => {
      if (active) dropzone.classList.add('mi-dropzone-active');
      else dropzone.classList.remove('mi-dropzone-active');
    };

    dropzone.addEventListener('dragenter', (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragActive(true);
    });
    dropzone.addEventListener('dragover', (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragActive(true);
    });
    dropzone.addEventListener('dragleave', (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragActive(false);
    });
    dropzone.addEventListener('dragend', () => setDragActive(false));
    dropzone.addEventListener('drop', (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragActive(false);
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        handleImageFile(e.dataTransfer.files[0]);
        return;
      }
      const droppedUri =
        e.dataTransfer?.getData('text/uri-list') ||
        e.dataTransfer?.getData('text/plain') ||
        '';
      if (
        droppedUri &&
        (droppedUri.startsWith('http') ||
          droppedUri.startsWith('./') ||
          droppedUri.startsWith('/'))
      ) {
        this.wiki.setText(
          `${this.statePrefix}/cover-uri`,
          'text',
          undefined,
          droppedUri.trim(),
        );
        this.wiki.setText(
          `${this.statePrefix}/cover-mode`,
          'text',
          undefined,
          'external-uri',
        );
      }
    });

    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let index = 0; index < items.length; index++) {
        const item = items[index];
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            handleImageFile(blob);
            return;
          }
        }
      }
      if (e.target === dropzone) {
        const pastedText = e.clipboardData?.getData('text/plain') || '';
        if (
          pastedText &&
          (pastedText.startsWith('http://') ||
            pastedText.startsWith('https://'))
        ) {
          this.wiki.setText(
            `${this.statePrefix}/cover-uri`,
            'text',
            undefined,
            pastedText.trim(),
          );
          this.wiki.setText(
            `${this.statePrefix}/cover-mode`,
            'text',
            undefined,
            'external-uri',
          );
        }
      }
    };
    dropzone.addEventListener('paste', handlePaste);
    const manualCard = parent.closest
      ? parent.closest('.mi-manual-card')
      : null;
    if (manualCard) {
      manualCard.addEventListener('paste', handlePaste as EventListener);
    }
  }

  refresh(changedTiddlers: IChangedTiddlers) {
    const changedAttributes = this.computeAttributes();
    const uriChanged = Boolean(
      changedTiddlers[`${this.statePrefix}/cover-uri`],
    );
    const modeChanged = Boolean(
      changedTiddlers[`${this.statePrefix}/cover-mode`],
    );
    const filenameChanged = Boolean(
      changedTiddlers[`${this.statePrefix}/cover-filename`],
    );
    const sizeChanged = Boolean(
      changedTiddlers[`${this.statePrefix}/cover-size-kb`],
    );

    if (Object.keys(changedAttributes).length > 0) {
      this.refreshSelf();
      return true;
    }

    if (uriChanged || modeChanged || filenameChanged || sizeChanged) {
      if (
        this.uriInputEl &&
        this.document &&
        (this.document as any).activeElement === this.uriInputEl
      ) {
        const currentUri = (
          this.wiki.getTiddlerText(`${this.statePrefix}/cover-uri`, '') || ''
        ).trim();
        const currentMode = (
          this.wiki.getTiddlerText(
            `${this.statePrefix}/cover-mode`,
            'external-uri',
          ) || 'external-uri'
        ).trim();
        const currentFilename = (
          this.wiki.getTiddlerText(`${this.statePrefix}/cover-filename`, '') ||
          ''
        ).trim();
        if (this.previewColEl)
          this.renderPreviewInto(this.previewColEl, currentUri);
        if (this.badgeSlotEl)
          this.renderBadgeInto(
            this.badgeSlotEl,
            currentUri,
            currentMode,
            currentFilename,
          );
        return false;
      }
      this.refreshSelf();
      return true;
    }
    return false;
  }
}

declare let exports: {
  MediaImporter: typeof MediaImporterUiWidget;
  MediaImporterResults: typeof MediaImporterResultsWidget;
  MediaImporterInspector: typeof MediaImporterInspectorWidget;
  MediaImporterStageEditor: typeof MediaImporterStageEditorWidget;
  MediaCoverDropzone: typeof MediaCoverDropzoneWidget;
};

exports.MediaImporter = MediaImporterUiWidget;
exports.MediaImporterResults = MediaImporterResultsWidget;
exports.MediaImporterInspector = MediaImporterInspectorWidget;
exports.MediaImporterStageEditor = MediaImporterStageEditorWidget;
exports.MediaCoverDropzone = MediaCoverDropzoneWidget;
