import assert from 'node:assert/strict';import {resolveEntryRoute} from './entryRoute.mjs';
const checks=[
['https://service.modernwaterpurifier.in/','customer'],
['https://service.modernwaterpurifier.in/?reset=password','customer'],
['https://service.modernwaterpurifier.in/?portal=staff#type=recovery','customer'],
['https://service.modernwaterpurifier.in/admin','customer'],
['https://crm.modernwaterpurifier.in/','crm'],
['https://crm.modernwaterpurifier.in/?reset=password','recovery'],
['https://crm.modernwaterpurifier.in/#type=recovery','recovery'],
['https://crm.modernwaterpurifier.in/?portal=customer','customer'],
['https://modern-water-purifier-crm.pages.dev/','crm'],
['https://mwp-recovery-test-20261231.pages.dev/?reset=password','recovery'],
['https://example.pages.dev/?portal=customer','customer'],
['https://modern-water-purifier-crm.vercel.app/','crm']
];for(const [url,expected] of checks)assert.equal(resolveEntryRoute(new URL(url)),expected,url);
console.log(checks.length,'combined entry routing checks PASS');
