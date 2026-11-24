/**
 * The one-line description under an admin page heading. Factual only: what
 * this screen holds and how it connects to the rest of CraftForms.
 */
const PageIntro = ({ children, className = '' }) => (
    <p className={`craftforms-admin-page-intro${className ? ` ${className}` : ''}`}>{children}</p>
);

export default PageIntro;
