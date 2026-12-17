import { SVG, Path } from '@wordpress/primitives';

/** Check form (2.6.1): a stethoscope, with a red dot when the last check found a problem. */
export const stethoscope = (
    <SVG xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
        <Path d="M6 3.25a.75.75 0 0 1 .75.75v.25h.5a.75.75 0 0 1 0 1.5h-.5V9a3.25 3.25 0 0 0 6.5 0V5.75h-.5a.75.75 0 0 1 0-1.5h.5V4a.75.75 0 0 1 1.5 0v5a4.75 4.75 0 0 1-4 4.69v1.81a3.25 3.25 0 0 0 6.5 0v-1.08a2.25 2.25 0 1 1 1.5 0v1.08a4.75 4.75 0 0 1-9.5 0v-1.81a4.75 4.75 0 0 1-4-4.69V4A.75.75 0 0 1 6 3.25Zm11.5 8.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Z" />
    </SVG>
);

export default function CheckIcon({ dot = false }) {
    return (
        <span className="cf-check-icon">
            {stethoscope}
            {dot && <span className="cf-check-icon__dot" />}
        </span>
    );
}
