
/**
 * DetailsSection Component
 * Reusable collapsible section using HTML details/summary for accessibility
 *
 * @param {Object} props
 * @param {React.ReactNode} props.icon - Icon component to display
 * @param {string} props.title - Title text for the summary
 * @param {React.ReactNode} props.children - Content to display when expanded
 * @param {string} props.className - Additional CSS classes
 */
function DetailsSection({ icon, title, children, className = '' }) {
    return (
        <details className={`craftforms-admin__details ${className}`}>
            <summary>
                {icon}
                <span>{title}</span>
            </summary>
            <div className="craftforms-admin__details-content">
                {children}
            </div>
        </details>
    );
}

export default DetailsSection;