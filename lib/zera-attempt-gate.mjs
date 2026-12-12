// Status-only diagnostic. Never grants a retry or schedules a provider call.
export function summarizeZeraAttemptGate(attempts, enabled) {
 const invalidHistory=!Array.isArray(attempts);
 const prior=invalidHistory?[]:attempts;
 const hasPrior=prior.length>0;
 return {
  enabled:enabled===true,
  canStartNewAttempt:enabled===true&&!hasPrior&&!invalidHistory,
  blockedReason:invalidHistory?'attempt-history-unavailable':hasPrior?'previous-attempt-preserved':enabled===true?null:'provider-gate-closed',
  needsOperatorReview:hasPrior||invalidHistory,
  historicalFailureUnclassified:prior.some(a=>a?.status==='provider-failed'&&!a?.failureReason),
  attemptHistoryPreserved:true,
  automaticallyRetried:false
 };
}

// The operator approved exactly one further call after the recorded timeout.
export function canRetryZeraTimeout(attempts) {
 if(!Array.isArray(attempts)||attempts.length!==2)return false;
 const original=attempts.find(a=>a?.taskId==='brand-ai-de');
 const timedOut=attempts.find(a=>a?.taskId==='brand-ai-de-retry-1');
 return original?.status==='provider-failed'&&!original.comparisonId&&
  timedOut?.status==='provider-failed'&&timedOut.failureReason==='provider-timeout'&&!timedOut.comparisonId;
}
