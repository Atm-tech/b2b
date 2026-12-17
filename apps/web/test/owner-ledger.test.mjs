import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { writeFile, unlink } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import { createElement, act } from 'react';

test('ANA opens private ledger and drills from vertical to party, including the same party in multiple verticals', async () => {
  const output = fileURLToPath(new URL('.ledger-' + process.pid + '.mjs', import.meta.url));
  const result = await build({
    stdin: {
      contents:
        "export {AnaOwnerHome} from './apps/web/src/features/analytics/AnaOwnerHome';export {AnalystWorkspace} from './apps/web/src/features/analytics/AnalystWorkspace';export {api} from './apps/web/src/app/shared';export {emptyGenesisB2bSnapshot} from '@aapoorti-b2b/domain';",
      resolveDir: fileURLToPath(new URL('../../../', import.meta.url)),
      loader: 'tsx',
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    jsx: 'automatic',
    packages: 'external',
    define: { 'import.meta.env': '{}' },
    loader: { '.css': 'empty', '.svg': 'dataurl' },
    write: false,
  });
  await writeFile(output, result.outputFiles[0].contents);
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
  const names = ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLSelectElement', 'Event'];
  for (const k of names) globalThis[k] = dom.window[k];
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let root;
  try {
    const m = await import(pathToFileURL(output).href);
    const snapshot = m.emptyGenesisB2bSnapshot();
    const { createRoot } = await import('react-dom/client');
    root = createRoot(document.getElementById('root'));
    let reads = 0;
    m.api.get = async (path, config) => {
      if(path==='/ana-ledger/daily')return {data:{asOf:'2026-12-15',parties:1,coverage:{},sales:{},history:[],extra:[],bills:{'2026-12-15':[{name:'Sample',vertical:'Groceries',due:'2026-09-15',ref:'B1',value:55000}]},entries:[
        {name:'Sample',kind:'PAY',status:'POSTED',value:12345,date:'2026-12-14',vertical:'Groceries',ref:'VP1',check:'Matched',bank:'Cheque match'},
        {name:'Sample',kind:'PAY',status:'UNPOSTED',value:20000,date:'2026-12-15',vertical:'Groceries',ref:'VP2',check:'Amount',bank:'Unmatched'}
      ]}};
      assert.equal(path, '/ana-ledger');
      assert.equal(config.headers.authorization, 'Bearer owner');
      reads++;
      return {
        data: {
          revision: 1,
          imports: [{ id: 'a', account: 'Test account' }],
          parties: [
            { id: '1', vertical: 'Retail', name: 'Alpha', aliases: [] },
            { id: '2', vertical: 'Wholesale', name: 'Alpha', aliases: [] },
          ],
          entries: [
            ['1', -15125, 'Alpha retail'],
            ['2', 50000, 'Alpha wholesale'],
            ['', -3000, 'No party'],
            ['', -80000, 'GST transaction'],
          ].map(([partyId, paise, narration], i) => ({
            id: String(i),
            product: i === 0 ? 'Soap' : '',quantity:i===0?8:undefined,
            statutory: i === 3 ? 'GST' : '',
            partyId,
            paise,
            narration,
            date: '2026-12-17',
            batch: 'a',
            reference: 'ref',
          })),
        },
      };
    };
    const click = async (label) =>
      act(async () => {
        const button = Array.from(document.querySelectorAll('button')).find((el) => el.textContent === label);
        assert.ok(button, label);
        button.click();
      });
    const home = (enabled) =>
      createElement(
        m.AnaOwnerHome,
        { enabled, token: 'owner', logout: () => {} },
        createElement(m.AnalystWorkspace, { snapshot }),
      );
    await act(async () => root.render(home(false)));
    assert.doesNotMatch(document.body.textContent, /Payment Tracker/);
    await act(async () => root.render(home(true)));
    const menu = async (name) =>
      act(async () => document.querySelector('button[aria-label="' + name + '"]').click());
    await menu('B-B');
    assert.match(document.body.textContent, /Operations intelligence/);
     await click('Qty');
     assert.match(document.body.textContent,/SO quantity/);
     await click('Amount');
     assert.match(document.body.textContent,/PO amount/);
    await click('\u2190 ANA home');
    await menu('Payment Tracker');
    await menu('Party');
    assert.match(document.querySelector('.ol-metrics').textContent,/123\.45/);
    await click('Data');
    await click('Quarter');
    assert.match(document.body.textContent,/2026.*27 Q3/);
    await click('Vertical');
    await click('90+ days');
    assert.match(document.body.textContent,/91 days/);
    await click('180+ days');
    assert.doesNotMatch(document.body.textContent,/91 days/);
    await click('Groceries');
    assert.match(document.body.textContent,/Sample/);
    await click('Daily upload');
    assert.match(document.body.textContent,/Preview changes/);
    await click('Market 2');
    assert.match(document.body.textContent,/cash ledger/);
    await click('Best Price card');
    assert.match(document.body.textContent,/Best Price are imported/);
    await click('\u2190 Payment Tracker');
    await menu('Statements');
    assert.ok(document.querySelector('.pv-ring'));
    await click('Qty');
     assert.match(document.querySelector('.ol-metrics').textContent,/8 units/);
     assert.match(document.body.textContent,/2 entries without quantity/);
     await click('Graph');
     assert.match(document.querySelector('.pv-graph').textContent,/8 units/);
     await click('Amount');
    assert.ok(document.querySelector('.pv-graph'));
    await click('Data');
    await click('Product');
    await click('Soap');
    assert.doesNotMatch(document.body.textContent, /Alpha wholesale/);
    await click('Clear filters');
    assert.equal(reads, 1);
    const metrics = () => document.querySelector('.ol-metrics').textContent;
    assert.match(metrics(), /181\.25/);
    await click('Party');
    await click('Alpha');
    assert.match(metrics(), /151\.25/);
    assert.match(metrics(), /500\.00/);
    await click('Clear filters');
    await click('Vertical');
    await click('Retail');
    assert.doesNotMatch(document.body.textContent, /Alpha wholesale/);
    await click('Retail / Alpha');
    assert.match(document.body.textContent, /Alpha retail/);
    await click('Review unassigned (1)');
    assert.match(metrics(), /30\.00/);
    await click('Parties & verticals');
    assert.match(document.body.textContent, /Party directory/);
    await click('Statements');
    assert.ok(document.querySelector('input[type=file]'));
    await click('\u2190 Payment Tracker');
    await menu('Statutory');
    assert.match(metrics(), /800\.00/);
    assert.doesNotMatch(document.body.textContent, /Alpha retail/);
    await click('Data');
    await click('GST');
    await click('\u2190 Payment Tracker');
    await click('\u2190 ANA home');
    assert.ok(document.querySelector('[aria-label="B-B"]'));
  } finally {
    if (root) await act(async () => root.unmount());
    dom.window.close();
    for (const k of names) delete globalThis[k];
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
    await unlink(output);
  }
});
