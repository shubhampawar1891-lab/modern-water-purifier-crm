import {isPublicServiceOrigin,isCustomerPortalLocation} from './portalRoutes.mjs';
import {isRecoveryLocation} from './passwordRecovery.mjs';
// The dedicated service origin always takes precedence over password resets and staff routes.
export function resolveEntryRoute(location){
 if(isPublicServiceOrigin(location))return 'customer';
 if(isRecoveryLocation(location))return 'recovery';
 if(isCustomerPortalLocation(location))return 'customer';
 return 'crm';
}
