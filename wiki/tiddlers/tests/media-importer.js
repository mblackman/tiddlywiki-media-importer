describe('Media Importer UI & Workflow', function () {
  it('renders MediaImporter search results with batch queue and post-import actions', function () {
    $tw.wiki.addTiddler(
      new $tw.Tiddler({
        title: '$:/temp/search/result/00',
        tags: 'SearchResult',
        draft_title: 'Blood Meridian',
        draft_year: '1985',
        draft_author: '[[Cormac McCarthy]]',
        draft_cover: 'https://covers.openlibrary.org/b/id/419991-L.jpg',
      }),
    );
    $tw.wiki.addTiddler(
      new $tw.Tiddler({
        title: '$:/temp/search/result/01',
        tags: 'SearchResult',
        draft_title: 'Suttree',
        draft_year: '1979',
        draft_author: '[[Cormac McCarthy]]',
        draft_cover: '',
        batch_selected: 'yes',
      }),
    );
    $tw.wiki.setText('$:/state/Book-search', 'text', null, 'done');

    const html = $tw.wiki.renderTiddler(
      'text/html',
      '$:/plugins/mblackman/media-importer/ui',
    );
    expect(html).toContain('Import Selected (1)');
    expect(html).toContain('↗ Jump to Media');
    expect(html).toContain('+ Log Today');
    expect(html).not.toContain('Copy [[Link]]');
    expect(html).toContain('Customize');

    // Clean up temporary search state
    $tw.wiki.deleteTiddler('$:/temp/search/result/00');
    $tw.wiki.deleteTiddler('$:/temp/search/result/01');
    $tw.wiki.deleteTiddler('$:/state/Book-search');
  });

  it('renders ViewTemplate without whitespace concatenation bugs or duplicate h1', function () {
    const html = $tw.wiki.renderTiddler(
      'text/html',
      '$:/core/ui/ViewTemplate/body/default',
      { variables: { currentTiddler: 'Blood Meridian (1985)' } },
    );
    const tplHtml = $tw.wiki.renderTiddler(
      'text/html',
      '$:/plugins/mblackman/media-importer/view-template',
      { variables: { currentTiddler: 'Blood Meridian (1985)' } },
    );
    expect(tplHtml).toContain('OpenLibraryAPI Score');
    expect(tplHtml).not.toContain('OpenLibraryAPIScore');
    expect(tplHtml).toContain('View on OpenLibraryAPI ↗');
    expect(tplHtml).toContain('External Cover URI');
    expect(tplHtml).toContain('Copy [[Link]]');
    expect(tplHtml).not.toContain('<h1');
    expect(html).toBeDefined();
  });

  it('renders MediaLibrary with top header, search box, and mobile filter toggle', function () {
    const libHtml = $tw.wiki.renderTiddler(
      'text/html',
      '$:/plugins/mblackman/media-importer/ui/media-library',
    );
    expect(libHtml).toContain('Media Library');
    expect(libHtml).toContain('+ Import Media');
    expect(libHtml).toContain('Filters &amp; Sort');
    expect(libHtml).toContain('Blood Meridian (1985)');
  });

  it('preserves the search input DOM node after switching media type, typing, and receiving search results', function () {
    const parser = $tw.wiki.parseTiddler(
      '$:/plugins/mblackman/media-importer/ui',
    );
    const widgetNode = $tw.wiki.makeWidget(parser, {
      document: $tw.fakeDocument,
    });
    const container = $tw.fakeDocument.createElement('div');
    widgetNode.render(container, null);

    // 1. Switch media type from Book to Movie
    $tw.wiki.setText('$:/state/media-importer-selected', 'text', null, 'Movie');
    widgetNode.refresh({
      '$:/state/media-importer-selected': { modified: true },
    });

    const findSearchInput = function (node) {
      if (!node) return null;
      if (
        node.tag === 'input' &&
        node.attributes &&
        String(node.attributes.class || '').indexOf(
          'mi-unified-search-input',
        ) !== -1
      ) {
        return node;
      }
      const children = node.childNodes || [];
      for (let i = 0; i < children.length; i++) {
        const found = findSearchInput(children[i]);
        if (found) return found;
      }
      return null;
    };

    const inputAfterSwitch = findSearchInput(container);
    expect(Boolean(inputAfterSwitch)).toBe(true);

    // 2. Simulate typing into the search box (debounced update to $:/temp/media-importer/search-input)
    $tw.wiki.setText(
      '$:/temp/media-importer/search-input',
      'text',
      null,
      'Inception',
    );
    widgetNode.refresh({
      '$:/temp/media-importer/search-input': { modified: true },
    });

    const inputAfterTyping = findSearchInput(container);
    expect(inputAfterTyping === inputAfterSwitch).toBe(true);

    // 3. Simulate async search state transitions (loading -> done + result tiddlers arriving)
    $tw.wiki.setText('$:/state/Movie-search', 'text', null, 'loading');
    widgetNode.refresh({ '$:/state/Movie-search': { modified: true } });
    expect(findSearchInput(container) === inputAfterSwitch).toBe(true);

    $tw.wiki.addTiddler(
      new $tw.Tiddler({
        title: '$:/temp/search/movie/00',
        tags: 'MovieSearchResult',
        draft_title: 'Inception',
        draft_year: '2010',
      }),
    );
    $tw.wiki.setText('$:/state/Movie-search', 'text', null, 'done');
    widgetNode.refresh({
      '$:/temp/search/movie/00': { modified: true },
      '$:/state/Movie-search': { modified: true },
    });

    const inputAfterResults = findSearchInput(container);
    expect(inputAfterResults === inputAfterSwitch).toBe(true);

    // Clean up temporary state
    $tw.wiki.deleteTiddler('$:/temp/search/movie/00');
    $tw.wiki.deleteTiddler('$:/state/Movie-search');
    $tw.wiki.deleteTiddler('$:/temp/media-importer/search-input');
    $tw.wiki.deleteTiddler('$:/state/media-importer-selected');
  });

  it('supports Music search results and Music view template rendering', function () {
    $tw.wiki.setText('$:/state/media-importer-selected', 'text', null, 'Music');
    $tw.wiki.addTiddler(
      new $tw.Tiddler({
        title: '$:/temp/search/music-result/00',
        tags: 'MusicSearchResult',
        draft_title: 'OK Computer',
        draft_year: '1997',
        draft_artist: '[[Radiohead]]',
        draft_cover:
          'https://coverartarchive.org/release-group/b1392450-e666-3926-a536-22c65f834433/front-250',
      }),
    );
    $tw.wiki.setText('$:/state/Music-search', 'text', null, 'done');

    const uiHtml = $tw.wiki.renderTiddler(
      'text/html',
      '$:/plugins/mblackman/media-importer/ui',
    );
    expect(uiHtml).toContain('OK Computer');
    expect(uiHtml).toContain('By Radiohead');

    // Create an imported Music tiddler and verify its ViewTemplate
    $tw.wiki.addTiddler(
      new $tw.Tiddler({
        title: 'OK Computer (1997)',
        englishTitle: 'OK Computer',
        year: '1997',
        releaseDate: '1997-05-21',
        dataSource: 'MusicBrainz',
        url: 'https://musicbrainz.org/release-group/b1392450-e666-3926-a536-22c65f834433',
        id: 'b1392450-e666-3926-a536-22c65f834433',
        artist: '[[Radiohead]]',
        releaseType: 'Album',
        tracks: '12',
        label: '[[EMI]]',
        genres: '[[alternative rock]] [[art rock]]',
        onlineRating: '4.6',
        image:
          'https://coverartarchive.org/release-group/b1392450-e666-3926-a536-22c65f834433/front-500',
        status: 'Backlog',
        tags: '$:/tags/media-importer/Media',
        'media-type': 'Music',
        plot: 'Tracklist:\n1. Airbag\n2. Paranoid Android',
      }),
    );

    const tplHtml = $tw.wiki.renderTiddler(
      'text/html',
      '$:/plugins/mblackman/media-importer/view-template',
      { variables: { currentTiddler: 'OK Computer (1997)' } },
    );
    expect(tplHtml).toContain('MusicBrainz Score');
    expect(tplHtml).toContain('View on MusicBrainz ↗');
    expect(tplHtml).toContain('Radiohead');
    expect(tplHtml).toContain('Album');
    expect(tplHtml).toContain('12');
    expect(tplHtml).toContain('EMI');
    expect(tplHtml).toContain('Listening &amp; Review History');
    expect(tplHtml).toContain('Date Listened');

    // Clean up
    $tw.wiki.deleteTiddler('$:/temp/search/music-result/00');
    $tw.wiki.deleteTiddler('$:/state/Music-search');
    $tw.wiki.deleteTiddler('$:/state/media-importer-selected');
    $tw.wiki.deleteTiddler('OK Computer (1997)');
  });

  it('supports MediaBacklog ranking, spotlight pick, and start-now workflow', function () {
    $tw.wiki.setText(
      '$:/state/mblackman/media-importer/backlog/type',
      'text',
      null,
      'Book',
    );
    const parser = $tw.wiki.parseTiddler(
      '$:/plugins/mblackman/media-importer/ui/media-backlog',
    );
    const widgetNode = $tw.wiki.makeWidget(parser, {
      document: $tw.fakeDocument,
    });
    const container = $tw.fakeDocument.createElement('div');
    widgetNode.render(container, null);

    const backlogHtml = $tw.wiki.renderTiddler(
      'text/html',
      '$:/plugins/mblackman/media-importer/ui/media-backlog',
    );
    expect(backlogHtml).toContain('Media Backlog');
    expect(backlogHtml).toContain('Pick Next For Me');
    expect(backlogHtml).not.toMatch(/mi-segmented-pill[^>]*>All\s*\(/);
    expect(backlogHtml).toContain('Book (5)');
    expect(backlogHtml).toContain('Blood Meridian (1985)');
    expect(backlogHtml).toContain('Infinite Jest (1996)');

    // 1. Move "The Road (2006)" to #1 (Top of Queue)
    const backlogWidget = widgetNode.children[0];
    backlogWidget.dispatchEvent({
      type: 'mi-backlog-move-top',
      param: 'The Road (2006)',
    });
    expect($tw.wiki.getTiddler('The Road (2006)').fields['backlog-rank']).toBe(
      '1',
    );
    expect(
      $tw.wiki.getTiddler('Blood Meridian (1985)').fields['backlog-rank'],
    ).toBe('2');

    // 2. Move "The Road (2006)" down one spot (#1 -> #2)
    backlogWidget.dispatchEvent({
      type: 'mi-backlog-move-down',
      param: 'The Road (2006)',
    });
    expect(
      $tw.wiki.getTiddler('Blood Meridian (1985)').fields['backlog-rank'],
    ).toBe('1');
    expect($tw.wiki.getTiddler('The Road (2006)').fields['backlog-rank']).toBe(
      '2',
    );

    // 3. Move "Grendel (1971)" to #1 and verify Pick Next recommender selects from top-ranked items
    backlogWidget.dispatchEvent({
      type: 'mi-backlog-move-top',
      param: 'Grendel (1971)',
    });
    expect($tw.wiki.getTiddler('Grendel (1971)').fields['backlog-rank']).toBe(
      '1',
    );

    backlogWidget.dispatchEvent({
      type: 'mi-backlog-pick-next',
    });
    const picked = $tw.wiki.getTiddlerText(
      '$:/temp/mblackman/media-importer/backlog/spotlight',
    );
    expect([
      'Grendel (1971)',
      'Blood Meridian (1985)',
      'The Road (2006)',
    ]).toContain(picked);

    // 4. Start "Grendel (1971)" now -> transitions to Active and logs today
    backlogWidget.dispatchEvent({
      type: 'mi-backlog-start-now',
      param: 'Grendel (1971)',
    });
    expect($tw.wiki.getTiddler('Grendel (1971)').fields.status).toBe('Active');

    // Clean up test mutations
    for (const t of [
      'Blood Meridian (1985)',
      "Gravity's Rainbow (1973)",
      'Grendel (1971)',
      'Infinite Jest (1996)',
      'The Road (2006)',
    ]) {
      const tid = $tw.wiki.getTiddler(t);
      if (tid) {
        $tw.wiki.addTiddler(
          new $tw.Tiddler(tid, {
            status: 'Backlog',
            'backlog-rank': undefined,
          }),
        );
      }
    }
    $tw.wiki.deleteTiddler(
      '$:/temp/mblackman/media-importer/backlog/spotlight',
    );
    $tw.wiki.deleteTiddler('$:/state/mblackman/media-importer/backlog/sort');
    $tw.wiki.deleteTiddler('$:/state/mblackman/media-importer/backlog/type');
  });

  it('excludes All option from backlog dashboard and scopes ranks per media type', function () {
    // 1. When type is unset or stale 'All', defaults to populated type without 'All' pill
    $tw.wiki.setText(
      '$:/state/mblackman/media-importer/backlog/type',
      'text',
      null,
      'All',
    );
    let html = $tw.wiki.renderTiddler(
      'text/html',
      '$:/plugins/mblackman/media-importer/ui/media-backlog',
    );
    expect(html).not.toMatch(/mi-segmented-pill[^>]*>All\s*\(/);
    expect(html).toContain('Book (5)');
    expect(html).toContain('Manga (3)');
    expect(html).toContain('Blood Meridian (1985)');
    expect(html).not.toContain('BEASTARS (2016)');

    // 2. Switching to Manga renders only manga and isolates rank numbers
    $tw.wiki.setText(
      '$:/state/mblackman/media-importer/backlog/type',
      'text',
      null,
      'Manga',
    );
    html = $tw.wiki.renderTiddler(
      'text/html',
      '$:/plugins/mblackman/media-importer/ui/media-backlog',
    );
    expect(html).toContain('BEASTARS (2016)');
    expect(html).toContain('Berserk (1989)');
    expect(html).toContain('Goodnight Punpun (2007)');
    expect(html).not.toContain('Blood Meridian (1985)');

    // 3. Switching to an empty media type shows type-specific empty state
    $tw.wiki.setText(
      '$:/state/mblackman/media-importer/backlog/type',
      'text',
      null,
      'Movie',
    );
    html = $tw.wiki.renderTiddler(
      'text/html',
      '$:/plugins/mblackman/media-importer/ui/media-backlog',
    );
    expect(html).toContain('Your Movie backlog is empty!');
    expect(html).toContain(
      'Import movies to start building and ranking your queue.',
    );

    $tw.wiki.deleteTiddler('$:/state/mblackman/media-importer/backlog/type');
  });

  it('preserves input DOM node when typing in inline Stage/Customize drawer', function () {
    $tw.wiki.addTiddler(
      new $tw.Tiddler({
        title: '$:/temp/search/result/00',
        tags: 'SearchResult',
        draft_title: 'Suttree',
        draft_year: '1979',
        draft_id: '/works/OL99999W',
        draft_author: '[[Cormac McCarthy]]',
      }),
    );
    $tw.wiki.setText('$:/state/Book-search', 'text', null, 'done');
    $tw.wiki.setText(
      '$:/temp/media-importer/stage-open/$:/temp/search/result/00',
      'text',
      null,
      'yes',
    );

    const parser = $tw.wiki.parseTiddler(
      '$:/plugins/mblackman/media-importer/ui',
    );
    const widgetNode = $tw.wiki.makeWidget(parser, {
      document: $tw.fakeDocument,
    });
    const container = $tw.fakeDocument.createElement('div');
    widgetNode.render(container, null);

    const findStageInput = function (node) {
      if (!node) return null;
      if (
        node.tag === 'input' &&
        node.attributes &&
        String(node.attributes.class || '').indexOf('mi-stage-title-input') !==
          -1
      ) {
        return node;
      }
      const children = node.childNodes || [];
      for (let i = 0; i < children.length; i++) {
        const found = findStageInput(children[i]);
        if (found) return found;
      }
      return null;
    };

    const inputBefore = findStageInput(container);
    expect(Boolean(inputBefore)).toBe(true);

    // Typing into isolated stage state must not destroy the input DOM node
    const stageStateTitle =
      '$:/temp/media-importer/stage/$:/temp/search/result/00/title';
    $tw.wiki.setText(stageStateTitle, 'text', null, 'Suttree Custom');
    widgetNode.refresh({ [stageStateTitle]: { modified: true } });

    const inputAfter = findStageInput(container);
    expect(inputAfter === inputBefore).toBe(true);

    $tw.wiki.deleteTiddler('$:/temp/search/result/00');
    $tw.wiki.deleteTiddler('$:/state/Book-search');
    $tw.wiki.deleteTiddler(
      '$:/temp/media-importer/stage-open/$:/temp/search/result/00',
    );
    $tw.wiki.deleteTiddler(stageStateTitle);
  });

  it('detects duplicates by (media-type, id) regardless of title and excludes imported items from Select All', function () {
    $tw.wiki.addTiddler(
      new $tw.Tiddler({
        title: 'Custom Renamed Book',
        'media-type': 'Book',
        id: '/works/OL12345W',
        dataSource: 'OpenLibraryAPI',
        status: 'Completed',
        tags: '$:/tags/media-importer/Media',
      }),
    );
    $tw.wiki.addTiddler(
      new $tw.Tiddler({
        title: '$:/temp/search/result/00',
        tags: 'SearchResult',
        draft_title: 'Original Title',
        draft_year: '2020',
        draft_id: '/works/OL12345W',
      }),
    );
    $tw.wiki.addTiddler(
      new $tw.Tiddler({
        title: '$:/temp/search/result/01',
        tags: 'SearchResult',
        draft_title: 'Brand New Book',
        draft_year: '2024',
        draft_id: '/works/OL67890W',
      }),
    );
    $tw.wiki.setText('$:/state/Book-search', 'text', null, 'done');
    $tw.wiki.setText('$:/temp/media-importer/batch-mode', 'text', null, 'yes');

    const parser = $tw.wiki.parseTiddler(
      '$:/plugins/mblackman/media-importer/ui',
    );
    const widgetNode = $tw.wiki.makeWidget(parser, {
      document: $tw.fakeDocument,
    });
    const container = $tw.fakeDocument.createElement('div');
    widgetNode.render(container, null);

    const html = $tw.wiki.renderTiddler(
      'text/html',
      '$:/plugins/mblackman/media-importer/ui',
    );
    expect(html).toContain('In Library');
    expect(html).toContain('Custom Renamed Book');

    // Trigger ui-select-all-batch on MediaImporter widget
    const findWidget = function (w, typeName) {
      if (!w) return null;
      if (w.parseTreeNode && w.parseTreeNode.type === typeName) return w;
      for (let i = 0; i < (w.children || []).length; i++) {
        const found = findWidget(w.children[i], typeName);
        if (found) return found;
      }
      return null;
    };
    const importerWidget = findWidget(widgetNode, 'MediaImporter');
    expect(Boolean(importerWidget)).toBe(true);
    importerWidget.dispatchEvent({ type: 'ui-select-all-batch' });

    expect(
      $tw.wiki.getTiddler('$:/temp/search/result/00').fields['batch_selected'],
    ).not.toBe('yes');
    expect(
      $tw.wiki.getTiddler('$:/temp/search/result/01').fields['batch_selected'],
    ).toBe('yes');

    $tw.wiki.deleteTiddler('Custom Renamed Book');
    $tw.wiki.deleteTiddler('$:/temp/search/result/00');
    $tw.wiki.deleteTiddler('$:/temp/search/result/01');
    $tw.wiki.deleteTiddler('$:/state/Book-search');
    $tw.wiki.deleteTiddler('$:/temp/media-importer/batch-mode');
  });

  it('formats MediaPicker default date with zero-padded YYYY-0MM-0DD', function () {
    const parser = $tw.wiki.parseText(
      'text/vnd.tiddlywiki',
      '<$MediaPicker />',
    );
    const widgetNode = $tw.wiki.makeWidget(parser, {
      document: $tw.fakeDocument,
    });
    const container = $tw.fakeDocument.createElement('div');
    widgetNode.render(container, null);

    const pickerWidget = widgetNode.children[0].children[0];
    const dateStr = pickerWidget.getDate();
    expect(dateStr).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('renders ISO releaseDate accurately, uses embedded cover badge class, and hides unknown fields in ViewTemplate', function () {
    $tw.wiki.addTiddler(
      new $tw.Tiddler({
        title: 'Test Album (1997)',
        'media-type': 'Book',
        year: '1997',
        releaseDate: '1997-05-21',
        pages: 'unknown',
        isbn: 'unknown',
        author: '[[Test Author]]',
        image: 'data:image/png;base64,AAAA',
        tags: '$:/tags/media-importer/Media',
      }),
    );

    const tplHtml = $tw.wiki.renderTiddler(
      'text/html',
      '$:/plugins/mblackman/media-importer/view-template',
      { variables: { currentTiddler: 'Test Album (1997)' } },
    );
    expect(tplHtml).not.toContain('5 December 1997');
    expect(tplHtml).toContain('1997-05-21');
    expect(tplHtml).toContain('mi-storage-badge-embedded');
    expect(tplHtml).not.toContain('>unknown<');

    $tw.wiki.deleteTiddler('Test Album (1997)');
  });

  it('provides a PageControls toolbar button for Media Importer and preserves filtered backlog ranks', function () {
    const toolbarTid = $tw.wiki.getTiddler(
      '$:/plugins/mblackman/media-importer/ui/toolbar-media-importer',
    );
    expect(Boolean(toolbarTid)).toBe(true);
    expect(toolbarTid.hasTag('$:/tags/PageControls')).toBe(true);

    // Backlog filtered reorder must not collide with hidden items' ranks
    $tw.wiki.setText(
      '$:/state/mblackman/media-importer/backlog/type',
      'text',
      null,
      'Book',
    );
    const parser = $tw.wiki.parseTiddler(
      '$:/plugins/mblackman/media-importer/ui/media-backlog',
    );
    const widgetNode = $tw.wiki.makeWidget(parser, {
      document: $tw.fakeDocument,
    });
    const container = $tw.fakeDocument.createElement('div');
    widgetNode.render(container, null);
    const backlogWidget = widgetNode.children[0];

    // Normalize initial ranks 1..5 across all 5 books
    backlogWidget.dispatchEvent({ type: 'mi-backlog-normalize-ranks' });
    // Filter to just 2 books via search that matches "The Road" and "Grendel" -> use a single title or author?
    // "Blood Meridian" & "The Road" are both Cormac McCarthy!
    $tw.wiki.setText(
      '$:/temp/mblackman/media-importer/search/backlog',
      'text',
      null,
      'McCarthy',
    );
    backlogWidget.dispatchEvent({
      type: 'mi-backlog-move-top',
      param: 'The Road (2006)',
    });

    const allBooks = [
      'Blood Meridian (1985)',
      "Gravity's Rainbow (1973)",
      'Grendel (1971)',
      'Infinite Jest (1996)',
      'The Road (2006)',
    ];
    const ranks = allBooks.map(
      t => $tw.wiki.getTiddler(t).fields['backlog-rank'],
    );
    expect(new Set(ranks).size).toBe(5);

    $tw.wiki.deleteTiddler('$:/temp/mblackman/media-importer/search/backlog');
    $tw.wiki.deleteTiddler('$:/state/mblackman/media-importer/backlog/type');
    $tw.wiki.deleteTiddler('$:/state/mblackman/media-importer/backlog/sort');
    for (const t of allBooks) {
      const tid = $tw.wiki.getTiddler(t);
      if (tid)
        $tw.wiki.addTiddler(
          new $tw.Tiddler(tid, { 'backlog-rank': undefined }),
        );
    }
  });

  it('renders P2 Split-Pane Inspector with live preview, isolated editable fields, and MusicBrainz explicit details button', function () {
    $tw.wiki.setText('$:/state/media-importer-selected', 'text', null, 'Music');
    $tw.wiki.addTiddler(
      new $tw.Tiddler({
        title: '$:/temp/search/music-result/00',
        tags: 'MusicSearchResult',
        draft_title: 'Kid A',
        draft_year: '2000',
        draft_id: 'mb-kid-a-id',
        draft_artist: '[[Radiohead]]',
        draft_release_type: 'Album',
      }),
    );
    $tw.wiki.setText('$:/state/Music-search', 'text', null, 'done');
    $tw.wiki.setText(
      '$:/temp/media-importer/selected-result',
      'text',
      null,
      '$:/temp/search/music-result/00',
    );

    const html = $tw.wiki.renderTiddler(
      'text/html',
      '$:/plugins/mblackman/media-importer/ui',
    );
    expect(html).toContain('mi-studio-split');
    expect(html).toContain('mi-inspector-pane');
    expect(html).toContain('Kid A');
    expect(html).toContain('Load Tracklist &amp; Full Details');
    expect(html).toContain('Import to Library');

    // Clean up
    $tw.wiki.deleteTiddler('$:/temp/search/music-result/00');
    $tw.wiki.deleteTiddler('$:/state/Music-search');
    $tw.wiki.deleteTiddler('$:/temp/media-importer/selected-result');
    $tw.wiki.deleteTiddler('$:/state/media-importer-selected');
  });

  it('renders P2 Metadata Diff Card when inspecting an already-imported item', function () {
    $tw.wiki.setText('$:/state/media-importer-selected', 'text', null, 'Book');
    $tw.wiki.addTiddler(
      new $tw.Tiddler({
        title: '$:/temp/search/result/00',
        tags: 'SearchResult',
        draft_title: 'Blood Meridian',
        draft_year: '1985',
        draft_author: '[[Cormac McCarthy]]',
      }),
    );
    $tw.wiki.setText('$:/state/Book-search', 'text', null, 'done');
    $tw.wiki.setText(
      '$:/temp/media-importer/selected-result',
      'text',
      null,
      '$:/temp/search/result/00',
    );

    const html = $tw.wiki.renderTiddler(
      'text/html',
      '$:/plugins/mblackman/media-importer/ui',
    );
    expect(html).toContain('mi-inspector-diff');
    expect(html).toContain('Replace custom cover image');
    expect(html).toContain('Replace existing plot');

    $tw.wiki.deleteTiddler('$:/temp/search/result/00');
    $tw.wiki.deleteTiddler('$:/state/Book-search');
    $tw.wiki.deleteTiddler('$:/temp/media-importer/selected-result');
    $tw.wiki.deleteTiddler('$:/state/media-importer-selected');
  });

  it('provides P1 Quick-Capture Modal PageTemplate, PageControls modal trigger, and prefix routing', function () {
    const modalTid = $tw.wiki.getTiddler(
      '$:/plugins/mblackman/media-importer/ui/quick-capture-modal',
    );
    expect(Boolean(modalTid)).toBe(true);
    expect(modalTid.hasTag('$:/tags/PageTemplate')).toBe(true);

    const toolbarTid = $tw.wiki.getTiddler(
      '$:/plugins/mblackman/media-importer/ui/toolbar-media-importer',
    );
    expect(toolbarTid.fields.text).toContain(
      '$:/state/media-importer/modal-open',
    );

    // Open modal and verify rendered shell + Open Full Studio link
    $tw.wiki.setText('$:/state/media-importer/modal-open', 'text', null, 'yes');
    const modalHtml = $tw.wiki.renderTiddler(
      'text/html',
      '$:/plugins/mblackman/media-importer/ui/quick-capture-modal',
    );
    expect(modalHtml).toContain('mi-modal-backdrop');
    expect(modalHtml).toContain('Open Full Studio');

    // Prefix routing: "movie: Dune" switches selected type to Movie and strips prefix
    $tw.wiki.setText('$:/state/media-importer-selected', 'text', null, 'Book');
    $tw.wiki.setText(
      '$:/temp/media-importer/search-input',
      'text',
      null,
      'movie: Dune',
    );
    const parser = $tw.wiki.parseTiddler(
      '$:/plugins/mblackman/media-importer/ui',
    );
    const widgetNode = $tw.wiki.makeWidget(parser, {
      document: $tw.fakeDocument,
    });
    const container = $tw.fakeDocument.createElement('div');
    widgetNode.render(container, null);
    const findWidget = function (w, typeName) {
      if (!w) return null;
      if (w.parseTreeNode && w.parseTreeNode.type === typeName) return w;
      for (let i = 0; i < (w.children || []).length; i++) {
        const found = findWidget(w.children[i], typeName);
        if (found) return found;
      }
      return null;
    };
    const importerWidget = findWidget(widgetNode, 'MediaImporter');
    expect(Boolean(importerWidget)).toBe(true);
    importerWidget.dispatchEvent({ type: 'ui-trigger-search' });

    expect($tw.wiki.getTiddlerText('$:/state/media-importer-selected')).toBe(
      'Movie',
    );
    expect($tw.wiki.getTiddlerText('$:/temp/media-importer/search-input')).toBe(
      'Dune',
    );

    // Clean up
    $tw.wiki.deleteTiddler('$:/state/media-importer/modal-open');
    $tw.wiki.deleteTiddler('$:/state/media-importer-selected');
    $tw.wiki.deleteTiddler('$:/temp/media-importer/search-input');
  });
});
