import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { act, createElement } from 'react';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { unlink } from 'node:fs/promises';
import { emptyGenesisB2bSnapshot } from '@aapoorti-b2b/domain';
test('New Parties opens the right master, restricts edits, cancels, saves and shares the updated record', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
  for (const k of [
    'window',
    'document',
    'HTMLElement',
    'HTMLInputElement',
    'Event',
    'localStorage',
    'sessionStorage',
  ])
    globalThis[k] = dom.window[k];
  globalThis.requestAnimationFrame = () => 0;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const file = fileURLToPath(new URL('.parties-' + process.pid + '.mjs', import.meta.url));
  let root;
  try {
    await build({
      stdin: {
        contents:
          "export {LegacyStockPages} from './features/stock-v2/LegacyStockPages';export {api} from './app/shared'",
        resolveDir: fileURLToPath(new URL('../src/', import.meta.url)),
        loader: 'tsx',
      },
      outfile: file,
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      jsx: 'automatic',
      define: { 'import.meta.env': '{}' },
      loader: { '.css': 'empty', '.svg': 'dataurl' },
    });
    const m = await import(pathToFileURL(file).href);
    root = (await import('react-dom/client')).createRoot(document.getElementById('root'));
    const button = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent === text);
    const click = async (text) =>
      act(async () => {
        assert.ok(button(text), text);
        button(text).click();
      });
    const enter = async (input, value) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    for (const [role, type, label, other] of [
      ['Sales', 'Shop', 'customer', 'supplier'],
      ['Purchaser', 'Supplier', 'supplier', 'customer'],
    ]) {
      const shared = emptyGenesisB2bSnapshot();
      shared.counterparties = ['Shop', 'Supplier'].map((t) => ({
        id: t,
        name: t + ' ABC',
        type: t,
        mobileNumber: '9999999999',
        contactPerson: 'Alex',
        gstNumber: 'N/A',
        bankName: 'N/A',
        bankAccountNumber: 'N/A',
        ifscCode: 'N/A',
        city: 'City',
        address: 'Address',
        deliveryAddress: 'Keep',
        allowLaterCollection: true,
      }));
      const data = {
        revision: 1,
        state: {
          variants: [],
          ledger: [],
          fifoLots: [],
          stock: [],
          orders: [],
          movements: [],
          bills: [],
          payments: [],
          shortages: [],
          imports: [],
          audit: [],
          stockRequests: [],
        },
      };
      let updated,
        requests = 0;
      m.api.patch = async (path, body, config) => {
        requests++;
        assert.equal(path, '/counterparties/' + type);
        assert.equal(config.headers.authorization, 'Bearer example');
        assert.equal(body.name, 'Changed');
        assert.equal(body.deliveryAddress, undefined);
        assert.equal(body.allowLaterCollection, undefined);
        return {
          data: {
            ...shared,
            counterparties: shared.counterparties.map((p) => (p.id === type ? { ...p, ...body } : p)),
          },
        };
      };
      const props = {
        key: role,
        user: { id: 1, role, roles: [role], username: 'example', fullName: 'Name' },
        token: 'example',
        warehouse: 'W',
        shared,
        data,
        editor: { module: 'Parties', values: {}, lines: [], selected: [] },
        onParties: (r) => {
          updated = r;
        },
      };
      await act(async () => root.render(createElement(m.LegacyStockPages, props)));
      const search = document.querySelector('input[type=search]');
      await enter(search, 'unrelated');
      assert.equal(button('Edit ' + label), undefined);
      await enter(search, 'ABC');
      await click('Edit ' + label);
      await click('Cancel');
      assert.equal(requests, 0);
      await click('Edit ' + label);
      await enter(document.querySelector('form input'), 'Changed');
      await click('Save changes');
      assert.equal(requests, 1);
      assert.equal(updated.find((p) => p.id === type).name, 'Changed');
      assert.match(document.body.textContent, /Changed/);
      await click(other === 'customer' ? 'Customers' : 'Suppliers');
      assert.equal(button('Edit ' + other), undefined);
    }
  } finally {
    if (root) await act(async () => root.unmount());
    await unlink(file).catch(() => {});
    dom.window.close();
  }
});
