import test from 'node:test';
import assert from 'node:assert/strict';
import {PDFDocument} from 'pdf-lib';
import {makeOwnerMailPreview} from '../scripts/owner-report-mail-preview.mjs';
test('owner mail dry run refuses an unequal or missing confirmed recipient',async()=>{
 for(const addresses of [['else@example.invalid','owner@example.invalid'],['owner@example.invalid',''],['broken','broken']])
  await assert.rejects(makeOwnerMailPreview(...addresses),/confirmed-owner-recipient-required/);
});
test('owner-only dry run builds a synthetic one-page attachment without using network',async()=>{
 const p=await makeOwnerMailPreview('Owner@example.invalid','owner@example.invalid');
 assert.equal(p.toMasked,'o***@example.invalid');
 assert.equal(p.filename,'ai-visibility-test-raporu.pdf');
 assert.match(p.hash,/^[a-f0-9]{64}$/);
 assert.equal((await PDFDocument.load(p.attachment)).getPageCount(),1);
});
