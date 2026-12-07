import { updateProfile } from '../../services/authService';
import { updateFarmerInformation } from '../../services/farmer-information';

/** Window event fired when the signed-in user's picture changes; detail is the new URL or null. */
export const PICTURE_EVENT = 'profile-picture-changed';

const cacheKey = (email?: string | null) => {
  const key = localStorage.getItem('username') || email;
  return key ? `profilePic_${key}` : null;
};

/** The picture URL the top bar shows before the server is asked. */
export const cachedPicture = (email?: string | null): string | null => {
  const key = cacheKey(email);
  try {
    return key ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
};

/** Remember the picture URL for the top bar and tell open components it changed. */
export const cachePicture = (url: string | null, email?: string | null): void => {
  const key = cacheKey(email);
  try {
    if (key) {
      if (url) localStorage.setItem(key, url);
      else localStorage.removeItem(key);
    }
  } catch {
    /* storage full / blocked: the server copy is what matters */
  }
  window.dispatchEvent(new CustomEvent<string | null>(PICTURE_EVENT, { detail: url }));
};

/**
 * Store an uploaded picture URL on the user's server profile, where the profile pages read it:
 * farmers in the farmer profile (`image`, PUT /farmer-information/me), everyone else in profile.picture (PUT /auth/profile).
 */
export const saveProfilePicture = async (url: string | null, role: string | null | undefined): Promise<void> => {
  if (role === 'farmer') await updateFarmerInformation({ image: url });
  else await updateProfile({ profile: { picture: url } });
  cachePicture(url);
};
