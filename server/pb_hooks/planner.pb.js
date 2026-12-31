/// <reference path="../pb_data/types.d.ts" />

/** Lets the page find out that it is served by a sync server. */
routerAdd('GET', '/api/planner/hello', (e) => e.json(200, { planner: true }));

routerAdd(
  'POST',
  '/api/planner/create',
  (e) => {
    const { name } = e.requestInfo().body;
    const calendar = new Record($app.findCollectionByNameOrId('calendars'), {
      name: String(name || '').trim(),
      // Without letters that look like others.
      code: $security.randomStringWithAlphabet(12, 'abcdefghjkmnpqrstuvwxyz23456789'),
      members: [e.auth.id],
    });
    $app.save(calendar);
    return e.json(200, { id: calendar.id, name: calendar.get('name'), code: calendar.get('code') });
  },
  $apis.requireAuth('users'),
);

routerAdd(
  'POST',
  '/api/planner/join',
  (e) => {
    const code = String(e.requestInfo().body.code || '')
      .trim()
      .toLowerCase();
    let calendar;
    // Reading and saving have to be one step, or people who join at the same time undo each other.
    $app.runInTransaction((tx) => {
      try {
        calendar = tx.findFirstRecordByData('calendars', 'code', code);
      } catch {
        throw new BadRequestError('', { code: new ValidationError('unknown', 'No such code.') });
      }
      calendar.set('members+', e.auth.id);
      tx.save(calendar);
    });
    return e.json(200, { id: calendar.id, name: calendar.get('name'), code: calendar.get('code') });
  },
  $apis.requireAuth('users'),
);

/** The last to leave takes the calendar with them. */
routerAdd(
  'POST',
  '/api/planner/leave',
  (e) => {
    const id = String(e.requestInfo().body.calendar || '');
    $app.runInTransaction((tx) => {
      let calendar;
      try {
        calendar = tx.findRecordById('calendars', id);
      } catch {
        return;
      }
      const members = calendar.getStringSlice('members');
      if (!members.includes(e.auth.id)) return;
      if (members.length === 1) return tx.delete(calendar);
      calendar.set('members-', e.auth.id);
      tx.save(calendar);
    });
    return e.json(200, {});
  },
  $apis.requireAuth('users'),
);
