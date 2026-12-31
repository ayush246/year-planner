/// <reference path="../pb_data/types.d.ts" />

// Calendars that people share, and the plans, notices and tag colours in them.
migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users');
    const member = '@request.auth.id != "" && members.id ?= @request.auth.id';
    const inside = '@request.auth.id != "" && calendar.members.id ?= @request.auth.id';

    const calendars = new Collection({
      type: 'base',
      name: 'calendars',
      listRule: member,
      viewRule: member,
      // Made, joined and left through pb_hooks/planner.pb.js only.
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { type: 'text', name: 'name', required: true, max: 60 },
        { type: 'text', name: 'code', required: true },
        { type: 'relation', name: 'members', collectionId: users.id, maxSelect: 200 },
        { type: 'autodate', name: 'created', onCreate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_calendar_code ON calendars (code)'],
    });
    app.save(calendars);

    const items = new Collection({
      type: 'base',
      name: 'items',
      listRule: inside,
      viewRule: inside,
      createRule: inside,
      // An item never moves to another calendar.
      updateRule: `${inside} && @request.body.calendar:isset = false && @request.body.key:isset = false`,
      // Deleted items stay behind, marked, so that other devices hear about it.
      deleteRule: null,
      fields: [
        {
          type: 'relation',
          name: 'calendar',
          collectionId: calendars.id,
          required: true,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { type: 'text', name: 'key', required: true, max: 200 },
        { type: 'json', name: 'data', maxSize: 200000 },
        { type: 'bool', name: 'deleted' },
        { type: 'autodate', name: 'updated', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_item_key ON items (calendar, key)',
        'CREATE INDEX idx_item_updated ON items (calendar, updated)',
      ],
    });
    app.save(items);
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId('items'));
    app.delete(app.findCollectionByNameOrId('calendars'));
  },
);
