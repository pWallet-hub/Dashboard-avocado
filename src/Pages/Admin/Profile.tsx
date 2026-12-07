import UserProfile from '../../components/Profile/UserProfile';

/**
 * Admin profile: the shared UserProfile page. It loads the signed-in user itself,
 * and as a full page (not a dialog) it has nothing to close.
 */
export default function Profile() {
  return <UserProfile />;
}
