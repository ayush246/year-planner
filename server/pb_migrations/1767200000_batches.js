/// <reference path="../pb_data/types.d.ts" />

// Lets a device send many items in one request, new and changed ones alike.
migrate(
  (app) => {
    const settings = app.settings();
    settings.batch.enabled = true;
    settings.batch.maxRequests = 100;
    settings.batch.timeout = 15;
    app.save(settings);

    const items = app.findCollectionByNameOrId('items');
    items.updateRule =
      '@request.auth.id != "" && calendar.members.id ?= @request.auth.id' +
      // They may be sent along, as long as they stay the same.
      ' && @request.body.calendar:changed = false && @request.body.key:changed = false';
    app.save(items);
  },
  (app) => {
    const settings = app.settings();
    settings.batch.enabled = false;
    app.save(settings);

    const items = app.findCollectionByNameOrId('items');
    items.updateRule =
      '@request.auth.id != "" && calendar.members.id ?= @request.auth.id' +
      ' && @request.body.calendar:isset = false && @request.body.key:isset = false';
    app.save(items);
  },
);
