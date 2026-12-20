import assert from 'node:assert/strict';
import test from 'node:test';
import { renderEventEmail } from '../lib/email-templates.mjs';
import { registrationReceiptCard } from '../public/registration-receipt.mjs';

const sample = {attendee: {firstName: 'Example'}, event: {title: 'Test event'}};

test('the five bilingual partner tiers keep their labels and logo groupings across templates', () => {
  for (const type of ['registered', 'approved', 'declined', 'reminder']) {
    const {html, inlineIcons} = renderEventEmail({...sample, type});
    const section = html.slice(html.indexOf('class="partner-section"'));
    const rows = [...section.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(([, row]) => row);
    const logos = row => [...row.matchAll(/src="cid:partner-([^"]+)\.png"/g)].map(([, name]) => name);
    const labels = row => [...row.matchAll(/<span lang="(?:hy|en)"[^>]*>([^<]+)<\/span>/g)].map(([, value]) => value);

    assert.deepEqual(labels(rows[0]), ['Գլխավոր հովանավոր', 'General Sponsor']);
    assert.deepEqual(labels(rows[1]), ['Գլխավոր գործընկեր', 'General Partner']);
    assert.deepEqual(labels(rows[2]), ['Պաշտոնական գործընկեր', 'Official Partner']);
    assert.deepEqual(rows.slice(0, 3).map(logos), [['ameriabank'], ['toon-expo'], ['builders-association']]);
    assert.deepEqual(labels(rows[3]), [
      'Հիմնական գործընկերներ', 'Key Partner', 'Ստրատեգիական գործընկերներ', 'Strategic Partner'
    ]);
    const groups = [...section.matchAll(/<tr class="partner-row">([\s\S]*?)<\/tr>/g)];
    assert.deepEqual(groups.map(([, row]) => logos(row)), [
      ['alex-r', 'argo', 'banali', 'red-invest-group', 'silver-rea'], ['demar', 'meri-movs']
    ]);
    assert.deepEqual(inlineIcons.filter(icon => icon.startsWith('partner-')), logos(html).map(name => 'partner-' + name + '.png'));
  }
});

test('the email-only receipt footer escapes asset URLs and leaves the web confirmation unchanged', () => {
  const {html} = renderEventEmail({...sample, type: 'registered', iconBase: 'brand/" data-example="&<'});
  assert.doesNotMatch(html, / data-example="/);
  assert.equal([...html.matchAll(/src="brand\/&quot; data-example=&quot;&amp;&lt;partner-/g)].length, 10);
  assert.doesNotMatch(registrationReceiptCard('example.png'), /partner-|cid:/);
});
