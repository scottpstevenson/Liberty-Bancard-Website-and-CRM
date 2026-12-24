/** The saved statement analysis is shown with plain labels, formatted money and no secrets, IDs or run details. */
import assert from 'node:assert/strict';
import {statementSummaryFields} from '../client/src/lib/statement-summary';

const stored={processor:'Synthetic fixture analysis',documentId:9,monthlyVolume:10000,tokensUsed:812,durationMs:40,current:{processor:'Synthetic fixture'},summary:'Synthetic durable fixture evidence; no provider was invoked'};
const rows=statementSummaryFields(stored);
assert.deepEqual(rows,[
 ['Current processor','Synthetic fixture analysis'],['Monthly card volume','$10,000'],
 ['Current: current processor','Synthetic fixture'],['Summary','Synthetic durable fixture evidence; no provider was invoked']]);
assert.deepEqual(statementSummaryFields({password:'hidden',routingNumber:'hidden',nested:{fee:10,verified:true}}),[['Nested: fee','$10'],['Nested: verified','Yes']]);
assert.deepEqual(statementSummaryFields({effectiveRate:'2.94%',estimatedSavings:'4,200',savings_percent:12}),[['Effective rate','2.94%'],['Estimated savings','$4,200'],['Savings percent','12%']]);
assert.deepEqual(statementSummaryFields(null),[]);
console.log('PASS statement summary uses plain labels and formatted money and hides secrets, IDs and run details');
