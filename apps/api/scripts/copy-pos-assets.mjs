import {cpSync,mkdirSync} from 'node:fs';
mkdirSync('dist/pos',{recursive:true});
cpSync('src/pos','dist/pos',{recursive:true});

cpSync('src/pos/offline-domain.cjs','pos-public/offline-domain.js');
cpSync('src/pos/operations-core.cjs','pos-public/offline-operations.js');
