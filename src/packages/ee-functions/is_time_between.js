import { strtotime } from 'locutus/php/datetime';

export default function(context, timeStr, rangeStr) {
    // Check if timeStr is valid
    if (!timeStr) {
        return false;
    }
    
    // Parse the time
    const time = strtotime(timeStr);
    if (!time) {
        return false;
    }
    
    // Parse the range (expected format: "time1-time2" or "time1:time2")
    // Support both : and - as separators
    const separator = rangeStr.includes('-') ? '-' : ':';
    const rangeParts = rangeStr.split(separator);
    if (rangeParts.length !== 2) {
        return false;
    }
    
    // Handle cases where one time might be empty
    const startTimeStr = rangeParts[0] ? rangeParts[0].trim() : null;
    const endTimeStr = rangeParts[1] ? rangeParts[1].trim() : null;
    
    // If both times are empty, return false
    if (!startTimeStr && !endTimeStr) {
        return false;
    }
    
    // Parse times if they exist
    const startTime = startTimeStr ? strtotime(startTimeStr) : null;
    const endTime = endTimeStr ? strtotime(endTimeStr) : null;
    
    // Handle different cases:
    // 1. Both times provided: check if time is between them
    if (startTime && endTime) {
        return time >= startTime && time <= endTime;
    }
    
    // 2. Only start time provided: check if time is after or equal to start
    if (startTime && !endTime) {
        return time >= startTime;
    }
    
    // 3. Only end time provided: check if time is before or equal to end
    if (!startTime && endTime) {
        return time <= endTime;
    }
    
    // Should not reach here
    return false;
}