import {cpSync,mkdirSync} from 'node:fs';
mkdirSync('dist/pos',{recursive:true});
cpSync('src/pos','dist/pos',{recursive:true});
