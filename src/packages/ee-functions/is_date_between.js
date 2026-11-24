import parseDate from './parse-date.js';

// Dates go through parseDate (DD/MM/YYYY aware) like the server's $parse_dmy in
// includes/class-expression-language-provider.php. Plain strtotime read 24/04/2026
// as American m/d/Y and failed, so the page and the server priced differently.
const toTime = (str) => {
    const d = parseDate(str);
    return d ? d.getTime() : null;
};

export default function(context, dateStr, rangeStr) {
    // Check if dateStr is valid
    if (!dateStr) {
        return false;
    }
    
    // Parse the date
    const date = toTime(dateStr);
    if (!date) {
        return false;
    }
    
    // Parse the range (expected format: "date1:date2")
    const rangeParts = rangeStr.split(':');
    if (rangeParts.length !== 2) {
        return false;
    }
    
    // Handle cases where one date might be empty
    const startDateStr = rangeParts[0] ? rangeParts[0].trim() : null;
    const endDateStr = rangeParts[1] ? rangeParts[1].trim() : null;
    
    // If both dates are empty, return false
    if (!startDateStr && !endDateStr) {
        return false;
    }
    
    // Parse dates if they exist
    const startDate = startDateStr ? toTime(startDateStr) : null;
    const endDate = endDateStr ? toTime(endDateStr) : null;
    
    // Handle different cases:
    // 1. Both dates provided: check if date is between them
    if (startDate && endDate) {
        return date >= startDate && date <= endDate;
    }
    
    // 2. Only start date provided: check if date is after or equal to start
    if (startDate && !endDate) {
        return date >= startDate;
    }
    
    // 3. Only end date provided: check if date is before or equal to end
    if (!startDate && endDate) {
        return date <= endDate;
    }
    
    // Should not reach here
    return false;
}