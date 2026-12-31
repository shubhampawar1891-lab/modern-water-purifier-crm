export const SERVICE_ORIGIN='https://service.modernwaterpurifier.in';
export function isPublicServiceOrigin(location){return location.origin===SERVICE_ORIGIN;}
export function isCustomerPortalLocation(location){return isPublicServiceOrigin(location)||new URLSearchParams(location.search).get('portal')==='customer';}
