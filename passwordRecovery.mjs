export const PRODUCTION_ORIGIN='https://crm.modernwaterpurifier.in';
export const RESET_PATH='/?reset=password';
export const INVALID_LINK='ही reset link चुकीची, वापरलेली किंवा expired आहे. पुन्हा Forgot Password करा. / Request a fresh reset link.';
export function isRecoveryLocation(location){
 const q=new URLSearchParams(location.search), h=new URLSearchParams(location.hash.replace(/^#/,''));
 return q.get('reset')==='password'||h.get('type')==='recovery';
}
export function recoveryTokens(location){
 const h=new URLSearchParams(location.hash.replace(/^#/,''));
 if(h.get('type')!=='recovery'||h.has('error')||h.has('error_code')||h.has('error_description'))return null;
 const access_token=h.get('access_token'),refresh_token=h.get('refresh_token');
 return access_token&&refresh_token?{access_token,refresh_token}:null;
}
export function resetRedirect(origin,allowed=PRODUCTION_ORIGIN){
 try{const u=new URL(allowed);
 if(u.protocol!=='https:'||u.origin!==allowed||origin!==allowed)return null;
 return u.origin+RESET_PATH;
 }catch{return null;}
}
export async function requestPasswordReset(auth,email,origin,allowed=PRODUCTION_ORIGIN){
 const redirectTo=resetRedirect(origin,allowed);
 if(!redirectTo)return {ok:false,unavailable:true};
 const address=email.trim();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))return {ok:false,invalid:true};
 try{const {error}=await auth.resetPasswordForEmail(address,{redirectTo});return {ok:!error};}
 catch{return {ok:false};}
}
export async function establishRecoverySession(auth,tokens){
 if(!tokens)return null;
 try{
 const {data,error}=await auth.setSession(tokens);
 if(error||!data?.session?.user?.id)return null;
 const verified=await auth.getUser();
 if(verified.error||verified.data?.user?.id!==data.session.user.id)return null;
 return verified.data.user.id;
 }catch{return null;}
}
export function passwordProblem(password,confirmation){
 if(typeof password!=='string'||password.length<12)return 'किमान 12 अक्षरांचा password ठेवा. / Use at least 12 characters.';
 if(password!==confirmation)return 'दोन्ही passwords सारखे असणे आवश्यक आहे. / Passwords must match.';
 return '';
}
export async function changeRecoveredPassword(auth,verifiedId,password,confirmation){
 if(!verifiedId||passwordProblem(password,confirmation))return {updated:false,signedOut:false};
 try{
 const verified=await auth.getUser();
 if(verified.error||verified.data?.user?.id!==verifiedId)return {updated:false,signedOut:false};
 const result=await auth.updateUser({password});
 if(result.error||result.data?.user?.id!==verifiedId)return {updated:false,signedOut:false};
 try{const {error}=await auth.signOut({scope:'global'});return {updated:true,signedOut:!error};}
 catch{return {updated:true,signedOut:false};}
 }catch{return {updated:false,signedOut:false};}
}

export const RECOVERY_CODE_MIN=6;
export const RECOVERY_CODE_MAX=10;
export function isRecoveryCode(code){return typeof code==='string'&&/^\d{6,10}$/.test(code);}

export async function verifyRecoveryCode(auth,email,code,origin,allowed=PRODUCTION_ORIGIN){
 if(!resetRedirect(origin,allowed)||typeof email!=='string'||!isRecoveryCode(code))return null;
 const address=email.trim();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))return null;
 try{
  const {data,error}=await auth.verifyOtp({email:address,token:code,type:'recovery'});
  if(error||!data?.session?.user?.id)return null;
  const verified=await auth.getUser();
  const user=verified.data?.user;
  if(verified.error||user?.id!==data.session.user.id||String(user?.email||'').toLowerCase()!==address.toLowerCase()){
   try{await auth.signOut({scope:'local'});}catch{}return null;
  }
  return user.id;
 }catch{return null;}
}
