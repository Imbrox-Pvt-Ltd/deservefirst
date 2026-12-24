/**
 * apps/api · tests/file-folders.e2e.test.mjs
 * Folders of the library over HTTP: made, named, nested, moved into, searched,
 * and deleted with what is in them only when the person was told how much.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { PASSWORD, people } from './people.mjs';
import { skipNote } from './stack.mjs';

const US = 'seed-store-us';
const IN = 'seed-store-in';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const run = Date.now().toString(36);

let api;
let owner;
let elsewhere;
let author;
let reader;

const ok = async (promise, status = 200) => {
  const answer = await promise;
  assert.equal(answer.status, status, JSON.stringify(answer));
  return answer.data;
};
const refused = async (promise, status, reason) => {
  const answer = await promise;
  assert.deepEqual([answer.status, answer.reason], [status, reason]);
};

const folder = (name, parentId = null, person = owner) => ok(person('POST', '/files/folders', { name: `${name} ${run}`, parentId }), 201);
const file = (name, person = owner) =>
  ok(person('POST', '/files/files', { name: `${name}-${run}.png`, mimeType: 'image/png', contentBase64: PNG }), 201);
const open = (id, more = '', person = owner) => ok(person('GET', `/files/library?folder=${id ?? 'root'}${more}`));
const move = (body, person = owner) => person('POST', '/files/move', { fileIds: [], folderIds: [], to: null, ...body });
const ids = (rows) => rows.map(({ id }) => id).sort();

before(async () => {
  if (!OWN_API_WANTED) return void console.log(skipNote('folders', OWN_API_NEEDS));
  api = await startOwnApi('_folders', { MAIL_TRANSPORT: 'memory' });
  const crowd = people(api.url, run);
  owner = await crowd.signIn('dev@acme.test');
  await ok(owner('POST', '/auth/switch-store', { storeId: US }));
  elsewhere = await crowd.signIn('dev@acme.test');
  await ok(elsewhere('POST', '/auth/switch-store', { storeId: IN }));
  author = await crowd.hire(owner, 'author', await crowd.readyMade(owner, 'blog-author'), [US]);
  const { id } = await ok(owner('POST', '/auth/organization/roles', { name: `Reader ${run}`, permissions: ['store.read', 'files.read'] }), 201);
  reader = await crowd.hire(owner, 'reader', id, [US]);
});
after(async () => api?.stop());

describe('folders of the library', { skip: !OWN_API_WANTED, concurrency: 1 }, () => {
  test('a file goes into a folder below another, keeps its address, and is found there', async () => {
    const top = await folder('Top');
    const inner = await folder('Inner', top.id);
    const picture = await file('inside');
    const beside = await file('beside');
    assert.deepEqual(await ok(move({ fileIds: [picture.id], to: inner.id })), { files: 1, folders: 0, to: inner.id });

    const there = await open(inner.id);
    assert.deepEqual([ids(there.items), there.total, there.items[0].folderId], [[picture.id], 1, inner.id]);
    assert.deepEqual(there.path, [{ id: top.id, name: top.name }, { id: inner.id, name: inner.name }]);
    assert.deepEqual([there.items[0].url, there.items[0].version], [picture.url, picture.version]);
    assert.equal((await fetch(picture.url)).status, 200);

    const root = await open(null);
    assert.ok(ids(root.items).includes(beside.id) && !ids(root.items).includes(picture.id));
    const shown = root.folders.find(({ id }) => id === top.id);
    assert.deepEqual([shown.files, shown.folders], [0, 1]);
    assert.ok(!ids(root.folders).includes(inner.id));
    // A picker of one kind limits the files and is no search: the folders stay to be opened.
    const pictures = await open(null, '&only=image');
    assert.ok(ids(pictures.folders).includes(top.id) && ids(pictures.items).includes(beside.id) && !ids(pictures.items).includes(picture.id));
    const documents = await open(null, '&only=document');
    assert.ok(ids(documents.folders).includes(top.id) && !ids(documents.items).includes(beside.id));
    // Asked without a folder, the library is whole, as it always was.
    assert.ok(ids((await ok(owner('GET', '/files/library'))).items).includes(picture.id));

    // A search looks below the open folder, and only there.
    assert.deepEqual(ids((await open(top.id, `&query=${run}`)).items), [picture.id]);
    assert.deepEqual((await open(top.id, '&query=INNER')).folders.map(({ id }) => id), [inner.id]);
    assert.deepEqual(ids((await open(null, `&query=inside-${run}`)).items), [picture.id]);
    assert.deepEqual((await open(null, '&kind=image')).folders, []);

    await ok(move({ fileIds: [picture.id] }));
    assert.equal((await open(inner.id)).total, 0);
    await ok(owner('DELETE', `/files/folders/${top.id}?files=0&folders=1`));
  });

  test('an upload lands in the open folder', async () => {
    const { id } = await folder('Uploads');
    // Bytes as they are, which the shared helper does not send.
    const login = await fetch(`${api.url}/2026-01/auth/login`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'dev@acme.test', password: PASSWORD }),
    });
    const cookieOf = (response) => response.headers.get('set-cookie')?.split(';')[0];
    const switched = await fetch(`${api.url}/2026-01/auth/switch-store`, {
      method: 'POST', headers: { 'content-type': 'application/json', cookie: cookieOf(login) }, body: JSON.stringify({ storeId: US }),
    });
    const upload = async (at) => {
      const response = await fetch(`${api.url}/2026-01/files/uploads?name=a-${run}.png&folder=${at}`, {
        method: 'POST', headers: { 'content-type': 'application/octet-stream', cookie: cookieOf(switched) ?? cookieOf(login) }, body: Buffer.from(PNG, 'base64'),
      });
      const { data, errors } = await response.json();
      return { status: response.status, data, reason: errors?.[0]?.reason };
    };
    const made = await ok(upload(id), 201);
    assert.equal(made.folderId, id);
    assert.deepEqual(ids((await open(id)).items), [made.id]);
    await refused(upload('nowhere'), 404, 'files.folder.error.missing');
    await ok(owner('DELETE', `/files/folders/${id}?files=1&folders=0`));
  });

  test('one name once in one place, and only a name', async () => {
    const one = await folder('Same');
    await refused(owner('POST', '/files/folders', { name: one.name.toUpperCase() }), 409, 'files.folder.error.taken');
    const inside = await folder('Same', one.id);
    await refused(move({ folderIds: [inside.id] }), 409, 'files.folder.error.taken');
    for (const name of ['', ' ', 'a/b', '..', 'x'.repeat(256), 'a\u0000b', undefined]) {
      await refused(owner('POST', '/files/folders', { name }), 422, 'files.folder.error.name');
    }
    const renamed = await ok(owner('PATCH', `/files/folders/${one.id}`, { name: `Été ${run}`, version: one.version }));
    assert.deepEqual([renamed.name, renamed.folders], [`Été ${run}`, 1]);
    await refused(owner('PATCH', `/files/folders/${one.id}`, { name: 'Late', version: one.version }), 409, 'files.folder.error.conflict');
    await ok(owner('DELETE', `/files/folders/${one.id}?files=0&folders=1`));
  });

  test('a folder never goes into itself, also when two people move at once', async () => {
    const a = await folder('A');
    const b = await folder('B', a.id);
    for (const to of [a.id, b.id]) await refused(move({ folderIds: [a.id], to }), 422, 'files.folder.error.inside');
    const c = await folder('C');
    const answers = await Promise.all([move({ folderIds: [a.id], to: c.id }), move({ folderIds: [c.id], to: a.id })]);
    assert.deepEqual(answers.map(({ status }) => status).sort(), [200, 422]);
    const all = await ok(owner('GET', '/files/folders'));
    const top = [a.id, c.id].filter((id) => all.find((row) => row.id === id).parentId === null);
    assert.equal(top.length, 1);
    await ok(owner('DELETE', `/files/folders/${top[0]}?files=0&folders=2`));
  });

  test('"Move and create" makes the folder and moves, or does neither', async () => {
    const picture = await file('together');
    const { to } = await ok(move({ fileIds: [picture.id], newFolder: `New ${run}` }));
    assert.deepEqual(ids((await open(to)).items), [picture.id]);
    const before = (await ok(owner('GET', '/files/folders'))).length;
    await refused(move({ fileIds: [picture.id, 'gone'], newFolder: `Never ${run}` }), 404, 'files.error.missing');
    assert.equal((await ok(owner('GET', '/files/folders'))).length, before);
    await refused(move({}), 422, 'files.error.bulk');
    await ok(owner('DELETE', `/files/folders/${to}?files=1&folders=0`));
  });

  test('deleting takes what is in it, and only what the person was told of', async () => {
    const top = await folder('Going');
    const inner = await folder('Inner', top.id);
    const pictures = [await file('one'), await file('two')];
    await ok(move({ fileIds: [pictures[0].id], to: top.id }));
    await ok(move({ fileIds: [pictures[1].id], to: inner.id }));
    const kept = await file('kept');

    const { files, folders, usedCount, locked } = await ok(owner('GET', `/files/folders/${top.id}/contents`));
    assert.deepEqual([files, folders, usedCount, locked], [2, 1, 0, false]);
    for (const asked of ['', '?files=1&folders=1', '?files=2&folders=0', '?files=x']) {
      await refused(owner('DELETE', `/files/folders/${top.id}${asked}`), 409, 'files.folder.error.changed');
    }
    for (const { url } of pictures) assert.equal((await fetch(url)).status, 200);

    assert.deepEqual(await ok(owner('DELETE', `/files/folders/${top.id}?files=2&folders=1`)), { files: 2, folders: 1 });
    for (const { id, url } of pictures) {
      assert.equal((await owner('GET', `/files/files/${id}`)).status, 404);
      assert.equal((await fetch(url)).status, 404);
    }
    await refused(owner('GET', `/files/library?folder=${inner.id}`), 404, 'files.folder.error.missing');
    assert.equal((await fetch(kept.url)).status, 200);
  });

  test('a file that readers see keeps the folder from somebody who may not publish', async () => {
    const { id } = await folder('Shown');
    const picture = await file('shown');
    await ok(move({ fileIds: [picture.id], to: id }));
    const blog = await ok(owner('POST', '/content/blogs', { title: `Journal ${run}` }), 201);
    await ok(owner('POST', '/content/blog_posts', { blogId: blog.id, title: `Live ${run}`, body: '<p>x</p>', status: 'published', image: { fileId: picture.id } }), 201);

    const told = await ok(author('GET', `/files/folders/${id}/contents`));
    assert.deepEqual([told.usedCount, told.locked, told.used[0].usedIn[0].kind], [1, true, 'post']);
    await refused(author('DELETE', `/files/folders/${id}?files=1&folders=0`), 403, 'content.live.file');
    assert.equal((await fetch(picture.url)).status, 200);
    assert.equal((await ok(owner('GET', `/files/folders/${id}/contents`))).locked, false);
    await ok(owner('DELETE', `/files/folders/${id}?files=1&folders=0`));
  });

  test('another store has none of it, and a reader changes nothing', async () => {
    const mine = await folder('Mine');
    const picture = await file('mine');
    const theirs = await folder('Theirs', null, elsewhere);
    assert.ok(!ids(await ok(elsewhere('GET', '/files/folders'))).includes(mine.id));
    await refused(elsewhere('GET', `/files/library?folder=${mine.id}`), 404, 'files.folder.error.missing');
    await refused(elsewhere('GET', `/files/folders/${mine.id}/contents`), 404, 'files.folder.error.missing');
    await refused(elsewhere('PATCH', `/files/folders/${mine.id}`, { name: 'X' }), 404, 'files.folder.error.missing');
    await refused(elsewhere('DELETE', `/files/folders/${mine.id}`), 404, 'files.folder.error.missing');
    await refused(elsewhere('POST', '/files/folders', { name: 'X', parentId: mine.id }), 404, 'files.folder.error.missing');
    await refused(move({ fileIds: [picture.id], to: theirs.id }, elsewhere), 404, 'files.error.missing');
    await refused(move({ fileIds: [picture.id], to: theirs.id }), 404, 'files.folder.error.missing');
    await refused(move({ folderIds: [mine.id], to: theirs.id }, elsewhere), 404, 'files.folder.error.missing');

    assert.ok(ids(await ok(reader('GET', '/files/folders'))).includes(mine.id));
    for (const [method, path, body] of [
      ['POST', '/files/folders', { name: 'X' }], ['PATCH', `/files/folders/${mine.id}`, { name: 'X' }],
      ['DELETE', `/files/folders/${mine.id}`], ['POST', '/files/move', { fileIds: [picture.id], to: mine.id }],
    ]) assert.equal((await reader(method, path, body)).status, 403, `${method} ${path}`);

    await ok(owner('DELETE', `/files/folders/${mine.id}`));
    await ok(elsewhere('DELETE', `/files/folders/${theirs.id}`));
  });
});
