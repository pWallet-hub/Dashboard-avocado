/**
 * Phone rule shared by the profile forms. Same as dash-api's profile validators
 * (validateProfileUpdate / validateFarmerProfile: /^\+?[\d\s\-()]{10,15}$/).
 */
export const PHONE_RE = /^\+?[\d\s\-()]{10,15}$/;
export const PHONE_HINT = 'Enter a valid phone number (10-15 digits), e.g. +250788123456';
export const isValidPhone = (v: string): boolean => PHONE_RE.test(v.trim());
