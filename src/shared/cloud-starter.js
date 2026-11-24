/**
 * PRO starters live on our server (includes/class-cloud-starters.php). Their cards
 * arrive without content; this asks the site for the full card, which fetches the
 * starter once for a licensed site. Any other card resolves as it is.
 */
import apiFetch from '@wordpress/api-fetch';

export const isCloudOnly = ( starter ) => !! starter?.cloud && ! starter?.content;

export function withContent( kind, starter ) {
	if ( ! isCloudOnly( starter ) ) {
		return Promise.resolve( starter );
	}
	const slug = encodeURIComponent( starter.slug || starter.id );
	return apiFetch( { path: `/craftforms/v1/starters/${ kind }/${ slug }` } );
}
