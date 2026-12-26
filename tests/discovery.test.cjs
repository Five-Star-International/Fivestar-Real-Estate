const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const owner = fs.readFileSync(path.join(__dirname, '../assets/owner-combined.js'), 'utf8');

test('one production canonical and Service description, with previews excluded on render', () => {
  const canonical = 'https://fivestar.ie/real-estate/';
  assert.deepEqual(html.match(/<link rel="canonical" [^>]+>/g), ['<link rel="canonical" href="' + canonical + '">']);
  assert.doesNotMatch(html, /<meta[^>]*name="robots"[^>]*noindex/i);
  const schema = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(schema.url, canonical);
  assert.equal(schema['@type'], 'Service');
  assert.equal(schema.provider.name, 'Five Star International');
  const script = html.match(/<script id="preview-robots">([\s\S]*?)<\/script>/)[1];
  for (const hostname of ['fivestar.ie', 'dev1.fivestar.ie', 'localhost', 'preview.example']) {
    const tags = [];
    const document = { createElement: tag => ({ tag }), head: { appendChild: tag => tags.push(tag) } };
    vm.runInNewContext(script, { document, window: { location: { hostname } } });
    assert.deepEqual(tags, hostname === 'fivestar.ie' ? [] : [
      { tag: 'meta', name: 'robots', content: 'noindex,nofollow' }
    ]);
  }
});

test('direct sale and letting links skip the chooser, general links retain it', () => {
  const links = html.match(/<a [^>]*href="#contact"[^>]*>/g).map(tag => ({
    getAttribute (key) {
      const match = tag.match(new RegExp(key + '="([^"]*)"'));
      return match ? match[1].replace(/&amp;/g, '&') : null;
    }
  }));
  const actions = [];
  let opens = 0;
  vm.runInNewContext(owner.slice(owner.indexOf('  var contactLinks ='), owner.indexOf('  var feeCards =')), {
    document: { querySelectorAll: () => links }, home: () => actions.push('home'),
    choose: (key, label) => actions.push([key, label]), showModal: () => { opens++; }
  });
  for (const link of links) {
    let prevented = false;
    assert.equal(link.onclick({ preventDefault () { prevented = true; } }), false);
    assert.ok(prevented);
  }
  assert.equal(opens, links.length);
  assert.deepEqual(actions, [
    'home', 'home', ['sell', ''], ['let', 'Letting & rent management'],
    ['let', 'Full management'], 'home'
  ]);
});
