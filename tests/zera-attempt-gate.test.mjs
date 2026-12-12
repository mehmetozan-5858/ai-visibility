import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeZeraAttemptGate} from '../lib/zera-attempt-gate.mjs';
test('failed history remains blocked even with enabled provider',()=>{
 assert.deepEqual(summarizeZeraAttemptGate([{taskId:'de',status:'provider-failed'}],true),{
 enabled:true,canStartNewAttempt:false,blockedReason:'previous-attempt-preserved',needsOperatorReview:true,historicalFailureUnclassified:true,attemptHistoryPreserved:true,automaticallyRetried:false});
});
test('missing provider gate remains closed',()=>{
 const x=summarizeZeraAttemptGate([],false);assert.equal(x.canStartNewAttempt,false);assert.equal(x.blockedReason,'provider-gate-closed');
});
test('diagnostic never mutates attempt records',()=>{
 const original=Object.freeze([{status:'stored'}]);summarizeZeraAttemptGate(original,true);assert.equal(original[0].status,'stored');
});

test('unavailable attempt history must never enable a provider call',()=>{
 for(const history of [undefined,null,{},'corrupt']){
  const gate=summarizeZeraAttemptGate(history,true);
  assert.equal(gate.canStartNewAttempt,false);
  assert.equal(gate.needsOperatorReview,true);
  assert.equal(gate.blockedReason,'attempt-history-unavailable');
 }
});

test('only the two preserved failed attempts permit a timeout recovery',async()=>{
 const {canRetryZeraTimeout}=await import('../lib/zera-attempt-gate.mjs');
 const old={taskId:'brand-ai-de',status:'provider-failed'};
 const timedOut={taskId:'brand-ai-de-retry-1',status:'provider-failed',failureReason:'provider-timeout'};
 assert.equal(canRetryZeraTimeout([timedOut,old]),true);
 assert.equal(canRetryZeraTimeout([old]),false);
 assert.equal(canRetryZeraTimeout([old,{...timedOut,failureReason:'provider-http-429'}]),false);
 assert.equal(canRetryZeraTimeout([old,{...timedOut,comparisonId:'saved'}]),false);
 assert.equal(canRetryZeraTimeout([old,timedOut,{taskId:'brand-ai-de-retry-2',status:'started'}]),false);
});
