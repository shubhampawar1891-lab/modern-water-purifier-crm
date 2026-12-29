import test from 'node:test';
import assert from 'node:assert/strict';
import { completeBookingWithReason } from './serviceCompletion.js';
function fake({readError=false,rpcError=false}={}) {
  const calls=[];
  return { calls, rpc: async(name,args)=>{calls.push(['rpc',name,args]);return rpcError?{error:new Error('denied')}:{data:'completed'};},
    from:table=>{calls.push(['from',table]);return {select:()=>({eq:()=>({single:async()=>readError?{error:new Error('read failed')}:{data:{id:7,service_status:'completed'}}})})};}
  };
}
test('manual completion reads saved row once',async()=>{
  const c=fake(); assert.equal((await completeBookingWithReason(c,7,'customer confirmed')).booking.service_status,'completed');assert.equal(c.calls.length,2);
});
test('successful completion remains successful when refresh fails',async()=>{
  const c=fake({readError:true});assert.deepEqual(await completeBookingWithReason(c,7,'customer confirmed'),{booking:null,refreshRequired:true});
});
test('denied completion does not read or update',async()=>{
  const c=fake({rpcError:true});await assert.rejects(completeBookingWithReason(c,7,'customer confirmed'),/denied/);assert.equal(c.calls.length,1);
});
