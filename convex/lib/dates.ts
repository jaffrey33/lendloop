// Calendar dates are "YYYY-MM-DD" in UTC everywhere, so "today" must be too.
export const todayUTC = () => new Date().toISOString().slice(0, 10);
