import assert from 'node:assert/strict';
import {buildOtpRequest as build, interpretOtpResponse as parse} from './whatsapp-otp-transport.mjs';
const sample={destination:'+91 90000 00001',otp:'012345',phoneNumberId:'1234567890',apiVersion:'v27.0',templateName:'mwp_service_completion_code_v1'};
const req=build(sample);
const checks=[
 ['official Graph host',()=>assert.equal(req.url,'https://graph.facebook.com/v27.0/1234567890/messages')],
 ['India normalization',()=>assert.equal(req.payload.to,'919000000001')],
 ['leading zero',()=>assert.equal(req.payload.template.components[0].parameters[0].text,'012345')],
 ['copy code match',()=>assert.equal(req.payload.template.components[1].parameters[0].text,'012345')],
 ['bad OTP',()=>assert.throws(()=>build({...sample,otp:12345}))],
 ['bad recipient',()=>assert.throws(()=>build({...sample,destination:'+1 12345'}))],
 ['config URL injection',()=>assert.throws(()=>build({...sample,phoneNumberId:'../evil'}))],
 ['accepted',()=>assert.equal(parse(200,{messages:[{id:'wamid.FAKE_1',message_status:'accepted'}]}).accepted,true)],
 ['acceptance not delivery',()=>assert.equal(parse(200,{messages:[{id:'wamid.FAKE_1'}]}).state,'accepted_not_delivered')],
 ['hold is uncertain',()=>assert.equal(parse(200,{messages:[{id:'wamid.FAKE_1',message_status:'held_for_quality_assessment'}]}).accepted,false)],
 ['missing id',()=>assert.equal(parse(200,{}).accepted,false)],
 ['provider error',()=>assert.equal(parse(400,{error:{}}).accepted,false)],
 ['unavailable',()=>assert.equal(parse(503,null).accepted,false)],
 ['unknown state',()=>assert.equal(parse(200,{messages:[{id:'wamid.FAKE_1',message_status:'weird'}]}).accepted,false)]
];
for(const [name,run] of checks){run();console.log('PASS:',name)}
