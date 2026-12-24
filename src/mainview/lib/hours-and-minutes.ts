const MINUTE = 60;
const HOUR = 60 * MINUTE;

export const hoursAndMinutes = (seconds: number): string => {
  const minutes = Math.ceil(seconds / MINUTE);
  const hours = Math.floor((minutes * MINUTE) / HOUR);
  const left = minutes % MINUTE;
  return hours === 0 ? `${left} min` : `${hours} h ${left} min`;
};
